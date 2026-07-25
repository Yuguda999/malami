import { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import type { Lesson } from '../lib/types'
import { titleFrom } from '../lib/store'
import { HealthBadge } from './HealthBadge'
import { BookIcon, PencilIcon, SearchIcon, TrashIcon } from './icons'

interface Props {
  open: boolean
  onClose: () => void
  lessons: Lesson[]
  activeId: string | null
  onSelect: (id: string) => void
  onNew: () => void
  onDelete: (id: string) => void
}

export function Sidebar({ open, onClose, lessons, activeId, onSelect, onNew, onDelete }: Props) {
  const [query, setQuery] = useState('')
  const [searching, setSearching] = useState(false)

  const list = query
    ? lessons.filter((l) => l.topic.toLowerCase().includes(query.toLowerCase()))
    : lessons

  return (
    <>
      {/* backdrop — covers both mobile AND desktop when open */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-30 bg-black/50"
          />
        )}
      </AnimatePresence>

      <aside
        className={`fixed z-40 flex h-full w-[81vw] md:w-[260px] flex-col bg-side transition-transform duration-300 ease-in-out ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* top: brand + actions — padding matches home screen */}
        <div className="flex items-center justify-between px-[25px] md:px-[29px] pt-[26px] md:pt-[22px] pb-2">
          <div className="flex items-center">
            {/* Full logo (icon + Malami text) — shown inside open sidebar */}
            <img src="/Logo full malami desktop.svg" alt="malami" className="hidden md:block h-6" />
            <img src="/Logo full malami mobile.svg" alt="malami" className="md:hidden h-6" />
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={() => setSearching((v) => !v)}
              className="cursor-pointer text-muted hover:text-ink transition-colors"
              title="Nemi darasi"
            >
              <SearchIcon size={20} />
            </button>
            <button
              onClick={onClose}
              className="cursor-pointer text-muted hover:text-ink transition-colors"
              title="Rufe"
            >
              {/* nav close.svg — close icon after sidebar is triggered open */}
              <img src="/nav close.svg" alt="Close" className="w-6" />
            </button>
          </div>
        </div>

        {/* new session + search input — padding matches home screen */}
        <div className="px-[25px] md:px-[29px] pt-6">
          <button
            onClick={onNew}
            className="cursor-pointer mb-1 flex w-full items-center gap-3 rounded-lg px-2 py-2 text-[15px] text-ink hover:bg-white/5 transition-colors"
          >
            <img src="/New chat svg.svg" alt="Sabon hira" className="w-5" /> Sabon hira
          </button>
          <AnimatePresence>
            {searching && (
              <motion.input
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                autoFocus
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="nema…"
                className="mt-1 w-full rounded-lg bg-elev px-3 py-2 text-[13px] text-ink outline-none placeholder:text-faint"
              />
            )}
          </AnimatePresence>
        </div>

        {/* history */}
        <div className="mt-3 flex-1 overflow-y-auto px-[25px] md:px-[29px]">
          <p className="px-3 pb-1 text-[11px] font-medium text-faint">Tarihi</p>
          {list.length === 0 && (
            <p className="px-3 py-2 text-[13px] text-faint">Babu darasi tukuna.</p>
          )}
          {list.map((l) => (
            <div
              key={l.id}
              onClick={() => onSelect(l.id)}
              className={`group flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-[14px] ${
                l.id === activeId ? 'bg-white/10 text-ink' : 'text-muted hover:bg-white/5'
              }`}
            >
              <span className="truncate">{titleFrom(l.input)}</span>
              <button
                onClick={(e) => {
                  e.stopPropagation()
                  onDelete(l.id)
                }}
                className="cursor-pointer ml-2 hidden shrink-0 text-faint hover:text-err group-hover:block"
                title="Share"
              >
                <TrashIcon size={15} />
              </button>
            </div>
          ))}
        </div>

        {/* footer: health + avatar */}
        <div className="p-4">
          <HealthBadge />
          <div className="mt-4 flex items-center">
            <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[#052560] text-[14px] font-semibold text-white">
              MJ
            </span>
          </div>
        </div>
      </aside>
    </>
  )
}
