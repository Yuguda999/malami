import { useEffect, useMemo, useRef, useState } from 'react'
import { api, type StreamSection } from './lib/api'
import { Sidebar } from './components/Sidebar'
import { Composer } from './components/Composer'
import { HomeScreen } from './components/HomeScreen'
import { LessonCard } from './components/LessonCard'
import { JoinQR } from './components/JoinQR'
import { LogoMark, MenuIcon, QrIcon } from './components/icons'
import type { Lesson, LessonCardData, Mode, TopicMastery } from './lib/types'
import {
  loadLessons, saveLessons, titleFrom, uid,
  loadMastery, saveMastery, recordAttempt, masteryPercent,
} from './lib/store'

const EMPTY_CARD: LessonCardData = {
  simple_explanation_ha: '',
  explanation_gloss_ha: '',
  key_terms: [],
  example_ha: '',
  example_gloss_ha: '',
  steps: [],
  final_answer_ha: '',
  common_mistakes_ha: [],
  mini_quiz: [],
  summary_ha: '',
  summary_gloss_ha: '',
  next_topic_ha: '',
}

// Join stream sections the model split across lines, without a leading space.
const append = (prev: string | undefined, next: string) => (prev ? `${prev} ${next}` : next)

// Fold one streamed NDJSON section into the growing lesson, immutably.
function applySection(l: Lesson, s: StreamSection): Lesson {
  const card = l.card ?? EMPTY_CARD
  switch (s.section) {
    case 'intent':
      // Keep the spinner up until the first content section lands, or it flashes an empty card.
      return {
        ...l,
        intent: s.intent,
        topic: s.topic || l.topic,
        card: s.intent === 'solve' || s.intent === 'explain' ? card : l.card,
      }
    case 'explanation':
      return {
        ...l,
        pending: false,
        card: { ...card, simple_explanation_ha: append(card.simple_explanation_ha, s.text) },
      }
    case 'example':
      return { ...l, card: { ...card, example_ha: append(card.example_ha, s.text) } }
    case 'gloss': {
      const key = (
        { explanation: 'explanation_gloss_ha', example: 'example_gloss_ha', summary: 'summary_gloss_ha' } as const
      )[s.for]
      return { ...l, card: { ...card, [key]: s.text } }
    }
    case 'step':
      return { ...l, card: { ...card, steps: [...card.steps, s.text] } }
    case 'answer':
      return { ...l, card: { ...card, final_answer_ha: s.text } }
    case 'term':
      return { ...l, card: { ...card, key_terms: [...card.key_terms, { term_en: s.en, term_ha: s.ha, meaning_ha: s.meaning }] } }
    case 'mistake':
      return { ...l, card: { ...card, common_mistakes_ha: [...card.common_mistakes_ha, s.text] } }
    case 'quiz':
      return l.intent === 'quiz'
        ? { ...l, pending: false, quizItems: [...(l.quizItems ?? []), { q_ha: s.q, answer_ha: s.a }] }
        : { ...l, card: { ...card, mini_quiz: [...card.mini_quiz, { q_ha: s.q, answer_ha: s.a }] } }
    case 'summary':
      return { ...l, card: { ...card, summary_ha: s.text } }
    case 'next_topic':
      return { ...l, card: { ...card, next_topic_ha: s.text } }
    case 'translate':
      return { ...l, pending: false, translation: { translation: s.text, src: s.src, tgt: s.tgt, model: s.model } }
    case 'error':
      return { ...l, pending: false, error: true, errorMsg: s.message }
    case 'done':
      return { ...l, pending: false }
    default:
      return l
  }
}

// Compact context sent with a follow-up so the model remembers the lesson + prior turns.
function buildContext(l: Lesson): string {
  const parts: string[] = [`Topic: ${l.topic}`]
  if (l.card?.simple_explanation_ha) parts.push(`Explanation: ${l.card.simple_explanation_ha}`)
  if (l.card?.final_answer_ha) parts.push(`Final answer: ${l.card.final_answer_ha}`)
  if (l.translation) parts.push(`Translation: ${l.translation.translation}`)
  for (const t of l.followups ?? []) {
    parts.push(`Question: ${t.question}`)
    if (t.answer) parts.push(`Answer: ${t.answer}`)
  }
  return parts.join('\n')
}

export default function App() {
  const [lessons, setLessons] = useState<Lesson[]>(loadLessons)
  const [mastery, setMastery] = useState<TopicMastery[]>(loadMastery)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('ask')
  const [loading, setLoading] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(
    () => typeof window !== 'undefined' && window.innerWidth >= 768,
  )
  const [showJoinQR, setShowJoinQR] = useState(false)
  const [classroomMode, setClassroomMode] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => saveLessons(lessons), [lessons])
  useEffect(() => saveMastery(mastery), [mastery])
  // "Open class" QR only works in classroom LAN mode; in dev it points at an unreachable localhost.
  useEffect(() => {
    api.health().then((h) => setClassroomMode(!!h.classroom_mode)).catch(() => setClassroomMode(false))
  }, [])

  const active = useMemo(() => lessons.find((l) => l.id === activeId) ?? null, [lessons, activeId])

  const patchLesson = (id: string, fn: (l: Lesson) => Lesson) =>
    setLessons((prev) => prev.map((l) => (l.id === id ? fn(l) : l)))

  async function handleSend(text: string, image: File | null, sendMode: Mode) {
    if (loading) return
    // Free-form 'ask' while a lesson is open continues it as a follow-up; quiz/translate/photo
    // still spawn a fresh lesson.
    if (activeId && sendMode === 'ask' && !image && text.trim()) {
      setLoading(true)
      try {
        await handleFollowup(activeId, text)
      } finally {
        setLoading(false)
      }
      return
    }
    const id = uid()
    const pending: Lesson = {
      id,
      input: text || (image ? 'Explain this photo' : ''),
      image: image ? URL.createObjectURL(image) : undefined,
      topic: titleFrom(text),
      intent: image ? 'photo' : sendMode === 'ask' ? 'explain' : sendMode,
      pending: true,
      createdAt: Date.now(),
    }
    setLessons((prev) => [pending, ...prev])
    setActiveId(id)
    setLoading(true)

    try {
      if (image) {
        const r = await api.vision(image, text)
        patchLesson(id, (l) => ({
          ...l,
          intent: 'photo',
          pending: false,
          card: { ...EMPTY_CARD, simple_explanation_ha: r.answer_ha },
        }))
      } else if (sendMode === 'quiz') {
        const r = await api.quiz(text, 3)
        patchLesson(id, (l) => ({ ...l, intent: 'quiz', pending: false, quizItems: r.questions }))
      } else if (sendMode === 'translate') {
        const r = await api.translate(text, 'auto')
        patchLesson(id, (l) => ({ ...l, intent: 'translate', pending: false, translation: r }))
      } else {
        // Free-form 'ask': backend routes intent, then streams the card section-by-section.
        await api.companionStream(text, (s) => patchLesson(id, (l) => applySection(l, s)))
        patchLesson(id, (l) => (l.pending ? { ...l, pending: false } : l))
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      patchLesson(id, (l) => ({ ...l, pending: false, error: true, errorMsg: msg }))
    } finally {
      setLoading(false)
      if (sendMode !== 'ask') setMode('ask') // quiz/translate are one-shot picks
    }
  }

  // Only auto-collapse the sidebar on small screens; keep it open on desktop.
  const closeOnMobile = () => {
    if (typeof window !== 'undefined' && window.innerWidth < 768) setSidebarOpen(false)
  }
  const goHome = () => {
    setActiveId(null)
    setMode('ask')
    closeOnMobile()
  }
  const selectLesson = (id: string) => {
    setActiveId(id)
    closeOnMobile()
  }
  const deleteLesson = (id: string) =>
    setLessons((prev) => {
      const next = prev.filter((l) => l.id !== id)
      if (id === activeId) setActiveId(null)
      return next
    })

  const openPhotoPicker = () => photoInputRef.current?.click()

  async function handleGrade(topic: string, question: string, reference: string, studentAnswer: string) {
    const r = await api.grade(question, reference, studentAnswer)
    setMastery((prev) => recordAttempt(prev, topic, r.correct))
    return r
  }

  async function handleFollowup(lessonId: string, question: string) {
    const q = question.trim()
    const lesson = lessons.find((l) => l.id === lessonId)
    if (!q || !lesson) return
    const turnId = uid()
    const context = buildContext(lesson) // built from state BEFORE this turn => prior turns included
    patchLesson(lessonId, (l) => ({
      ...l,
      followups: [...(l.followups ?? []), { id: turnId, question: q, answer: '', pending: true }],
    }))

    const patchTurn = (fn: (t: { id: string; question: string; answer: string; pending?: boolean; error?: boolean }) => typeof t) =>
      patchLesson(lessonId, (l) => ({
        ...l,
        followups: (l.followups ?? []).map((t) => (t.id === turnId ? fn(t) : t)),
      }))

    try {
      await api.followupStream(context, q, (delta) =>
        patchTurn((t) => ({ ...t, answer: t.answer + delta, pending: false })),
      )
      patchTurn((t) => ({ ...t, pending: false }))
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      patchTurn((t) => ({ ...t, pending: false, error: true, answer: t.answer || `Error: ${msg}` }))
    }
  }

  const practiceMore = (topic: string) => handleSend(topic, null, 'quiz')
  const goNextTopic = (next: string) => {
    if (next.trim()) handleSend(next, null, 'ask')
  }

  return (
    <div className="flex h-full">
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        lessons={lessons}
        activeId={activeId}
        onSelect={selectLesson}
        onNew={goHome}
        onDelete={deleteLesson}
      />

      <div
        className={`flex min-w-0 flex-1 flex-col transition-[margin] duration-200 ${
          sidebarOpen ? 'md:ml-[260px]' : 'ml-0'
        }`}
      >
        {/* top bar */}
        <header className="flex items-center gap-3 px-4 py-3">
          <button
            onClick={() => setSidebarOpen((v) => !v)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-white/10 hover:text-ink"
            aria-label="Toggle sidebar"
          >
            <MenuIcon size={20} />
          </button>
          <LogoMark size={24} />
          <span className="font-semibold">malami</span>
          {classroomMode && (
            <button
              onClick={() => setShowJoinQR(true)}
              className="ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] text-muted hover:bg-white/10 hover:text-ink"
              title="Open the class over LAN — students join with their own phones"
            >
              <QrIcon size={16} /> Open class
            </button>
          )}
        </header>

        {showJoinQR && <JoinQR onClose={() => setShowJoinQR(false)} />}

        {/* main */}
        <div className="flex-1 overflow-y-auto">
          {active ? (
            <div className="mx-auto max-w-3xl px-4 py-6">
              <LessonCard
                lesson={active}
                onGrade={(q, ref, ans) => handleGrade(active.topic, q, ref, ans)}
                masteryPct={masteryPercent(mastery, active.topic)}
                nextTopic={active.card?.next_topic_ha ?? null}
                onPracticeMore={() => practiceMore(active.topic)}
                onNextTopic={() => goNextTopic(active.card?.next_topic_ha ?? '')}
                onFollowup={(q) => handleFollowup(active.id, q)}
              />
            </div>
          ) : (
            <HomeScreen
              onAction={setMode}
              onPhoto={openPhotoPicker}
              onExample={(text) => handleSend(text, null, 'ask')}
            />
          )}
        </div>

        <input
          ref={photoInputRef}
          type="file"
          accept="image/*"
          hidden
          onChange={(e) => {
            const f = e.target.files?.[0] ?? null
            e.target.value = ''
            if (f) handleSend('', f, 'ask')
          }}
        />

        {/* composer */}
        <Composer disabled={loading} mode={mode} setMode={setMode} onSend={handleSend} />
      </div>
    </div>
  )
}
