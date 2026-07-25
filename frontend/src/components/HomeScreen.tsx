import { motion } from 'framer-motion'
import type { Mode } from '../lib/types'
import { BookIcon, CameraIcon, LogoMark, QuizIcon, TranslateIcon } from './icons'
import type { ReactNode } from 'react'

// English-first, with one Hausa prompt kept to show the app understands both.
const EXAMPLES = [
  'Solve 2x + 5 = 11',
  'What is photosynthesis?',
  'Explain gravity',
  'Menene sanadin ruwan sama?',
]

interface Props {
  onAction: (mode: Mode) => void
  onExample: (text: string) => void
  onPhoto: () => void
}

export function HomeScreen({ onAction, onExample, onPhoto }: Props) {
  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-4 text-center">
      <div className="mb-4">
        <LogoMark size={56} />
      </div>
      <h1 className="mb-2 text-2xl font-semibold">What do you want to learn today?</h1>
      <p className="mb-6 text-[14px] text-muted">
        Pick an action or just type your question — I'll work out what you need. Ask in English or Hausa.
      </p>

      <div className="mb-6 grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
        <ActionCard icon={<BookIcon size={20} />} label="Ask" onClick={() => onAction('ask')} />
        <ActionCard icon={<CameraIcon size={20} />} label="Photo" onClick={onPhoto} />
        <ActionCard icon={<QuizIcon size={20} />} label="Quiz me" onClick={() => onAction('quiz')} />
        <ActionCard icon={<TranslateIcon size={20} />} label="Translate" onClick={() => onAction('translate')} />
      </div>

      <div className="flex flex-wrap justify-center gap-2">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            onClick={() => onExample(ex)}
            className="rounded-2xl border border-line px-4 py-2 text-[13px] text-muted hover:bg-white/5 hover:text-ink"
          >
            {ex}
          </button>
        ))}
      </div>
    </div>
  )
}

function ActionCard({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <motion.button
      whileTap={{ scale: 0.96 }}
      onClick={onClick}
      className="flex flex-col items-center gap-2 rounded-2xl border border-line bg-elev px-3 py-4 text-[13px] text-ink hover:bg-white/5"
    >
      <span className="text-brand">{icon}</span>
      {label}
    </motion.button>
  )
}
