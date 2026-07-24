import { useEffect, useState } from 'react'
import { motion } from 'framer-motion'
import { api, type Health } from '../lib/api'

// Compact status row for the sidebar footer.
export function HealthBadge() {
  const [h, setH] = useState<Health | null>(null)
  const [down, setDown] = useState(false)

  useEffect(() => {
    let alive = true
    const poll = async () => {
      try {
        const res = await api.health()
        if (alive) {
          setH(res)
          setDown(false)
        }
      } catch {
        if (alive) setDown(true)
      }
    }
    poll()
    const t = setInterval(poll, 15000)
    return () => {
      alive = false
      clearInterval(t)
    }
  }, [])

  let color = 'text-muted'
  let dot = 'bg-muted'
  let label = 'ana dubawa…'
  if (down || (h && !h.ollama_up)) {
    color = 'text-err'
    dot = 'bg-err'
    label = down ? 'babu server' : 'Ollama ba ya aiki'
  } else if (h?.all_ready) {
    color = 'text-brand'
    dot = 'bg-brand'
    label = 'OFFLINE ✓ · models ready'
  } else if (h) {
    color = 'text-muted'
    label = `models ${h.models_ready.length}/${h.models_required.length}`
  }

  return (
    <div className={`flex items-center gap-2 px-1 text-[12px] ${color}`}>
      <motion.span
        className={`h-2 w-2 rounded-full ${dot}`}
        animate={{ opacity: h?.all_ready ? [1, 0.4, 1] : 1 }}
        transition={{ duration: 2, repeat: Infinity }}
      />
      {label}
    </div>
  )
}
