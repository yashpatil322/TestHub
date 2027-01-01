import { useState, useEffect } from 'react'
import { useAuth } from '../lib/auth-context'
import { api, type Question, type PracticeSubmitResult } from '../lib/api'

interface PracticeModeProps {
  subject?: string
  limit?: number
}

export function PracticeMode({ subject = 'Chemistry', limit = 20 }: PracticeModeProps) {
  const { user } = useAuth()
  const [questions, setQuestions] = useState<Question[]>([])
  const [currentIndex, setCurrentIndex] = useState(0)
  const [answers, setAnswers] = useState<Record<string, string>>({})
  const [markedForReview, setMarkedForReview] = useState<Set<string>>(new Set())
  const [loading, setLoading] = useState(true)
  const [submitting, setSubmitting] = useState(false)
  const [completed, setCompleted] = useState(false)
  const [result, setResult] = useState<PracticeSubmitResult | null>(null)
  const [timeRemaining, setTimeRemaining] = useState(3600) // 60 minutes in seconds

  useEffect(() => {
    loadQuestions()
  }, [subject])

  // Timer countdown
  useEffect(() => {
    if (completed || loading || questions.length === 0) return

    const timer = setInterval(() => {
      setTimeRemaining((prev) => {
        if (prev <= 1) {
          clearInterval(timer)
          handleSubmit()
          return 0
        }
        return prev - 1
      })
    }, 1000)

    return () => clearInterval(timer)
  }, [completed, loading, questions.length])

  async function loadQuestions() {
    setLoading(true)

    try {
      const response = await api.practiceStart(subject, limit)
      setQuestions(response.questions)
      setTimeRemaining(response.time_limit_minutes ? response.time_limit_minutes * 60 : 3600)
    } catch (error) {
      console.error('Failed to load questions:', error)
    } finally {
      setLoading(false)
    }
  }

  function handleAnswer(answer: string) {
    const questionId = questions[currentIndex].question_id
    setAnswers({ ...answers, [questionId]: answer })

    // Auto-advance after 1.5 seconds
    setTimeout(() => {
      if (currentIndex < questions.length - 1) {
        setCurrentIndex(currentIndex + 1)
      }
    }, 1500)
  }

  function toggleMarkForReview() {
    const questionId = questions[currentIndex].question_id
    const newMarked = new Set(markedForReview)
    if (newMarked.has(questionId)) {
      newMarked.delete(questionId)
    } else {
      newMarked.add(questionId)
    }
    setMarkedForReview(newMarked)
  }

  async function handleSubmit() {
    if (!user || submitting) return

    setSubmitting(true)

    try {
      const response = await api.practiceSubmit(answers)
      setResult(response)
      setCompleted(true)
    } catch (error) {
      console.error('Failed to submit:', error)
    } finally {
      setSubmitting(false)
    }
  }

  if (loading) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 py-8 max-w-7xl mx-auto">
        <div className="text-center py-12">
          <div className="inline-block animate-spin rounded-full h-8 w-8 border-b-2 border-accent mb-4"></div>
          <p className="text-ink-soft">Loading questions…</p>
        </div>
      </div>
    )
  }

  if (questions.length === 0) {
    return (
      <div className="px-4 sm:px-6 lg:px-8 py-8 max-w-7xl mx-auto">
        <div className="rounded-xl border border-dashed border-line-strong bg-card/50 p-12 text-center">
          <p className="mb-2 text-lg font-semibold text-ink">No questions available</p>
          <p className="text-sm text-ink-soft">Questions need to be reviewed and approved before they can be used in practice tests.</p>
        </div>
      </div>
    )
  }

  if (completed && result) {
    const percentage = result.max_score ? Math.round((result.score! / result.max_score) * 100) : 0

    return (
      <div className="px-4 sm:px-6 lg:px-8 py-8 max-w-3xl mx-auto">
        <div className="rounded-xl border border-line bg-card p-8 card-shadow text-center">
          <h2 className="font-display mb-6 text-2xl font-semibold text-ink">Test complete</h2>

          <div className="mb-8">
            <p className="font-display mb-2 text-5xl font-semibold text-accent">{percentage}%</p>
            <p className="text-ink-soft">
              {result.score} out of {result.max_score} correct
            </p>
          </div>

          <div className="mb-8 rounded-lg bg-paper-deep p-4">
            <p className="text-sm text-ink-soft">
              {percentage >= 80 ? 'Excellent work! Keep up the great performance.' :
               percentage >= 60 ? 'Good job! Review your mistakes to improve further.' :
               'Keep practicing. Focus on the topics you found difficult.'}
            </p>
          </div>

          <button
            onClick={() => {
              setCompleted(false)
              setCurrentIndex(0)
              setAnswers({})
              setMarkedForReview(new Set())
              loadQuestions()
            }}
            className="rounded-lg bg-accent px-6 py-2.5 text-sm font-semibold text-white hover:bg-accent-deep transition-colors"
          >
            Start new test
          </button>
        </div>
      </div>
    )
  }

  const currentQuestion = questions[currentIndex]
  const answeredCount = Object.keys(answers).length
  const timeMinutes = Math.floor(timeRemaining / 60)
  const timeSeconds = timeRemaining % 60

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-8 max-w-6xl mx-auto">
      {/* Header with timer and progress */}
      <div className="mb-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-2xl font-semibold text-ink">Practice session</h1>
            <p className="text-sm text-ink-soft">
              Question {currentIndex + 1} of {questions.length} · {answeredCount} answered
            </p>
          </div>
          <div className={`rounded-lg px-4 py-2 font-mono text-lg font-semibold ${
            timeRemaining < 300 ? 'bg-warn/10 text-warn' : 'bg-accent-soft text-accent'
          }`}>
            {timeMinutes}:{timeSeconds.toString().padStart(2, '0')}
          </div>
        </div>

        {/* Progress bar */}
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-paper-deep">
          <div
            className="h-full bg-accent transition-all duration-300"
            style={{ width: `${((currentIndex + 1) / questions.length) * 100}%` }}
          />
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Question area */}
        <div className="lg:col-span-2">
          <div className="rounded-xl border border-line bg-card p-6 card-shadow">
            <div className="mb-6">
              <p className="text-sm font-medium text-accent">{currentQuestion.subject}</p>
              <p className="mt-2 text-lg leading-relaxed text-ink">{currentQuestion.question_text}</p>
            </div>

            {currentQuestion.options && (
              <div className="space-y-3">
                {currentQuestion.options.map((option, idx) => {
                  const letter = String.fromCharCode(65 + idx)
                  const isSelected = answers[currentQuestion.question_id] === letter

                  return (
                    <button
                      key={idx}
                      onClick={() => handleAnswer(letter)}
                      data-selected={isSelected}
                      className="option w-full rounded-lg border-2 border-line px-4 py-3 text-left transition-colors hover:border-accent"
                    >
                      <span className="mr-3 font-semibold text-ink">{letter}.</span>
                      <span className="text-ink">{option}</span>
                    </button>
                  )
                })}
              </div>
            )}

            {/* Action buttons */}
            <div className="mt-8 flex items-center justify-between border-t border-line pt-6">
              <button
                onClick={() => setCurrentIndex(Math.max(0, currentIndex - 1))}
                disabled={currentIndex === 0}
                className="rounded-lg border border-line-strong px-4 py-2 text-sm font-semibold text-ink transition-colors hover:border-ink disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Previous
              </button>

              <button
                onClick={toggleMarkForReview}
                className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${
                  markedForReview.has(currentQuestion.question_id)
                    ? 'bg-warn text-white'
                    : 'border border-line-strong text-ink hover:border-ink'
                }`}
              >
                {markedForReview.has(currentQuestion.question_id) ? 'Marked for review' : 'Mark for review'}
              </button>

              {currentIndex < questions.length - 1 ? (
                <button
                  onClick={() => setCurrentIndex(currentIndex + 1)}
                  className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-accent-deep"
                >
                  Next
                </button>
              ) : (
                <button
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="rounded-lg bg-good px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-good/90 disabled:opacity-50"
                >
                  {submitting ? 'Submitting…' : 'Submit test'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Navigation palette */}
        <div className="lg:col-span-1">
          <div className="rounded-xl border border-line bg-card p-6 card-shadow">
            <h3 className="mb-4 text-sm font-semibold text-ink">Question palette</h3>
            <div className="grid grid-cols-5 gap-2">
              {questions.map((q, idx) => {
                const isAnswered = !!answers[q.question_id]
                const isMarked = markedForReview.has(q.question_id)
                const isCurrent = idx === currentIndex

                let className = 'palette-default'
                if (isCurrent) className += ' palette-current'
                if (isMarked) className += ' palette-marked'
                if (isAnswered) className += ' palette-answered'

                return (
                  <button
                    key={q.question_id}
                    onClick={() => setCurrentIndex(idx)}
                    className={`aspect-square rounded-lg border text-xs font-semibold transition-all ${className}`}
                  >
                    {idx + 1}
                  </button>
                )
              })}
            </div>

            <div className="mt-6 space-y-2 text-xs text-ink-soft">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded palette-answered" />
                <span>Answered</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded palette-marked" />
                <span>Marked for review</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 rounded border border-line" />
                <span>Not visited</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
