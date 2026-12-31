import { useState } from 'react'
import { PLANS, PLAN_FOOTNOTE, SITE } from '../data/site'
import { useReveal } from './Reveal'

export function Pricing() {
  const ref = useReveal<HTMLElement>()
  const [notice, setNotice] = useState<string | null>(null)

  const choose = (planName: string) => {
    setNotice(`${planName}: checkout is not live yet — prices are proposed. We’ll announce availability before the 2027 season opens.`)
    window.setTimeout(() => setNotice(null), 6000)
  }

  const rows: { label: string; values: (string | boolean)[] }[] = [
    { label: 'Full-length mocks', values: ['15', '15', '15'] },
    { label: 'Sectional tests (100 Q, 3 chapters each)', values: [false, '30 — 10 each of Physics, Chemistry, Maths', '30 — 10 each of Physics, Chemistry, Maths'] },
    { label: 'Chapter-wise practice', values: [false, false, 'Chapter-wise practice included'] },
    { label: 'Score trend & basic analytics', values: [true, true, true] },
    { label: 'Subject accuracy & time analysis', values: [false, true, true] },
    { label: 'Chapter-level strength map', values: [false, false, true] },
    { label: 'Questions-to-revisit list', values: [false, false, true] },
  ]

  return (
    <section ref={ref} id="pricing" className="border-b border-line bg-paper" aria-labelledby="plans-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
        <div className="max-w-2xl">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Test series plans · Proposed pricing</p>
          <h2 id="plans-title" className="font-display mt-3 text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-ink">
            One plan for every kind of preparation
          </h2>
          <p className="mt-4 text-base text-ink-soft leading-relaxed">
            Honest pricing, no fake discounts, no countdown timers. Choose the depth of practice you need — every
            plan includes the full mock series.
          </p>
        </div>

        {/* Cards */}
        <div className="mt-12 grid gap-6 md:grid-cols-3 md:gap-6 lg:gap-8">
          {PLANS.map((plan, i) => (
            <article
              key={plan.id}
              className={`reveal relative flex flex-col rounded-xl border bg-card p-6 sm:p-7 card-shadow ${
                plan.featured ? 'border-ink ring-1 ring-ink' : 'border-line'
              }`}
              style={{ transitionDelay: `${i * 120}ms` }}
              aria-label={`${plan.name}, ₹${plan.price}`}
            >
              {plan.featured && (
                <span className="absolute -top-3.5 left-6 rounded-full bg-ink px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-paper">
                  Most chosen
                </span>
              )}
              <h3 className="font-display text-xl sm:text-2xl font-semibold text-ink">{plan.name}</h3>
              <p className="mt-1 text-xs sm:text-[13px] text-ink-faint">{plan.tagline}</p>
              <p className="mt-5 flex items-baseline gap-2">
                <span className="font-display text-4xl sm:text-5xl font-semibold tracking-tight text-ink">₹{plan.price.toLocaleString('en-IN')}</span>
                <span className="text-xs font-medium text-ink-faint">one-time</span>
              </p>
              <ul className="mt-6 space-y-3 text-sm text-ink-soft">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2.5">
                    <svg className="mt-0.5 shrink-0 text-good" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 10" /></svg>
                    <span>{f}</span>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => choose(plan.name)} className="mt-auto pt-7">
                <span className={`block w-full rounded-md px-4 py-3 text-center text-sm font-semibold transition-colors ${
                  plan.featured ? 'bg-accent text-white hover:bg-accent-deep' : 'border border-line-strong text-ink hover:border-ink'
                }`}>
                  {plan.cta}
                </span>
              </button>
              {plan.footnote && <p className="mt-3 text-[11px] text-ink-faint leading-snug">{plan.footnote}</p>}
            </article>
          ))}
        </div>

        {notice && (
          <p role="status" className="mt-6 rounded-md border border-accent bg-accent-soft px-4 py-3 text-sm font-medium text-accent-deep">
            {notice}
          </p>
        )}

        {/* Comparison table */}
        <div className="mt-12 overflow-x-auto rounded-xl border border-line bg-card card-shadow">
          <table className="w-full min-w-[720px] text-sm">
            <caption className="sr-only">Plan comparison: Full Mock Series, Sectional + Full Mocks, Complete Preparation</caption>
            <thead>
              <tr className="border-b border-line bg-paper-deep/50 text-left">
                <th scope="col" className="px-5 py-4 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Compare plans</th>
                {PLANS.map((p) => (
                  <th key={p.id} scope="col" className="px-5 py-4">
                    <span className="block text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">{p.name}</span>
                    <span className="mt-0.5 block font-mono2 text-xs font-medium text-ink">₹{p.price.toLocaleString('en-IN')}</span>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row) => (
                <tr key={row.label}>
                  <th scope="row" className="px-5 py-3.5 text-left font-medium text-ink">{row.label}</th>
                  {row.values.map((v, i) => (
                    <td key={i} className="px-5 py-3.5 align-top text-ink-soft">
                      {typeof v === 'boolean' ? (
                        v ? (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" className="text-good" aria-label="Included" role="img"><polyline points="20 6 9 17 4 10" /></svg>
                        ) : (
                          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="text-line-strong" aria-label="Not included" role="img"><line x1="6" y1="6" x2="18" y2="18" /><line x1="6" y1="18" x2="18" y2="6" /></svg>
                        )
                      ) : (
                        <span className="text-[13px] leading-snug">{v}</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <p className="mt-6 text-[11px] leading-relaxed text-ink-faint max-w-3xl">{PLAN_FOOTNOTE} Questions? Write to <a className="underline underline-offset-2 hover:text-ink" href={`mailto:${SITE.supportEmail}`}>{SITE.supportEmail}</a>.</p>
      </div>
    </section>
  )
}
