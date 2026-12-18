-- Telegram bot assistant: settings and post drafts.
-- No RLS policies: only the edge function (service role) reads and writes these tables.

create table public.bot_settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now()
);
alter table public.bot_settings enable row level security;

create table public.bot_drafts (
  id uuid primary key default gen_random_uuid(),
  words jsonb not null,
  items jsonb not null,
  ch int not null default 1,
  topic text not null default '',
  post_html text not null,
  status text not null default 'draft' check (status in ('draft','published','cancelled')),
  preview_msg_id bigint,
  channel_msg_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.bot_drafts enable row level security;
