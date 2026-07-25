import { motion } from 'framer-motion'
import { useState } from 'react'
import { api } from '../lib/api'
import type { Lesson } from '../lib/types'
import { INTENT_LABEL } from '../lib/types'
import { Typing } from './Typing'
import { BookIcon } from './icons'
import { SpeakButton } from './SpeakButton'

type GradeFn = (question: string, reference: string, studentAnswer: string) => Promise<{ correct: boolean; feedback_ha: string }>

// Inline renderer for **bold** + newlines, avoiding a markdown dep.
function render(content: string) {
  return content.split(/(\*\*[^*]+\*\*)/g).map((seg, i) =>
    seg.startsWith('**') && seg.endsWith('**') ? (
      <strong key={i}>{seg.slice(2, -2)}</strong>
    ) : (
      <span key={i}>{seg}</span>
    ),
  )
}

// Hausa sidecar beside the English — a column on desktop, a tinted strip on phones.
// Holds the automatic one-line gloss (when there is one) and always offers the student the
// choice to have this section explained properly in Hausa, streamed on demand.
function HausaPanel({ gloss, source }: { gloss?: string; source: string }) {
  const [more, setMore] = useState('')
  const [state, setState] = useState<'idle' | 'loading' | 'error'>('idle')

  const explain = async () => {
    if (state === 'loading' || more) return
    setState('loading')
    setMore('')
    try {
      await api.explainHausaStream(source, (d) => {
        setMore((prev) => prev + d)
        setState('idle')
      })
    } catch {
      setState('error')
    }
  }

  const spoken = [gloss, more].filter(Boolean).join(' ')
  return (
    <aside className="mt-2 rounded-xl border border-brand/25 bg-brand/[0.06] px-3 py-2 lg:mt-0">
      <p className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wide text-brand">
        Da Hausa
        {spoken && <SpeakButton text={spoken} lang="hausa" />}
      </p>
      {gloss && <p className="prose-ha text-[14px] text-muted">{gloss}</p>}
      {more && <p className="prose-ha mt-1.5 text-[14px] text-muted">{more}</p>}
      {state === 'loading' && !more && <Typing />}
      {state === 'error' && <p className="text-[12px] text-err">Ba a samu ba — sake gwadawa.</p>}
      {!more && state !== 'loading' && (
        <button
          onClick={explain}
          className="mt-1.5 text-[12px] font-medium text-brand hover:underline"
        >
          {gloss ? 'Kara bayani da Hausa' : 'Bayyana da Hausa'}
        </button>
      )}
    </aside>
  )
}

function Section({
  title,
  speak,
  speakLang,
  gloss,
  hausaSource,
  children,
}: {
  title: string
  speak?: string
  speakLang?: 'english' | 'hausa'
  gloss?: string
  /** English of this section — enables the on-demand "explain in Hausa" sidecar. */
  hausaSource?: string
  children: React.ReactNode
}) {
  const panel = !!hausaSource
  // Two columns only when there's a sidecar for the second one.
  const wide = panel ? 'lg:grid lg:grid-cols-[minmax(0,1fr)_15rem] lg:items-start lg:gap-4' : ''
  return (
    <div className={`mb-4 ${wide}`}>
      <div className="min-w-0">
        <p className="mb-1.5 flex items-center gap-1.5 text-[12px] font-semibold uppercase tracking-wide text-faint">
          {title}
          {speak && <SpeakButton text={speak} lang={speakLang} />}
        </p>
        {children}
      </div>
      {panel && <HausaPanel gloss={gloss} source={hausaSource} />}
    </div>
  )
}

function RevealAnswer({ q, a, onGrade }: { q: string; a: string; onGrade?: GradeFn }) {
  const [open, setOpen] = useState(false)
  const [answer, setAnswer] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [result, setResult] = useState<{ correct: boolean; feedback_ha: string } | null>(null)

  const submit = async () => {
    if (!onGrade || !answer.trim() || submitting) return
    setSubmitting(true)
    try {
      setResult(await onGrade(q, a, answer.trim()))
    } catch {
      setResult({ correct: false, feedback_ha: "Couldn't check that answer — something went wrong." })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="rounded-xl border border-line bg-elev px-3 py-2.5">
      <p className="prose-ha text-[15px]">{render(q)}</p>

      {onGrade && (
        <div className="mt-2 flex items-center gap-2">
          <input
            value={answer}
            onChange={(e) => setAnswer(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && submit()}
            placeholder="Type your answer…"
            className="flex-1 rounded-lg bg-elev2 px-2.5 py-1.5 text-[13px] text-ink outline-none placeholder:text-faint"
          />
          <button
            onClick={submit}
            disabled={!answer.trim() || submitting}
            className="shrink-0 rounded-lg bg-brand px-2.5 py-1.5 text-[12px] font-medium text-[#06231a] disabled:opacity-40"
          >
            {submitting ? '…' : 'Check answer'}
          </button>
        </div>
      )}

      {result && (
        <p className={`mt-1.5 text-[13px] ${result.correct ? 'text-brand' : 'text-err'}`}>
          {result.correct ? '✓ ' : '✗ '}
          {result.feedback_ha}
        </p>
      )}

      {a && (
        <button
          onClick={() => setOpen((v) => !v)}
          className="mt-1.5 text-[12px] font-medium text-faint hover:underline"
        >
          {open ? 'Hide answer' : 'Show answer'}
        </button>
      )}
      {open && <p className="prose-ha mt-1.5 text-[14px] text-muted">{render(a)}</p>}
    </div>
  )
}

interface Props {
  lesson: Lesson
  onGrade?: GradeFn
  masteryPct?: number | null
  nextTopic?: string | null
  onPracticeMore?: () => void
  onNextTopic?: () => void
  onFollowup?: (question: string) => void
}

function FollowupComposer({ onSend }: { onSend: (q: string) => void }) {
  const [text, setText] = useState('')
  const submit = () => {
    const q = text.trim()
    if (!q) return
    onSend(q)
    setText('')
  }
  return (
    <div className="mt-2 flex items-center gap-2">
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => e.key === 'Enter' && submit()}
        placeholder="Ask a follow-up about this lesson…"
        className="flex-1 rounded-full border border-line bg-elev px-3.5 py-2 text-[14px] text-ink outline-none placeholder:text-faint"
      />
      <button
        onClick={submit}
        disabled={!text.trim()}
        className="shrink-0 rounded-full bg-brand px-3.5 py-2 text-[13px] font-medium text-[#06231a] disabled:opacity-40"
      >
        Send
      </button>
    </div>
  )
}

export function LessonCard({ lesson, onGrade, masteryPct, nextTopic, onPracticeMore, onNextTopic, onFollowup }: Props) {
  const grade: GradeFn | undefined = onGrade && ((q, a, s) => onGrade(q, a, s))
  const showFooter = !lesson.pending && !lesson.error && lesson.intent !== 'translate'
  // Suppress a lone stray step (model artefact): a real solution has several steps or a final answer.
  const steps = lesson.card?.steps ?? []
  const showSteps = steps.length > 1 || (steps.length === 1 && !!lesson.card?.final_answer_ha)
  return (
    <motion.div
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="mx-auto w-full max-w-3xl"
    >
      <div className="mb-4 flex items-start gap-3">
        <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-elev2">
          <BookIcon size={16} className="text-muted" />
        </div>
        <div className="min-w-0 flex-1">
          {lesson.image && (
            <img src={lesson.image} alt="uploaded" className="mb-2 max-h-64 rounded-2xl object-contain" />
          )}
          <p className="whitespace-pre-wrap text-[15px] text-ink">{lesson.input}</p>
          {!lesson.pending && (
            <span className="mt-1 inline-block rounded-full bg-elev px-2.5 py-0.5 text-[11px] text-faint">
              {INTENT_LABEL[lesson.intent]}
            </span>
          )}
        </div>
      </div>

      {lesson.pending ? (
        <div className="pl-11">
          <Typing />
        </div>
      ) : lesson.error ? (
        <p className="pl-11 text-[14px] text-err">Error: {lesson.errorMsg}</p>
      ) : (
        <div className="rounded-2xl border border-line bg-elev/40 p-4">
          {/* translation is the one Hausa-dominant output — speak it in Hausa */}
          {lesson.intent === 'translate' && lesson.translation && (
            <Section
              title="Translation"
              speak={lesson.translation.translation}
              speakLang={lesson.translation.tgt === 'ha' ? 'hausa' : 'english'}
            >
              <p className="prose-ha text-[16px]">{render(lesson.translation.translation)}</p>
              <p className="mt-2 text-[12px] text-faint">
                {lesson.translation.src} → {lesson.translation.tgt} · {lesson.translation.model}
              </p>
            </Section>
          )}

          {lesson.intent === 'quiz' && lesson.quizItems && (
            <Section title="Practice questions">
              <div className="flex flex-col gap-2">
                {lesson.quizItems.map((q, i) => (
                  <RevealAnswer key={i} q={`${i + 1}. ${q.q_ha}`} a={q.answer_ha} onGrade={grade} />
                ))}
              </div>
            </Section>
          )}

          {lesson.card && (
            <>
              <Section
                title="Explanation"
                speak={lesson.card.simple_explanation_ha}
                gloss={lesson.card.explanation_gloss_ha}
                hausaSource={lesson.card.simple_explanation_ha}
              >
                <p className="prose-ha text-[16px]">{render(lesson.card.simple_explanation_ha)}</p>
              </Section>

              {showSteps && (
                <Section title="Step by step">
                  <ol className="list-decimal space-y-1 pl-5 text-[15px]">
                    {lesson.card.steps.map((s, i) => (
                      <li key={i} className="prose-ha">{render(s)}</li>
                    ))}
                  </ol>
                </Section>
              )}

              {lesson.card.final_answer_ha && (
                <Section title="Final answer">
                  <p className="text-[16px] font-semibold text-brand">{lesson.card.final_answer_ha}</p>
                </Section>
              )}

              {lesson.card.key_terms.length > 0 && (
                <Section title="Key terms">
                  <div className="flex flex-col gap-1.5">
                    {lesson.card.key_terms.map((t, i) => {
                      // Show the Hausa word only when distinct — the model echoes the English
                      // term when no Hausa one exists, and "Glucose (Glucose)" is just noise.
                      const ha = t.term_ha?.trim()
                      const distinct = ha && ha.toLowerCase() !== t.term_en.trim().toLowerCase()
                      const meaning = t.meaning_ha?.trim()
                      return (
                        <p key={i} className="text-[14px]">
                          <strong className="text-ink">{t.term_en}</strong>
                          {distinct && <span className="text-faint"> ({ha})</span>}
                          {meaning && <span className="text-muted"> — {meaning}</span>}
                        </p>
                      )
                    })}
                  </div>
                </Section>
              )}

              {lesson.card.example_ha && (
                <Section
                  title="Example"
                  gloss={lesson.card.example_gloss_ha}
                  hausaSource={lesson.card.example_ha}
                >
                  <p className="prose-ha text-[15px] text-muted">{render(lesson.card.example_ha)}</p>
                </Section>
              )}

              {lesson.card.common_mistakes_ha.length > 0 && (
                <Section title="Common mistakes">
                  <ul className="list-disc space-y-1 pl-5 text-[14px] text-muted">
                    {lesson.card.common_mistakes_ha.map((m, i) => (
                      <li key={i}>{m}</li>
                    ))}
                  </ul>
                </Section>
              )}

              {lesson.card.mini_quiz.length > 0 && (
                <Section title="Test yourself">
                  <div className="flex flex-col gap-2">
                    {lesson.card.mini_quiz.map((q, i) => (
                      <RevealAnswer key={i} q={q.q_ha} a={q.answer_ha} onGrade={grade} />
                    ))}
                  </div>
                </Section>
              )}

              {lesson.card.summary_ha && (
                <Section
                  title="In short"
                  gloss={lesson.card.summary_gloss_ha}
                  hausaSource={lesson.card.summary_ha}
                >
                  <p className="text-[13px] italic text-faint">{lesson.card.summary_ha}</p>
                </Section>
              )}
            </>
          )}

          {showFooter && (masteryPct != null || nextTopic || onPracticeMore) && (
            <div className="mt-4 border-t border-line pt-3">
              {masteryPct != null && (
                <>
                  <p className="mb-1 text-[12px] text-faint">
                    You're about <strong className="text-ink">{masteryPct}%</strong> through "{lesson.topic}"
                  </p>
                  <div className="mb-3 h-1.5 w-full overflow-hidden rounded-full bg-elev">
                    <div className="h-full rounded-full bg-brand" style={{ width: `${masteryPct}%` }} />
                  </div>
                </>
              )}
              <div className="flex flex-wrap gap-2">
                {onPracticeMore && (
                  <button
                    onClick={onPracticeMore}
                    className="rounded-full border border-line px-3 py-1.5 text-[12px] text-ink hover:bg-white/5"
                  >
                    Practice more questions
                  </button>
                )}
                {nextTopic && onNextTopic && (
                  <button
                    onClick={onNextTopic}
                    className="rounded-full bg-brand px-3 py-1.5 text-[12px] font-medium text-[#06231a]"
                  >
                    Learn next: {nextTopic}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* follow-up thread */}
      {!lesson.pending && !lesson.error && onFollowup && (
        <div className="mt-4">
          {(lesson.followups ?? []).map((t) => (
            <div key={t.id} className="mb-3">
              <p className="mb-1 flex items-start gap-2 text-[14px] text-ink">
                <span className="mt-0.5 shrink-0 text-faint">›</span>
                <span className="font-medium">{t.question}</span>
              </p>
              <div className="pl-4">
                {t.pending && !t.answer ? (
                  <Typing />
                ) : (
                  <span className={`prose-ha text-[15px] ${t.error ? 'text-err' : 'text-muted'}`}>
                    {render(t.answer)}
                    {t.answer && !t.error && <span className="ml-1 align-middle"><SpeakButton text={t.answer} /></span>}
                  </span>
                )}
              </div>
            </div>
          ))}
          <FollowupComposer onSend={onFollowup} />
        </div>
      )}
    </motion.div>
  )
}
