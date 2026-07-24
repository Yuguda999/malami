import { useEffect, useMemo, useRef, useState } from 'react'
import { api } from './lib/api'
import { Sidebar } from './components/Sidebar'
import { Composer } from './components/Composer'
import { HomeScreen } from './components/HomeScreen'
import { LessonCard } from './components/LessonCard'
import { JoinQR } from './components/JoinQR'
import { MenuIcon, QrIcon } from './components/icons'
import type { Lesson, Mode, TopicMastery } from './lib/types'
import {
  loadLessons, saveLessons, titleFrom, uid,
  loadMastery, saveMastery, recordAttempt, masteryPercent,
} from './lib/store'
import { nextTopicFor } from './lib/curriculum'

export default function App() {
  const [lessons, setLessons] = useState<Lesson[]>(loadLessons)
  const [mastery, setMastery] = useState<TopicMastery[]>(loadMastery)
  const [activeId, setActiveId] = useState<string | null>(null)
  const [mode, setMode] = useState<Mode>('ask')
  const [loading, setLoading] = useState(false)
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [showJoinQR, setShowJoinQR] = useState(false)
  const photoInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => saveLessons(lessons), [lessons])
  useEffect(() => saveMastery(mastery), [mastery])

  const active = useMemo(() => lessons.find((l) => l.id === activeId) ?? null, [lessons, activeId])

  const patchLesson = (id: string, fn: (l: Lesson) => Lesson) =>
    setLessons((prev) => prev.map((l) => (l.id === id ? fn(l) : l)))

  async function handleSend(text: string, image: File | null, sendMode: Mode) {
    if (loading) return
    const id = uid()
    const pending: Lesson = {
      id,
      input: text || (image ? 'Bayyana wannan hoto' : ''),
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
          card: {
            simple_explanation_ha: r.answer_ha,
            key_terms: [],
            example_ha: '',
            steps: [],
            final_answer_ha: '',
            common_mistakes_ha: [],
            mini_quiz: [],
            summary_ha: '',
          },
        }))
      } else if (sendMode === 'quiz') {
        const r = await api.quiz(text, 3)
        patchLesson(id, (l) => ({ ...l, intent: 'quiz', pending: false, quizItems: r.questions }))
      } else if (sendMode === 'translate') {
        const r = await api.translate(text, 'auto')
        patchLesson(id, (l) => ({ ...l, intent: 'translate', pending: false, translation: r }))
      } else {
        // Free-form 'ask': Gemma itself routes to solve/explain/quiz/translate.
        const r = await api.companion(text)
        patchLesson(id, (l) => ({
          ...l,
          intent: r.intent,
          topic: r.topic || l.topic,
          pending: false,
          card: r.lesson,
          quizItems: r.quiz,
          translation: r.translate,
        }))
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      patchLesson(id, (l) => ({ ...l, pending: false, error: true, errorMsg: msg }))
    } finally {
      setLoading(false)
      if (sendMode !== 'ask') setMode('ask') // quiz/translate are one-shot picks
    }
  }

  const goHome = () => {
    setActiveId(null)
    setMode('ask')
    setSidebarOpen(false)
  }
  const selectLesson = (id: string) => {
    setActiveId(id)
    setSidebarOpen(false)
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

  const practiceMore = (topic: string) => handleSend(topic, null, 'quiz')
  const goNextTopic = (topic: string) => {
    const next = nextTopicFor(topic)
    if (next) handleSend(next, null, 'ask')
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

      <div className="flex min-w-0 flex-1 flex-col">
        {/* top bar */}
        <header className="flex items-center gap-3 px-4 py-3">
          <button
            onClick={() => setSidebarOpen(true)}
            className="flex h-9 w-9 items-center justify-center rounded-lg text-muted hover:bg-white/10 md:hidden"
            aria-label="Menu"
          >
            <MenuIcon size={20} />
          </button>
          <span className="font-semibold">malami</span>
          <span className="text-[13px] text-faint">· Malamin Hausa</span>
          <button
            onClick={() => setShowJoinQR(true)}
            className="ml-auto flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[12px] text-muted hover:bg-white/10 hover:text-ink"
            title="Bude aji akan LAN — dalibai su shiga da wayarsu"
          >
            <QrIcon size={16} /> Bude aji
          </button>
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
                nextTopic={nextTopicFor(active.topic)}
                onPracticeMore={() => practiceMore(active.topic)}
                onNextTopic={() => goNextTopic(active.topic)}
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
