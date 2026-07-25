import { useRef, useState } from 'react'
import { api } from '../lib/api'
import { SpeakerIcon } from './icons'

// Try backend YarnGPT (Nigerian-accent voice) first, fall back to browser speechSynthesis.
// English is the default; pass lang="hausa" only for Hausa-dominant text (e.g. a translation),
// where the browser often has no Hausa voice and we say so rather than mispronounce silently.
// Backend availability is probed once and cached module-wide.
let backendTts: boolean | null = null

type SpeakLang = 'english' | 'hausa'

async function backendAvailable(): Promise<boolean> {
  if (backendTts !== null) return backendTts
  try {
    const h = await api.health()
    backendTts = !!h.tts_available
  } catch {
    backendTts = false
  }
  return backendTts
}

function findVoice(prefix: string): SpeechSynthesisVoice | undefined {
  return window.speechSynthesis?.getVoices().find((v) => v.lang.toLowerCase().startsWith(prefix))
}

export function SpeakButton({ text, lang = 'english' }: { text: string; lang?: SpeakLang }) {
  const [speaking, setSpeaking] = useState(false)
  const [note, setNote] = useState('')
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const speakBrowser = () => {
    if (!('speechSynthesis' in window) || !text.trim()) return
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    const hausa = lang === 'hausa'
    const voice = findVoice(hausa ? 'ha' : 'en')
    if (voice) {
      utter.voice = voice
      utter.lang = voice.lang
      setNote('')
    } else {
      utter.lang = hausa ? 'ha-NG' : 'en-NG'
      if (hausa) setNote('(no Hausa voice on this device)')
    }
    utter.onend = () => setSpeaking(false)
    utter.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(utter)
  }

  const speak = async () => {
    if (!text.trim() || speaking) return
    setNote('')
    setSpeaking(true)
    if (await backendAvailable()) {
      try {
        const blob = await api.tts(text, lang)
        const url = URL.createObjectURL(blob)
        const audio = new Audio(url)
        audioRef.current = audio
        audio.onended = () => {
          setSpeaking(false)
          URL.revokeObjectURL(url)
        }
        audio.onerror = () => {
          URL.revokeObjectURL(url)
          setSpeaking(false)
          speakBrowser()
        }
        await audio.play()
        return
      } catch {
        // service went away since the probe — fall through to the browser voice
        backendTts = false
      }
    }
    setSpeaking(false)
    speakBrowser()
  }

  return (
    <span className="inline-flex items-center gap-1.5">
      <button
        onClick={speak}
        title="Read aloud"
        aria-label="Read aloud"
        className={`inline-flex h-6 w-6 items-center justify-center rounded-full text-faint hover:bg-white/10 hover:text-ink ${
          speaking ? 'text-brand' : ''
        }`}
      >
        <SpeakerIcon size={14} />
      </button>
      {note && <span className="text-[11px] text-faint">{note}</span>}
    </span>
  )
}
