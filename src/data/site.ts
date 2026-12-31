/**
 * TestHub — single source of truth for
 * test-series plans, the proposed 2027 schedule, and clearly-labeled demo values.
 *
 * NOTE: Prices and dates below are *proposed*, not a promise that checkout is live.
 * Everything the UI renders about plans, calendar and demo analytics comes from this file.
 */

export const SITE = {
  name: 'TestHub',
  tagline: 'Practice with purpose. Perform with confidence.',
  counsellingUrl: 'https://www.aimerspath.dev/',
  supportEmail: 'support@testhub.in', // placeholder until support desk is live
} as const

/* ---------------- Test series plans (proposed) ---------------- */

export type Plan = {
  id: string
  name: string
  price: number
  tagline: string
  features: string[]
  featured?: boolean
  cta: string
  footnote?: string
}

export const PLANS: Plan[] = [
  {
    id: 'full-mock',
    name: 'Full Mock Series',
    price: 499,
    tagline: 'The essential exam simulation',
    features: [
      '15 full-length MHT-CET mock tests',
      'Real exam-pattern interface & timing',
      'Detailed solution review after every test',
      'Score trend across the series',
    ],
    cta: 'Get Full Mock Series',
  },
  {
    id: 'sectional-full',
    name: 'Sectional + Full Mocks',
    price: 1499,
    tagline: 'Target your weakest sections',
    featured: true,
    features: [
      'All 15 full-length mock tests',
      '30 sectional tests — 10 Physics, 10 Chemistry, 10 Mathematics',
      'Each sectional test: 3 chapters combined, 100 questions',
      'Section-wise accuracy and time analysis',
      'Score trend across the series',
    ],
    cta: 'Get Sectional + Full Mocks',
  },
  {
    id: 'complete',
    name: 'Complete Preparation',
    price: 2499,
    tagline: 'Everything, end to end',
    features: [
      'Everything in Sectional + Full Mocks',
      'Chapter-wise practice included',
      'Chapter-level strength & weakness map',
      'Questions-to-revisit list from every attempt',
      'Priority doubt support (proposed)',
    ],
    cta: 'Get Complete Preparation',
    footnote: 'Chapter-wise practice included — test count to be announced.',
  },
]

export const PLAN_FOOTNOTE =
  'Prices shown are proposed and the checkout is not live yet. Final pricing and access terms will be announced at launch.'

/* ---------------- Proposed 2027 schedule ---------------- */

export type CalendarWindow = {
  id: string
  window: string
  title: string
  detail: string
  kind: 'series' | 'grand'
}

export const CALENDAR_2027: CalendarWindow[] = [
  {
    id: 'jan-mocks',
    window: 'Jan 1–30, 2027',
    title: '5 full-length mocks',
    detail: 'Early-window mocks to benchmark your preparation before the final push.',
    kind: 'series',
  },
  {
    id: 'mar-mocks',
    window: 'Mar 1 – Apr 5, 2027',
    title: '10 full-length mocks',
    detail: 'The core mock window — exam-condition practice in the weeks before MHT-CET.',
    kind: 'series',
  },
  {
    id: 'grand-mock',
    window: 'March 31, 2027',
    title: 'Free Grand Mock Test',
    detail: 'Open to everyone. One full-length paper, one nationwide benchmark moment.',
    kind: 'grand',
  },
]

export const GRAND_MOCK = {
  date: 'March 31, 2027',
  name: 'Free Grand Mock Test',
  blurb:
    'A single full-length MHT-CET mock, open to all students — free. Sit it, review it, and see where you stand.',
  cta: 'Register for the Grand Mock',
} as const

export const SCHEDULE_FOOTNOTE =
  'Schedule is proposed for the 2027 cycle and may be refined. Dates will be confirmed closer to the exam season.'

/* ---------------- Demo analytics (sample data, not real results) ---------------- */

export const DEMO = {
  student: 'Demo Student',
  scoreTrend: [132, 148, 151, 166, 174, 181, 189],
  scoreTrendLabels: ['M1', 'M2', 'M3', 'M4', 'M5', 'M6', 'M7'],
  subjectAccuracy: [
    { subject: 'Physics', accuracy: 62 },
    { subject: 'Chemistry', accuracy: 78 },
    { subject: 'Mathematics', accuracy: 84 },
  ],
  timeManagement: [
    { subject: 'Physics', ahead: 4 },
    { subject: 'Chemistry', ahead: -2 },
    { subject: 'Mathematics', ahead: -6 },
  ],
  strengths: ['Mathematics — Calculus', 'Chemistry — Organic', 'Physics — Mechanics'],
  weaknesses: ['Physics — Current Electricity', 'Chemistry — Equilibrium', 'Mathematics — Permutations'],
  revisit: [
    { ref: 'Q 34 · Physics', topic: 'Current Electricity', from: 'Mock 6' },
    { ref: 'Q 71 · Chemistry', topic: 'Chemical Equilibrium', from: 'Mock 6' },
    { ref: 'Q 89 · Mathematics', topic: 'Permutations & Combinations', from: 'Mock 7' },
  ],
  participants: '2,400+ demo attempts',
  rank: 'Rank #318',
  percentile: '92.4 percentile',
} as const

/* ---------------- FAQ ---------------- */

export const FAQS: { q: string; a: string }[] = [
  {
    q: 'What does the MHT-CET test format look like on TestHub?',
    a: 'TestHub mocks follow the MHT-CET pattern for Physics, Chemistry and Mathematics — objective MCQs, negative marking as per the CET scheme, and real exam-style timing and navigation. The exact paper blueprint for 2027 will be aligned with the official CET notification once it is published.',
  },
  {
    q: 'How long do I get access to my plan?',
    a: 'Access duration depends on the plan you choose and will be clearly stated on the checkout page before you pay. We will publish exact access windows (for example, through the 2027 exam season) at launch — nothing is charged before then.',
  },
  {
    q: 'How are ranks and percentiles calculated?',
    a: 'Ranks and percentiles on TestHub reflect only actual eligible TestHub participants in that test. They are a relative benchmark among TestHub test-takers — not a prediction or guarantee of your official MHT-CET rank or percentile.',
  },
  {
    q: 'What is the difference between Full Mock, Sectional and Chapter-wise tests?',
    a: 'Full-length mocks simulate the complete exam in one sitting. Sectional tests go deep on one subject — each combines 3 chapters and contains 100 questions. Chapter-wise tests isolate a single chapter for focused practice. The Complete Preparation plan includes all three.',
  },
  {
    q: 'Can my coaching institute get TestHub for the whole batch?',
    a: 'Yes. Institutional packages cover full-batch access, a common mock schedule, batch-level performance reports and benchmarking against other participating students. Packages are customized to batch size — use the “Request Institutional Demo” form and we will reach out with details.',
  },
  {
    q: 'Is admission counselling included in the plans?',
    a: 'No. TestHub is a test-preparation platform. Admission counselling — college shortlisting, CAP round guidance, mentorship and option-form assistance — is offered separately by Aimers Path at https://www.aimerspath.dev/. Counselling outreach requires your separate opt-in and is never bundled automatically into TestHub plans.',
  },
  {
    q: 'When is checkout live, and can I get a refund?',
    a: 'Checkout is not live yet — prices on this page are proposed. Refund and access policies will be published with the terms of service before any payment is collected. Until then, no money changes hands through this site.',
  },
]
