import { useEffect, useMemo, useState } from 'react'

const TOTAL = 10
const START_SECONDS = 44 * 60 + 32

const QUESTION = {
  ref: 'Question 7 of 90 · Physics',
  text: 'A particle of mass m moves in a straight line under a constant force F. If it starts from rest, the distance covered in time t is…',
  options: ['Ft² / 2m', 'Ft² / m', '2Ft² / m', 'Ft / 2m'],
}

const initialPalette = Array.from({ length: TOTAL }, (_, i) => {
  if ([0, 1, 3, 5, 6].includes(i)) return 'answered' as const
  if (i === 2) return 'marked' as const
  return 'todo' as const
})

export function ExamPreview() {
  const [secondsLeft, setSecondsLeft] = useState(START_SECONDS)
  const [selected, setSelected] = useState<number | null>(1)
  const [palette, setPalette] = useState<('answered' | 'marked' | 'todo')[]>(initialPalette)
  const [current, setCurrent] = useState(6) // question 7, 0-indexed

  useEffect(() => {
    const id = window.setInterval(() => setSecondsLeft((s) => (s > 0 ? s - 1 : 0)), 1000)
    return () => window.clearInterval(id)
  }, [])

  const answeredCount = palette.filter((s) => s === 'answered').length
  const progress = Math.round((answeredCount / TOTAL) * 100)

  const mm = String(Math.floor(secondsLeft / 60)).padStart(2, '0')
  const ss = String(secondsLeft % 60).padStart(2, '0')

  const choose = (i: number) => {
    setSelected(i)
    setPalette((p) => p.map((s, idx) => (idx === current ? 'answered' : s)))
  }

  const markReview = () => {
    setPalette((p) => p.map((s, idx) => (idx === current ? (s === 'marked' ? 'answered' : 'marked') : s)))
  }

  const jump = (i: number) => setCurrent(i)

  const paletteLabel = useMemo(
    () => ['Answered', 'Marked for review', 'Not visited'] as const,
    [],
  )

  return (
    <div className="relative">
      {/* Floating demo badge */}
      <div className="absolute -top-3 right-4 sm:right-6 z-10 rounded-full border border-line-strong bg-paper px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-soft shadow-sm">
        Demo · sample data
      </div>

      <div className="overflow-hidden rounded-xl border border-line-strong bg-card card-shadow">
        {/* Window chrome */}
        <div className="flex items-center justify-between border-b border-line bg-paper-deep/60 px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-2" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
            <span className="h-2.5 w-2.5 rounded-full bg-line-strong" />
          </div>
          <p className="text-[11px] sm:text-xs font-semibold tracking-wide text-ink">Full Mock 07 · Physics & Maths</p>
          <p
            className="font-mono2 text-xs sm:text-sm font-medium tabular-nums text-ink rounded-md border border-line bg-card px-2 py-0.5"
            aria-label={`Time remaining ${mm} minutes ${ss} seconds`}
          >
            {mm}:{ss}
          </p>
        </div>

        <div className="grid md:grid-cols-[1fr_auto]">
          {/* Question panel */}
          <div className="p-4 sm:p-5">
            <div className="flex items-center justify-between gap-3">
              <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                {QUESTION.ref}
              </p>
              <span className="inline-flex items-center gap-1.5 text-[10px] sm:text-[10.5px] font-medium text-good">
                <span className="h-1.5 w-1.5 rounded-full bg-good pulse-dot" aria-hidden="true" />
                Live exam UI
              </span>
            </div>

            <p className="mt-3 text-[13px] sm:text-[15px] leading-snug font-medium text-ink">{QUESTION.text}</p>

            <div className="mt-4 space-y-2" role="radiogroup" aria-label="Answer options">
              {QUESTION.options.map((opt, i) => {
                const isSel = selected === i
                return (
                  <button
                    key={i}
                    role="radio"
                    aria-checked={isSel}
                    onClick={() => choose(i)}
                    className="option flex w-full items-center gap-3 rounded-lg border border-line bg-card px-3 py-2.5 text-left text-[12px] sm:text-sm text-ink"
                    data-selected={isSel}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-[11px] font-semibold ${
                        isSel ? 'border-accent bg-accent text-white' : 'border-line-strong text-ink-soft'
                      }`}
                    >
                      {String.fromCharCode(65 + i)}
                    </span>
                    <span className="font-mono2">{opt}</span>
                    {isSel && (
                      <svg className="ml-auto text-accent" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <polyline points="20 6 9 17 4 10" />
                      </svg>
                    )}
                  </button>
                )
              })}
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <button
                onClick={markReview}
                className="rounded-md border border-line-strong px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-warn hover:border-warn transition-colors"
              >
                Mark for review
              </button>
              <button className="rounded-md bg-ink px-3 py-1.5 text-[11px] sm:text-xs font-semibold text-paper hover:bg-accent-deep transition-colors">
                Save & next →
              </button>
            </div>

            {/* Progress */}
            <div className="mt-4">
              <div className="flex items-center justify-between text-[10px] sm:text-[11px] font-medium text-ink-soft">
                <span>{answeredCount} of {TOTAL} answered</span>
                <span className="font-mono2 tabular-nums">{progress}%</span>
              </div>
              <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-paper-deep" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label="Questions answered">
                <div
                  className="h-full rounded-full bg-good transition-[width] duration-500 ease-out"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
          </div>

          {/* Question palette */}
          <div className="border-t md:border-t-0 md:border-l border-line bg-paper/60 p-4 sm:p-5">
            <p className="text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
              Question palette
            </p>
            <div className="mt-2.5 grid grid-cols-5 md:grid-cols-2 gap-2">
              {palette.map((state, i) => (
                <button
                  key={i}
                  onClick={() => jump(i)}
                  aria-pressed={current === i}
                  aria-label={`Question ${i + 1}, ${state === 'answered' ? 'answered' : state === 'marked' ? 'marked for review' : 'not visited'}`}
                  className={`flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-md border border-line bg-card text-[11px] sm:text-xs font-semibold text-ink-soft transition-transform hover:-translate-y-0.5 ${
                    state === 'answered' ? 'palette-answered' : state === 'marked' ? 'palette-marked' : ''
                  } ${current === i ? 'palette-current' : ''}`}
                >
                  {i + 1}
                </button>
              ))}
            </div>
            <ul className="mt-3 space-y-1.5 text-[9px] sm:text-[10px] text-ink-soft">
              <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-accent" aria-hidden="true" />{paletteLabel[0]}</li>
              <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] bg-warn" aria-hidden="true" />{paletteLabel[1]}</li>
              <li className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-[3px] border border-line-strong bg-card" aria-hidden="true" />{paletteLabel[2]}</li>
            </ul>
          </div>
        </div>
      </div>

      {/* Caption strip */}
      <p className="mt-3 text-center text-[10px] sm:text-[11px] text-ink-faint">
        Interactive preview with sample questions — not a live test. No data is recorded.
      </p>
    </div>
  )
}
