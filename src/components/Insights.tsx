import { DEMO } from '../data/site'
import { useReveal } from './Reveal'

const W = 520
const H = 160
const PAD = { t: 12, r: 14, b: 24, l: 30 }
const MAX_SCORE = 200

function ScoreTrend() {
  const innerW = W - PAD.l - PAD.r
  const innerH = H - PAD.t - PAD.b
  const step = innerW / (DEMO.scoreTrend.length - 1)
  const points = DEMO.scoreTrend.map((v, i) => {
    const x = PAD.l + i * step
    const y = PAD.t + innerH - (v / MAX_SCORE) * innerH
    return [x, y] as const
  })
  const line = points.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ')
  const area = `${line} L${points[points.length - 1][0].toFixed(1)},${PAD.t + innerH} L${points[0][0].toFixed(1)},${PAD.t + innerH} Z`
  const delta = DEMO.scoreTrend[DEMO.scoreTrend.length - 1] - DEMO.scoreTrend[0]

  return (
    <figure className="rounded-xl border border-line bg-card p-5 card-shadow">
      <div className="flex items-start justify-between gap-3">
        <div>
          <figcaption className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Score trend · last 7 mocks</figcaption>
          <p className="mt-1.5 flex items-baseline gap-2">
            <span className="font-display text-3xl font-semibold text-ink">{DEMO.scoreTrend[DEMO.scoreTrend.length - 1]}</span>
            <span className="text-[11px] font-semibold text-good">▲ {delta >= 0 ? '+' : ''}{delta} pts since Mock 1</span>
          </p>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={`Score trend rising from ${DEMO.scoreTrend[0]} to ${DEMO.scoreTrend[DEMO.scoreTrend.length - 1]} across 7 mocks`}>
        {[0, 50, 100, 150, 200].map((g) => {
          const y = PAD.t + innerH - (g / MAX_SCORE) * innerH
          return (
            <g key={g}>
              <line x1={PAD.l} y1={y} x2={W - PAD.r} y2={y} stroke="#E0DDD2" strokeWidth="1" strokeDasharray={g === 0 ? '' : '3 4'} />
              <text x={PAD.l - 6} y={y + 3.5} textAnchor="end" fontSize="9" fill="#6F7A94" fontFamily="IBM Plex Mono, monospace">{g}</text>
            </g>
          )
        })}
        <path d={area} fill="#2456E6" opacity="0.08" />
        <path d={line} fill="none" stroke="#2456E6" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {points.map(([x, y], i) => (
          <circle key={i} cx={x} cy={y} r={i === points.length - 1 ? 4.5 : 2.5} fill={i === points.length - 1 ? '#1F9D63' : '#2456E6'} stroke="#fff" strokeWidth="1.5" />
        ))}
        {DEMO.scoreTrendLabels.map((l, i) => (
          <text key={l} x={points[i][0]} y={H - 8} textAnchor="middle" fontSize="9" fill="#6F7A94" fontFamily="IBM Plex Mono, monospace">{l}</text>
        ))}
      </svg>
    </figure>
  )
}

function SubjectAccuracy() {
  return (
    <figure className="rounded-xl border border-line bg-card p-5 card-shadow">
      <figcaption className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Subject accuracy</figcaption>
      <div className="mt-4 space-y-4">
        {DEMO.subjectAccuracy.map((s, i) => (
          <div key={s.subject}>
            <div className="flex items-baseline justify-between gap-3">
              <span className="text-sm font-medium text-ink">{s.subject}</span>
              <span className="font-mono2 text-xs font-medium tabular-nums text-ink-soft">{s.accuracy}%</span>
            </div>
            <div className="mt-1.5 h-2.5 w-full overflow-hidden rounded-full bg-paper-deep" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.accuracy} aria-label={`${s.subject} accuracy ${s.accuracy} percent`}>
              <div className="bar-grow h-full rounded-full bg-ink" style={{ width: `${s.accuracy}%`, animationDelay: `${i * 150}ms` }} />
            </div>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[10px] text-ink-faint">Accuracy = correct ÷ attempted across the last 7 mocks.</p>
    </figure>
  )
}

function TimeManagement() {
  return (
    <figure className="rounded-xl border border-line bg-card p-5 card-shadow">
      <figcaption className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Time vs plan</figcaption>
      <p className="mt-1 text-[10px] text-ink-faint">Minutes ahead (+) or behind (−) your target pace per section.</p>
      <ul className="mt-4 divide-y divide-line">
        {DEMO.timeManagement.map((t) => {
          const ahead = t.ahead >= 0
          return (
            <li key={t.subject} className="flex items-center justify-between py-3">
              <span className="text-sm font-medium text-ink">{t.subject}</span>
              <span className={`inline-flex items-center gap-1.5 font-mono2 text-xs font-semibold tabular-nums ${ahead ? 'text-good' : 'text-warn'}`}>
                <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                  {ahead
                    ? <path d="M12 4l7 9H5z" />
                    : <path d="M12 20l-7-9h14z" />}
                </svg>
                {ahead ? '+' : '−'}{Math.abs(t.ahead)} min {ahead ? 'ahead' : 'behind'}
              </span>
            </li>
          )
        })}
      </ul>
      <div className="mt-3 rounded-lg bg-paper-deep/60 px-3 py-2.5 text-[11px] leading-snug text-ink-soft">
        <span className="font-semibold text-ink">Coaching note: </span>you lose the most time in Mathematics. Try the 2-minute-cap rule and flag-and-return.
      </div>
    </figure>
  )
}

export function Insights() {
  const ref = useReveal<HTMLElement>()
  return (
    <section ref={ref} id="insights" className="border-b border-line bg-paper-deep/40" aria-labelledby="ins-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Performance insights</p>
            <h2 id="ins-title" className="font-display mt-3 text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-ink">
              Analysis you can act on, not just a scorecard
            </h2>
          </div>
          <p className="inline-flex items-center gap-2 rounded-full border border-warn/40 bg-[#FBF3E4] px-3 py-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.14em] text-warn whitespace-nowrap">
            Demo dashboard · sample data
          </p>
        </div>

        <div className="mt-12 grid gap-6 lg:grid-cols-3">
          <div className="lg:col-span-2"><ScoreTrend /></div>
          <SubjectAccuracy />
          <TimeManagement />

          {/* Strengths / weaknesses */}
          <div className="grid gap-6 sm:grid-cols-2 lg:col-span-2">
            <div className="rounded-xl border border-line bg-card p-5 card-shadow">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-good">Your strengths</h3>
              <ul className="mt-3 space-y-2 text-sm text-ink">
                {DEMO.strengths.map((s) => (
                  <li key={s} className="flex items-start gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-good" aria-hidden="true" />{s}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-xl border border-line bg-card p-5 card-shadow">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-warn">Needs work</h3>
              <ul className="mt-3 space-y-2 text-sm text-ink">
                {DEMO.weaknesses.map((s) => (
                  <li key={s} className="flex items-start gap-2"><span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-warn" aria-hidden="true" />{s}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Revisit queue */}
          <div className="rounded-xl border border-line bg-card p-5 card-shadow">
            <h3 className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Questions to revisit</h3>
            <ul className="mt-3 divide-y divide-line">
              {DEMO.revisit.map((r) => (
                <li key={r.ref} className="py-2.5">
                  <p className="font-mono2 text-[11px] font-medium text-accent-deep">{r.ref} <span className="text-ink-faint">· {r.from}</span></p>
                  <p className="text-sm text-ink">{r.topic}</p>
                </li>
              ))}
            </ul>
          </div>
        </div>

        {/* Percentile / rank strip */}
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            { k: DEMO.participants, v: 'Demo attempts analysed' },
            { k: DEMO.rank, v: 'Your mock rank · demo' },
            { k: DEMO.percentile, v: 'Mock percentile · demo' },
          ].map((s) => (
            <div key={s.k} className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
              <p className="font-display text-2xl sm:text-3xl font-semibold text-ink tracking-tight">{s.k}</p>
              <p className="mt-1 text-[10px] sm:text-[11px] font-medium uppercase tracking-[0.12em] text-ink-faint">{s.v}</p>
            </div>
          ))}
        </div>

        <p className="mt-6 max-w-3xl text-[11px] leading-relaxed text-ink-faint">
          All values on this dashboard are illustrative demo data, not real student results. Ranks and percentiles on TestHub
          reflect only actual eligible TestHub participants in that test — they are a relative benchmark among TestHub
          test-takers, not a prediction or guarantee of your official MHT-CET rank or percentile.
        </p>
      </div>
    </section>
  )
}
