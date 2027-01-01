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
}
