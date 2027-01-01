// Typed client for the local dev API. Same-origin via the Vite proxy (or direct
// base URL). Every response type here mirrors what server/dev-api.mjs actually
// returns; nothing about answer keys is faked — grading is refused server-side.

const BASE = import.meta.env?.VITE_API_BASE ?? ''

async function get<T>(path: string, headers?: Record<string, string>): Promise<T> {
  const r = await fetch(`${BASE}${path}`, { headers })
  if (!r.ok) {
    let msg = `HTTP ${r.status}`
    try {
      const b = (await r.json()) as { error?: string }
      if (b?.error) msg = b.error
    } catch { /* non-JSON */ }
    throw new Error(msg)
  }
  return (await r.json()) as T
}

async function post<T>(path: string, body: unknown, token?: string): Promise<T> {
  const r = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  })
  const b = (await r.json().catch(() => ({}))) as T & { error?: string }
  if (!r.ok) throw new Error(b?.error || `HTTP ${r.status}`)
  return b
}

// ============================================================================
// Analytics and recommendations
// ============================================================================

export interface AnalyticsData {
  total_attempts: number
  total_questions: number
  total_score: number
  total_time_seconds: number
  weak_topics: Array<{
    topic_slug: string
    subject: string
    accuracy: number | null
    total_questions: number
    mastery_score: number | null
  }>
  recommendations: any[]
  mistakes_awaiting_review: number
  active_study_plan?: any
}

export interface Recommendation {
  recommendation_id: string
  rec_type: string
  topic_slug: string | null
  subject: string | null
  difficulty: number | null
  reason: string
  priority: number
  generated_at: string
  confidence: string
}

export interface Mistake {
  question_id: string
  attempt_id: string
  answered_at: string
  student_response: string | null
  correct_answer: string | null
  time_spent_seconds: number | null
  reviewed: boolean
}

export async function getAnalytics(token?: string): Promise<AnalyticsData> {
  return get('/api/analytics', token ? { authorization: `Bearer ${token}` } : undefined)
}

export async function getRecommendations(token?: string): Promise<{ recommendations: Recommendation[] }> {
  return get('/api/recommendations', token ? { authorization: `Bearer ${token}` } : undefined)
}

export async function getMistakes(
  params: { reviewed?: boolean; limit?: number } = {},
  token?: string
): Promise<{ mistakes: Mistake[] }> {
  const query = new URLSearchParams()
  if (params.reviewed !== undefined) query.set('reviewed', String(params.reviewed))
  if (params.limit) query.set('limit', String(params.limit))
  const qs = query.toString()
  return get(`/api/mistakes${qs ? '?' + qs : ''}`, token ? { authorization: `Bearer ${token}` } : undefined)
}

// ============================================================================
// Test generation
// ============================================================================

export interface TestGenerationConfig {
  test_type: 'full_mock' | 'chapter' | 'topic' | 'weak_topics'
  subjects?: string[]
  topics?: string[]
  difficulties?: number[]
  question_count?: number
  time_limit_minutes?: number
  use_weak_topics?: boolean
}

export interface GeneratedTest {
  attempt_id: string
  question_count: number
  time_limit_minutes: number
  subjects?: string[]
  topics?: string[]
  max_score?: number
}

export async function generateTest(config: TestGenerationConfig, token?: string): Promise<GeneratedTest> {
  return post('/api/test/generate', config, token)
}

export type BankStats = {
  papers: number
  questions: number
  optionCoverage: number
  bySubject: { subject: string; c: number }[]
  byYear: { year: number | null; c: number }[]
  reviewStatus: string
  licenceStatus: string
}

export type PracticeSubmitResult = {
  graded: boolean
  reason?: string
  received: number
  score?: number
  max_score?: number
}

export type PracticeStartResult = {
  questions: PracticeQuestion[]
  note: string
  review_status: string
  // Present only when the attempt is recorded server-side (Supabase mode).
  attempt_id?: string
  ungraded?: boolean
  time_limit_minutes?: number
}

export type PracticeQuestion = {
  question_id: string
  subject: string
  question_text: string
  options: string[] | null
  year: number | null
}

export type ReviewItem = {
  question_id: string
  question_number: number | null
  subject: string
  question_text: string
  options: string[] | null
  year: number | null
  stream: string | null
  source_licence_status: string
  review_status: string
  bank_status: string
  answer: string | null
  answer_verified: boolean
  answer_source: string | null
  reviewed_at: string | null
  reviewed_by: string | null
}

export type ReviewSummary = {
  reviewed: number
  approved: number
  rejected: number
  promoted: number
  keys_verified: number
  audit_entries: number
}

export type Question = {
  question_id: string
  question_number?: number | null
  subject: string
  question_text: string
  options: string[] | null
  answer?: string | null
  answer_source?: string | null
  source_id?: string | null
  year?: number | null
  difficulty?: number | null
}

export const api = {
  bankStats: () => get<BankStats>('/api/bank/stats'),
  practiceStart: (subject: string, count: number, token?: string) =>
    post<PracticeStartResult>('/api/practice/start', { subject, count }, token),
  practiceSubmit: (answers: Record<string, string>, token?: string, attemptId?: string | null) =>
    post<PracticeSubmitResult>('/api/practice/submit', { answers, attempt_id: attemptId ?? undefined }, token),

  // Admin review queue — token comes from the user's own input (held in memory only, never bundled).
  adminList: (token: string, params: { status?: string; subject?: string; limit?: number; offset?: number } = {}) => {
    const q = new URLSearchParams()
    if (params.status) q.set('status', params.status)
    if (params.subject) q.set('subject', params.subject)
    q.set('limit', String(params.limit ?? 10))
    q.set('offset', String(params.offset ?? 0))
    return get<{ total: number; items: ReviewItem[] }>(`/api/admin/review/list?${q}`, { authorization: `Bearer ${token}` })
  },
  adminSummary: (token: string) => get<ReviewSummary>('/api/admin/review/summary', { authorization: `Bearer ${token}` }),
  adminSetStatus: (token: string, question_id: string, action: 'approve' | 'reject' | 'reset' | 'promote') =>
    post<{ item: ReviewItem }>('/api/admin/review/status', { question_id, action }, token),
  adminVerifyKey: (token: string, question_id: string, answer: string, source: string) =>
    post<{ item: ReviewItem }>('/api/admin/review/verify-key', { question_id, answer, source }, token),

  // Student analytics and recommendations
  getAnalytics: (token?: string) => get<AnalyticsData>('/api/analytics', token ? { authorization: `Bearer ${token}` } : undefined),
  getRecommendations: (token?: string) => get<{ recommendations: Recommendation[] }>('/api/recommendations', token ? { authorization: `Bearer ${token}` } : undefined),
}
