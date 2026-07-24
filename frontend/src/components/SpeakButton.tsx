import { useState } from 'react'
import { SpeakerIcon } from './icons'

// Native `speechSynthesis` — genuinely on-device (unlike SpeechRecognition), but Hausa
// voice availability varies by OS/browser. Degrades honestly: if no Hausa voice exists,
// it still reads the text with whatever default voice is installed, and says so.
function hausaVoice(): SpeechSynthesisVoice | undefined {
  return window.speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith('ha'))
}

export function SpeakButton({ text }: { text: string }) {
  const [speaking, setSpeaking] = useState(false)
  const [noHausaVoice, setNoHausaVoice] = useState(false)

  const speak = () => {
    if (!('speechSynthesis' in window) || !text.trim()) return
    window.speechSynthesis.cancel()
    const utter = new SpeechSynthesisUtterance(text)
    const voice = hausaVoice()
    if (voice) {
      utter.voice = voice
      utter.lang = voice.lang
      setNoHausaVoice(false)
    } else {
      utter.lang = 'ha-NG'
      setNoHausaVoice(true)
    }
    utter.onend = () => setSpeaking(false)
    utter.onerror = () => setSpeaking(false)
    setSpeaking(true)
    window.speechSynthesis.speak(utter)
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
      {noHausaVoice && speaking && (
        <span className="text-[11px] text-faint">(babu muryar Hausa a na'urar nan)</span>
      )}
    </span>
  )
}
