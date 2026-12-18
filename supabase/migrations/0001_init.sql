-- Dictionary, admins, per-user progress and exam history.

-- words: shared dictionary
create table public.words (
  id uuid primary key default gen_random_uuid(),
  pl text not null check (length(btrim(pl)) > 0),
  ua text not null check (length(btrim(ua)) > 0),
  lit text not null default '',
  gram text not null default '',
  ex text not null default '',
  ex_ua text not null default '',
  type text not null default 'word' check (type in ('word','idiom')),
  ch int not null default 1 check (ch > 0),
  topic text not null default '',
  source text not null default 'manual',
  tg_msg_id bigint,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index words_pl_key on public.words (lower(btrim(pl)));

create or replace function public.touch_updated_at() returns trigger
language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;
create trigger words_touch before update on public.words
for each row execute function public.touch_updated_at();

-- admins: who may edit the dictionary
create table public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.admins enable row level security;
create policy "admins: read own row" on public.admins
  for select to authenticated using (user_id = (select auth.uid()));

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = (select auth.uid()));
$$;
revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- the first registered user becomes admin automatically
create or replace function public.first_user_admin() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.admins) then
    insert into public.admins(user_id) values (new.id);
  end if;
  return new;
end $$;
revoke execute on function public.first_user_admin() from public, anon, authenticated;
create trigger on_auth_user_created_admin after insert on auth.users
for each row execute function public.first_user_admin();

alter table public.words enable row level security;
create policy "words: anyone reads" on public.words for select to anon, authenticated using (true);
create policy "words: admin inserts" on public.words for insert to authenticated with check ((select public.is_admin()));
create policy "words: admin updates" on public.words for update to authenticated using ((select public.is_admin())) with check ((select public.is_admin()));
create policy "words: admin deletes" on public.words for delete to authenticated using ((select public.is_admin()));

-- progress: per user, per word (Leitner box 0..5)
create table public.progress (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  word_id uuid not null references public.words(id) on delete cascade,
  box smallint not null default 0 check (box between 0 and 5),
  updated_at timestamptz not null default now(),
  primary key (user_id, word_id)
);
create index progress_word_idx on public.progress(word_id);
alter table public.progress enable row level security;
create policy "progress: own rows" on public.progress for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- exams: per user history
create table public.exams (
  id bigint generated always as identity primary key,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  mode text not null check (mode in ('pl','ua','write')),
  n int not null check (n > 0),
  ok int not null check (ok >= 0),
  created_at timestamptz not null default now()
);
create index exams_user_idx on public.exams(user_id, created_at desc);
alter table public.exams enable row level security;
create policy "exams: own rows" on public.exams for all to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- telegram import (called by the edge function with the service role)
create or replace function public.tg_upsert_words(items jsonb, msg_id bigint) returns int
language plpgsql security definer set search_path = '' as $$
declare it jsonb; n int := 0;
begin
  for it in select * from jsonb_array_elements(items) loop
    insert into public.words(pl, ua, lit, gram, ex, ex_ua, type, ch, topic, source, tg_msg_id)
    values (btrim(it->>'pl'), btrim(it->>'ua'), coalesce(it->>'lit',''), coalesce(it->>'gram',''),
            coalesce(it->>'ex',''), coalesce(it->>'exUa',''),
            case when it->>'type' = 'idiom' then 'idiom' else 'word' end,
            greatest(1, coalesce((it->>'ch')::int, 1)), coalesce(it->>'topic',''), 'telegram', msg_id)
    on conflict ((lower(btrim(pl)))) do update set
      ua = excluded.ua, lit = excluded.lit, gram = excluded.gram, ex = excluded.ex, ex_ua = excluded.ex_ua,
      type = excluded.type, ch = excluded.ch, topic = excluded.topic, tg_msg_id = excluded.tg_msg_id;
    n := n + 1;
  end loop;
  return n;
end $$;
revoke execute on function public.tg_upsert_words(jsonb, bigint) from public, anon, authenticated;
grant execute on function public.tg_upsert_words(jsonb, bigint) to service_role;

-- live updates on the site
alter publication supabase_realtime add table public.words;
