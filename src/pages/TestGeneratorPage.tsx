import { useState } from 'react'
import { useAuth } from '../lib/auth-context'
import { generateTest, type TestGenerationConfig, type GeneratedTest } from '../lib/api'

type TestType = TestGenerationConfig['test_type']

const TEST_TYPES: ReadonlyArray<{ value: TestType; label: string; blurb: string }> = [
  { value: 'full_mock', label: 'Full mock', blurb: 'Full PCM/PCB mock across subjects' },
  { value: 'chapter', label: 'Chapter test', blurb: 'Focused test on selected chapters' },
  { value: 'topic', label: 'Topic drill', blurb: 'Short drill on one topic' },
  { value: 'weak_topics', label: 'Weak topics', blurb: 'Target your weakest areas' }
]

export function TestGeneratorPage() {
  const { user, session } = useAuth()
  const token = session?.access_token
  const [config, setConfig] = useState<TestGenerationConfig>({
    test_type: 'chapter',
    subjects: [],
    topics: [],
    difficulties: [],
    question_count: 30,
    time_limit_minutes: 60,
    use_weak_topics: true
  })
  const [generating, setGenerating] = useState(false)
  const [generatedTest, setGeneratedTest] = useState<GeneratedTest | null>(null)
  const [error, setError] = useState<string | null>(null)

  const selectedSubjects = config.subjects ?? []
  const selectedDifficulties = config.difficulties ?? []

  const subjects = ['Physics', 'Chemistry', 'Mathematics', 'Biology']
  const difficulties = [
    { value: 1, label: 'Easy' },
    { value: 2, label: 'Medium' },
    { value: 3, label: 'Hard' }
  ]

  function toggleSubject(subject: string) {
    setConfig({
      ...config,
      subjects: selectedSubjects.includes(subject)
        ? selectedSubjects.filter((s) => s !== subject)
        : [...selectedSubjects, subject]
    })
  }

  function toggleDifficulty(value: number) {
    setConfig({
      ...config,
      difficulties: selectedDifficulties.includes(value)
        ? selectedDifficulties.filter((d) => d !== value)
        : [...selectedDifficulties, value]
    })
  }

  async function handleGenerate() {
    if (!user) return

    setGenerating(true)
    setError(null)

    try {
      const result = await generateTest(config, token)
      setGeneratedTest(result)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate test')
    } finally {
      setGenerating(false)
    }
  }

  if (!user) {
    return (
      <div className="min-h-screen bg-paper flex items-center justify-center">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-ink mb-2">Please log in</h1>
          <a href="#/login" className="text-brand hover:underline">Go to login</a>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-paper">
      {/* Header */}
      <header className="bg-white border-b border-ink/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
          <div className="flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold text-ink">AI Test Generator</h1>
              <p className="text-ink/60 mt-1">Create a custom test based on your needs</p>
            </div>
            <a
              href="#/dashboard"
              className="px-4 py-2 text-sm font-medium text-ink bg-white border border-ink/20 rounded-lg hover:bg-ink/5"
            >
              Back to Dashboard
            </a>
          </div>
        </div>
      </header>

      <main className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!generatedTest ? (
          /* Configuration form */
          <div className="bg-white rounded-lg border border-ink/10 p-8">
            <h2 className="text-xl font-bold text-ink mb-6">Test Configuration</h2>

            {/* Test type */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-ink mb-2">Test Type</label>
              <div className="grid grid-cols-2 gap-3">
                {TEST_TYPES.map(({ value, label, blurb }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setConfig({ ...config, test_type: value })}
                    className={`px-4 py-3 rounded-lg border text-left ${
                      config.test_type === value
                        ? 'border-brand bg-brand/5 text-brand'
                        : 'border-ink/20 text-ink hover:border-ink/40'
                    }`}
                  >
                    <div className="font-medium">{label}</div>
                    <div className="text-xs text-ink/60 mt-1">{blurb}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Subjects */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-ink mb-2">Subjects (optional)</label>
              <div className="flex flex-wrap gap-2">
                {subjects.map((subject) => (
                  <button
                    key={subject}
                    type="button"
                    onClick={() => toggleSubject(subject)}
                    className={`px-4 py-2 rounded-lg border ${
                      selectedSubjects.includes(subject)
                        ? 'border-brand bg-brand text-white'
                        : 'border-ink/20 text-ink hover:border-ink/40'
                    }`}
                  >
                    {subject}
                  </button>
                ))}
              </div>
            </div>

            {/* Difficulty */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-ink mb-2">Difficulty (optional)</label>
              <div className="flex gap-2">
                {difficulties.map((diff) => (
                  <button
                    key={diff.value}
                    type="button"
                    onClick={() => toggleDifficulty(diff.value)}
                    className={`px-4 py-2 rounded-lg border ${
                      selectedDifficulties.includes(diff.value)
                        ? 'border-brand bg-brand text-white'
                        : 'border-ink/20 text-ink hover:border-ink/40'
                    }`}
                  >
                    {diff.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Question count */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-ink mb-2">
                Number of Questions: {config.question_count}
              </label>
              <input
                type="range"
                min="10"
                max="150"
                step="10"
                value={config.question_count}
                onChange={(e) => setConfig({ ...config, question_count: parseInt(e.target.value) })}
                className="w-full"
              />
              <div className="flex justify-between text-xs text-ink/60 mt-1">
                <span>10</span>
                <span>150</span>
              </div>
            </div>

            {/* Time limit */}
            <div className="mb-6">
              <label className="block text-sm font-medium text-ink mb-2">
                Time Limit: {config.time_limit_minutes} minutes
              </label>
              <input
                type="range"
                min="15"
                max="180"
                step="15"
                value={config.time_limit_minutes}
                onChange={(e) => setConfig({ ...config, time_limit_minutes: parseInt(e.target.value) })}
                className="w-full"
              />
              <div className="flex justify-between text-xs text-ink/60 mt-1">
                <span>15 min</span>
                <span>180 min</span>
              </div>
            </div>

            {/* Use weak topics */}
            {config.test_type === 'weak_topics' && (
              <div className="mb-6 p-4 bg-brand/5 rounded-lg border border-brand/20">
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={config.use_weak_topics}
                    onChange={(e) => setConfig({ ...config, use_weak_topics: e.target.checked })}
                    className="w-4 h-4"
                  />
                  <span className="text-sm text-ink">
                    Use my weak topics from analytics (recommended)
                  </span>
                </label>
              </div>
            )}

            {error && (
              <div className="mb-6 p-4 bg-red-50 border border-red-200 rounded-lg text-red-700 text-sm">
                {error}
              </div>
            )}

            <button
              onClick={handleGenerate}
              disabled={generating}
              className="w-full px-6 py-3 bg-brand text-white font-medium rounded-lg hover:bg-brand/90 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {generating ? 'Generating Test...' : 'Generate Test'}
            </button>
          </div>
        ) : (
          /* Generated test preview */
          <div className="space-y-6">
            <div className="bg-white rounded-lg border border-ink/10 p-8">
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-xl font-bold text-ink">Test Generated</h2>
                <button
                  onClick={() => setGeneratedTest(null)}
                  className="px-4 py-2 text-sm font-medium text-ink bg-white border border-ink/20 rounded-lg hover:bg-ink/5"
                >
                  Create Another
                </button>
              </div>

              <div className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div className="p-4 bg-ink/5 rounded-lg">
                    <div className="text-sm text-ink/60 mb-1">Questions</div>
                    <div className="text-2xl font-bold text-ink">{generatedTest.question_count}</div>
                  </div>
                  <div className="p-4 bg-ink/5 rounded-lg">
                    <div className="text-sm text-ink/60 mb-1">Time Limit</div>
                    <div className="text-2xl font-bold text-ink">{generatedTest.time_limit_minutes} min</div>
                  </div>
                </div>

                <div className="p-4 bg-green-50 border border-green-200 rounded-lg">
                  <div className="text-green-800 font-medium mb-2">✓ Test Ready</div>
                  <p className="text-green-700 text-sm mb-4">
                    Your test has been generated successfully. You can now start attempting it.
                  </p>
                  <a
                    href={`#/practice?attempt_id=${generatedTest.attempt_id}`}
                    className="inline-block px-6 py-3 bg-green-600 text-white font-medium rounded-lg hover:bg-green-700"
                  >
                    Start Test
                  </a>
                </div>

                <div className="p-4 bg-ink/5 rounded-lg">
                  <div className="text-sm text-ink/60 mb-2">Test Details</div>
                  <div className="text-sm text-ink">
                    <div>Test ID: {generatedTest.attempt_id}</div>
                    {generatedTest.subjects && generatedTest.subjects.length > 0 && (
                      <div className="mt-1">Subjects: {generatedTest.subjects.join(', ')}</div>
                    )}
                    {generatedTest.topics && generatedTest.topics.length > 0 && (
                      <div className="mt-1">Topics: {generatedTest.topics.join(', ')}</div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="bg-blue-50 border border-blue-200 rounded-lg p-6">
              <h3 className="font-bold text-blue-900 mb-2">About AI-Generated Tests</h3>
              <p className="text-sm text-blue-800 mb-2">
                This test is generated from the TestHub question bank based on your configuration.
                Questions are selected based on:
              </p>
              <ul className="text-sm text-blue-800 space-y-1 list-disc list-inside">
                <li>Your selected subjects, topics, and difficulty levels</li>
                {config.use_weak_topics && <li>Your weak topics from analytics</li>}
                <li>Random selection from the verified question bank</li>
              </ul>
              <p className="text-xs text-blue-700 mt-3">
                Note: AI-generated tests use real questions from the bank, not AI-created content.
                The "AI" refers to the intelligent selection algorithm, not content generation.
              </p>
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
