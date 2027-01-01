-- Stage 1: Source/licence registry + question fingerprinting for deduplication
-- Extends the base schema from 0001_core.sql

-- ============================================================================
-- Source licence registry: extended provenance for each paper/document
-- ============================================================================

create table public.source_licences(
  source_id text primary key references public.sources(source_id) on delete cascade,

  -- Legal status
  licence_type text not null default 'unknown', -- 'official_exam', 'licensed_edu', 'third_party', 'unknown'
  redistribution_permitted boolean not null default false,
  training_permitted boolean not null default false, -- for ML model training

  -- Evidence (required before promotion to 'cleared')
  evidence_url text, -- link to official permission, license file, or authoritative source
  evidence_notes text, -- human-readable summary of rights

  -- Review
  reviewed_by uuid references auth.users(id), -- admin/reviewer who verified this
  reviewed_at timestamptz,
  review_notes text,

  -- Import source (if ingested from external system)
  ingested_from text, -- 'manual_upload', 'api_import', 'bulk_migrate'
  ingested_at timestamptz not null default now(),

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index source_licences_type_idx on public.source_licences(licence_type, redistribution_permitted);

-- ============================================================================
-- Question fingerprints for deduplication
-- ============================================================================

-- Fingerprint types:
-- 'exact_text': normalized text hash (lowercase, strip punctuation, collapse whitespace)
-- 'option_set': option-order-independent hash of sorted options
-- 'semantic': embedding hash (future: model version + vector hash)

create table public.question_fingerprints(
  fingerprint_id uuid primary key default gen_random_uuid(),
  question_id text not null references public.questions(question_id) on delete cascade,
  fingerprint_type text not null, -- 'exact_text', 'option_set', 'semantic'
  fingerprint_hash text not null, -- hash value (type-specific)
  model_version text, -- for semantic: e.g. 'all-MiniLM-L6-v2'
  created_at timestamptz not null default now(),

  unique(question_id, fingerprint_type) -- one fingerprint of each type per question
);

create index question_fingerprints_hash_idx on public.question_fingerprints(fingerprint_type, fingerprint_hash);
create index question_fingerprints_question_idx on public.question_fingerprints(question_id);

-- ============================================================================
-- Question families: group related/variant questions (same concept, different phrasing)
-- ============================================================================

create table public.question_families(
  family_id uuid primary key default gen_random_uuid(),
  family_slug text unique not null, -- e.g. 'simple-pendulum-period'
  description text, -- what concept this family covers
  created_at timestamptz not null default now()
);

create table public.question_family_members(
  family_id uuid not null references public.question_families(family_id) on delete cascade,
  question_id text not null references public.questions(question_id) on delete cascade,
  relationship text not null default 'variant', -- 'variant', 'prerequisite', 'extension'
  created_at timestamptz not null default now(),
  primary key (family_id, question_id)
);

create index question_family_members_q_idx on public.question_family_members(question_id);

-- ============================================================================
-- Import log: track every ingestion run (audit trail)
-- ============================================================================

create table public.import_runs(
  import_id uuid primary key default gen_random_uuid(),
  started_at timestamptz not null default now(),
  completed_at timestamptz,

  -- Scope
  source_file text, -- filename or path
  question_count int not null default 0,
  new_questions int not null default 0,
  exact_duplicates int not null default 0,
  near_duplicates int not null default 0,
  malformed int not null default 0,
  unresolved_answers int not null default 0,

  -- Status
  status text not null default 'running', -- 'running', 'completed', 'failed'
  error_message text,

  -- Who ran it (for admin-triggered imports)
  initiated_by uuid references auth.users(id)
);

create index import_runs_status_idx on public.import_runs(status, started_at desc);

-- ============================================================================
-- Extend questions table: family grouping + embedding status.
-- NOTE: `difficulty` already exists on public.questions (0001_core.sql) — do not re-add it.
-- ============================================================================

alter table public.questions
  add column if not exists family_id uuid references public.question_families(family_id),
  add column if not exists embedding_status text not null default 'pending'; -- 'pending', 'computed', 'failed'

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'questions_embedding_status_check'
      and conrelid = 'public.questions'::regclass
  ) then
    alter table public.questions
      add constraint questions_embedding_status_check
      check (embedding_status in ('pending', 'computed', 'failed'));
  end if;
end $$;

create index questions_family_idx on public.questions(family_id);
create index questions_embedding_status_idx on public.questions(embedding_status);

-- ============================================================================
-- RLS policies for new tables
-- ============================================================================

-- source_licences: reviewer-only (admins are reviewers)
alter table public.source_licences enable row level security;
create policy "Reviewers manage source licences"
  on public.source_licences for all
  using (public.is_reviewer());

-- Fingerprints are an internal dedup index, not student-facing content.
-- RLS is on for defense in depth; writes are service-role only (shim: bypassrls).
-- There is no auth.role() in plain Postgres — anon/authenticated are roles, so
-- table-level grants below decide who may even reach these tables.
alter table public.question_fingerprints enable row level security;
create policy "System writes fingerprints"
  on public.question_fingerprints for insert
  to service_role
  with check (true);

-- Question families: grouping metadata only, no question text.
alter table public.question_families enable row level security;
create policy "Families readable by authenticated"
  on public.question_families for select
  to authenticated
  using (true);

alter table public.question_family_members enable row level security;
create policy "Family members readable by authenticated"
  on public.question_family_members for select
  to authenticated
  using (true);

-- import_runs: reviewer-only
alter table public.import_runs enable row level security;
create policy "Reviewers manage import runs"
  on public.import_runs for all
  using (public.is_reviewer());

-- ============================================================================
-- Grants (anon sees nothing new by default; authenticated sees public info)
-- ============================================================================

grant select on public.question_families, public.question_family_members, public.question_fingerprints to authenticated;
-- No anon access to any of these tables
