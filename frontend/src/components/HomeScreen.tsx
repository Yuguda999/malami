import { motion } from 'framer-motion'
import type { Mode } from '../lib/types'
import { BookIcon, CameraIcon, QuizIcon, TranslateIcon } from './icons'
import type { ReactNode } from 'react'

const EXAMPLES = [
  'Solve 2x + 5 = 11',
  'Menene photosynthesis?',
  'Bayyana kárfin nauyi (gravity)',
  'Ta yaya ruwan sama ke faruwa?',
]

interface Props {
  onAction: (mode: Mode) => void
  onExample: (text: string) => void
  onPhoto: () => void
}

export function HomeScreen({ onAction, onExample, onPhoto }: Props) {
  return (
    <div className="mx-auto flex h-full max-w-2xl flex-col items-center justify-center px-4 text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand text-[#06231a]">
        <BookIcon size={28} />
      </div>
      <h1 className="mb-2 text-2xl font-semibold">Sannu! Me kake so ka koya yau?</h1>
      <p className="mb-6 text-[14px] text-muted">
        Zabi abin da kake so ka yi, ko ka rubuta tambaya kai tsaye — zan gane abin da kake bukata.
      </p>

      <div className="mb-6 grid w-full grid-cols-2 gap-3 sm:grid-cols-4">
        <ActionCard icon={<BookIcon size={20} />} label="Yi tambaya" onClick={() => onAction('ask')} />
        <ActionCard icon={<CameraIcon size={20} />} label="Daukar hoto" onClick={onPhoto} />
        <ActionCard icon={<QuizIcon size={20} />} label="Yi gwaji" onClick={() => onAction('quiz')} />
        <ActionCard icon={<TranslateIcon size={20} />} label="Fassara" onClick={() => onAction('translate')} />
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
