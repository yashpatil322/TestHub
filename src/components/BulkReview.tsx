import { useState, useEffect } from 'react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth-context'
import type { Question } from '../lib/api'

interface ReviewQueueItem {
  question: Question
  selected: boolean
}

export function BulkReview() {
  const { user } = useAuth()
  const [queue, setQueue] = useState<ReviewQueueItem[]>([])
  const [loading, setLoading] = useState(true)
  const [currentIndex, setCurrentIndex] = useState(0)
  const [selectedAnswer, setSelectedAnswer] = useState<string | null>(null)

  useEffect(() => {
    loadQueue()
  }, [])

  async function loadQueue() {
    if (!supabase) return

    setLoading(true)

    // Load questions that need review
    const { data, error } = await supabase
      .from('questions')
      .select('*')
      .eq('review_status', 'needs_review')
      .eq('licence_status', 'unverified')
      .order('created_at', { ascending: true })
      .limit(50)

    if (error) {
      console.error('Failed to load review queue:', error)
      return
    }

    setQueue(data.map(q => ({ question: q, selected: false })))
    setLoading(false)
  }

  async function verifyAndPromote(questionId: string, answer: string) {
    if (!user || !supabase) return

    // Update question with verified answer and promote to bank
    const { error } = await supabase
      .from('questions')
      .update({
        answer: answer,
        answer_verified: true,
        answer_verified_at: new Date().toISOString(),
        answer_verified_by: user.id,
        review_status: 'approved',
        bank_status: 'in_bank'
      })
      .eq('question_id', questionId)

    if (error) {
      console.error('Failed to promote question:', error)
      return false
    }

    // Remove from queue
    setQueue(prev => prev.filter(item => item.question.question_id !== questionId))
    setCurrentIndex(0)
    setSelectedAnswer(null)

    return true
  }

  if (loading) {
    return <div className="p-6">Loading review queue...</div>
  }

  if (queue.length === 0) {
    return (
      <div className="p-6 text-center text-gray-600">
        <p className="text-lg font-medium">No questions pending review</p>
        <p className="text-sm mt-2">All extracted questions have been reviewed</p>
      </div>
    )
  }

  const current = queue[currentIndex]

  return (
    <div className="max-w-4xl mx-auto p-6">
      <div className="mb-6">
        <h2 className="text-2xl font-bold mb-2">Bulk Review</h2>
        <p className="text-gray-600">
          Question {currentIndex + 1} of {queue.length}
        </p>
        <div className="w-full bg-gray-200 rounded-full h-2 mt-2">
          <div
            className="bg-blue-600 h-2 rounded-full transition-all"
            style={{ width: `${((currentIndex + 1) / queue.length) * 100}%` }}
          />
        </div>
      </div>

      <div className="bg-white border rounded-lg p-6 mb-6">
        <div className="mb-4">
          <span className="inline-block bg-yellow-100 text-yellow-800 text-xs font-medium px-2.5 py-0.5 rounded">
            {current.question.subject}
          </span>
          <span className="inline-block bg-gray-100 text-gray-800 text-xs font-medium px-2.5 py-0.5 rounded ml-2">
            {current.question.source_id}
          </span>
        </div>

        <h3 className="text-lg font-medium mb-4">
          {current.question.question_text}
        </h3>

        {current.question.options && current.question.options.length > 0 && (
          <div className="space-y-2 mb-6">
            {current.question.options.map((option, idx) => (
              option && (
                <label
                  key={idx}
                  className={`flex items-center p-3 border rounded-lg cursor-pointer transition-colors ${
                    selectedAnswer === String.fromCharCode(65 + idx)
                      ? 'border-blue-500 bg-blue-50'
                      : 'border-gray-200 hover:border-gray-300'
                  }`}
                >
                  <input
                    type="radio"
                    name="answer"
                    value={String.fromCharCode(65 + idx)}
                    checked={selectedAnswer === String.fromCharCode(65 + idx)}
                    onChange={(e) => setSelectedAnswer(e.target.value)}
                    className="mr-3"
                  />
                  <span className="font-medium mr-2">{String.fromCharCode(65 + idx)}.</span>
                  <span>{option}</span>
                </label>
              )
            ))}
          </div>
        )}

        {current.question.answer && (
          <div className="mb-4 p-3 bg-green-50 border border-green-200 rounded">
            <p className="text-sm text-green-800">
              <strong>Extracted answer:</strong> {current.question.answer}
            </p>
            {current.question.answer_source && (
              <p className="text-xs text-green-600 mt-1">
                Source: {current.question.answer_source}
              </p>
            )}
          </div>
        )}

        <div className="flex gap-3">
          <button
            onClick={() => selectedAnswer && verifyAndPromote(current.question.question_id, selectedAnswer)}
            disabled={!selectedAnswer}
            className="px-4 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Verify & Promote
          </button>

          <button
            onClick={() => {
              setCurrentIndex((prev) => (prev + 1) % queue.length)
              setSelectedAnswer(null)
            }}
            className="px-4 py-2 border border-gray-300 rounded-lg hover:bg-gray-50"
          >
            Skip
          </button>

          <button
            onClick={() => {
              // Mark as rejected
              setQueue(prev => prev.filter(item => item.question.question_id !== current.question.question_id))
              setCurrentIndex(0)
              setSelectedAnswer(null)
            }}
            className="px-4 py-2 border border-red-300 text-red-600 rounded-lg hover:bg-red-50"
          >
            Reject
          </button>
        </div>
      </div>
    </div>
  )
}