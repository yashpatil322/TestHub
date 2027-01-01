import { useEffect, useState } from 'react'
import { useAuth } from '../lib/auth-context'
import { supabase } from '../lib/supabase'

type Tab = 'login' | 'signup'

export function LoginPage() {
  const { signIn, signUp, signInWithGoogle, user, loading: authLoading } = useAuth()
  const [tab, setTab] = useState<Tab>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [googleLoading, setGoogleLoading] = useState(false)

  // OAuth failures come back from Google/Supabase as ?error=… in the URL (we
  // redirect there to #/login). Surface them, then strip them from the URL.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search)
    const oauthError = params.get('error_description') || params.get('error')
    if (oauthError) {
      setError(`Google sign-in failed: ${oauthError}`)
      window.history.replaceState(null, '', `${window.location.pathname}#/login`)
    }
  }, [])

  // Sign-in redirect detection: on the Google redirect the URL is ?code=…#/login.
  // Wait for the PKCE exchange (authLoading), then forward to the dashboard and
  // strip the code from the URL.
  useEffect(() => {
    if (!authLoading && user) {
      // Trigger the hash router (replaceState would not fire hashchange).
      window.location.hash = '#/dashboard'
      return
    }
    if (!authLoading && !user && window.location.search) {
      // Strip any leftover query from the OAuth callback once handled.
      const params = new URLSearchParams(window.location.search)
      if (params.get('code')) window.history.replaceState(null, '', `${window.location.pathname}#/login`)
    }
  }, [authLoading, user])

  if (!supabase) {
    return (
      <div className="flex min-h-screen items-center justify-center px-4">
        <div className="w-full max-w-md rounded-xl border border-line bg-card p-8 card-shadow text-center">
          <p className="text-sm text-ink-soft">Authentication is not configured for this environment.</p>
          <a href="#/" className="mt-4 inline-block text-sm font-semibold text-accent hover:underline">
            Back to home
          </a>
        </div>
      </div>
    )
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setError(null)
    setLoading(true)
    try {
      const err =
        tab === 'login'
          ? await signIn(email, password)
          : await signUp(email, password, displayName)
      if (err) {
        setError(err.message)
      } else {
        window.location.hash = '#/dashboard'
      }
    } finally {
      setLoading(false)
    }
  }

  const handleGoogle = async () => {
    setError(null)
    setGoogleLoading(true)
    // On success the browser navigates to Google — the loading state persists
    // until navigation. Only a failure returns us here, so reset the button.
    const err = await signInWithGoogle()
    if (err) {
      setError(`Could not start Google sign-in: ${err.message}`)
      setGoogleLoading(false)
    }
  }

  if (authLoading && !user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <p className="text-sm text-ink-soft">Completing sign-in…</p>
      </div>
    )
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-4 py-12">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <a href="#/" className="font-display text-2xl font-semibold text-ink hover:text-accent transition-colors">
            TestHub
          </a>
        </div>

        <div className="rounded-xl border border-line bg-card p-8 card-shadow">
          {/* Google OAuth */}
          <button
            type="button"
            onClick={handleGoogle}
            disabled={googleLoading}
            className="w-full inline-flex items-center justify-center gap-3 rounded-lg border border-line-strong bg-paper px-4 py-2.5 text-sm font-semibold text-ink hover:border-ink transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          >
            <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
              <path fill="#FFC107" d="M43.611 20.083H42V20H24v8h11.303c-1.649 4.657-6.08 8-11.303 8-6.627 0-12-5.373-12-12s5.373-12 12-12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 12.955 4 4 12.955 4 24s8.955 20 20 20 20-8.955 20-20c0-1.341-.138-2.65-.389-3.917z"/>
              <path fill="#FF3D00" d="M6.306 14.691l6.571 4.819C14.655 15.108 18.961 12 24 12c3.059 0 5.842 1.154 7.961 3.039l5.657-5.657C34.046 6.053 29.268 4 24 4 16.318 4 9.656 8.337 6.306 14.691z"/>
              <path fill="#4CAF50" d="M24 44c5.166 0 9.86-1.977 13.409-5.192l-6.19-5.238C29.211 35.091 26.715 36 24 36c-5.202 0-9.619-3.317-11.283-7.946l-6.522 5.025C9.505 39.556 16.227 44 24 44z"/>
              <path fill="#1976D2" d="M43.611 20.083H42V20H24v8h11.303a12.04 12.04 0 0 1-4.087 5.571l.003-.002 6.19 5.238C36.971 39.205 44 34 44 24c0-1.341-.138-2.65-.389-3.917z"/>
            </svg>
            {googleLoading ? 'Redirecting to Google…' : 'Continue with Google'}
          </button>

          {/* Divider */}
          <div className="my-6 flex items-center gap-3" aria-hidden="true">
            <span className="h-px flex-1 bg-line" />
            <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">or</span>
            <span className="h-px flex-1 bg-line" />
          </div>

          {/* Tabs */}
          <div className="mb-6 flex rounded-lg border border-line overflow-hidden">
            {(['login', 'signup'] as Tab[]).map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => { setTab(t); setError(null) }}
                className={`flex-1 py-2.5 text-sm font-semibold transition-colors ${
                  tab === t
                    ? 'bg-ink text-paper'
                    : 'bg-card text-ink-soft hover:bg-paper-deep'
                }`}
              >
                {t === 'login' ? 'Sign in' : 'Sign up'}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            {tab === 'signup' && (
              <div>
                <label htmlFor="displayName" className="block text-xs font-semibold uppercase tracking-wider text-ink-faint mb-1.5">
                  Display name
                </label>
                <input
                  id="displayName"
                  type="text"
                  required
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-lg border border-line bg-paper px-4 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
                  placeholder="Your name"
                />
              </div>
            )}

            <div>
              <label htmlFor="email" className="block text-xs font-semibold uppercase tracking-wider text-ink-faint mb-1.5">
                Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-lg border border-line bg-paper px-4 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
                placeholder="you@example.com"
              />
            </div>

            <div>
              <label htmlFor="password" className="block text-xs font-semibold uppercase tracking-wider text-ink-faint mb-1.5">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-lg border border-line bg-paper px-4 py-2.5 text-sm text-ink placeholder:text-ink-faint focus:border-accent focus:outline-none"
                placeholder="At least 6 characters"
              />
            </div>

            {error && (
              <p role="alert" className="rounded-md border border-warn/40 bg-warn/5 px-4 py-2.5 text-sm text-warn">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-ink px-4 py-2.5 text-sm font-semibold text-paper hover:bg-accent-deep transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {loading ? 'Please wait…' : tab === 'login' ? 'Sign in' : 'Create account'}
            </button>
          </form>
        </div>

        <p className="mt-4 text-center text-xs text-ink-faint">
          <a href="#/" className="hover:text-ink transition-colors">Back to home</a>
        </p>
      </div>
    </div>
  )
}