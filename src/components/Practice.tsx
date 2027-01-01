import { useEffect, useState } from 'react'
import { api, type PracticeQuestion, type PracticeSubmitResult } from '../lib/api'
import { useAuth } from '../lib/auth-context'

type Subject = 'Physics' | 'Chemistry' | 'Mathematics' | 'Biology'

const SUBJECTS: Subject[] = ['Physics', 'Chemistry', 'Mathematics', 'Biology']
const COUNTS = [5, 10] as const

type SubmitResult = PracticeSubmitResult

export function Practice() {
  const { session } = useAuth()
  const token = session?.access_token
  const [attemptId, setAttemptId] = useState<string | null>(null)
  const [subject, setSubject] = useState<Subject>('Physics')
  const [count, setCount] = useState<(typeof COUNTS)[number]>(5)
  const [questions, setQuestions] = useState<PracticeQuestion[]>([])
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [note, setNote] = useState<string | null>(null)
  const [status, setStatus] = useState<'idle' | 'loading' | 'ready' | 'submitting' | 'done'>('idle')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<SubmitResult | null>(null)
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    if (status !== 'ready' || startedAt === null) return
    const t = window.setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000)
    return () => window.clearInterval(t)
  }, [status, startedAt])

  const start = () => {
    setStatus('loading')
    setError(null)
    setResult(null)
    setAnswers({})
    setAttemptId(null)
    api.practiceStart(subject, count, token)
      .then((d) => {
        setQuestions(Array.isArray(d.questions) ? d.questions : [])
        setNote(typeof d.note === 'string' ? d.note : null)
        setAttemptId(typeof d.attempt_id === 'string' ? d.attempt_id : null)
        setStartedAt(Date.now())
        setStatus('ready')
      })
      .catch((e) => { setError(String(e.message || e)); setStatus('idle') })
  }

  const submit = () => {
    setStatus('submitting')
    // practiceSubmit sends answers; the attempt_id tells the server which attempt to grade.
    api.practiceSubmit(answers, token, attemptId)
      .then((d) => { setResult(d); setStatus('done') })
      .catch((e) => { setError(String(e.message || e)); setStatus('ready') })
  }

  const answered = Object.keys(answers).length
  const mm = String(Math.floor(elapsed / 60)).padStart(2, '0')
  const ss = String(elapsed % 60).padStart(2, '0')

  return (
    <section className="min-h-screen bg-paper" aria-labelledby="practice-title">
      <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8 py-14 sm:py-20">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Practice · staging</p>
        <h1 id="practice-title" className="font-display mt-2 text-3xl sm:text-4xl font-semibold text-ink">Practice with extracted papers</h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Questions below are raw extractions from the supplied MHT-CET archive — equations and some options may be missing or out of order.
          They are flagged <span className="font-mono2">needs_review</span> and <span className="font-mono2">unverified</span>, and no verified answer key exists,
          so <strong>this mode cannot grade you</strong>. Use it to see the bank's contents, not to measure yourself.
        </p>

        {status === 'idle' && (
          <form className="mt-8 rounded-xl border border-line bg-card p-6 card-shadow" onSubmit={(e) => { e.preventDefault(); start() }}>
            <fieldset>
              <legend className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Subject</legend>
              <div className="mt-3 flex flex-wrap gap-2" role="radiogroup">
                {SUBJECTS.map((s) => (
                  <label key={s} className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-medium transition-colors ${subject === s ? 'border-accent bg-accent text-white' : 'border-line-strong text-ink-soft hover:border-accent hover:text-accent'}`}>
                    <input type="radio" name="subject" value={s} checked={subject === s} onChange={() => setSubject(s)} className="sr-only" />
                    {s}
                  </label>
                ))}
              </div>
            </fieldset>
            <fieldset className="mt-6">
              <legend className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Questions</legend>
              <div className="mt-3 flex gap-2" role="radiogroup">
                {COUNTS.map((n) => (
                  <label key={n} className={`cursor-pointer rounded-full border px-4 py-2 text-sm font-medium tabular-nums transition-colors ${count === n ? 'border-accent bg-accent text-white' : 'border-line-strong text-ink-soft hover:border-accent hover:text-accent'}`}>
                    <input type="radio" name="count" value={n} checked={count === n} onChange={() => setCount(n)} className="sr-only" />
                    {n}
                  </label>
                ))}
              </div>
            </fieldset>
            {error && <p role="alert" className="mt-5 rounded-md border border-warn/40 bg-warn/5 px-4 py-3 text-sm text-warn">Could not start: {error}. Start the dev API with <code className="font-mono2">npm run dev:api</code>.</p>}
            <button type="submit" className="mt-6 inline-flex items-center rounded-md bg-accent px-5 py-3 text-sm font-semibold text-white hover:bg-accent-deep">
              Start practice
            </button>
          </form>
        )}

        {status === 'loading' && <p className="mt-8 text-sm text-ink-soft" role="status">Loading questions from the local bank…</p>}

        {(status === 'ready' || status === 'submitting' || status === 'done') && questions.length > 0 && (
          <>
            <div className="mt-8 flex items-center justify-between rounded-xl border border-line bg-card px-5 py-3 card-shadow">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">{subject} · {questions.length} questions · ungraded</p>
              <p className="font-mono2 text-sm tabular-nums text-ink" aria-label={`Elapsed ${mm}:${ss}`}>{mm}:{ss}</p>
            </div>
            {note && <p className="mt-4 max-w-2xl text-[11px] leading-relaxed text-ink-faint">{note}</p>}
            <ol className="mt-6 space-y-5">
              {questions.map((q, i) => (
                <li key={q.question_id} className="rounded-xl border border-line bg-card p-5 card-shadow">
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-faint">Q{i + 1}{q.year ? ` · ${q.year}` : ''} · <span className="font-mono2 normal-case">{q.question_id.slice(0, 10)}…</span></p>
                  <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-ink">{q.question_text}</p>
                  {q.options && q.options.length === 4 ? (
                    <fieldset className="mt-4 space-y-2">
                      <legend className="sr-only">Options for question {i + 1}</legend>
                      {q.options.map((opt, j) => {
                        const key = String.fromCharCode(65 + j)
                        const id = `${q.question_id}-${key}`
                        const selected = answers[q.question_id] === key
                        return (
                          <label key={key} htmlFor={id} className={`option flex cursor-pointer items-start gap-3 rounded-lg border border-line px-4 py-3 text-sm ${selected ? 'border-accent bg-accent-soft' : ''}`} data-selected={selected}>
                            <input id={id} type="radio" name={q.question_id} value={key} checked={selected} onChange={() => setAnswers({ ...answers, [q.question_id]: key })} className="mt-0.5 accent-[#2456e6]" />
                            <span><span className="font-mono2 font-semibold text-ink-soft">({key})</span> {opt}</span>
                          </label>
                        )
                      })}
                    </fieldset>
                  ) : (
                    <p className="mt-4 rounded-md border border-warn/40 bg-warn/5 px-4 py-3 text-xs text-warn">Options could not be parsed for this question — raw extraction. Skip it.</p>
                  )}
                </li>
              ))}
            </ol>

            {status !== 'done' ? (
              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button onClick={submit} disabled={status === 'submitting' || answered === 0} className="inline-flex items-center rounded-md bg-accent px-5 py-3 text-sm font-semibold text-white hover:bg-accent-deep disabled:cursor-not-allowed disabled:opacity-50">
                  {status === 'submitting' ? 'Submitting…' : `Submit practice (${answered}/${questions.length} answered)`}
                </button>
                <button onClick={() => { setStatus('idle'); setQuestions([]) }} className="text-sm font-medium text-ink-soft underline underline-offset-4 hover:text-accent">Start over</button>
              </div>
            ) : (
              <div className="mt-8 rounded-xl border border-line bg-card p-6 card-shadow" role="status">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-warn">Practice — not graded</p>
                <p className="mt-2 text-sm leading-relaxed text-ink">{result?.reason}</p>
                <p className="mt-2 text-xs text-ink-faint">Received {result?.received ?? answered} answer(s). Nothing was stored or scored. When a verified answer key and entitlement are wired up, this same screen will mark the test and update analytics.</p>
                <button onClick={() => { setStatus('idle'); setQuestions([]); setResult(null) }} className="mt-4 inline-flex items-center rounded-md bg-accent px-5 py-3 text-sm font-semibold text-white hover:bg-accent-deep">
                  Try another set
                </button>
              </div>
            )}
          </>
        )}

        <p className="mt-10 text-[11px] text-ink-faint">
          <a href="#/" className="underline underline-offset-4 hover:text-accent">Back to TestHub</a> · <a href="#/bank" className="underline underline-offset-4 hover:text-accent">Bank staging report</a>
        </p>
      </div>
    </section>
  )
}
