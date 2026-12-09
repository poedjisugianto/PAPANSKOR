-- =============================================================================
-- ARCUS Digital Archery — PostgreSQL Schema for Supabase
-- Jalankan script ini sekali di Supabase Dashboard -> SQL Editor -> New Query
-- =============================================================================

create extension if not exists "pgcrypto";

-- 1. Profiles (Pengguna / Panitia / Admin / Peserta)
create table if not exists public.profiles (
  id text primary key,
  email text unique not null,
  name text not null,
  role text not null default 'PARTICIPANT',
  club text,
  phone text,
  photo_url text,
  is_verified boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 2. Events (Turnamen Utama)
create table if not exists public.events (
  id text primary key,
  owner_id text not null,
  status text not null default 'ACTIVE',
  tournament_name text not null,
  location text,
  event_date text,
  archery_type text not null default 'MODERN',
  settings jsonb not null default '{}'::jsonb,
  scorer_access jsonb not null default '[]'::jsonb,
  matches jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_events_status on public.events (status);
create index if not exists idx_events_owner on public.events (owner_id);

-- 3. Category Configs (Konfigurasi Kategori per Event)
create table if not exists public.category_configs (
  id text primary key,
  event_id text not null references public.events(id) on delete cascade,
  category_key text not null,
  custom_name text,
  distance text,
  arrows int not null default 6,
  ends int not null default 6,
  target_type text not null default 'STANDARD',
  config jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (event_id, category_key)
);

create index if not exists idx_category_configs_event on public.category_configs (event_id);

-- 4. Archers & Officials (Peserta Aktif & Bantalan)
create table if not exists public.archers (
  id text primary key,
  event_id text not null references public.events(id) on delete cascade,
  profile_id text,
  name text not null,
  club text,
  category text not null,
  reg_type text not null default 'ARCHER',
  status text not null default 'APPROVED',
  target_number int,
  target_wave int,
  position text,
  pin_code text,
  checked_in boolean not null default false,
  photo_url text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_archers_event_cat on public.archers (event_id, category);
create index if not exists idx_archers_event_target on public.archers (event_id, target_number);

-- 5. End Scores (Skor Per Rambahan — bebas bentrok paralel)
create table if not exists public.end_scores (
  id text primary key,
  event_id text not null references public.events(id) on delete cascade,
  archer_id text not null,
  session_id text not null default 'QUAL',
  end_index int not null default 0,
  arrows jsonb not null default '[]'::jsonb,
  total numeric not null default 0,
  x_count int not null default 0,
  ten_count int not null default 0,
  updated_by text,
  updated_at timestamptz not null default now(),
  unique (event_id, archer_id, session_id, end_index)
);

create index if not exists idx_end_scores_event on public.end_scores (event_id);
create index if not exists idx_end_scores_archer on public.end_scores (event_id, archer_id);

-- 6. H2H Elimination Matches (Bagan Eliminasi)
create table if not exists public.h2h_matches (
  id text primary key,
  event_id text not null references public.events(id) on delete cascade,
  category text not null,
  round_name text,
  match_index int not null default 0,
  archer1_id text,
  archer2_id text,
  score1 numeric not null default 0,
  score2 numeric not null default 0,
  winner_id text,
  status text not null default 'PENDING',
  sets jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

create index if not exists idx_h2h_matches_event_cat on public.h2h_matches (event_id, category);

-- 7. Submissions (Pendaftaran Online & Pembayaran)
create table if not exists public.submissions (
  id text primary key,
  event_id text not null references public.events(id) on delete cascade,
  reg_type text not null default 'ARCHER',
  name text not null,
  email text,
  phone text,
  club text,
  category text,
  status text not null default 'PENDING',
  fee_amount numeric not null default 0,
  payment_ref text,
  payment_proof_url text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_submissions_event on public.submissions (event_id, status);

-- 8. Audit Logs (Riwayat Koreksi Skor & Aktivitas Scorer/Operator)
create table if not exists public.audit_logs (
  id text primary key,
  event_id text not null references public.events(id) on delete cascade,
  archer_id text,
  actor_name text not null,
  actor_role text not null,
  action text not null default 'SCORE_EDIT',
  reason text,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_audit_logs_event on public.audit_logs (event_id, created_at desc);

-- 9. System Configs (Pengaturan Global Aplikasi)
create table if not exists public.system_configs (
  id text primary key,
  data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

-- =============================================================================
-- Auto-update updated_at trigger
-- =============================================================================
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated on public.profiles;
create trigger trg_profiles_updated before update on public.profiles for each row execute function public.touch_updated_at();

drop trigger if exists trg_events_updated on public.events;
create trigger trg_events_updated before update on public.events for each row execute function public.touch_updated_at();

drop trigger if exists trg_archers_updated on public.archers;
create trigger trg_archers_updated before update on public.archers for each row execute function public.touch_updated_at();

drop trigger if exists trg_end_scores_updated on public.end_scores;
create trigger trg_end_scores_updated before update on public.end_scores for each row execute function public.touch_updated_at();

-- =============================================================================
-- Realtime Publication (untuk Live Scoreboard & H2H Bracket)
-- =============================================================================
do $$
begin
  alter publication supabase_realtime add table public.events;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.archers;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.end_scores;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.h2h_matches;
exception when duplicate_object then null;
end $$;

-- =============================================================================
-- Row Level Security (RLS)
-- Baca publik aman untuk scoreboard/info turnamen; tulis hanya lewat authenticated
-- atau service_role dari backend API yang terverifikasi.
-- =============================================================================
alter table public.profiles enable row level security;
alter table public.events enable row level security;
alter table public.category_configs enable row level security;
alter table public.archers enable row level security;
alter table public.end_scores enable row level security;
alter table public.h2h_matches enable row level security;
alter table public.submissions enable row level security;
alter table public.audit_logs enable row level security;
alter table public.system_configs enable row level security;

drop policy if exists "Public read active events" on public.events;
create policy "Public read active events" on public.events
  for select using (status <> 'DELETED');

drop policy if exists "Public read category configs" on public.category_configs;
create policy "Public read category configs" on public.category_configs
  for select using (true);

drop policy if exists "Public read archers" on public.archers;
create policy "Public read archers" on public.archers
  for select using (true);

drop policy if exists "Public read end scores" on public.end_scores;
create policy "Public read end scores" on public.end_scores
  for select using (true);

drop policy if exists "Public read h2h matches" on public.h2h_matches;
create policy "Public read h2h matches" on public.h2h_matches
  for select using (true);

drop policy if exists "Authenticated users manage own profile" on public.profiles;
create policy "Authenticated users manage own profile" on public.profiles
  for all to authenticated using (auth.uid()::text = id) with check (auth.uid()::text = id);
