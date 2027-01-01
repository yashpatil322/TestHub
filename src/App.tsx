import { useState } from 'react'
import { AuthProvider, useAuth } from './lib/auth-context'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'
import { PracticeMode } from './components/PracticeMode'
import { AnalyticsDashboard } from './components/AnalyticsDashboard'
import { AutoIngest } from './components/AutoIngest'
import { AppShell } from './components/AppShell'

type Page = 'dashboard' | 'practice' | 'analytics' | 'bank'

function AppContent() {
  const { user, loading } = useAuth()
  const [currentPage, setCurrentPage] = useState<Page>('dashboard')

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-paper">
        <div className="text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-accent mx-auto mb-4"></div>
          <p className="text-ink-soft">Loading…</p>
        </div>
      </div>
    )
  }

  if (!user) {
    return <LoginPage />
  }

  return (
    <AppShell currentPage={currentPage} onNavigate={setCurrentPage}>
      {currentPage === 'dashboard' && <DashboardPage />}
      {currentPage === 'practice' && <PracticeMode subject="Chemistry" limit={20} />}
      {currentPage === 'analytics' && <AnalyticsDashboard />}
      {currentPage === 'bank' && <AutoIngest />}
    </AppShell>
  )
}

function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  )
}

export default App