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
      {/* mobile backdrop */}
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-30 bg-black/50 md:hidden"
          />
        )}
      </AnimatePresence>

      <aside
        className={`fixed z-40 flex h-full w-[260px] flex-col bg-side transition-transform duration-200 md:static md:translate-x-0 ${
          open ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        {/* top: brand + new chat */}
        <div className="flex items-center justify-between p-3">
          <span className="flex items-center gap-2 px-1 font-bold">
            <BookIcon size={18} className="text-brand" /> malami
          </span>
          <button
            onClick={onNew}
            title="Koma gida"
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-white/10 hover:text-ink"
          >
            <PencilIcon size={18} />
          </button>
        </div>

        {/* new session + search buttons */}
        <div className="px-2">
          <button
            onClick={onNew}
            className="mb-1 flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[14px] text-ink hover:bg-white/10"
          >
            <PencilIcon size={17} className="text-muted" /> Koma gida
          </button>
          <button
            onClick={() => setSearching((v) => !v)}
            className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-[14px] text-ink hover:bg-white/10"
          >
            <SearchIcon size={17} className="text-muted" /> Nemi darasi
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
        <div className="mt-3 flex-1 overflow-y-auto px-2">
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
                className="ml-2 hidden shrink-0 text-faint hover:text-err group-hover:block"
                title="Share"
              >
                <TrashIcon size={15} />
              </button>
            </div>
          ))}
        </div>

        {/* footer: health + avatar */}
        <div className="border-t border-line p-3">
          <HealthBadge />
          <div className="mt-3 flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-brand text-[11px] font-bold text-[#06231a]">
              MY
            </span>
            <span className="text-[13px] text-muted">Dalibi</span>
          </div>
        </div>
      </aside>
    </>
  )
}
