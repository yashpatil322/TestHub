/**
 * AI Tutor - LLM-powered explanations and analytics
 *
 * Generates detailed explanations for questions and provides
 * personalized learning analytics.
 */

const CLAUDE_API_KEY = import.meta.env.VITE_CLAUDE_API_KEY

interface ExplanationRequest {
  questionText: string
  options: string[]
  correctAnswer: string
  studentAnswer?: string
}

interface ExplanationResponse {
  explanation: string
  concept: string
  difficulty: string
  studyTip: string
}

export async function generateExplanation(req: ExplanationRequest): Promise<ExplanationResponse> {
  if (!CLAUDE_API_KEY) {
    // Fallback: return basic explanation
    return {
      explanation: `The correct answer is ${req.correctAnswer}. This question tests your understanding of the concept.`,
      concept: 'Chemistry Concept',
      difficulty: 'Medium',
      studyTip: 'Review the topic and practice similar questions.'
    }
  }

  const prompt = `You are an expert MHT-CET tutor. Explain this question in detail for a student.

Question: ${req.questionText}

Options:
A) ${req.options[0]}
B) ${req.options[1]}
C) ${req.options[2]}
D) ${req.options[3]}

Correct Answer: ${req.correctAnswer}
${req.studentAnswer && req.studentAnswer !== req.correctAnswer ? `Student's Answer: ${req.studentAnswer}` : ''}

Provide:
1. A clear, concise explanation of why the correct answer is right (2-3 sentences)
2. The main concept being tested
3. Difficulty level (Easy/Medium/Hard)
4. A study tip for this type of question

Format as JSON:
{
  "explanation": "...",
  "concept": "...",
  "difficulty": "...",
  "studyTip": "..."
}`

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': CLAUDE_API_KEY,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-sonnet-5-6',
        max_tokens: 1024,
        messages: [{ role: 'user', content: prompt }]
      })
    })

    const data = await response.json()
    const text = data.content[0].text

    // Extract JSON from response
    const jsonMatch = text.match(/\{[\s\S]*\}/)
    if (jsonMatch) {
      return JSON.parse(jsonMatch[0])
    }

    throw new Error('Could not parse explanation')
  } catch (error) {
    console.error('AI explanation failed:', error)
    return {
      explanation: `The correct answer is ${req.correctAnswer}. Review this concept carefully.`,
      concept: 'Chemistry',
      difficulty: 'Medium',
      studyTip: 'Practice more questions on this topic.'
    }
  }
}

export interface AnalyticsData {
  totalQuestions: number
  correctAnswers: number
  accuracy: number
  averageTimePerQuestion: number
  topicBreakdown: Record<string, { total: number; correct: number }>
  weakTopics: string[]
  strongTopics: string[]
  recommendations: string[]
}

export async function generateAnalytics(attempts: any[], questions: any[]): Promise<AnalyticsData> {
  // Calculate basic stats
  const totalQuestions = attempts.length
  const correctAnswers = attempts.filter(a => {
    const q = questions.find(q => q.question_id === a.question_id)
    return q?.answer === a.selected_answer
  }).length

  const accuracy = totalQuestions > 0 ? (correctAnswers / totalQuestions) * 100 : 0

  // Topic breakdown (simplified - in production, use actual topic_slug)
  const topicBreakdown: Record<string, { total: number; correct: number }> = {}

  attempts.forEach(attempt => {
    const q = questions.find(q => q.question_id === attempt.question_id)
    const subject = q?.subject || 'Unknown'

    if (!topicBreakdown[subject]) {
      topicBreakdown[subject] = { total: 0, correct: 0 }
    }

    topicBreakdown[subject].total++
    if (q?.answer === attempt.selected_answer) {
      topicBreakdown[subject].correct++
    }
  })

  // Identify weak and strong topics
  const weakTopics = Object.entries(topicBreakdown)
    .filter(([_, stats]) => (stats.correct / stats.total) < 0.6)
    .map(([topic, _]) => topic)

  const strongTopics = Object.entries(topicBreakdown)
    .filter(([_, stats]) => (stats.correct / stats.total) >= 0.8)
    .map(([topic, _]) => topic)

  // Generate recommendations
  const recommendations: string[] = []

  if (accuracy < 60) {
    recommendations.push('Focus on fundamentals. Review basic concepts before attempting more questions.')
  } else if (accuracy < 80) {
    recommendations.push('Good progress! Practice more questions to improve speed and accuracy.')
  } else {
    recommendations.push('Excellent performance! Challenge yourself with harder questions.')
  }

  weakTopics.forEach(topic => {
    recommendations.push(`Spend more time on ${topic}. Review your mistakes in this area.`)
  })

  return {
    totalQuestions,
    correctAnswers,
    accuracy: Math.round(accuracy),
    averageTimePerQuestion: 45, // TODO: Calculate from attempt duration
    topicBreakdown,
    weakTopics,
    strongTopics,
    recommendations
  }
}