import { useEffect, useState } from 'react'
import { api, type BankStats } from '../lib/api'

export function BankStatus() {
  const [stats, setStats] = useState<BankStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    api.bankStats()
      .then((d) => { if (!cancelled) setStats(d) })
      .catch((e) => { if (!cancelled) setError(String(e.message || e)) })
    return () => { cancelled = true }
  }, [])
  const maxYear = stats?.byYear.reduce((a, b) => Math.max(a, b.c), 1) ?? 1
  return (
    <section className="border-b border-line bg-paper-deep/40" aria-labelledby="bank-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Question bank · staging</p>
        <h2 id="bank-title" className="font-display mt-2 text-3xl sm:text-4xl font-semibold text-ink">What is actually in the bank</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-ink-soft">
          Numbers below come from the local dev API reading the extraction of the supplied past-paper archive.
          Every question is flagged review_status=needs_review and licence_status=unverified; none is live to students.
        </p>
        {error && <p role="alert" className="mt-6 rounded-md border border-warn/40 bg-warn/5 px-4 py-3 text-sm text-warn">Dev API unreachable: {error}. Start it with <code className="font-mono2">node server/dev-api.mjs</code>.</p>}
        {!stats && !error && <p className="mt-8 text-sm text-ink-soft">Loading bank stats…</p>}
        {stats && (
          <>
            <div className="mt-8 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[{ v: stats.papers, k: 'papers extracted' }, { v: stats.questions.toLocaleString('en-IN'), k: 'questions extracted' }, { v: `${stats.optionCoverage}%`, k: 'with 4 parsed options' }, { v: '0', k: 'verified answers' }].map((s, i) => (
                <div key={i} className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
                  <p className="font-display text-2xl sm:text-3xl font-semibold text-ink">{s.v}</p>
                  <p className="mt-1 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">{s.k}</p>
                </div>
              ))}
            </div>
            <div className="mt-8 grid gap-6 lg:grid-cols-2">
              <figure className="rounded-xl border border-line bg-card p-5 card-shadow">
                <figcaption className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Extracted per subject</figcaption>
                <ul className="mt-4 divide-y divide-line">
                  {stats.bySubject.map((s) => (
                    <li key={s.subject} className="flex items-center justify-between py-2.5 text-sm">
                      <span className="text-ink">{s.subject}</span>
                      <span className="font-mono2 tabular-nums text-ink-soft">{s.c.toLocaleString('en-IN')}</span>
                    </li>
                  ))}
                </ul>
              </figure>
              <figure className="rounded-xl border border-line bg-card p-5 card-shadow">
                <figcaption className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Extracted per year</figcaption>
                <div className="mt-4 flex h-40 items-end gap-1.5" role="img" aria-label="Questions per year bar chart">
                  {stats.byYear.filter((y) => y.year).map((y) => (
                    <div key={y.year} className="flex flex-1 flex-col items-center gap-1">
                      <span className="font-mono2 text-[9px] text-ink-faint">{y.c}</span>
                      <div className="w-full rounded-sm bg-accent/80" style={{ height: `${Math.round((y.c / maxYear) * 100)}px` }} />
                      <span className="font-mono2 text-[9px] text-ink-soft">{String(y.year).slice(2)}</span>
                    </div>
                  ))}
                </div>
              </figure>
            </div>
            <p className="mt-6 max-w-3xl text-[11px] leading-relaxed text-ink-faint">
              Known limits: question text and options are raw PDF text (equations stripped), subject tags inferred from section headings, answers absent (A = blank by design), 4 third-party-branded PDFs excluded pending permission. A human review pass is required before any question goes live.
            </p>
          </>
        )}
      </div>
    </section>
  )
}
