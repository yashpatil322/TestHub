import { useState, useEffect } from 'react'
import { AuthProvider } from './lib/auth-context'
import { Navbar } from './components/Navbar'
import { Hero } from './components/Hero'
import { HowItWorks } from './components/HowItWorks'
import { Calendar } from './components/Calendar'
import { Pricing } from './components/Pricing'
import { Insights } from './components/Insights'
import { Institutes } from './components/Institutes'
import { Counselling } from './components/Counselling'
import { Faq } from './components/Faq'
import { Footer } from './components/Footer'
import { BankStatus } from './components/BankStatus'
import { Practice } from './components/Practice'
import { AdminReview } from './components/AdminReview'
import { LoginPage } from './pages/LoginPage'
import { DashboardPage } from './pages/DashboardPage'

function useHash(): string {
  const [hash, setHash] = useState(() => window.location.hash)
  useEffect(() => {
    const onHashChange = () => setHash(window.location.hash)
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])
  return hash
}

function Router() {
  const hash = useHash()

  if (hash.startsWith('#/login')) return <LoginPage />
  if (hash.startsWith('#/dashboard')) return <DashboardPage />
  if (hash.startsWith('#/bank')) {
    return (
      <>
        <a href="#bank-title" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
          Skip to content
        </a>
        <main><BankStatus /></main>
      </>
    )
  }
  if (hash.startsWith('#/admin')) {
    return (
      <>
        <a href="#admin-title" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
          Skip to content
        </a>
        <main><AdminReview /></main>
      </>
    )
  }
  if (hash.startsWith('#/practice')) {
    return (
      <>
        <a href="#practice-title" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
          Skip to content
        </a>
        <main><Practice /></main>
      </>
    )
  }

  return (
    <>
      <a href="#how-it-works" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-ink focus:px-4 focus:py-2 focus:text-paper">
        Skip to content
      </a>
      <Navbar />
      <main>
        <Hero />
        <HowItWorks />
        <Calendar />
        <Pricing />
        <Insights />
        <Institutes />
        <Counselling />
        <Faq />
      </main>
      <Footer />
    </>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <Router />
    </AuthProvider>
  )
}