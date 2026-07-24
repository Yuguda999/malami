import type { QuizItem, TranslateResult } from './api'

// Explicit action the student picked from the HomeScreen, or 'ask' for free-form text
// (which the backend router auto-classifies into solve/explain/quiz/translate).
// Photo and voice are separate entry points (file picker / mic), not composer modes.
export type Mode = 'ask' | 'quiz' | 'translate'

export type Intent = 'solve' | 'explain' | 'quiz' | 'translate' | 'photo'

export interface KeyTerm {
  term_en: string
  term_ha: string
  meaning_ha: string
}

export interface LessonCardData {
  simple_explanation_ha: string
  key_terms: KeyTerm[]
  example_ha: string
  steps: string[]
  final_answer_ha: string
  common_mistakes_ha: string[]
  mini_quiz: QuizItem[]
  summary_ha: string
  next_topic_ha: string // Gemma's suggested next topic (no hardcoded curriculum)
}

// A follow-up turn appended to a lesson — the multi-turn continuation. Plain streamed
// text, kept as a small threaded trail under the structured card.
export interface FollowupTurn {
  id: string
  question: string
  answer: string
  pending?: boolean
  error?: boolean
}

// One structured interaction — NOT a chat message. Only one of card/quizItems/translation
// is populated, keyed by `intent`. `followups` holds any continuation turns.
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

// Per-topic practice tally, kept client-side only (localStorage). Powers the mastery
// bar + "learn next" nudge shown after a lesson/quiz.
export interface TopicMastery {
  topic: string
  correct: number
  total: number
}

export const MODE_LABEL: Record<Mode, string> = {
  ask: 'Tambaya',
  quiz: 'Gwaji',
  translate: 'Fassara',
}

export const INTENT_LABEL: Record<Intent, string> = {
  solve: 'Warware matsala',
  explain: 'Bayani',
  quiz: 'Gwaji',
  translate: 'Fassara',
  photo: 'Hoto',
}
