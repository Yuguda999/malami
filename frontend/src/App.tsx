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
        <header className="flex items-center justify-between px-[25px] md:px-[29px] pt-[26px] md:pt-[22px] pb-0">
          <div className="flex items-center gap-3">
            {!sidebarOpen && (
              <>
                <button
                  onClick={() => setSidebarOpen(true)}
                  className="cursor-pointer flex items-center justify-center hover:opacity-80 transition-opacity"
                  aria-label="Menu"
                >
                  <img src="/Hamburger desktop.svg" alt="Menu" className="hidden md:block w-6" />
                  <img src="/Hamburger mobile.svg" alt="Menu" className="md:hidden w-6" />
                </button>
                {/* Small logo (icon only) — shown in header when sidebar is closed */}
                <img src="/Logo malami desktop.svg" alt="malami" className="hidden md:block h-6" />
                <img src="/Logo malami mobile.svg" alt="malami" className="md:hidden h-6" />
              </>
            )}
          </div>
          <button
            onClick={() => setShowJoinQR(true)}
            className="cursor-pointer flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-[14px] text-ink hover:text-muted transition-colors"
            title="Bude aji akan LAN — dalibai su shiga da wayarsu"
          >
            <img src="/scan svg desktop.svg" alt="Scan" className="hidden md:block w-5" />
            <img src="/scan svg mobile.svg" alt="Scan" className="md:hidden w-5" />
            <span className="hidden md:inline">Bude aji</span>
          </button>
        </header>

        {showJoinQR && <JoinQR onClose={() => setShowJoinQR(false)} />}

        {/* main */}
        {active ? (
          <div className="flex-1 overflow-y-auto">
            <div className="mx-auto max-w-3xl px-[25px] md:px-[29px] py-6 w-full">
              <LessonCard
                lesson={active}
                onGrade={(q, ref, ans) => handleGrade(active.topic, q, ref, ans)}
                masteryPct={masteryPercent(mastery, active.topic)}
                nextTopic={nextTopicFor(active.topic)}
                onPracticeMore={() => practiceMore(active.topic)}
                onNextTopic={() => goNextTopic(active.topic)}
              />
            </div>
          </div>
        ) : (
          /*
           * Home screen layout:
           * - `overflow-hidden` prevents any scrolling on home
           * - On mobile: content centered in remaining space, composer is position:fixed
           *   at bottom so it floats above the keyboard when it opens
           * - On desktop: all centered vertically inline
           */
          <div className="flex-1 overflow-hidden flex flex-col">
            {/* scrollable content zone */}
            <div className="flex-1 overflow-hidden flex flex-col justify-start md:justify-center items-center px-[25px] md:px-[29px]">
              <div className="home-content-inner w-full max-w-3xl flex flex-col items-center">
                <HomeScreen
                  onAction={setMode}
                  onPhoto={openPhotoPicker}
                  onExample={(text) => handleSend(text, null, 'ask')}
                />
                {/* Composer inline on desktop only */}
                <div className="hidden md:block w-full mt-[18px] pb-8">
                  <Composer disabled={loading} mode={mode} setMode={setMode} onSend={handleSend} />
                </div>
              </div>
            </div>

            {/* Composer fixed at bottom on mobile — floats above keyboard */}
            <div className="md:hidden fixed bottom-0 left-0 right-0 z-20 px-[25px] pb-[42px] bg-app">
              <Composer disabled={loading} mode={mode} setMode={setMode} onSend={handleSend} />
            </div>
          </div>
        )}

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

        {/* composer pinned to bottom when a lesson is active — same max-width as home */}
        {active && (
          <div className="shrink-0 w-full px-[25px] md:px-[29px] pb-5">
            <div className="mx-auto max-w-3xl">
              <Composer disabled={loading} mode={mode} setMode={setMode} onSend={handleSend} />
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
