// #/admin — local review queue for the extracted bank. Token-gated by the dev API
// (TESTHUB_ADMIN_TOKEN) and held in memory only; never bundled, never persisted.
// Nothing here verifies an answer key on its own — it records human decisions with provenance.
import { useCallback, useEffect, useState } from 'react'
import { api, type ReviewItem, type ReviewSummary } from '../lib/api'

const SUBJECTS = ['Physics', 'Chemistry', 'Mathematics', 'Biology', 'Unknown']
const STATUSES = ['needs_review', 'approved', 'rejected']

export function AdminReview() {
  const [token, setToken] = useState('')
  const [authed, setAuthed] = useState(false)
  const [items, setItems] = useState<ReviewItem[]>([])
  const [total, setTotal] = useState(0)
  const [summary, setSummary] = useState<ReviewSummary | null>(null)
  const [status, setStatus] = useState('needs_review')
  const [subject, setSubject] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)

  const refresh = useCallback(async (tok = token) => {
    setLoading(true)
    setError(null)
    try {
      const [list, sum] = await Promise.all([
        api.adminList(tok, { status, subject: subject || undefined, limit: 25 }),
        api.adminSummary(tok),
      ])
      setItems(list.items)
      setTotal(list.total)
      setSummary(sum)
      setAuthed(true)
    } catch (e) {
      setAuthed(false)
      setError(String((e as Error).message || e))
    } finally {
      setLoading(false)
    }
  }, [token, status, subject])

  useEffect(() => {
    if (authed) void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, subject])

  const act = async (item: ReviewItem, action: 'approve' | 'reject' | 'reset' | 'promote') => {
    setBusyId(item.question_id)
    setError(null)
    try {
      await api.adminSetStatus(token, item.question_id, action)
      await refresh()
    } catch (e) {
      setError(String((e as Error).message || e))
    } finally {
      setBusyId(null)
    }
  }

  const setKey = async (item: ReviewItem) => {
    const answer = window.prompt('Verified answer (A/B/C/D):')?.trim().toUpperCase()
    if (!answer) return
    const source = window.prompt('Provenance of the official key (e.g. "MHT-CET 2025 official key, page 12"):')?.trim()
    if (!source) {
      setError('key_source (provenance) is required — the official key is not assumed, only recorded with a source.')
      return
    }
    setBusyId(item.question_id)
    setError(null)
    try {
      await api.adminVerifyKey(token, item.question_id, answer, source)
      await refresh()
    } catch (e) {
      setError(String((e as Error).message || e))
    } finally {
      setBusyId(null)
    }
  }

  if (!authed) {
    return (
      <main className="min-h-screen bg-paper px-4 py-16">
        <div className="mx-auto max-w-md rounded-xl border border-line bg-card p-6 card-shadow">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Admin · review queue</p>
          <h1 className="font-display mt-2 text-2xl font-semibold text-ink">Local review access</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-soft">
            Enter the admin token set via <code className="font-mono2">TESTHUB_ADMIN_TOKEN</code> when starting the dev API.
            The token is kept in memory only and is never sent anywhere but this dev API.
          </p>
          <form
            className="mt-5 flex flex-col gap-3"
            onSubmit={(e) => {
              e.preventDefault()
              void refresh(token)
            }}
          >
            <label htmlFor="admin-token" className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft">Admin token</label>
            <input
              id="admin-token"
              type="password"
              autoComplete="off"
              className="rounded-md border border-line-strong bg-paper px-3 py-2 text-sm"
              value={token}
              onChange={(e) => setToken(e.target.value)}
              required
            />
            {error && <p role="alert" className="rounded-md border border-warn/40 bg-warn/5 px-3 py-2 text-sm text-warn">{error}</p>}
            <button type="submit" className="rounded-md bg-ink px-4 py-2.5 text-sm font-semibold text-paper hover:bg-accent-deep" disabled={loading}>
              {loading ? 'Checking…' : 'Open queue'}
            </button>
          </form>
        </div>
      </main>
    )
  }

  return (
    <main className="min-h-screen bg-paper" aria-labelledby="admin-title">
      <div className="mx-auto max-w-5xl px-4 sm:px-6 lg:px-8 py-12">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent">Admin · review queue</p>
        <h1 id="admin-title" className="font-display mt-2 text-3xl font-semibold text-ink">Review extracted questions</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-ink-soft">
          Promotion requires an approved review <strong>and</strong> a verified answer key with a recorded source.
          Nothing is graded or published automatically.
        </p>

        {summary && (
          <dl className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
            {[
              ['Reviewed', summary.reviewed],
              ['Approved', summary.approved],
              ['Rejected', summary.rejected],
              ['Keys verified', summary.keys_verified],
              ['In bank', summary.promoted],
            ].map(([k, v]) => (
              <div key={String(k)} className="rounded-lg border border-line bg-card px-4 py-3 card-shadow">
                <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">{k}</dt>
                <dd className="font-display mt-1 text-2xl font-semibold text-ink tabular-nums">{v}</dd>
              </div>
            ))}
          </dl>
        )}

        <div className="mt-6 flex flex-wrap items-center gap-3">
          <label className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft" htmlFor="filter-status">Status</label>
          <select id="filter-status" className="rounded-md border border-line-strong bg-paper px-3 py-2 text-sm" value={status} onChange={(e) => setStatus(e.target.value)}>
            {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <label className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-soft" htmlFor="filter-subject">Subject</label>
          <select id="filter-subject" className="rounded-md border border-line-strong bg-paper px-3 py-2 text-sm" value={subject} onChange={(e) => setSubject(e.target.value)}>
            <option value="">All</option>
            {SUBJECTS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          <span className="text-xs text-ink-faint tabular-nums">{total} matching</span>
          <button type="button" className="ml-auto rounded-md border border-line-strong px-3 py-2 text-xs font-semibold text-ink hover:border-ink" onClick={() => setAuthed(false)}>
            Lock
          </button>
        </div>

        {error && <p role="alert" className="mt-4 rounded-md border border-warn/40 bg-warn/5 px-4 py-3 text-sm text-warn">{error}</p>}
        {loading && <p className="mt-4 text-sm text-ink-soft" role="status">Loading…</p>}

        <ul className="mt-6 space-y-4">
          {items.map((item) => (
            <li key={item.question_id} className="rounded-xl border border-line bg-card p-5 card-shadow">
              <div className="flex flex-wrap items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.12em] text-ink-faint">
                <span className="font-mono2 normal-case">{item.question_id.slice(0, 14)}…</span>
                <span>{item.subject}</span>
                {item.year ? <span>{item.year}</span> : null}
                <span className="rounded-full border border-line-strong px-2 py-0.5">{item.review_status}</span>
                <span className="rounded-full border border-line-strong px-2 py-0.5">{item.bank_status}</span>
                {item.answer_verified && <span className="rounded-full bg-accent/10 px-2 py-0.5 text-accent">key verified</span>}
              </div>
              <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-ink">{item.question_text}</p>
              {item.options && (
                <ol className="mt-3 grid gap-1.5 sm:grid-cols-2">
                  {item.options.map((opt, i) => (
                    <li key={i} className="flex gap-2 text-sm text-ink-soft">
                      <span className="font-mono2 text-xs font-semibold text-ink-faint">{String.fromCharCode(65 + i)}.</span>
                      <span>{opt}</span>
                    </li>
                  ))}
                </ol>
              )}
              {item.answer_verified && item.answer && (
                <p className="mt-3 text-xs text-ink-soft">Verified key: <span className="font-mono2 font-semibold text-ink">{item.answer}</span>{item.answer_source ? <> — source: {item.answer_source}</> : null}</p>
              )}
              <div className="mt-4 flex flex-wrap gap-2">
                <button type="button" className="rounded-md border border-line-strong px-3 py-2 text-xs font-semibold text-ink hover:border-ink" disabled={busyId === item.question_id} onClick={() => act(item, 'approve')}>Approve</button>
                <button type="button" className="rounded-md border border-line-strong px-3 py-2 text-xs font-semibold text-ink hover:border-ink" disabled={busyId === item.question_id} onClick={() => act(item, 'reject')}>Reject</button>
                <button type="button" className="rounded-md border border-line-strong px-3 py-2 text-xs font-semibold text-ink hover:border-ink" disabled={busyId === item.question_id} onClick={() => act(item, 'reset')}>Reset</button>
                <button type="button" className="rounded-md border border-accent px-3 py-2 text-xs font-semibold text-accent hover:bg-accent hover:text-white" disabled={busyId === item.question_id} onClick={() => setKey(item)}>Verify key…</button>
                <button type="button" className="rounded-md bg-ink px-3 py-2 text-xs font-semibold text-paper hover:bg-accent-deep disabled:opacity-50" disabled={busyId === item.question_id || item.review_status !== 'approved' || !item.answer_verified} onClick={() => act(item, 'promote')}>Promote to bank</button>
              </div>
            </li>
          ))}
          {!loading && items.length === 0 && <li className="rounded-xl border border-dashed border-line-strong px-5 py-8 text-center text-sm text-ink-soft">Nothing here — change the filters or the bank is empty.</li>}
        </ul>
      </div>
    </main>
  )
}
