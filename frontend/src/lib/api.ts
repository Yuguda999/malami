// Relative base => same-origin, so any phone on the classroom LAN reaches the API.
const BASE = import.meta.env.VITE_API_BASE ?? ''

export type AskMode = 'explain' | 'stepbystep'
export type Direction = 'auto' | 'en2ha' | 'ha2en'

export interface QuizItem {
  q_ha: string
  answer_ha: string
}
export interface TranslateResult {
  translation: string
  src: string
  tgt: string
  model: string
}
export interface Health {
  ollama_up: boolean
  models_ready: string[]
  models_required: string[]
  all_ready: boolean
  offline: boolean
  classroom_mode?: boolean
  tts_available?: boolean
  error?: string
}

export interface LessonCardResp {
  simple_explanation_ha: string
  explanation_gloss_ha: string
  key_terms: { term_en: string; term_ha: string; meaning_ha: string }[]
  example_ha: string
  example_gloss_ha: string
  steps: string[]
  final_answer_ha: string
  common_mistakes_ha: string[]
  mini_quiz: QuizItem[]
  summary_ha: string
  summary_gloss_ha: string
  next_topic_ha: string
}

export interface CompanionResp {
  intent: 'solve' | 'explain' | 'quiz' | 'translate'
  topic: string
  lesson?: LessonCardResp
  quiz?: QuizItem[]
  translate?: TranslateResult
}

export interface GradeResp {
  correct: boolean
  feedback_ha: string
}

export interface JoinInfo {
  lan_url: string
  qr_png_base64: string
}

// One NDJSON line from /api/companion/stream, discriminated by `section`.
export type StreamSection =
  | { section: 'intent'; intent: 'solve' | 'explain' | 'quiz' | 'translate'; topic: string }
  | { section: 'explanation'; text: string }
  | { section: 'example'; text: string }
  // Vetted Hausa gloss for an earlier section; absent when none could be produced (stays English-only).
  | { section: 'gloss'; for: 'explanation' | 'example' | 'summary'; text: string }
  | { section: 'step'; text: string }
  | { section: 'answer'; text: string }
  | { section: 'term'; en: string; ha: string; meaning: string }
  | { section: 'mistake'; text: string }
  | { section: 'quiz'; q: string; a: string }
  | { section: 'summary'; text: string }
  | { section: 'next_topic'; text: string }
  | { section: 'translate'; text: string; src: string; tgt: string; model: string }
  | { section: 'done' }
  | { section: 'error'; message: string }

async function postJSON<T>(path: string, body: unknown): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText)
  return r.json() as Promise<T>
}

export const api = {
  ask: (text: string, mode: AskMode) =>
    postJSON<{ answer_ha: string }>('/api/ask', { text, mode }),

  translate: (text: string, direction: Direction) =>
    postJSON<TranslateResult>('/api/translate', { text, direction }),

  quiz: (topic: string, n: number) =>
    postJSON<{ questions: QuizItem[] }>('/api/quiz', { topic, n }),

  companion: (text: string) => postJSON<CompanionResp>('/api/companion', { text }),

  // Reads NDJSON and fires `onSection` per line so the UI renders progressively.
  companionStream: async (
    text: string,
    onSection: (s: StreamSection) => void,
    signal?: AbortSignal,
  ): Promise<void> => {
    const r = await fetch(`${BASE}/api/companion/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    })
    if (!r.ok || !r.body) throw new Error(r.statusText || 'stream failed')
    const reader = r.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      let nl: number
      while ((nl = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, nl).trim()
        buffer = buffer.slice(nl + 1)
        if (line) {
          try {
            onSection(JSON.parse(line) as StreamSection)
          } catch {
            // skip a malformed line rather than abort the stream
          }
        }
      }
    }
    const last = buffer.trim()
    if (last) {
      try {
        onSection(JSON.parse(last) as StreamSection)
      } catch {
        // ignore trailing partial
      }
    }
  },

  // Student-initiated: re-explain one lesson section in Hausa, streamed. Opt-in, so the
  // English card is never held up waiting for it.
  explainHausaStream: async (
    text: string,
    onDelta: (chunk: string) => void,
    signal?: AbortSignal,
  ): Promise<void> => {
    const r = await fetch(`${BASE}/api/explain/hausa/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
      signal,
    })
    if (!r.ok || !r.body) throw new Error(r.statusText || 'stream failed')
    const reader = r.body.getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      onDelta(decoder.decode(value, { stream: true }))
    }
  },

  grade: (question: string, reference: string, student_answer: string) =>
    postJSON<GradeResp>('/api/grade', { question, reference, student_answer }),

  // Streamed plain-text follow-up; `context` carries the prior lesson + turns to keep the thread.
  followupStream: async (
    context: string,
    question: string,
    onDelta: (chunk: string) => void,
    signal?: AbortSignal,
  ): Promise<void> => {
    const r = await fetch(`${BASE}/api/followup/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ context, question }),
      signal,
    })
    if (!r.ok || !r.body) throw new Error(r.statusText || 'stream failed')
    const reader = r.body.getReader()
    const decoder = new TextDecoder()
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      onDelta(decoder.decode(value, { stream: true }))
    }
  },

  joinInfo: async (): Promise<JoinInfo> => {
    const r = await fetch(`${BASE}/api/join_info`)
    return r.json() as Promise<JoinInfo>
  },

  // Optional backend YarnGPT TTS (WAV blob); throws so callers can fall back to speechSynthesis.
  // Defaults to English; pass lang:'hausa' only for Hausa-dominant text like a translation.
  tts: async (text: string, lang?: 'english' | 'hausa'): Promise<Blob> => {
    const r = await fetch(`${BASE}/api/tts`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(lang ? { text, lang } : { text }),
    })
    if (!r.ok) throw new Error(`tts ${r.status}`)
    return r.blob()
  },

  vision: async (image: File, prompt: string) => {
    const fd = new FormData()
    fd.append('image', image)
    fd.append('prompt', prompt)
    const r = await fetch(`${BASE}/api/vision`, { method: 'POST', body: fd })
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).detail || r.statusText)
    return r.json() as Promise<{ answer_ha: string }>
  },

  health: async (): Promise<Health> => {
    const r = await fetch(`${BASE}/api/health`)
    return r.json() as Promise<Health>
  },
}
