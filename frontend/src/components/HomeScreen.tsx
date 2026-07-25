import { motion } from 'framer-motion'
import type { Mode } from '../lib/types'
import { BookIcon, CameraIcon, QuizIcon, TranslateIcon } from './icons'
import type { ReactNode } from 'react'

const EXAMPLES = [
  'Solve 2x + 5 = 11',
  'Menene photosynthesis?',
  'Bayyana kárfin nauyi (gravity)',
]

interface Props {
  onAction: (mode: Mode) => void
  onExample: (text: string) => void
  onPhoto: () => void
}

export function HomeScreen({ onAction, onExample, onPhoto }: Props) {
  return (
    <div className="flex flex-col items-center text-center w-full">
      {/* Heading */}
      <h1 className="text-[23px] md:text-[18px] font-semibold tracking-[-0.07em] text-white leading-tight w-full text-left md:text-center">
        Sannu! Me kake so ka koya yau?
      </h1>

      {/* Subtext — hidden on mobile, visible on desktop */}
      <p className="hidden md:block mt-[15px] text-[14px] font-normal tracking-[-0.07em] text-faint max-w-xl text-center">
        Zabi abin da kake so ka yi, ko ka rubuta tambaya kai tsaye — zan gane abin da kake bukata.
      </p>

      {/* Action cards — 2-col grid mobile, centered row desktop */}
      <div className="mt-[27px] md:mt-[15px] grid grid-cols-2 md:flex md:flex-row md:justify-center gap-3 w-full md:w-auto">
        <ActionCard icon={<BookIcon size={16} />} label="Yi tambaya" onClick={() => onAction('ask')} />
        <ActionCard icon={<CameraIcon size={16} />} label="Dauka hoto" onClick={onPhoto} />
        <ActionCard icon={<QuizIcon size={16} />} label="Yi gwaji" onClick={() => onAction('quiz')} />
        <ActionCard icon={<TranslateIcon size={16} />} label="Fassara" onClick={() => onAction('translate')} />
      </div>

      {/* Quick actions — left-aligned on mobile, centered row on desktop */}
      <div className="mt-[135px] md:mt-[76px] flex w-full flex-col md:flex-row justify-start md:justify-center items-start md:items-center gap-[18px] md:gap-x-6">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            onClick={() => onExample(ex)}
            className="text-[15px] md:text-[11px] font-semibold tracking-[-0.06em] text-muted hover:text-ink transition-colors text-left"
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
      className="flex items-center justify-center gap-2 rounded-[20px] border border-line bg-transparent px-4 py-2.5 text-[15px] md:text-[14px] font-semibold tracking-[-0.06em] text-ink hover:bg-white/5 transition-colors w-full md:w-auto"
    >
      <span className="text-muted">{icon}</span>
      {label}
    </motion.button>
  )
}
