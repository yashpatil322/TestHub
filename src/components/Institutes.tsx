import { useState } from 'react'
import { useReveal, useInquiryForm } from './Reveal'

const BENEFITS = [
  { title: 'Full-batch access', body: 'Every enrolled student gets the complete TestHub series — no per-seat licensing headaches for faculty.' },
  { title: 'Common mock schedule', body: 'Run the same mocks across batches on the same dates, then review a shared paper together in class.' },
  { title: 'Batch-level reports', body: 'See where the batch stands — chapter-wise accuracy, time sinks, and questions the whole group missed.' },
  { title: 'Honest benchmarking', body: 'Compare your students against real, participating TestHub students — never against invented numbers.' },
]

export function Institutes() {
  const ref = useReveal<HTMLElement>()
  const { state, form, setForm, submit, reset } = useInquiryForm()
  const [touched, setTouched] = useState(false)
  const valid = form.name.trim().length > 1 && form.contact.trim().length > 4 && form.org.trim().length > 1 && form.consent

  return (
    <section ref={ref} id="institutes" className="border-b border-line bg-ink text-paper" aria-labelledby="inst-title">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-16 sm:py-20 lg:py-24">
        <div className="grid gap-12 lg:grid-cols-2 lg:gap-16">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9DB4FF]">For coaching institutes</p>
            <h2 id="inst-title" className="font-display mt-3 text-3xl sm:text-4xl lg:text-5xl font-semibold tracking-tight leading-[1.08]">
              One common paper.<br />One honest benchmark.
            </h2>
            <p className="mt-5 max-w-lg text-base leading-relaxed text-paper/85">
              TestHub Institutional is built for batches, not individuals — so your faculty can run a shared mock
              calendar, review the same paper, and see exactly where the batch needs intervention.
            </p>
            <ul className="mt-8 grid gap-4 sm:grid-cols-2">
              {BENEFITS.map((b) => (
                <li key={b.title} className="rounded-xl border border-paper/15 bg-paper/5 p-5">
                  <svg className="text-[#4ADE97]" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <rect x="3" y="4" width="18" height="16" rx="2" /><line x1="8" y1="9" x2="16" y2="9" /><line x1="8" y1="13" x2="12" y2="13" />
                  </svg>
                  <h3 className="mt-3 text-sm sm:text-base font-semibold">{b.title}</h3>
                  <p className="mt-1.5 text-xs sm:text-[13px] leading-relaxed text-paper/75">{b.body}</p>
                </li>
              ))}
            </ul>
            <p className="mt-6 max-w-md text-[11px] leading-relaxed text-paper/55">
              Institutional packages are customized to batch size and include onboarding support. Pricing is shared
              privately after the demo — we do not publish wholesale rates or commission terms on this page, and no
              purchase is compulsory.
            </p>
          </div>

          {/* Inquiry form */}
          <form
            onSubmit={(e) => { setTouched(true); submit(e) }}
            noValidate
            className="rounded-xl border border-paper/15 bg-[#16223C] p-6 sm:p-8 self-start"
            aria-labelledby="inst-form-title"
          >
            {state === 'done' ? (
              <div role="status" className="py-8 text-center">
                <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-good/20 text-[#4ADE97]">
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 10" /></svg>
                </span>
                <h3 className="font-display mt-5 text-2xl font-semibold">Request received</h3>
                <p className="mx-auto mt-2 max-w-sm text-sm text-paper/80 leading-relaxed">
                  Thank you, {form.name.trim().split(' ')[0] || 'there'} — the TestHub team will reach out to
                  schedule your institutional demo for {form.org.trim() || 'your institute'}.
                </p>
                <p className="mt-3 text-[11px] text-paper/50">Demo only — nothing has been transmitted or stored.</p>
                <button type="button" onClick={reset} className="mt-5 text-xs font-semibold text-[#9DB4FF] underline underline-offset-2 hover:text-paper">
                  Submit another enquiry
                </button>
              </div>
            ) : (
              <>
                <h3 id="inst-form-title" className="font-display text-xl sm:text-2xl font-semibold">Request Institutional Demo</h3>
                <p className="mt-1.5 text-xs sm:text-sm text-paper/70">A 30-minute walkthrough of the batch reports, calendar and setup — no commitment.</p>
                <div className="mt-6 space-y-4">
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <label htmlFor="inst-name" className="text-[11px] font-medium uppercase tracking-wide text-paper/70">Your name</label>
                      <input id="inst-name" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })}
                        className="mt-1 w-full rounded-md border border-paper/20 bg-paper/5 px-3 py-2.5 text-sm text-paper placeholder-paper/35 focus:border-[#7C9BFF] focus:outline-none" placeholder="Prof. Mehta" autoComplete="name" />
                    </div>
                    <div>
                      <label htmlFor="inst-org" className="text-[11px] font-medium uppercase tracking-wide text-paper/70">Institute</label>
                      <input id="inst-org" required value={form.org} onChange={(e) => setForm({ ...form, org: e.target.value })}
                        className="mt-1 w-full rounded-md border border-paper/20 bg-paper/5 px-3 py-2.5 text-sm text-paper placeholder-paper/35 focus:border-[#7C9BFF] focus:outline-none" placeholder="Shree Coaching Classes" autoComplete="organization" />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="inst-contact" className="text-[11px] font-medium uppercase tracking-wide text-paper/70">Work email or phone</label>
                    <input id="inst-contact" required value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })}
                      className="mt-1 w-full rounded-md border border-paper/20 bg-paper/5 px-3 py-2.5 text-sm text-paper placeholder-paper/35 focus:border-[#7C9BFF] focus:outline-none" placeholder="director@institute.in" autoComplete="email" />
                  </div>
                  <div>
                    <label htmlFor="inst-msg" className="text-[11px] font-medium uppercase tracking-wide text-paper/70">Batch size &amp; anything we should know <span className="normal-case text-paper/45">(optional)</span></label>
                    <textarea id="inst-msg" rows={3} value={form.message} onChange={(e) => setForm({ ...form, message: e.target.value })}
                      className="mt-1 w-full rounded-md border border-paper/20 bg-paper/5 px-3 py-2.5 text-sm text-paper placeholder-paper/35 focus:border-[#7C9BFF] focus:outline-none" placeholder="e.g. 2 batches of ~60 students each, targeting MHT-CET 2027…" />
                  </div>
                  <label className="flex items-start gap-2 text-[11px] leading-snug text-paper/70">
                    <input type="checkbox" checked={form.consent} onChange={(e) => setForm({ ...form, consent: e.target.checked })}
                      className="mt-0.5 h-4 w-4 accent-[#2456E6]" />
                    I agree to be contacted by the TestHub team about the institutional demo. No other marketing.
                  </label>
                  {touched && !valid && (
                    <p role="alert" className="text-[11px] font-medium text-[#FFB4A8]">Please fill in name, institute, a reachable contact, and the consent checkbox.</p>
                  )}
                  <button type="submit"
                    className="w-full rounded-md bg-paper px-4 py-3 text-sm font-semibold text-ink hover:bg-white transition-colors">
                    Request Institutional Demo
                  </button>
                  <p className="text-[10px] text-paper/45">Demo form — details stay in your browser and are never sent. Institutional packages are customized to batch size.</p>
                </div>
              </>
            )}
          </form>
        </div>
      </div>
    </section>
  )
}
