import type { QuizItem, TranslateResult } from './api'

// 'ask' is free-form text (backend auto-classifies); quiz/translate are explicit picks.
export type Mode = 'ask' | 'quiz' | 'translate'

export type Intent = 'solve' | 'explain' | 'quiz' | 'translate' | 'photo'

export interface KeyTerm {
  term_en: string
  term_ha: string
  meaning_ha: string
}

// `_ha` fields hold English but keep their names — wire contract with backend + localStorage,
// now English-primary. Real Hausa lives in `*_gloss_ha` (optional: older persisted lessons predate them).
export interface LessonCardData {
  simple_explanation_ha: string
  explanation_gloss_ha?: string
  key_terms: KeyTerm[]
  example_ha: string
  example_gloss_ha?: string
  steps: string[]
  final_answer_ha: string
  common_mistakes_ha: string[]
  mini_quiz: QuizItem[]
  summary_ha: string
  summary_gloss_ha?: string
  next_topic_ha: string
}

// A follow-up turn appended to a lesson — plain streamed text under the structured card.
export interface FollowupTurn {
  id: string
  question: string
  answer: string
  pending?: boolean
  error?: boolean
}

// One structured interaction; only one of card/quizItems/translation is set, keyed by `intent`.
export interface Lesson {
  id: string
  input: string
  image?: string
  topic: string
  intent: Intent
  card?: LessonCardData
  quizItems?: QuizItem[]
  translation?: TranslateResult
  followups?: FollowupTurn[]
  pending?: boolean
  error?: boolean
  errorMsg?: string
  createdAt: number
}

// Per-topic practice tally, client-side only (localStorage).
export interface TopicMastery {
  topic: string
  correct: number
  total: number
}

export const MODE_LABEL: Record<Mode, string> = {
  ask: 'Question',
  quiz: 'Quiz',
  translate: 'Translate',
}

export const INTENT_LABEL: Record<Intent, string> = {
  solve: 'Solve',
  explain: 'Explanation',
  quiz: 'Quiz',
  translate: 'Translation',
  photo: 'Photo',
}
