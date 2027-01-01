import { useEffect, useState } from 'react'
import { Logo } from './Logo'
import { useAuth } from '../lib/auth-context'

const LINKS = [
  { label: 'Tests', href: '#how-it-works' },
  { label: 'Pricing', href: '#pricing' },
  { label: 'For Institutes', href: '#institutes' },
  { label: 'Counselling', href: '#counselling' },
]

export function Navbar() {
  const [open, setOpen] = useState(false)
  const { user, loading, signOut } = useAuth()

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    document.body.style.overflow = open ? 'hidden' : ''
    return () => {
      document.body.style.overflow = ''
    }
  }, [open])

  const handleSignOut = async () => {
    setOpen(false)
    await signOut()
    window.location.hash = '#/login'
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <a href="#top" aria-label="TestHub home" className="rounded-md">
          <Logo />
        </a>

        {/* Desktop nav */}
        <nav aria-label="Primary" className="hidden lg:flex items-center gap-8">
          {LINKS.map((l) => (
            <a
              key={l.href}
              href={l.href}
              className="text-sm font-medium text-ink-soft transition-colors hover:text-ink"
            >
              {l.label}
            </a>
          ))}
        </nav>

        <div className="hidden lg:flex items-center gap-3">
          {loading ? (
            <span className="text-sm text-ink-faint">…</span>
          ) : user ? (
            <>
              <a
                href="#/dashboard"
                className="rounded-md px-4 py-2 text-sm font-semibold text-ink border border-line-strong hover:border-ink transition-colors"
              >
                Dashboard
              </a>
              <button
                type="button"
                onClick={handleSignOut}
                className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper hover:bg-accent-deep transition-colors"
              >
                Sign out
              </button>
            </>
          ) : (
            <>
              <a
                href="#/login"
                className="rounded-md px-4 py-2 text-sm font-semibold text-ink border border-line-strong hover:border-ink transition-colors"
              >
                Sign in
              </a>
              <a
                href="#/login"
                className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-paper hover:bg-accent-deep transition-colors"
              >
                Get Started
              </a>
            </>
          )}
        </div>

        {/* Mobile toggle */}
        <button
          type="button"
          className="lg:hidden inline-flex h-11 w-11 items-center justify-center rounded-md border border-line-strong text-ink"
          aria-expanded={open}
          aria-controls="mobile-menu"
          aria-label={open ? 'Close menu' : 'Open menu'}
          onClick={() => setOpen((v) => !v)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
            {open ? (
              <>
                <line x1="6" y1="6" x2="18" y2="18" />
                <line x1="6" y1="18" x2="18" y2="6" />
              </>
            ) : (
              <>
                <line x1="4" y1="8" x2="20" y2="8" />
                <line x1="4" y1="12" x2="20" y2="12" />
                <line x1="4" y1="16" x2="20" y2="16" />
              </>
            )}
          </svg>
        </button>
      </div>

      {/* Mobile panel */}
      {open && (
        <div id="mobile-menu" className="lg:hidden border-t border-line bg-paper">
          <nav aria-label="Mobile" className="mx-auto max-w-7xl px-4 sm:px-6 py-5">
            <ul className="divide-y divide-line">
              {LINKS.map((l) => (
                <li key={l.href}>
                  <a
                    href={l.href}
                    className="block py-3.5 text-base font-medium text-ink"
                    onClick={() => setOpen(false)}
                  >
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-3 pt-5">
              {user ? (
                <>
                  <a
                    href="#/dashboard"
                    onClick={() => setOpen(false)}
                    className="rounded-md bg-ink px-4 py-3 text-center text-sm font-semibold text-paper"
                  >
                    Dashboard
                  </a>
                  <button
                    type="button"
                    onClick={handleSignOut}
                    className="rounded-md border border-line-strong px-4 py-3 text-center text-sm font-semibold text-ink"
                  >
                    Sign out
                  </button>
                </>
              ) : (
                <>
                  <a
                    href="#/login"
                    onClick={() => setOpen(false)}
                    className="rounded-md bg-ink px-4 py-3 text-center text-sm font-semibold text-paper"
                  >
                    Get Started
                  </a>
                  <a
                    href="#/login"
                    onClick={() => setOpen(false)}
                    className="rounded-md border border-line-strong px-4 py-3 text-center text-sm font-semibold text-ink"
                  >
                    Sign in
                  </a>
                </>
              )}
            </div>
          </nav>
        </div>
      )}
    </header>
  )
}