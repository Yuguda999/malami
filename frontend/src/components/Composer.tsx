import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Mode } from '../lib/types'
import { MODE_LABEL } from '../lib/types'
import { CameraIcon, PlusIcon, QuizIcon, SendIcon, TranslateIcon, XIcon } from './icons'
import { VoiceButton } from './VoiceButton'
import type { ReactNode } from 'react'

interface Props {
  disabled?: boolean
  mode: Mode
  setMode: (m: Mode) => void
  onSend: (text: string, image: File | null, mode: Mode) => void
}

const PLACEHOLDER: Record<Mode, string> = {
  ask: 'Ask a question… (English or Hausa)',
  quiz: 'Quiz topic… (e.g. photosynthesis)',
  translate: 'Text to translate…',
}

export function Composer({ disabled, mode, setMode, onSend }: Props) {
  const [text, setText] = useState('')
  const [image, setImage] = useState<File | null>(null)
  const [preview, setPreview] = useState<string | null>(null)
  const [menu, setMenu] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const pickImage = (f: File | null) => {
    setImage(f)
    setPreview(f ? URL.createObjectURL(f) : null)
  }

  const canSend = !disabled && (text.trim().length > 0 || image)

  const submit = () => {
    if (!canSend) return
    onSend(text.trim(), image, mode)
    setText('')
    pickImage(null)
  }

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pb-4">
      {/* chips row */}
      <AnimatePresence>
        {(image || mode !== 'ask') && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 6 }}
            className="mb-2 flex flex-wrap items-center gap-2"
          >
            {mode !== 'ask' && (
              <button
                onClick={() => setMode('ask')}
                className="flex items-center gap-1.5 rounded-full bg-elev px-3 py-1 text-[12px] text-ink"
              >
                {MODE_LABEL[mode]} <XIcon size={13} className="text-muted" />
              </button>
            )}
            {preview && (
              <div className="relative">
                <img src={preview} alt="" className="h-14 w-14 rounded-xl object-cover" />
                <button
                  onClick={() => pickImage(null)}
                  className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-elev2"
                >
                  <XIcon size={12} />
                </button>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* input pill */}
      <div className="flex items-end gap-2 rounded-[26px] border border-line bg-elev px-3 py-2">
        {/* + menu */}
        <div className="relative">
          <button
            onClick={() => setMenu((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-full text-muted hover:bg-white/10 hover:text-ink"
            aria-label="Add"
          >
            <PlusIcon size={22} />
          </button>
          <AnimatePresence>
            {menu && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.15 }}
                className="absolute bottom-12 left-0 z-20 w-52 overflow-hidden rounded-2xl border border-line bg-elev shadow-xl"
              >
                <MenuItem
                  icon={<CameraIcon size={18} />}
                  label="Take a photo"
                  onClick={() => {
                    fileRef.current?.click()
                    setMenu(false)
                  }}
                />
                <MenuItem
                  icon={<QuizIcon size={18} />}
                  label="Create a quiz"
                  onClick={() => {
                    setMode('quiz')
                    setMenu(false)
                  }}
                />
                <MenuItem
                  icon={<TranslateIcon size={18} />}
                  label="Translate"
                  onClick={() => {
                    setMode('translate')
                    setMenu(false)
                  }}
                />
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => pickImage(e.target.files?.[0] ?? null)}
        />

        <textarea
          rows={1}
          value={text}
          disabled={disabled}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              submit()
            }
          }}
          placeholder={image ? 'Instructions for the photo (optional)…' : PLACEHOLDER[mode]}
          className="composer-input flex-1 resize-none bg-transparent py-1.5 text-[15px] text-ink outline-none placeholder:text-faint"
        />

        <VoiceButton disabled={disabled} onTranscript={(t) => t && setText((prev) => (prev ? `${prev} ${t}` : t))} />

        <motion.button
          whileTap={{ scale: 0.9 }}
          onClick={submit}
          disabled={!canSend}
          aria-label="Send"
          className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors ${
            canSend ? 'bg-white text-black' : 'bg-white/20 text-white/40'
          }`}
        >
          <SendIcon size={18} />
        </motion.button>
      </div>
      <p className="mt-2 text-center text-[11px] text-faint">
        Runs on this device · no internet
      </p>
    </div>
  )
}

function MenuItem({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex w-full items-center gap-3 px-4 py-2.5 text-left text-[14px] text-ink hover:bg-white/5"
    >
      <span className="text-muted">{icon}</span>
      {label}
    </button>
  )
}
