-- GOVAI 3.0 initial data model
create extension if not exists pgcrypto;

create table if not exists public.govai_conversations (
  id uuid primary key default gen_random_uuid(),
  session_id text not null unique,
  title text not null default 'New conversation',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.govai_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.govai_conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant','system')) ,
  content text not null,
  created_at timestamptz not null default now()
);
create index if not exists govai_messages_conversation_created_idx on public.govai_messages(conversation_id, created_at);

create table if not exists public.govai_knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source_name text,
  source_url text,
  category text,
  content text not null,
  published_at date,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.govai_statistics (
  id uuid primary key default gen_random_uuid(),
  metric_key text not null,
  metric_label text not null,
  value numeric,
  unit text,
  period text,
  source_name text,
  source_url text,
  verified_at timestamptz,
  notes text,
  created_at timestamptz not null default now()
);

create table if not exists public.govai_entities (
  id uuid primary key default gen_random_uuid(),
  entity_type text not null,
  name text not null,
  parent_name text,
  role_title text,
  constituency text,
  province text,
  description text,
  source_name text,
  source_url text,
  valid_from date,
  valid_to date,
  verified_at timestamptz,
  created_at timestamptz not null default now()
);

-- The browser must not read/write these tables directly. The Edge Function uses
-- the service-role key server-side. Enable RLS and leave client policies absent.
alter table public.govai_conversations enable row level security;
alter table public.govai_messages enable row level security;
alter table public.govai_knowledge_documents enable row level security;
alter table public.govai_statistics enable row level security;
alter table public.govai_entities enable row level security;
