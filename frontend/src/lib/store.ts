import type { Lesson, TopicMastery } from './types'

const KEY = 'malami.lessons.v1'
const MASTERY_KEY = 'malami.mastery.v1'

export const uid = () =>
  typeof crypto !== 'undefined' && crypto.randomUUID
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2)

export function loadLessons(): Lesson[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const data = JSON.parse(raw) as Lesson[]
    // Drop transient flags/blob URLs that don't survive a reload.
    return data
      .filter((l) => !l.pending)
      .map((l) => ({
        ...l,
        image: undefined,
        pending: false,
        followups: (l.followups ?? [])
          .filter((t) => !t.pending)
          .map((t) => ({ ...t, pending: false })),
      }))
  } catch {
    return []
  }
}

export function saveLessons(lessons: Lesson[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(lessons))
  } catch {
    /* ignore quota / private mode */
  }
}

export function titleFrom(text: string): string {
  const t = text.trim().replace(/\s+/g, ' ')
  return t.length > 40 ? t.slice(0, 40) + '…' : t || 'Hoto'
}

// ---- mastery (per-topic quiz tally, client-side only) -------------------------

function normTopic(topic: string): string {
  return topic.trim().toLowerCase()
}

export function loadMastery(): TopicMastery[] {
  try {
    const raw = localStorage.getItem(MASTERY_KEY)
    return raw ? (JSON.parse(raw) as TopicMastery[]) : []
  } catch {
    return []
  }
}

export function saveMastery(mastery: TopicMastery[]) {
  try {
    localStorage.setItem(MASTERY_KEY, JSON.stringify(mastery))
  } catch {
    /* ignore quota / private mode */
  }
}

// Immutable update: returns a NEW array with `topic`'s tally incremented.
export function recordAttempt(mastery: TopicMastery[], topic: string, correct: boolean): TopicMastery[] {
  const key = normTopic(topic)
  if (!key) return mastery
  const idx = mastery.findIndex((m) => normTopic(m.topic) === key)
  if (idx === -1) {
    return [...mastery, { topic, correct: correct ? 1 : 0, total: 1 }]
  }
  const next = [...mastery]
  const m = next[idx]
  next[idx] = { ...m, correct: m.correct + (correct ? 1 : 0), total: m.total + 1 }
  return next
}

// 0-100, or null if the topic has no recorded attempts yet.
export function masteryPercent(mastery: TopicMastery[], topic: string): number | null {
  const key = normTopic(topic)
  const m = mastery.find((x) => normTopic(x.topic) === key)
  if (!m || m.total === 0) return null
  return Math.round((m.correct / m.total) * 100)
}
