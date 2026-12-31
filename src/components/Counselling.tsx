import { SITE } from '../data/site'
import { useReveal } from './Reveal'

const OFFERS = [
  { title: 'College shortlisting', body: 'A realistic college list built around your expected score, category and budget.' },
  { title: 'CAP guidance', body: 'Round-by-round counselling strategy — choices, cut-offs and document readiness.' },
  { title: 'Mentorship', body: 'One-on-one guidance from mentors who know the Maharashtra admission process.' },
  { title: 'Option-form assistance', body: 'Help filling and locking your option form so a good choice never slips on a technicality.' },
]

export function Counselling() {
  const ref = useReveal<HTMLElement>()
  return (
    <section ref={ref} id="counselling" className="border-b border-line bg-paper" aria-labelledby="csl-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-16">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">After the exam</p>
            <h2 id="csl-title" className="font-display mt-3 text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-ink leading-[1.08]">
              Your next step after the exam
            </h2>
            <p className="mt-5 max-w-md text-base leading-relaxed text-ink-soft">
              Cracking the CET is half the journey. Aimers Path, our counselling partner, helps you turn a score
              into a seat — shortlisting, CAP rounds and option forms, with a mentor beside you.
            </p>
            <a
              href={SITE.counsellingUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-8 inline-flex items-center gap-2 rounded-md border border-ink bg-card px-6 py-3.5 text-sm sm:text-base font-semibold text-ink hover:bg-ink hover:text-paper transition-colors"
            >
              Explore Aimers Path Counselling
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <line x1="7" y1="17" x2="17" y2="7" /><polyline points="7 7 17 7 17 17" />
              </svg>
            </a>
            <p className="mt-4 max-w-md text-[11px] leading-relaxed text-ink-faint">
              Counselling is a separate service from Aimers Path and is never bundled into TestHub plans.
              TestHub does not share your data or enrol you in counselling automatically — outreach happens only
              with your separate opt-in.
            </p>
          </div>

          <ul className="grid gap-4 sm:grid-cols-2">
            {OFFERS.map((o) => (
              <li key={o.title} className="reveal rounded-xl border border-line bg-card p-5 card-shadow">
                <span className="flex h-8 w-8 items-center justify-center rounded-md bg-accent-soft text-accent-deep" aria-hidden="true">
                  <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="9" /><polyline points="8.5 12.5 11.2 15.2 15.5 9.5" />
                  </svg>
                </span>
                <h3 className="mt-3 text-sm sm:text-base font-semibold text-ink">{o.title}</h3>
                <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-ink-soft">{o.body}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  )
}
