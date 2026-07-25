import { useRef, useState } from 'react'
import { api } from '../lib/api'
import { SpeakerIcon } from './icons'

// TTS with two tiers, best voice first:
//  1) Backend YarnGPT — a real Nigerian-accent Hausa voice (if the service is installed).
//  2) Browser speechSynthesis — on-device but usually has NO Hausa voice, so it reads with
//     whatever default exists; we say so rather than mispronouncing silently.
// Availability is probed once and cached module-wide so we don't retry a missing service.
let backendTts: boolean | null = null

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

function hausaVoice(): SpeechSynthesisVoice | undefined {
  return window.speechSynthesis?.getVoices().find((v) => v.lang.toLowerCase().startsWith('ha'))
}

export function SpeakButton({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false)
  const [note, setNote] = useState('')
  const audioRef = useRef<HTMLAudioElement | null>(null)

  const speakBrowser = () => {
    if (!('speechSynthesis' in window) || !text.trim()) return
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    const voice = hausaVoice()
    if (voice) {
      utter.voice = voice
      utter.lang = voice.lang
      setNote('')
    } else {
      utter.lang = 'ha-NG'
      setNote('(babu muryar Hausa a na\'urar nan)')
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
        const blob = await api.tts(text)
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
          speakBrowser() // fall back if playback fails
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
        title="Karanta da murya"
        aria-label="Karanta da murya"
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
