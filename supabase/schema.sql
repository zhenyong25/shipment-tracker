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
