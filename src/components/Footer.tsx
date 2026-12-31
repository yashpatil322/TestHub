import { Logo } from './Logo'
import { SITE } from '../data/site'

const columns: { title: string; links: { label: string; href: string; placeholder?: boolean }[] }[] = [
  {
    title: 'TestHub',
    links: [
      { label: 'Tests & formats', href: '#how-it-works' },
      { label: '2027 schedule', href: '#calendar' },
      { label: 'Plans & pricing', href: '#pricing' },
      { label: 'Performance insights', href: '#insights' },
    ],
  },
  {
    title: 'For you',
    links: [
      { label: 'Coaching institutes', href: '#institutes' },
      { label: 'Admission counselling', href: SITE.counsellingUrl },
      { label: 'Free Grand Mock · Mar 31', href: '#grand-mock' },
      { label: 'FAQ', href: '#faq' },
    ],
  },
  {
    title: 'Support',
    links: [
      { label: 'Contact support', href: `mailto:${SITE.supportEmail}` },
      { label: 'Privacy policy', href: '#', placeholder: true },
      { label: 'Terms of service', href: '#', placeholder: true },
      { label: 'Refund policy', href: '#', placeholder: true },
    ],
  },
]

export function Footer() {
  return (
    <footer className="bg-paper" aria-labelledby="footer-title">
      <span id="login-note" className="sr-only">TestHub accounts open at launch.</span>
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-14 sm:py-16">
        <div className="grid gap-10 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <Logo />
            <p id="footer-title" className="mt-4 max-w-xs text-sm leading-relaxed text-ink-soft">
              Realistic MHT-CET mock exams and honest performance analysis — built for Maharashtra’s future
              engineers, by Aimers Path.
            </p>
            <p className="mt-5 inline-flex items-center gap-2 rounded-full border border-line-strong bg-card px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-ink-soft">
              <span className="h-1.5 w-1.5 rounded-full bg-warn" aria-hidden="true" />
              Proposed 2027 cycle · dates &amp; prices may be refined
            </p>
          </div>
          {columns.map((col) => (
            <nav key={col.title} className="lg:col-span-2" aria-label={col.title}>
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-faint">{col.title}</h3>
              <ul className="mt-3 space-y-2.5">
                {col.links.map((l) =>
                  l.placeholder ? (
                    <li key={l.label}>
                      <span className="text-sm text-ink-faint" aria-disabled="true" title="Coming soon — placeholder destination">
                        {l.label} <span className="text-[10px] uppercase tracking-wide align-super">soon</span>
                      </span>
                    </li>
                  ) : (
                    <li key={l.label}>
                      <a href={l.href} className="text-sm text-ink-soft hover:text-ink transition-colors" {...(l.href.startsWith('http') ? { target: '_blank', rel: 'noopener noreferrer' } : {})}>
                        {l.label}
                      </a>
                    </li>
                  ),
                )}
              </ul>
            </nav>
          ))}
        </div>
        <div className="mt-12 flex flex-col gap-3 border-t border-line pt-6 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-ink-faint">© 2027 Aimers Path. TestHub is a product of Aimers Path.</p>
          <p className="text-[11px] leading-relaxed text-ink-faint max-w-md sm:text-right">
            TestHub ranks and percentiles are relative to eligible TestHub participants only — never an official
            MHT-CET prediction. “Soon” links are placeholders, not live destinations.
          </p>
        </div>
      </div>
    </footer>
  )
}
