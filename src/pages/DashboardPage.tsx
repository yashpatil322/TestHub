import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth-context'
import { api, type BankStats } from '../lib/api'

export function DashboardPage() {
  const { user, loading, signOut } = useAuth()
  const [stats, setStats] = useState<BankStats | null>(null)
  const [statsError, setStatsError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false
    api.bankStats()
      .then((d) => { if (!cancelled) setStats(d) })
      .catch((e) => { if (!cancelled) setStatsError(String(e.message || e)) })
    return () => { cancelled = true }
  }, [user])

  if (loading) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-ink-soft">Loading…</p>
      </div>
    )
  }

  if (!user) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md rounded-xl border border-line bg-card p-8 card-shadow text-center">
          <p className="text-sm text-ink-soft">You must be signed in to view this page.</p>
          <a href="#/login" className="mt-4 inline-block text-sm font-semibold text-accent hover:underline">
            Go to sign in
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen">
      {/* Header */}
      <header className="border-b border-line bg-paper/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <a href="#/" className="font-display text-xl font-semibold text-ink hover:text-accent transition-colors">
            TestHub
          </a>
          <div className="flex items-center gap-4">
            <span className="hidden sm:block text-sm text-ink-soft">{user.email}</span>
            <button
              type="button"
              onClick={() => { signOut(); window.location.hash = '#/login' }}
              className="rounded-md border border-line-strong px-4 py-2 text-sm font-semibold text-ink hover:border-ink transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      <main className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12">
        <div className="mb-8">
          <h1 className="font-display text-3xl font-semibold text-ink">Dashboard</h1>
          <p className="mt-1 text-sm text-ink-soft">Welcome back, {user.user_metadata?.display_name ?? user.email}.</p>
        </div>

        {/* Bank stats */}
        <section aria-labelledby="dash-stats-title">
          <h2 id="dash-stats-title" className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent mb-4">
            Question bank
          </h2>

          {statsError && (
            <p role="alert" className="rounded-md border border-warn/40 bg-warn/5 px-4 py-3 text-sm text-warn mb-6">
              Could not load bank stats: {statsError}
            </p>
          )}

          {!stats && !statsError && (
            <p className="text-sm text-ink-soft">Loading bank stats…</p>
          )}

          {stats && (
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
              {[
                { v: stats.papers, k: 'Papers extracted' },
                { v: stats.questions.toLocaleString('en-IN'), k: 'Questions extracted' },
                { v: `${stats.optionCoverage}%`, k: 'With 4 options' },
                { v: '0', k: 'Verified answers' },
              ].map((s, i) => (
                <div key={i} className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
                  <p className="font-display text-2xl sm:text-3xl font-semibold text-ink">{s.v}</p>
                  <p className="mt-1 text-[10px] sm:text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                    {s.k}
                  </p>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Quick links */}
        <section className="mt-12">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent mb-4">Practice</h2>
          <div className="flex flex-wrap gap-3">
            <a
              href="#/practice"
              className="rounded-lg bg-ink px-5 py-2.5 text-sm font-semibold text-paper hover:bg-accent-deep transition-colors"
            >
              Start practice
            </a>
            <a
              href="#/bank"
              className="rounded-lg border border-line-strong px-5 py-2.5 text-sm font-semibold text-ink hover:border-ink transition-colors"
            >
              View bank status
            </a>
          </div>
        </section>
      </main>
    </div>
  )
}