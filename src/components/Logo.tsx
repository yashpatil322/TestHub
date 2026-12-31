export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none" aria-hidden="true">
      {/* Abstract mark: answer grid resolving into a progress line */}
      <svg width="34" height="34" viewBox="0 0 32 32" role="img" aria-label="TestHub mark">
        <rect width="32" height="32" rx="7" fill="#1B2A4A" />
        <circle cx="10" cy="10" r="2.6" fill="#2456E6" />
        <circle cx="16" cy="10" r="2.6" fill="#F8F6F1" opacity="0.32" />
        <circle cx="22" cy="10" r="2.6" fill="#F8F6F1" opacity="0.32" />
        <circle cx="10" cy="16" r="2.6" fill="#2456E6" />
        <circle cx="16" cy="16" r="2.6" fill="#2456E6" />
        <circle cx="22" cy="16" r="2.6" fill="#F8F6F1" opacity="0.32" />
        <rect x="7" y="21.4" width="18" height="2.8" rx="1.4" fill="#1F9D63" />
      </svg>
      {!compact && (
        <span className="leading-none">
          <span className="font-display font-semibold text-[1.35rem] tracking-tight text-ink block">
            TestHub
          </span>
          <span className="text-[0.62rem] font-medium uppercase tracking-[0.14em] text-ink-faint block mt-0.5">
            by Aimers Path
          </span>
        </span>
      )}
    </span>
  )
}
