import { useState, useEffect } from 'react'
import { generateExplanation } from '../lib/ai-tutor'
import type { Question } from '../lib/api'

interface QuestionCardProps {
  question: Question
  selectedAnswer: string | null
  onAnswer: (answer: string) => void
  showExplanation?: boolean
}

export function QuestionCard({ question, selectedAnswer, onAnswer, showExplanation = false }: QuestionCardProps) {
  const [explanation, setExplanation] = useState<any>(null)
  const [loading, setLoading] = useState(false)
  const [showExplain, setShowExplain] = useState(false)

  const isCorrect = selectedAnswer === question.answer
  const hasAnswered = selectedAnswer !== null

  async function loadExplanation() {
    if (explanation || loading) return

    setLoading(true)
    try {
      const result = await generateExplanation({
        questionText: question.question_text,
        options: question.options || [],
        correctAnswer: question.answer!,
        studentAnswer: selectedAnswer || undefined
      })
      setExplanation(result)
      setShowExplain(true)
    } catch (error) {
      console.error('Failed to load explanation:', error)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (showExplanation && hasAnswered) {
      loadExplanation()
    }
  }, [showExplanation, hasAnswered])

  return (
    <div className="bg-white rounded-lg shadow p-6 mb-4">
      <div className="mb-4">
        <span className="inline-block bg-blue-100 text-blue-800 text-xs font-medium px-2.5 py-0.5 rounded mr-2">
          {question.subject}
        </span>
        <span className="inline-block bg-gray-100 text-gray-800 text-xs font-medium px-2.5 py-0.5 rounded">
          Question {question.question_number}
        </span>
      </div>

      <h3 className="text-lg font-medium mb-4">{question.question_text}</h3>

      <div className="space-y-3 mb-6">
        {question.options?.map((option, idx) => {
          const letter = String.fromCharCode(65 + idx)
          const isSelected = selectedAnswer === letter
          const isAnswer = letter === question.answer

          let borderColor = 'border-gray-200'
          let bgColor = 'bg-white'

          if (hasAnswered) {
            if (isAnswer) {
              borderColor = 'border-green-500'
              bgColor = 'bg-green-50'
            } else if (isSelected && !isCorrect) {
              borderColor = 'border-red-500'
              bgColor = 'bg-red-50'
            }
          } else if (isSelected) {
            borderColor = 'border-blue-500'
            bgColor = 'bg-blue-50'
          }

          return (
            <button
              key={idx}
              onClick={() => !hasAnswered && onAnswer(letter)}
              disabled={hasAnswered}
              className={`w-full text-left p-4 border-2 rounded-lg transition-all ${borderColor} ${bgColor} ${
                !hasAnswered ? 'hover:border-blue-400 cursor-pointer' : 'cursor-default'
              }`}
            >
              <div className="flex items-center">
                <span className={`font-bold mr-3 ${
                  hasAnswered && isAnswer ? 'text-green-600' :
                  hasAnswered && isSelected && !isCorrect ? 'text-red-600' :
                  'text-gray-700'
                }`}>
                  {letter}
                </span>
                <span className="flex-1">{option}</span>
                {hasAnswered && isAnswer && (
                  <span className="text-green-600 font-bold">✓</span>
                )}
                {hasAnswered && isSelected && !isCorrect && (
                  <span className="text-red-600 font-bold">✗</span>
                )}
              </div>
            </button>
          )
        })}
      </div>

      {hasAnswered && (
        <div className="mb-4">
          {isCorrect ? (
            <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
              <p className="text-green-800 font-medium">✓ Correct!</p>
            </div>
          ) : (
            <div className="p-4 bg-red-50 border border-red-200 rounded-lg">
              <p className="text-red-800 font-medium mb-2">✗ Incorrect</p>
              <p className="text-sm text-red-700">
                The correct answer is <strong>{question.answer}</strong>
              </p>
            </div>
          )}
        </div>
      )}

      {hasAnswered && !showExplain && (
        <button
          onClick={loadExplanation}
          disabled={loading}
          className="w-full px-4 py-2 bg-purple-600 text-white rounded-lg hover:bg-purple-700 disabled:opacity-50"
        >
          {loading ? 'Loading explanation...' : 'Explain this question'}
        </button>
      )}

      {showExplain && explanation && (
        <div className="mt-4 p-4 bg-purple-50 border border-purple-200 rounded-lg">
          <h4 className="font-bold text-purple-900 mb-2">Explanation</h4>
          <p className="text-sm text-gray-800 mb-3">{explanation.explanation}</p>

          <div className="grid grid-cols-2 gap-3 text-sm">
            <div className="p-2 bg-white rounded">
              <span className="font-medium text-gray-700">Concept:</span>
              <span className="ml-2 text-gray-600">{explanation.concept}</span>
            </div>
            <div className="p-2 bg-white rounded">
              <span className="font-medium text-gray-700">Difficulty:</span>
              <span className="ml-2 text-gray-600">{explanation.difficulty}</span>
            </div>
          </div>

          {explanation.studyTip && (
            <div className="mt-3 p-2 bg-white rounded">
              <span className="font-medium text-purple-700">💡 Study Tip:</span>
              <p className="text-sm text-gray-700 mt-1">{explanation.studyTip}</p>
            </div>
          )}
        </div>
      )}
    </div>
  )
}