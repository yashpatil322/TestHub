import { useState, useEffect } from 'react'
import { useAuth } from '../lib/auth-context'
import { getAnalytics, getRecommendations, getMistakes, type AnalyticsData, type Recommendation, type Mistake } from '../lib/api'

export function AnalyticsPage() {
  const { user, session } = useAuth()
  const token = session?.access_token
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [recommendations, setRecommendations] = useState<Recommendation[]>([])
  const [mistakes, setMistakes] = useState<Mistake[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    async function loadData() {
      if (!user) return

      setLoading(true)
      setError(null)

      try {
        const [analyticsData, recsData, mistakesData] = await Promise.all([
          getAnalytics(token),
          getRecommendations(token),
          getMistakes({ reviewed: false, limit: 20 }, token)
        ])

        setAnalytics(analyticsData)
        setRecommendations(recsData.recommendations || [])
        setMistakes(mistakesData.mistakes || [])
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to load analytics')
      } finally {
        setLoading(false)
      }
    }

    loadData()
  }, [user, token])

  if (!user) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-ink mb-2">Please log in</h1>
          <a href="#/login" className="text-accent hover:underline">Go to login</a>
        </div>
      </div>
    )
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center">
        <div className="text-ink">Loading your analytics…</div>
      </div>
    )
  }

  if (error) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center">
        <div className="text-center max-w-md">
          <h1 className="text-2xl font-bold text-ink mb-2">Unable to load analytics</h1>
          <p className="text-ink-soft mb-4">{error}</p>
          <a href="#/dashboard" className="text-accent hover:underline">Return to dashboard</a>
        </div>
      </div>
    )
  }

  const hasData = analytics && analytics.total_attempts > 0

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-8 max-w-7xl mx-auto">
      {/* Header */}
      <div className="mb-8">
        <h1 className="font-display text-3xl font-semibold text-ink">My Analytics</h1>
        <p className="mt-1 text-sm text-ink-soft">Track your progress and get personalized recommendations</p>
      </div>

      <main className="max-w-7xl mx-auto">
        {!hasData ? (
          /* Empty state */
          <div className="rounded-xl border border-dashed border-line-strong bg-card/50 p-12 text-center">
            <div className="mx-auto mb-4 w-16 h-16 rounded-full bg-accent-soft flex items-center justify-center">
              <svg className="w-8 h-8 text-accent" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
              </svg>
            </div>
            <h2 className="font-display text-xl font-semibold text-ink mb-2">No analytics yet</h2>
            <p className="text-sm text-ink-soft mb-6 max-w-md mx-auto">
              Complete some practice questions to see your performance analytics, topic mastery, and personalized recommendations.
            </p>
            <a
              href="#/practice"
              className="inline-block rounded-lg bg-accent px-6 py-2.5 text-sm font-semibold text-white hover:bg-accent-deep transition-colors"
            >
              Start practicing
            </a>
          </div>
        ) : (
          <>
            {/* Overview stats */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-8">
              <div className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
                <p className="font-display text-2xl font-semibold text-ink">{analytics.total_attempts}</p>
                <p className="mt-1 text-xs text-ink-faint">Tests completed</p>
              </div>
              <div className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
                <p className="font-display text-2xl font-semibold text-ink">{analytics.total_questions}</p>
                <p className="mt-1 text-xs text-ink-faint">Questions answered</p>
              </div>
              <div className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
                <p className="font-display text-2xl font-semibold text-ink">{analytics.total_score.toFixed(0)}</p>
                <p className="mt-1 text-xs text-ink-faint">Total score</p>
              </div>
              <div className="rounded-xl border border-line bg-card px-5 py-4 card-shadow">
                <p className="font-display text-2xl font-semibold text-warn">{analytics.mistakes_awaiting_review}</p>
                <p className="mt-1 text-xs text-ink-faint">Mistakes to review</p>
              </div>
            </div>

            {/* Weak topics */}
            {analytics.weak_topics.length > 0 && (
              <section className="mb-8">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent mb-4">
                  Topics needing practice
                </h2>
                <div className="space-y-3">
                  {analytics.weak_topics.map((topic: any, idx: number) => (
                    <div key={idx} className="rounded-lg border border-line bg-card p-4 card-shadow">
                      <div className="flex items-center justify-between">
                        <div>
                          <div className="font-medium text-ink">{topic.topic_slug.replace(/-/g, ' ')}</div>
                          <div className="text-sm text-ink-soft">{topic.subject}</div>
                        </div>
                        <div className="text-right">
                          <div className="text-2xl font-bold text-warn">
                            {topic.accuracy ? `${(topic.accuracy * 100).toFixed(0)}%` : 'N/A'}
                          </div>
                          <div className="text-xs text-ink-faint">{topic.total_questions} questions</div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Recommendations */}
            {recommendations.length > 0 && (
              <section className="mb-8">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent mb-4">
                  Recommendations
                </h2>
                <div className="space-y-3">
                  {recommendations.map((rec) => (
                    <div key={rec.recommendation_id} className="rounded-lg border border-line bg-card p-4 card-shadow">
                      <div className="flex items-start gap-3">
                        <div className="mt-0.5 w-8 h-8 rounded-full bg-accent-soft flex items-center justify-center flex-shrink-0">
                          <span className="text-sm font-semibold text-accent">
                            {rec.priority >= 80 ? '!' : rec.priority >= 50 ? '~' : '○'}
                          </span>
                        </div>
                        <div className="flex-1">
                          <div className="mb-2 flex items-center gap-2">
                            <span className="inline-block rounded px-2 py-1 text-xs font-medium bg-accent-soft text-accent">
                              {rec.rec_type}
                            </span>
                            {rec.subject && (
                              <span className="text-sm text-ink-soft">{rec.subject}</span>
                            )}
                          </div>
                          <p className="mb-2 text-ink">{rec.reason}</p>
                          <div className="text-xs text-ink-faint">
                            Priority: {rec.priority}/10 · Confidence: {rec.confidence}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Recent mistakes */}
            {mistakes.length > 0 && (
              <section className="mb-8">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent mb-4">
                  Mistakes to review
                </h2>
                <p className="mb-4 text-sm text-ink-soft">
                  Review these questions to reinforce your understanding.
                </p>
                <div className="space-y-3">
                  {mistakes.slice(0, 10).map((mistake) => (
                    <div key={`${mistake.question_id}-${mistake.attempt_id}`} className="rounded-lg border border-line bg-card p-4 card-shadow">
                      <div className="mb-1 text-sm text-ink-faint">
                        {new Date(mistake.answered_at).toLocaleDateString()}
                      </div>
                      <div className="font-medium text-ink">
                        Question ID: {mistake.question_id}
                      </div>
                      <div className="mt-1 text-sm text-ink-soft">
                        Your answer: <span className="text-warn">{mistake.student_response || 'Not answered'}</span>
                        {mistake.correct_answer && (
                          <> · Correct: <span className="text-good">{mistake.correct_answer}</span></>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
