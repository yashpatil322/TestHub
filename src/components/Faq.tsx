import { useState } from 'react'
import { FAQS } from '../data/site'
import { useReveal } from './Reveal'

export function Faq() {
  const ref = useReveal<HTMLElement>()
  const [open, setOpen] = useState<number>(0)

  return (
    <section ref={ref} id="faq" className="border-b border-line bg-paper-deep/40" aria-labelledby="faq-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-5 lg:gap-16">
          <div className="lg:col-span-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">FAQ</p>
            <h2 id="faq-title" className="font-display mt-3 text-3xl sm:text-4xl font-semibold tracking-tight text-ink">
              Straight answers, before you ask
            </h2>
            <p className="mt-4 max-w-sm text-base leading-relaxed text-ink-soft">
              Everything we can responsibly tell you before launch — including what we have not decided yet.
            </p>
          </div>
          <div className="lg:col-span-3">
            <div className="divide-y divide-line rounded-xl border border-line bg-card card-shadow">
              {FAQS.map((item, i) => {
                const isOpen = open === i
                const panelId = `faq-panel-${i}`
                const buttonId = `faq-button-${i}`
                return (
                  <div key={i}>
                    <h3>
                      <button
                        id={buttonId}
                        aria-expanded={isOpen}
                        aria-controls={panelId}
                        onClick={() => setOpen(isOpen ? -1 : i)}
                        className="flex w-full items-center justify-between gap-6 px-5 sm:px-6 py-5 text-left"
                      >
                        <span className="text-sm sm:text-base font-semibold text-ink">{item.q}</span>
                        <span className={`shrink-0 text-ink-soft transition-transform duration-300 ${isOpen ? 'rotate-45' : ''}`} aria-hidden="true">
                          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19" /><line x1="5" y1="12" x2="19" y2="12" /></svg>
                        </span>
                      </button>
                    </h3>
                    {isOpen && (
                      <div id={panelId} role="region" aria-labelledby={buttonId} className="px-5 sm:px-6 pb-5 -mt-1">
                        <p className="text-sm leading-relaxed text-ink-soft max-w-2xl">{item.a}</p>
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
