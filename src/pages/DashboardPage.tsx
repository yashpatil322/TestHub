import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth-context'
import { api, type AnalyticsData, type Recommendation } from '../lib/api'

export function DashboardPage() {
  const { user, loading, session } = useAuth()
  const token = session?.access_token
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [recommendations, setRecommendations] = useState<Recommendation[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!user) return
    let cancelled = false

    Promise.all([
      api.getAnalytics(token),
      api.getRecommendations(token),
    ])
      .then(([analyticsData, recsData]) => {
        if (!cancelled) {
          setAnalytics(analyticsData)
          setRecommendations(recsData.recommendations || [])
        }
      })
      .catch((e) => {
        if (!cancelled) setError(String(e.message || e))
      })

    return () => { cancelled = true }
  }, [user, token])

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

  const displayName = user.user_metadata?.display_name ?? user.email?.split('@')[0] ?? 'Student'

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-8 max-w-7xl mx-auto">
      {/* Welcome header */}
      <div className="mb-8">
        <h1 className="font-display text-3xl font-semibold text-ink">
          Welcome back, {displayName}
        </h1>
        <p className="mt-1 text-sm text-ink-soft">
          Continue your MHT-CET preparation journey.
        </p>
      </div>

      {error && (
        <div className="mb-6 rounded-lg border border-warn/40 bg-warn/5 px-4 py-3">
          <p className="text-sm text-warn">{error}</p>
        </div>
      )}

      {/* Quick start actions */}
      <section className="mb-8">
        <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent mb-4">
          Quick start
        </h2>
        <div className="grid gap-4 sm:grid-cols-3">
          <a
            href="#/practice"
            className="group rounded-xl border border-line bg-card p-6 card-shadow hover:border-accent transition-colors"
          >
            <div className="mb-3 w-10 h-10 rounded-lg bg-accent-soft flex items-center justify-center text-accent group-hover:bg-accent group-hover:text-white transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </div>
            <h3 className="font-semibold text-ink mb-1">Practice questions</h3>
            <p className="text-sm text-ink-soft">Focus on specific topics and build mastery</p>
          </a>

          <a
            href="#/generate"
            className="group rounded-xl border border-line bg-card p-6 card-shadow hover:border-accent transition-colors"
          >
            <div className="mb-3 w-10 h-10 rounded-lg bg-good-soft flex items-center justify-center text-good group-hover:bg-good group-hover:text-white transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 002-2m0 0v2a2 2 0 01-2 2h-2m4 0h2a2 2 0 012 2v2m0 0a2 2 0 104 0m-4 0v-2m-4 4H6a2 2 0 01-2-2v-2m16-6a2 2 0 002-2m0 0v2a2 2 0 01-2 2h-2m-8-4a2 2 0 00-2-2m0 0V8a2 2 0 01-2-2H4" />
              </svg>
            </div>
            <h3 className="font-semibold text-ink mb-1">Generate test</h3>
            <p className="text-sm text-ink-soft">Create custom mock tests and drills</p>
          </a>

          <a
            href="#/analytics"
            className="group rounded-xl border border-line bg-card p-6 card-shadow hover:border-accent transition-colors"
          >
            <div className="mb-3 w-10 h-10 rounded-lg bg-warn/10 flex items-center justify-center text-warn group-hover:bg-warn group-hover:text-white transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            </div>
            <h3 className="font-semibold text-ink mb-1">View analytics</h3>
            <p className="text-sm text-ink-soft">Track progress and weak topics</p>
          </a>
        </div>
      </section>

      {/* Study progress summary */}
      {analytics && analytics.total_attempts > 0 && (
        <section className="mb-8">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent mb-4">
            Your progress
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
              <p className="font-display text-2xl font-semibold text-ink">{analytics.total_attempts}</p>
              <p className="mt-1 text-xs text-ink-faint">Tests completed</p>
            </div>
            <div className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
              <p className="font-display text-2xl font-semibold text-ink">{analytics.total_questions}</p>
              <p className="mt-1 text-xs text-ink-faint">Questions attempted</p>
            </div>
            <div className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
              <p className="font-display text-2xl font-semibold text-good">
                {analytics.total_questions > 0 ? Math.round((analytics.total_score / analytics.total_questions) * 100) : 0}%
              </p>
              <p className="mt-1 text-xs text-ink-faint">Overall accuracy</p>
            </div>
          </div>
        </section>
      )}

      {/* Recommendations */}
      {recommendations.length > 0 && (
        <section className="mb-8">
          <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent mb-4">
            Recommended for you
          </h2>
          <div className="space-y-3">
            {recommendations.slice(0, 3).map((rec) => (
              <div key={rec.recommendation_id} className="rounded-lg border border-line bg-card p-4 card-shadow">
                <div className="flex items-start gap-3">
                  <div className="mt-0.5 w-8 h-8 rounded-full bg-accent-soft flex items-center justify-center flex-shrink-0">
                    <span className="text-sm font-semibold text-accent">
                      {rec.priority >= 80 ? '!' : rec.priority >= 50 ? '~' : '○'}
                    </span>
                  </div>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-ink">{rec.reason}</p>
                    <p className="mt-1 text-xs text-ink-faint">
                      {rec.subject && `${rec.subject} • `}
                      {rec.topic_slug && `${rec.topic_slug.replace(/-/g, ' ')} • `}
                      Priority: {rec.priority}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Empty state */}
      {!analytics || analytics.total_attempts === 0 ? (
        <section className="rounded-xl border border-dashed border-line-strong bg-card/50 p-12 text-center">
          <div className="mx-auto mb-4 w-16 h-16 rounded-full bg-accent-soft flex items-center justify-center">
            <svg className="w-8 h-8 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
            </svg>
          </div>
          <h3 className="font-display text-lg font-semibold text-ink mb-2">Start your first practice session</h3>
          <p className="text-sm text-ink-soft mb-6 max-w-md mx-auto">
            Begin with a quick practice test to assess your current level and get personalized recommendations.
          </p>
          <a
            href="#/practice"
            className="inline-block rounded-lg bg-accent px-6 py-2.5 text-sm font-semibold text-white hover:bg-accent-deep transition-colors"
          >
            Start practicing
          </a>
        </section>
      ) : null}
    </div>
  )
}