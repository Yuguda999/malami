// Backend API client. Base URL is env-overridable; defaults to the local backend.
// Fully offline: this only ever talks to the local backend (which talks to local Ollama).

const BASE = import.meta.env.VITE_API_BASE ?? 'http://localhost:8000'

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
  error?: string
}

// Mirrors backend/app/services.py's normalized LessonCard shape.
export interface LessonCardResp {
  simple_explanation_ha: string
  key_terms: { term_en: string; term_ha: string; meaning_ha: string }[]
  example_ha: string
  steps: string[]
  final_answer_ha: string
  common_mistakes_ha: string[]
  mini_quiz: QuizItem[]
  summary_ha: string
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

  grade: (question: string, reference: string, student_answer: string) =>
    postJSON<GradeResp>('/api/grade', { question, reference, student_answer }),

  joinInfo: async (): Promise<JoinInfo> => {
    const r = await fetch(`${BASE}/api/join_info`)
    return r.json() as Promise<JoinInfo>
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
