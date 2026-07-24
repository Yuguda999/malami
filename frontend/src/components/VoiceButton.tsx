import { useRef, useState } from 'react'
import { motion } from 'framer-motion'
import { transcribeHausa } from '../lib/whisper'
import { MicIcon } from './icons'

type Status = 'idle' | 'recording' | 'transcribing' | 'error'

interface Props {
  disabled?: boolean
  onTranscript: (text: string) => void
}

// Tap to record, tap again to stop + transcribe (on-device Whisper — see lib/whisper.ts).
// Deliberately fills the composer with the transcript rather than auto-sending: Hausa
// transcription quality is best-effort, so the student gets a chance to check/edit it.
export function VoiceButton({ disabled, onTranscript }: Props) {
  const [status, setStatus] = useState<Status>('idle')
  const [errorMsg, setErrorMsg] = useState('')
  const recorderRef = useRef<MediaRecorder | null>(null)
  const chunksRef = useRef<Blob[]>([])

  const start = async () => {
    setErrorMsg('')
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      const recorder = new MediaRecorder(stream)
      chunksRef.current = []
      recorder.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data)
      }
      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop())
        setStatus('transcribing')
        try {
          const blob = new Blob(chunksRef.current, { type: recorder.mimeType })
          const text = await transcribeHausa(blob)
          onTranscript(text)
          setStatus('idle')
        } catch (e) {
          setErrorMsg(e instanceof Error ? e.message : String(e))
          setStatus('error')
        }
      }
      recorderRef.current = recorder
      recorder.start()
      setStatus('recording')
    } catch (e) {
      setErrorMsg(e instanceof Error ? e.message : 'Ba a iya samun microphone ba')
      setStatus('error')
    }
  }

  const stop = () => recorderRef.current?.stop()

  const label =
    status === 'recording' ? 'Danna don tsayarwa' : status === 'transcribing' ? 'Yana rubutawa…' : 'Yi magana'

  return (
    <div className="relative">
      <motion.button
        whileTap={{ scale: 0.9 }}
        disabled={disabled || status === 'transcribing'}
        onClick={status === 'recording' ? stop : start}
        title={label}
        aria-label={label}
        className={`flex h-9 w-9 items-center justify-center rounded-full transition-colors ${
          status === 'recording' ? 'bg-err text-white' : 'text-muted hover:bg-white/10 hover:text-ink'
        }`}
      >
        {status === 'recording' ? (
          <motion.span
            animate={{ opacity: [1, 0.4, 1] }}
            transition={{ duration: 1, repeat: Infinity }}
          >
            <MicIcon size={20} />
          </motion.span>
        ) : (
          <MicIcon size={20} />
        )}
      </motion.button>
      {status === 'error' && (
        <p className="absolute bottom-11 right-0 w-48 rounded-lg bg-elev2 px-2.5 py-1.5 text-[11px] text-err shadow-lg">
          {errorMsg}
        </p>
      )}
    </div>
  )
}
