import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth-context'
import { generateAnalytics } from '../lib/ai-tutor'
import type { AnalyticsData } from '../lib/ai-tutor'

export function AnalyticsDashboard() {
  const { user } = useAuth()
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadAnalytics()
  }, [])

  async function loadAnalytics() {
    if (!user || !supabase) return

    setLoading(true)

    // Fetch attempts and questions
    const { data: attempts } = await supabase
      .from('attempts')
      .select('*')
      .eq('student_id', user.id)

    const { data: questions } = await supabase
      .from('questions')
      .select('*')
      .in('question_id', attempts?.map(a => a.question_id) || [])

    if (attempts && questions) {
      const data = await generateAnalytics(attempts, questions)
      setAnalytics(data)
    }

    setLoading(false)
  }

  if (loading) {
    return <div className="p-6">Loading analytics...</div>
  }

  if (!analytics || analytics.totalQuestions === 0) {
    return (
      <div className="p-6 text-center text-gray-600">
        <p className="text-lg font-medium">No data yet</p>
        <p className="text-sm mt-2">Start practicing to see your analytics</p>
      </div>
    )
  }

  return (
    <div className="max-w-6xl mx-auto p-6">
      <h2 className="text-2xl font-bold mb-6">Your Analytics</h2>

      {/* Overall Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
        <div className="bg-white rounded-lg shadow p-6">
          <p className="text-sm text-gray-600 mb-1">Total Questions</p>
          <p className="text-3xl font-bold text-gray-900">{analytics.totalQuestions}</p>
        </div>

        <div className="bg-white rounded-lg shadow p-6">
          <p className="text-sm text-gray-600 mb-1">Correct Answers</p>
          <p className="text-3xl font-bold text-green-600">{analytics.correctAnswers}</p>
        </div>

        <div className="bg-white rounded-lg shadow p-6">
          <p className="text-sm text-gray-600 mb-1">Accuracy</p>
          <p className={`text-3xl font-bold ${
            analytics.accuracy >= 80 ? 'text-green-600' :
            analytics.accuracy >= 60 ? 'text-yellow-600' :
            'text-red-600'
          }`}>
            {analytics.accuracy}%
          </p>
        </div>
      </div>

      {/* Topic Breakdown */}
      <div className="bg-white rounded-lg shadow p-6 mb-6">
        <h3 className="text-lg font-bold mb-4">Performance by Subject</h3>
        <div className="space-y-3">
          {Object.entries(analytics.topicBreakdown).map(([subject, stats]) => {
            const percentage = Math.round((stats.correct / stats.total) * 100)
            return (
              <div key={subject}>
                <div className="flex justify-between mb-1">
                  <span className="font-medium">{subject}</span>
                  <span className="text-sm text-gray-600">
                    {stats.correct}/{stats.total} ({percentage}%)
                  </span>
                </div>
                <div className="w-full bg-gray-200 rounded-full h-2">
                  <div
                    className={`h-2 rounded-full ${
                      percentage >= 80 ? 'bg-green-500' :
                      percentage >= 60 ? 'bg-yellow-500' :
                      'bg-red-500'
                    }`}
                    style={{ width: `${percentage}%` }}
                  />
                </div>
              </div>
            )
          })}
        </div>
      </div>

      {/* Strengths & Weaknesses */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-6">
        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-bold mb-3 text-green-700">💪 Strong Areas</h3>
          {analytics.strongTopics.length > 0 ? (
            <ul className="space-y-2">
              {analytics.strongTopics.map(topic => (
                <li key={topic} className="flex items-center text-gray-700">
                  <span className="text-green-600 mr-2">✓</span>
                  {topic}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-gray-500 text-sm">No strong areas yet</p>
          )}
        </div>

        <div className="bg-white rounded-lg shadow p-6">
          <h3 className="text-lg font-bold mb-3 text-red-700">⚠️ Needs Improvement</h3>
          {analytics.weakTopics.length > 0 ? (
            <ul className="space-y-2">
              {analytics.weakTopics.map(topic => (
                <li key={topic} className="flex items-center text-gray-700">
                  <span className="text-red-600 mr-2">!</span>
                  {topic}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-gray-500 text-sm">No weak areas detected</p>
          )}
        </div>
      </div>

      {/* AI Recommendations */}
      <div className="bg-white rounded-lg shadow p-6">
        <h3 className="text-lg font-bold mb-4">📚 Personalized Recommendations</h3>
        <ul className="space-y-3">
          {analytics.recommendations.map((rec, idx) => (
            <li key={idx} className="flex items-start">
              <span className="text-blue-600 mr-3 mt-1">→</span>
              <span className="text-gray-700">{rec}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  )
}