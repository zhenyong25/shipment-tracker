-- The shared database and file storage: run all of this once in the Supabase SQL Editor.
-- It can be run again safely; it never deletes jobs or files.

create schema if not exists private;

-- Who may use the app. Having a login is not enough: the person must be listed here too.
create table if not exists public.staff (
  user_id uuid primary key references auth.users (id) on delete cascade,
  name text not null
);

create table if not exists public.jobs (
  id uuid primary key,
  -- The whole job, as the app uses it.
  data jsonb not null,
  -- Goes up by one with every change, so that two people can't overwrite each other.
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  updated_by uuid,
  constraint jobs_data_is_this_job check (jsonb_typeof(data) = 'object' and data ->> 'id' is not distinct from id::text),
  constraint jobs_has_job_no check (coalesce(btrim(data ->> 'jobNo'), '') <> '')
);
create unique index if not exists jobs_job_no on public.jobs (lower(btrim(data ->> 'jobNo')));

-- Deleted jobs are kept here. Only the project owner can see them, in the Supabase dashboard.
create table if not exists private.deleted_jobs (
  id uuid not null,
  data jsonb not null,
  deleted_at timestamptz not null default now(),
  deleted_by uuid
);

create or replace function private.is_staff() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.staff where user_id = (select auth.uid()))
$$;

-- The database fills these in itself, so the app can't get them wrong.
create or replace function private.stamp_job() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.version := old.version + 1;
    new.created_at := old.created_at;
  else
    new.version := 1;
    new.created_at := now();
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;

create or replace function private.keep_deleted_job() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.deleted_jobs (id, data, deleted_by) values (old.id, old.data, auth.uid());
  return old;
end $$;

create or replace trigger stamp_job before insert or update on public.jobs
  for each row execute function private.stamp_job();
create or replace trigger keep_deleted_job after delete on public.jobs
  for each row execute function private.keep_deleted_job();

-- Access: nobody without a login, and only staff with one.
alter table public.staff enable row level security;
alter table public.jobs enable row level security;
alter table private.deleted_jobs enable row level security;

revoke all on public.staff, public.jobs from public, anon, authenticated;
revoke all on private.deleted_jobs from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_staff() to authenticated;
grant select on public.staff to authenticated;
grant select, insert, update, delete on public.jobs to authenticated;

drop policy if exists "Staff see the staff list" on public.staff;
create policy "Staff see the staff list" on public.staff for select to authenticated
  using ((select private.is_staff()));

drop policy if exists "Staff manage jobs" on public.jobs;
create policy "Staff manage jobs" on public.jobs for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

-- What is printed on the documents the company sends, such as its address and bank details.
create table if not exists public.settings (
  id text primary key check (id = 'company'),
  data jsonb not null check (jsonb_typeof(data) = 'object')
);
alter table public.settings enable row level security;
revoke all on public.settings from public, anon, authenticated;
grant select, insert, update on public.settings to authenticated;
drop policy if exists "Staff manage settings" on public.settings;
create policy "Staff manage settings" on public.settings for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

-- What anyone with a job's tracking link sees, without a login. Only what is named here ever leaves the database this way.
-- src/lib/tracking.ts builds the same thing: change both together.
create unique index if not exists jobs_share_token on public.jobs ((data #>> '{share,token}')) where data #>> '{share,token}' is not null;

create or replace function public.track(token text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'jobNo', j.data -> 'jobNo', 'type', j.data -> 'type', 'completed', coalesce(j.data -> 'completed', 'false'),
    'fields', (select coalesce(jsonb_object_agg(f.key, f.value), '{}') from jsonb_each(j.data -> 'fields') f
      where f.key in ('vessel', 'pol', 'pod', 'etdPol', 'etaPod', 'mblNo', 'hblNo', 'bookingNo', 'volume')),
    'steps', (select coalesce(jsonb_object_agg(s.key, s.value), '{}') from jsonb_each(j.data -> 'steps') s
      where s.key in ('booking', 'haulier', 'si', 'bl', 'im_bl', 'im_noa', 'im_inv_pkl', 'im_k1', 'im_duty', 'im_transport')),
    'containers', (select coalesce(jsonb_agg(c.value -> 'no'), '[]') from jsonb_array_elements(j.data -> 'containers') c where c.value ->> 'no' <> ''),
    'files', (select coalesce(jsonb_agg(jsonb_build_object('label', d.value -> 'label', 'url', d.value -> 'url')), '[]')
      from jsonb_array_elements(j.data #> '{share,files}') d where (d.value ->> 'until')::timestamptz > now()),
    'company', coalesce((select jsonb_build_object('name', s.data -> 'name', 'details', s.data -> 'details') from public.settings s where s.id = 'company'), '{}')
  )
  from public.jobs j
  where j.data #>> '{share,token}' = track.token and length(track.token) >= 32
$$;
revoke all on function public.track(text) from public;
grant execute on function public.track(text) to anon, authenticated;

-- The PDFs. Private: they can only be opened by staff who are signed in.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('documents', 'documents', false, 20971520, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

-- A stored PDF can be opened, added or deleted, but not changed.
drop policy if exists "Staff open documents" on storage.objects;
create policy "Staff open documents" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and (select private.is_staff()));

drop policy if exists "Staff add documents" on storage.objects;
create policy "Staff add documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and (select private.is_staff()));

drop policy if exists "Staff delete documents" on storage.objects;
create policy "Staff delete documents" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (select private.is_staff()));
