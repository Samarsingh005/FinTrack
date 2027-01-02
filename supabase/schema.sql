-- Personal Finance Tracker: cloud schema.
-- Run this once in the Supabase dashboard: SQL Editor -> New query -> paste all -> Run.
-- It is safe to run again; it only creates what is missing.
--
-- What it sets up
--   1. `records`          every record (transactions, budgets, investments, planner, ...) as one row each
--   2. `device_sessions`  when each device's Real-mode session ends (midnight, local to that device)
--   3. Row-level security so a row is readable only by your signed-in user, only from a device whose
--      session has not ended. This is what makes "expires at midnight" true on the server too.
--   4. A private storage bucket for receipt photos (one optional picture per record)

-- ---------------------------------------------------------------------------------------------
-- 1. Records
-- ---------------------------------------------------------------------------------------------
create sequence if not exists public.records_seq;

create table if not exists public.records (
  collection text   not null check (collection in ('transactions', 'categories', 'settings', 'history', 'budgets', 'liabilities', 'ipos', 'trips', 'investments', 'valuations', 'planner', 'recurring', 'dayflags', 'notices')),
  id         text   not null,
  user_id    uuid   not null default auth.uid() references auth.users (id) on delete cascade,
  updated_at bigint not null,           -- epoch milliseconds of the last edit; the newer edit wins
  data       jsonb  not null,
  seq        bigint not null default nextval('public.records_seq'),  -- devices pull "everything after seq N"
  primary key (collection, id)
);

-- If this file was run in an older version, widen the allowed collections. Harmless on a fresh project.
alter table public.records drop constraint if exists records_collection_check;
alter table public.records add constraint records_collection_check
  check (collection in ('transactions', 'categories', 'settings', 'history', 'budgets', 'liabilities', 'ipos', 'trips', 'investments', 'valuations', 'planner', 'recurring', 'dayflags', 'notices'));

create index if not exists records_seq_idx on public.records (seq);

-- Last write wins, enforced by the database itself: a write that is not newer than the stored row
-- is silently ignored, so a device that was offline can never overwrite a newer edit.
create or replace function public.records_guard()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' then
    if new.updated_at <= old.updated_at then
      return null;
    end if;
    new.user_id := old.user_id;
  else
    new.user_id := auth.uid();
  end if;
  new.seq := nextval('public.records_seq');
  return new;
end;
$$;

drop trigger if exists records_guard on public.records;
create trigger records_guard
  before insert or update on public.records
  for each row execute function public.records_guard();

-- ---------------------------------------------------------------------------------------------
-- 2. Device sessions (Real mode ends at each device's own midnight)
-- ---------------------------------------------------------------------------------------------
create table if not exists public.device_sessions (
  device_id  text primary key,
  user_id    uuid not null references auth.users (id) on delete cascade,
  expires_at timestamptz not null
);

-- No policies on purpose: nobody can read or write this table directly, only through the functions below.
alter table public.device_sessions enable row level security;

create or replace function public.start_device_session(p_device text, p_expires timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not signed in';
  end if;
  -- Never longer than a day, whatever the device asks for.
  insert into public.device_sessions (device_id, user_id, expires_at)
  values (p_device, auth.uid(), least(p_expires, now() + interval '24 hours'))
  on conflict (device_id) do update
    set user_id = excluded.user_id, expires_at = excluded.expires_at;
  delete from public.device_sessions where expires_at < now() - interval '7 days';
end;
$$;

create or replace function public.end_device_session(p_device text)
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.device_sessions where device_id = p_device and user_id = auth.uid();
$$;

-- True only for a signed-in user on a device (sent as the x-device-id header) whose session is still running.
create or replace function public.device_session_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.device_sessions s
    where s.user_id = auth.uid()
      and s.device_id = (nullif(current_setting('request.headers', true), '')::json ->> 'x-device-id')
      and s.expires_at > now()
  );
$$;

revoke all on function public.start_device_session(text, timestamptz) from public, anon;
revoke all on function public.end_device_session(text) from public, anon;
revoke all on function public.device_session_active() from public, anon;
grant execute on function public.start_device_session(text, timestamptz) to authenticated;
grant execute on function public.end_device_session(text) to authenticated;
grant execute on function public.device_session_active() to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 3. Row-level security on records
-- ---------------------------------------------------------------------------------------------
alter table public.records enable row level security;
alter table public.records force row level security;

drop policy if exists records_owner_active_device on public.records;
create policy records_owner_active_device on public.records
  for all
  to authenticated
  using (user_id = auth.uid() and public.device_session_active())
  with check (user_id = auth.uid() and public.device_session_active());

revoke all on public.records from anon;
grant select, insert, update, delete on public.records to authenticated;
grant usage on sequence public.records_seq to authenticated;

-- ---------------------------------------------------------------------------------------------
-- 4. Private bucket for receipt photos (phase 2). Files live under "<your user id>/...".
-- ---------------------------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('receipts', 'receipts', false)
on conflict (id) do nothing;

drop policy if exists receipts_owner_active_device on storage.objects;
create policy receipts_owner_active_device on storage.objects
  for all
  to authenticated
  using (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.device_session_active()
  )
  with check (
    bucket_id = 'receipts'
    and (storage.foldername(name))[1] = auth.uid()::text
    and public.device_session_active()
  );
