import { ExamPreview } from './ExamPreview'

export function Hero() {
  return (
    <section id="top" className="relative overflow-hidden border-b border-line">
      {/* faint exam-grid watermark */}
      <svg className="pointer-events-none absolute -right-24 top-10 hidden lg:block opacity-[0.16]" width="520" height="520" viewBox="0 0 520 520" aria-hidden="true">
        {Array.from({ length: 8 }).map((_, r) =>
          Array.from({ length: 8 }).map((_, c) => (
            <circle key={`${r}-${c}`} cx={40 + c * 62} cy={40 + r * 62} r="14" fill="none" stroke="#1B2A4A" strokeWidth="2" />
          )),
        )}
      </svg>

      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-12 pb-16 sm:pt-16 sm:pb-20 lg:pt-20 lg:pb-24">
        <div className="grid items-center gap-10 lg:grid-cols-2 lg:gap-14">
          <div>
            <p
              className="rise-in inline-flex items-center gap-2 rounded-full border border-line-strong bg-card px-3 py-1.5 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-soft"
              style={{ animationDelay: '0ms' }}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-accent" aria-hidden="true" />
              MHT-CET 2027 Preparation
            </p>

            <h1
              className="rise-in font-display mt-5 text-[2.5rem] leading-[1.04] font-semibold tracking-tight text-ink sm:text-6xl lg:text-[4.2rem]"
              style={{ animationDelay: '90ms' }}
            >
              Practice with purpose.<br />
              <span className="text-accent">Perform with confidence.</span>
            </h1>

            <p
              className="rise-in mt-6 max-w-md text-base sm:text-lg leading-relaxed text-ink-soft"
              style={{ animationDelay: '180ms' }}
            >
              Realistic exams, meaningful performance insights, and a structured preparation journey for
              Maharashtra’s future engineers.
            </p>

            <div className="rise-in mt-8 flex flex-col sm:flex-row gap-3" style={{ animationDelay: '270ms' }}>
              <a
                href="#pricing"
                className="inline-flex items-center justify-center rounded-md bg-accent px-6 py-3.5 text-sm sm:text-base font-semibold text-white hover:bg-accent-deep transition-colors"
              >
                Explore Test Series
              </a>
              <a
                href="#grand-mock"
                className="inline-flex items-center justify-center rounded-md border border-line-strong bg-card px-6 py-3.5 text-sm sm:text-base font-semibold text-ink hover:border-ink transition-colors"
              >
                Try a Free Mock
              </a>
            </div>

            <dl className="rise-in mt-9 flex flex-wrap gap-x-8 gap-y-4 border-t border-line pt-6" style={{ animationDelay: '360ms' }}>
              {[
                ['15', 'full-length mocks'],
                ['30', 'sectional tests'],
                ['Mar 31', 'free grand mock'],
              ].map(([n, label]) => (
                <div key={label}>
                  <dt className="sr-only">{label}</dt>
                  <dd className="font-display text-2xl sm:text-3xl font-semibold text-ink leading-none">{n}</dd>
                  <dd className="mt-1 text-[10px] sm:text-[11px] font-medium uppercase tracking-[0.12em] text-ink-faint max-w-[9rem]">{label}</dd>
                </div>
              ))}
            </dl>
          </div>

          <div className="rise-in" style={{ animationDelay: '200ms' }}>
            <ExamPreview />
          </div>
        </div>
      </div>
    </section>
  )
}
