import type { ReactNode } from 'react'
import { useAuth } from '../lib/auth-context'
import { supabase } from '../lib/supabase'

interface AppShellProps {
  currentPage: string
  onNavigate: (page: any) => void
  children: ReactNode
}

// Real SVG icons instead of emoji
const icons = {
  dashboard: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-6 0a1 1 0 001-1v-4a1 1 0 011-1h2a1 1 0 011 1v4a1 1 0 001 1m-6 0h6" />
    </svg>
  ),
  practice: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
    </svg>
  ),
  analytics: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z" />
    </svg>
  ),
  bank: (
    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253" />
    </svg>
  ),
}

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: icons.dashboard },
  { id: 'practice', label: 'Practice', icon: icons.practice },
  { id: 'analytics', label: 'Analytics', icon: icons.analytics },
  { id: 'bank', label: 'Question Bank', icon: icons.bank },
]

async function handleSignOut(signOut: () => void) {
  if (supabase) {
    await supabase.auth.signOut()
  }
  signOut()
}

export function AppShell({ currentPage, onNavigate, children }: AppShellProps) {
  const { user, signOut } = useAuth()

  return (
    <div className="min-h-screen bg-paper">
      {/* Desktop sidebar */}
      <aside className="hidden lg:flex fixed inset-y-0 left-0 w-64 flex-col border-r border-line bg-card">
        <div className="flex h-16 items-center border-b border-line px-6">
          <a href="#/" className="font-display text-xl font-semibold text-ink hover:text-accent transition-colors">
            TestHub
          </a>
        </div>

        <nav className="flex-1 space-y-1 p-4">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`flex w-full items-center gap-3 rounded-lg px-4 py-2.5 text-sm font-medium transition-colors ${
                currentPage === item.id
                  ? 'bg-accent text-white'
                  : 'text-ink-soft hover:bg-paper-deep hover:text-ink'
              }`}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </nav>

        <div className="border-t border-line p-4">
          <div className="mb-3 px-2 text-xs text-ink-faint">{user?.email}</div>
          <button
            onClick={() => handleSignOut(signOut)}
            className="w-full rounded-lg border border-line-strong px-4 py-2 text-sm font-medium text-ink hover:border-ink transition-colors"
          >
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile top bar */}
      <header className="lg:hidden sticky top-0 z-40 border-b border-line bg-paper/90 backdrop-blur-md">
        <div className="flex h-14 items-center justify-between px-4">
          <a href="#/" className="font-display text-lg font-semibold text-ink">
            TestHub
          </a>
          <button
            onClick={() => handleSignOut(signOut)}
            className="rounded-md px-3 py-1.5 text-sm font-medium text-ink-soft hover:text-ink"
          >
            Sign out
          </button>
        </div>

        {/* Mobile nav pills */}
        <div className="flex gap-2 overflow-x-auto px-4 pb-3">
          {navItems.map((item) => (
            <button
              key={item.id}
              onClick={() => onNavigate(item.id)}
              className={`flex items-center gap-2 whitespace-nowrap rounded-full px-4 py-2 text-sm font-medium transition-colors ${
                currentPage === item.id
                  ? 'bg-accent text-white'
                  : 'bg-card text-ink-soft border border-line'
              }`}
            >
              <span className="w-4 h-4">{item.icon}</span>
              {item.label}
            </button>
          ))}
        </div>
      </header>

      {/* Main content */}
      <main className="lg:pl-64">{children}</main>
    </div>
  )
}