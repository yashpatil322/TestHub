import { useReveal } from './Reveal'

const STEPS = [
  {
    n: '01',
    title: 'Choose a test',
    body: 'Pick a full-length mock, a sectional focus test, or chapter-wise practice from the 2027 calendar. Every test lists its syllabus coverage, duration, and question count up front.',
  },
  {
    n: '02',
    title: 'Attempt in an exam-like interface',
    body: 'Real MHT-CET conditions: the official-style clock, question palette, mark-for-review, and section timers. No distractions, no hints — just rehearsal under pressure.',
  },
  {
    n: '03',
    title: 'Review mistakes & performance',
    body: 'Get a question-by-question analysis, chapter-level strengths and weaknesses, time management per section, and a revisit list — not just a score.',
  },
]

const FORMATS = [
  { name: 'Full Mocks', meta: 'Complete paper · one sitting', body: 'Simulate the real CET end-to-end. Best for exam-day readiness, stamina, and pacing.', tag: '15 included' },
  { name: 'Sectional Practice', meta: 'One subject · 100 questions · 3 chapters', body: 'Deep reps in Physics, Chemistry or Mathematics — 10 tests per subject, each combining 3 chapters.', tag: '30 included' },
  { name: 'Chapter-wise Tests', meta: 'Single chapter · focused drill', body: 'Isolate exactly the chapter you are stuck on. Included in Complete Preparation.', tag: 'Included' },
]

export function HowItWorks() {
  const ref = useReveal<HTMLElement>()
  return (
    <section ref={ref} id="how-it-works" className="border-b border-line bg-paper" aria-labelledby="hiw-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">How TestHub works</p>
          <h2 id="hiw-title" className="font-display mt-3 text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-ink">
            Three steps. One honest feedback loop.
          </h2>
          <p className="mt-4 text-base text-ink-soft leading-relaxed">
            TestHub is not a question bank with a timer bolted on. It is a rehearsal cycle — attempt, analyse,
            fix, repeat — built around the way MHT-CET actually rewards preparation.
          </p>
        </div>

        <ol className="mt-12 grid gap-6 md:grid-cols-3 md:gap-8">
          {STEPS.map((s, i) => (
            <li key={s.n} className="reveal relative rounded-xl border border-line bg-card p-6 sm:p-7 card-shadow" style={{ transitionDelay: `${i * 120}ms` }}>
              <span className="font-mono2 text-xs font-medium text-ink-faint">{s.n}</span>
              <h3 className="font-display mt-3 text-xl sm:text-2xl font-semibold text-ink">{s.title}</h3>
              <p className="mt-2.5 text-sm leading-relaxed text-ink-soft">{s.body}</p>
              {i < STEPS.length - 1 && (
                <span className="hidden md:block absolute top-1/2 -right-5 z-10 text-ink-faint" aria-hidden="true">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
                </span>
              )}
            </li>
          ))}
        </ol>

        <div className="mt-10 rounded-xl border border-line bg-card card-shadow overflow-hidden">
          <div className="border-b border-line bg-paper-deep/50 px-6 py-3 flex items-center justify-between gap-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft">Pick the right format</p>
            <p className="text-[10px] text-ink-faint hidden sm:block">Full mocks · sectionals · chapter-wise</p>
          </div>
          <div className="grid divide-y md:divide-y-0 md:divide-x divide-line md:grid-cols-3">
            {FORMATS.map((f) => (
              <div key={f.name} className="p-6">
                <div className="flex items-center justify-between gap-3">
                  <h3 className="text-base sm:text-lg font-semibold text-ink">{f.name}</h3>
                  <span className="rounded-full bg-accent-soft px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-accent-deep whitespace-nowrap">{f.tag}</span>
                </div>
                <p className="mt-1 text-[11px] font-medium uppercase tracking-[0.12em] text-ink-faint">{f.meta}</p>
                <p className="mt-3 text-sm leading-relaxed text-ink-soft">{f.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
