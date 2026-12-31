-- TestHub schema draft. target: Supabase Postgres. NOT deployed yet.
create type attempt_status as enum('not_started','in_progress','submitted','expired');
create type licence_status as enum('unverified','pending_permission','cleared','excluded');
create type review_status as enum('needs_review','in_review','approved','rejected');
create type bank_status as enum('staged','in_bank','retired');
create type test_mode as enum('full_mock','sectional','chapter','grand_mock');
create type tier_name as enum('free','partial','complete');
create type purchase_status as enum('pending','paid','failed','refunded');
create type consent_status as enum('granted','withdrawn');

create table public.sources(
  source_id text primary key,
  file_name text not null,
  year int,
  stream text,
  paper_date text,
  shift text,
  pages int,
  sha256_prefix text,
  licence_status licence_status not null default 'unverified',
  origin text not null default 'cet_cell_paper',
  ingested_at timestamptz not null default now()
);
create table public.questions(
  question_id text primary key,
  source_id text not null references public.sources(source_id) on delete restrict,
  question_number int not null,
  subject text not null default 'Unknown',
  question_text text not null,
  raw_text text not null,
  options jsonb,
  answer text,
  question_type text not null default 'mcq_single',
  has_math boolean not null default true,
  table_like boolean not null default false,
  quality text not null default 'needs_review',
  quality_issues jsonb not null default '[]'::jsonb,
  origin text not null default 'cet_cell_paper',
  licence_status licence_status not null default 'unverified',
  review_status review_status not null default 'needs_review',
  bank_status bank_status not null default 'staged',
  topic_slug text,
  difficulty smallint,
  marks int not null default 1,
  negative_marks numeric(3,2) not null default 0,
  created_at timestamptz not null default now()
);
create index questions_bank_idx on public.questions(bank_status, subject, review_status);
create index questions_source_idx on public.questions(source_id);
create index questions_topic_idx on public.questions(topic_slug);
create table public.attempts(
  attempt_id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  test_id text not null,
  mode test_mode not null,
  subject text,
  question_ids jsonb not null,
  started_at timestamptz not null default now(),
  submitted_at timestamptz,
  time_limit_seconds int not null,
  status attempt_status not null default 'in_progress',
  answers jsonb not null default '{}'::jsonb,
  score numeric,
  max_score numeric
);
create index attempts_user_idx on public.attempts(user_id, started_at desc);
create table public.attempt_answers(
  attempt_id uuid not null references public.attempts(attempt_id) on delete cascade,
  question_id text not null references public.questions(question_id) on delete restrict,
  response text,
  is_marked boolean not null default false,
  time_seconds numeric,
  primary key (attempt_id, question_id)
);
create table public.entitlements(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tier tier_name not null,
  scope jsonb not null,
  valid_from timestamptz not null default now(),
  valid_until timestamptz not null,
  source text not null default 'manual'
);
create index entitlements_user_idx on public.entitlements(user_id, valid_until desc);
create table public.purchases(
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  order_ref text not null,
  provider text,
  amount_inr int not null,
  currency text not null default 'INR',
  status purchase_status not null default 'pending',
  entitlement_id uuid references public.entitlements(id),
  raw jsonb,
  created_at timestamptz not null default now()
);
create unique index purchases_orderref_idx on public.purchases(order_ref);
create table public.batches(
  batch_id uuid primary key default gen_random_uuid(),
  institute_name text not null,
  batch_name text not null,
  join_code text not null unique,
  created_at timestamptz not null default now()
);
create table public.batch_members(
  batch_id uuid not null references public.batches(batch_id) on delete cascade,
  student_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (batch_id, student_id)
);
create table public.consents(
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  purpose text not null,
  status consent_status not null default 'granted',
  granted_at timestamptz not null default now(),
  withdrawn_at timestamptz,
  source text not null default 'web'
);
create index consents_user_idx on public.consents(user_id, purpose);
