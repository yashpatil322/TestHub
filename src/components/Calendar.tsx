import { useState } from 'react'
import { CALENDAR_2027, GRAND_MOCK, SCHEDULE_FOOTNOTE } from '../data/site'
import { useReveal, useInquiryForm } from './Reveal'

export function Calendar() {
  const ref = useReveal<HTMLElement>()
  const { state, form, setForm, submit, reset } = useInquiryForm()
  const [touched, setTouched] = useState(false)

  const valid = form.name.trim().length > 1 && form.contact.trim().length > 4 && form.consent

  return (
    <section ref={ref} id="calendar" className="border-b border-line bg-paper-deep/40" aria-labelledby="cal-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div className="max-w-2xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Proposed 2027 schedule</p>
            <h2 id="cal-title" className="font-display mt-3 text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight text-ink">
              The 2027 mock calendar
            </h2>
          </div>
          <p className="max-w-sm text-sm text-ink-soft leading-relaxed">
            Two mock windows and one open grand finale. Dates below are proposed and configurable — final
            confirmation will follow the 2027 CET calendar.
          </p>
        </div>

        {/* Timeline */}
        <ol className="mt-12 grid gap-6 sm:grid-cols-2 lg:gap-8">
          {CALENDAR_2027.filter((w) => w.kind !== 'grand').map((w, i) => (
            <li key={w.id} className="reveal relative rounded-xl border border-line bg-card p-6 card-shadow" style={{ transitionDelay: `${i * 120}ms` }}>
              <div className="flex items-center gap-3">
                <span className="flex h-9 w-9 items-center justify-center rounded-full border border-accent bg-accent-soft font-mono2 text-xs font-semibold text-accent-deep">
                  {String(i + 1).padStart(2, '0')}
                </span>
                <p className="font-mono2 text-xs sm:text-sm font-medium text-ink-soft">{w.window}</p>
              </div>
              <h3 className="font-display mt-4 text-2xl font-semibold text-ink">{w.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-ink-soft">{w.detail}</p>
            </li>
          ))}
        </ol>

        {/* Grand Mock featured banner */}
        <div id="grand-mock" className="reveal mt-6 overflow-hidden rounded-xl border border-ink bg-ink text-paper card-shadow">
          <div className="grid md:grid-cols-5">
            <div className="md:col-span-3 p-6 sm:p-8">
              <span className="inline-flex items-center gap-2 rounded-full border border-paper/25 bg-paper/5 px-3 py-1 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9DB4FF]">
                <span className="h-1.5 w-1.5 rounded-full bg-[#7C9BFF] pulse-dot" aria-hidden="true" />
                Free · Open to everyone
              </span>
              <h3 className="font-display mt-4 text-3xl sm:text-4xl font-semibold tracking-tight">
                {GRAND_MOCK.name}
              </h3>
              <p className="mt-1 font-mono2 text-sm sm:text-base text-[#9DB4FF]">{GRAND_MOCK.date}</p>
              <p className="mt-4 max-w-lg text-sm sm:text-base leading-relaxed text-paper/85">{GRAND_MOCK.blurb}</p>
              <p className="mt-4 text-[11px] text-paper/55">Registration opens soon. One seat per student; results published after the official answer key release.</p>
            </div>

            <form className="md:col-span-2 border-t md:border-t-0 md:border-l border-paper/15 bg-[#16223C] p-6 sm:p-8" onSubmit={(e) => { setTouched(true); submit(e) }} noValidate>
              {state === 'done' ? (
                <div role="status" className="flex h-full flex-col items-start justify-center">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-good/20 text-[#4ADE97]">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 10" /></svg>
                  </span>
                  <h4 className="font-display mt-4 text-xl font-semibold">You’re on the list</h4>
                  <p className="mt-2 text-sm text-paper/80 leading-relaxed">
                    Thanks, {form.name.trim().split(' ')[0] || 'student'}. We’ve noted your interest for the {GRAND_MOCK.date} Grand Mock.
                    Registration details will be sent to the contact you provided once registrations open.
                  </p>
                  <p className="mt-3 text-[11px] text-paper/50">Demo only — nothing has been transmitted or stored.</p>
                  <button type="button" onClick={reset} className="mt-4 text-xs font-semibold text-[#9DB4FF] underline underline-offset-2 hover:text-paper">
                    Register another student
                  </button>
                </div>
              ) : (
                <>
                  <h4 className="text-sm sm:text-base font-semibold">Get notified when registration opens</h4>
                  <div className="mt-4 space-y-3">
                    <div>
                      <label htmlFor="gm-name" className="text-[11px] font-medium uppercase tracking-wide text-paper/70">Full name</label>
                      <input id="gm-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                        className="mt-1 w-full rounded-md border border-paper/20 bg-paper/5 px-3 py-2.5 text-sm text-paper placeholder-paper/35 focus:border-[#7C9BFF] focus:outline-none" placeholder="Aarav Sharma" autoComplete="name" />
                    </div>
                    <div>
                      <label htmlFor="gm-contact" className="text-[11px] font-medium uppercase tracking-wide text-paper/70">Email or phone</label>
                      <input id="gm-contact" required value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })}
                        className="mt-1 w-full rounded-md border border-paper/20 bg-paper/5 px-3 py-2.5 text-sm text-paper placeholder-paper/35 focus:border-[#7C9BFF] focus:outline-none" placeholder="you@example.com" autoComplete="email" />
                    </div>
                    <label className="flex items-start gap-2 text-[11px] leading-snug text-paper/70">
                      <input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })}
                        className="mt-0.5 h-4 w-4 accent-[#2456E6]" />
                      I agree to be contacted about the Grand Mock and TestHub launch updates. No other marketing.
                    </label>
                    {touched && !valid && (
                      <p role="alert" className="text-[11px] font-medium text-[#FFB4A8]">Please fill in your name, a reachable contact, and the consent checkbox.</p>
                    )}
                    <button type="submit"
                      className="w-full rounded-md bg-accent px-4 py-3 text-sm font-semibold text-white hover:bg-accent-deep transition-colors">
                      {GRAND_MOCK.cta}
                    </button>
                    <p className="text-[10px] text-paper/45">Demo form — details stay in your browser and are never sent.</p>
                  </div>
                </>
              )}
            </form>
          </div>
        </div>

        <p className="mt-6 text-[11px] text-ink-faint">{SCHEDULE_FOOTNOTE}</p>
      </div>
    </section>
  )
}
