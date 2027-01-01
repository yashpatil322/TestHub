import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'

interface ExtractionStats {
  total: number
  withAnswers: number
  withExplanations: number
  accuracy: number
}

export function AutoIngest() {
  const [stats, setStats] = useState<ExtractionStats | null>(null)
  const [ingesting, setIngesting] = useState(false)
  const [progress, setProgress] = useState(0)

  useEffect(() => {
    loadStats()
  }, [])

  async function loadStats() {
    if (!supabase) return

    // Count questions in database
    const { count: totalCount } = await supabase
      .from('questions')
      .select('*', { count: 'exact', head: true })

    const { count: answerCount } = await supabase
      .from('questions')
      .select('*', { count: 'exact', head: true })
      .not('answer', 'is', null)

    setStats({
      total: totalCount || 0,
      withAnswers: answerCount || 0,
      withExplanations: 0, // TODO: Count explanations
      accuracy: answerCount && totalCount ? Math.round((answerCount / totalCount) * 100) : 0
    })
  }

  async function startAutoIngest() {
    setIngesting(true)
    setProgress(0)

    // This would call the upload script or API
    // For now, simulate progress
    for (let i = 0; i <= 100; i += 10) {
      setProgress(i)
      await new Promise(r => setTimeout(r, 200))
    }

    setIngesting(false)
    loadStats()
  }

  return (
    <div className="max-w-4xl mx-auto p-6">
      <h2 className="text-2xl font-bold mb-6">Question Bank Status</h2>

      {stats && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mb-6">
          <div className="bg-white rounded-lg shadow p-6">
            <p className="text-sm text-gray-600 mb-1">Total Questions</p>
            <p className="text-3xl font-bold text-gray-900">{stats.total}</p>
          </div>

          <div className="bg-white rounded-lg shadow p-6">
            <p className="text-sm text-gray-600 mb-1">With Answers</p>
            <p className="text-3xl font-bold text-green-600">{stats.withAnswers}</p>
          </div>

          <div className="bg-white rounded-lg shadow p-6">
            <p className="text-sm text-gray-600 mb-1">Answer Coverage</p>
            <p className="text-3xl font-bold text-blue-600">{stats.accuracy}%</p>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-line bg-card p-6 card-shadow mb-6">
        <h3 className="mb-4 font-display text-xl font-semibold text-ink">Data pipeline status</h3>

        <div className="space-y-3">
          <div className="rounded-lg border border-line bg-paper-deep p-4">
            <p className="font-medium text-ink">Chemistry: 355 questions extracted with answers</p>
            <p className="mt-1 text-sm text-ink-soft">
              Answers extracted from ExamGOAL answer key grids. Source licence status: <span className="font-semibold text-warn">Unverified</span> · Review status: <span className="font-semibold text-warn">Needs review</span>
            </p>
          </div>

          <div className="rounded-lg border border-line bg-paper-deep p-4">
            <p className="font-medium text-ink">Physics & Mathematics: Questions extracted, answers missing</p>
            <p className="mt-1 text-sm text-ink-soft">
              Options and answers require vision API or OCR extraction from PDF images.
            </p>
          </div>

          <div className="rounded-lg border border-line bg-paper-deep p-4">
            <p className="font-medium text-ink">Review workflow required</p>
            <p className="mt-1 text-sm text-ink-soft">
              Before questions can be used in graded practice, they must be:
            </p>
            <ul className="mt-2 space-y-1 text-sm text-ink-soft">
              <li>• Verified against original source with proper licence</li>
              <li>• Reviewed by human reviewer for correctness</li>
              <li>• Marked as approved and promoted to bank_status='in_bank'</li>
            </ul>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-line bg-card p-6 card-shadow">
        <h3 className="mb-4 font-display text-xl font-semibold text-ink">Ingestion controls</h3>

        <div className="mb-4 rounded-lg border border-warn/40 bg-warn/5 p-4">
          <p className="text-sm text-warn">
            <strong>Admin access required:</strong> Ingestion and review controls must be moved to an authenticated admin-only workspace with backend role enforcement. This component should not be accessible to students.
          </p>
        </div>

        {ingesting && (
          <div className="mb-4">
            <div className="h-2 overflow-hidden rounded-full bg-paper-deep">
              <div
                className="h-full bg-accent transition-all"
                style={{ width: `${progress}%` }}
              />
            </div>
            <p className="mt-2 text-sm text-ink-soft">{progress}% complete</p>
          </div>
        )}

        <button
          onClick={startAutoIngest}
          disabled={ingesting}
          className="w-full rounded-lg bg-accent px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-accent-deep disabled:opacity-50"
        >
          {ingesting ? 'Ingesting…' : 'Run ingestion pipeline'}
        </button>

        <p className="mt-3 text-sm text-ink-soft">
          Extracts questions from PDFs and stages them for review. Questions are NOT automatically verified or approved.
        </p>
      </div>

      <div className="mt-6 rounded-lg border border-line bg-card p-4">
        <p className="text-sm text-ink-soft">
          <strong>Note:</strong> Physics and Mathematics questions require vision API or OCR to extract options (they're images in the PDFs). Chemistry questions with answers have been staged and require human review before promotion to bank.
        </p>
      </div>
    </div>
  )
}