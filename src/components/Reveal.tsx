import { useEffect, useRef, useState } from 'react'

/** Adds `is-visible` to `.reveal` children of the section when it scrolls into view. Fails safe: everything becomes visible after a short delay even if the observer never fires. */
export function useReveal<T extends HTMLElement>() {
  const ref = useRef<T | null>(null)
  useEffect(() => {
    const root = ref.current
    if (!root) return
    const els = root.querySelectorAll<HTMLElement>('.reveal')
    const revealAll = () => els.forEach((el) => el.classList.add('is-visible'))
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      revealAll()
      return
    }
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible')
            io.unobserve(entry.target)
          }
        }
      },
      { threshold: 0.15, rootMargin: '0px 0px -40px 0px' },
    )
    els.forEach((el) => io.observe(el))
    const fallback = window.setTimeout(revealAll, 1200)
    return () => {
      io.disconnect()
      window.clearTimeout(fallback)
    }
  }, [])
  return ref
}

/** Demo-only "request" state shared by the two inquiry forms. */
export function useInquiryForm() {
  const [state, setState] = useState<'idle' | 'done'>('idle')
  const [form, setForm] = useState({ name: '', contact: '', org: '', message: '', consent: false })
  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    // No backend at this stage — we intentionally do not transmit anything.
    setState('done')
  }
  return { state, form, setForm, submit, reset: () => setState('idle') }
}
