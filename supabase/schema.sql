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

-- The name of whoever is making a change.
create or replace function private.who() returns text
language sql stable security definer set search_path = '' as $$
  select case when auth.uid() is null then 'Supabase dashboard'
    else coalesce((select name from public.staff where user_id = auth.uid()), 'Someone not on the staff list') end
$$;

create or replace function private.list_of(value jsonb) returns jsonb
language sql immutable set search_path = '' as $$ select case when jsonb_typeof(value) = 'array' then value else '[]' end $$;
create or replace function private.object_of(value jsonb) returns jsonb
language sql immutable set search_path = '' as $$ select case when jsonb_typeof(value) = 'object' then value else '{}' end $$;

-- The database fills these in itself, so the app can't get them wrong, and nobody can use another person's name.
create or replace function private.stamp_job() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was jsonb := '{}';
begin
  if tg_op = 'UPDATE' then was := old.data; end if;
  new.data := new.data - 'createdBy' || jsonb_build_object('updatedBy', private.who());
  if tg_op = 'INSERT' then new.data := new.data || jsonb_build_object('createdBy', private.who());
  elsif was ? 'createdBy' then new.data := new.data || jsonb_build_object('createdBy', was -> 'createdBy');
  end if;
  -- Who uploaded each PDF. For one that was already there, that stays as it was.
  if jsonb_typeof(new.data -> 'files') = 'array' then
    new.data := jsonb_set(new.data, '{files}', (
      select coalesce(jsonb_agg(case
        when o.value is null then f.value || jsonb_build_object('by', private.who())
        when o.value ? 'by' then f.value || jsonb_build_object('by', o.value -> 'by')
        else f.value - 'by' end order by f.n), '[]')
      from jsonb_array_elements(new.data -> 'files') with ordinality f (value, n)
      left join lateral (select x.value from jsonb_array_elements(private.list_of(was -> 'files')) x where x.value -> 'id' = f.value -> 'id' limit 1) o on true));
  end if;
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

-- The history: who did what, and when. Only the triggers below write in it. Staff can read it, and nobody can change it through the app.
create table if not exists public.history (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  user_id uuid,
  -- Kept as it was at the time, also after someone has left.
  user_name text not null,
  about text not null,
  action text not null check (action in ('created', 'changed', 'deleted')),
  job_id uuid,
  job_no text,
  job_type text,
  -- A list of {path, from, to}. src/lib/history.ts puts it into words.
  changes jsonb not null default '[]'
);
-- Set apart from the table, so that running this again also updates an older one.
alter table public.history drop constraint if exists history_about_check;
alter table public.history add constraint history_about_check check (about in ('job', 'company', 'staff', 'quote', 'rate', 'customer'));
create index if not exists history_job on public.history (job_id, id desc);
create index if not exists history_user on public.history (user_id, id desc);

create or replace function private.share_of(share jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(share) = 'object' then jsonb_build_object('since', share -> 'since', 'files',
    (select coalesce(jsonb_agg(jsonb_build_object('label', f -> 'label', 'until', f -> 'until')), '[]') from jsonb_array_elements(private.list_of(share -> 'files')) f)) end
$$;

-- What is different between two versions of a job.
create or replace function private.changes(was jsonb, now_is jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  with parts (path, a, b) as (
    -- Boxes, ticks and charges, one by one. An empty box is the same as none.
    select jsonb_build_array(g, k), nullif(was -> g -> k, '""'), nullif(now_is -> g -> k, '""')
    from unnest(array['fields', 'steps', 'docs', 'charges']) g,
      lateral jsonb_object_keys(private.object_of(was -> g) || private.object_of(now_is -> g)) k
    union all
    -- Lists: what is gone, and what is new.
    select jsonb_build_array(g),
      (select jsonb_agg(x) from jsonb_array_elements(private.list_of(was -> g)) x where not exists (select 1 from jsonb_array_elements(private.list_of(now_is -> g)) y where y = x)),
      (select jsonb_agg(x) from jsonb_array_elements(private.list_of(now_is -> g)) x where not exists (select 1 from jsonb_array_elements(private.list_of(was -> g)) y where y = x))
    from unnest(array['files', 'invoices', 'containers', 'received']) g
    union all
    -- The tracking link, without the addresses themselves.
    select '["share"]', private.share_of(was -> 'share'), private.share_of(now_is -> 'share')
    union all
    select jsonb_build_array(k), nullif(was -> k, '""'), nullif(now_is -> k, '""')
    from jsonb_object_keys(was || now_is) k
    where k not in ('fields', 'steps', 'docs', 'charges', 'files', 'invoices', 'containers', 'received', 'share', 'id', 'createdAt', 'updatedAt', 'createdBy', 'updatedBy')
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object('path', path, 'from', a, 'to', b)) order by path), '[]') from parts where a is distinct from b
$$;

create or replace function private.record_job() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  job jsonb;
  what jsonb := '[]';
begin
  if tg_op = 'DELETE' then job := old.data; else job := new.data; end if;
  if tg_op = 'INSERT' then what := private.changes('{}', job); end if;
  if tg_op = 'UPDATE' then
    what := private.changes(old.data, job);
    if what = '[]' then return null; end if;
  end if;
  insert into public.history (user_id, user_name, about, action, job_id, job_no, job_type, changes)
  values (auth.uid(), private.who(), 'job', case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end,
    (job ->> 'id')::uuid, job ->> 'jobNo', job ->> 'type', what);
  return null;
end $$;

create or replace trigger record_job after insert or update or delete on public.jobs
  for each row execute function private.record_job();

-- For the letterhead and the staff list.
create or replace function private.record_other() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was jsonb := '{}';
  now_is jsonb := '{}';
  what jsonb;
begin
  if tg_op <> 'INSERT' then was := case when tg_argv[0] = 'company' then to_jsonb(old) -> 'data' else to_jsonb(old) - 'user_id' end; end if;
  if tg_op <> 'DELETE' then now_is := case when tg_argv[0] = 'company' then to_jsonb(new) -> 'data' else to_jsonb(new) - 'user_id' end; end if;
  what := private.changes(was, now_is);
  if what <> '[]' then
    insert into public.history (user_id, user_name, about, action, changes)
    values (auth.uid(), private.who(), tg_argv[0], case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end, what);
  end if;
  return null;
end $$;

create or replace trigger record_staff after insert or update or delete on public.staff
  for each row execute function private.record_other('staff');

-- Quotations, carrier rates and customers. Each is one row, like a job.
create table if not exists public.records (
  id uuid primary key,
  kind text not null check (kind in ('quote', 'rate', 'customer')),
  data jsonb not null,
  version integer not null default 1,
  constraint records_data_is_this_record check (jsonb_typeof(data) = 'object' and data ->> 'id' is not distinct from id::text)
);
create unique index if not exists records_quote_no on public.records (lower(btrim(data ->> 'no'))) where kind = 'quote';
create unique index if not exists records_customer on public.records (lower(btrim(data ->> 'name'))) where kind = 'customer';

create or replace function private.stamp_record() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.data := new.data - 'createdBy' || jsonb_build_object('updatedBy', private.who());
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.kind := old.kind;
    new.version := old.version + 1;
    if old.data ? 'createdBy' then new.data := new.data || jsonb_build_object('createdBy', old.data -> 'createdBy'); end if;
  else
    new.version := 1;
    new.data := new.data || jsonb_build_object('createdBy', private.who());
  end if;
  return new;
end $$;
create or replace trigger stamp_record before insert or update on public.records
  for each row execute function private.stamp_record();

create or replace function private.record_record() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  was jsonb := '{}';
  now_is jsonb := '{}';
  latest jsonb;
  what jsonb;
begin
  if tg_op <> 'INSERT' then was := old.data; end if;
  if tg_op <> 'DELETE' then now_is := new.data; end if;
  latest := case when tg_op = 'DELETE' then was else now_is end;
  what := private.changes(was, now_is);
  if what <> '[]' then
    insert into public.history (user_id, user_name, about, action, job_no, job_type, changes)
    values (auth.uid(), private.who(), case when tg_op = 'DELETE' then old.kind else new.kind end, case tg_op when 'INSERT' then 'created' when 'UPDATE' then 'changed' else 'deleted' end,
      coalesce(latest ->> 'no', latest ->> 'name', concat_ws(' ', latest ->> 'carrier', latest ->> 'pol', 'to', latest ->> 'pod')), latest ->> 'type', what);
  end if;
  return null;
end $$;
create or replace trigger record_record after insert or update or delete on public.records
  for each row execute function private.record_record();

-- What is known from before the history began: who changed each job last, and who deleted one.
do $$ begin
  if not exists (select 1 from public.history where about = 'job') then
    insert into public.history (at, user_id, user_name, about, action, job_id, job_no, job_type)
    select x.at, x.by, coalesce(s.name, case when x.by is null then 'Unknown' else 'Someone who has left' end), 'job', x.action, x.id, x.data ->> 'jobNo', x.data ->> 'type'
    from (select updated_at as at, updated_by as by, 'changed' as action, id, data from public.jobs
      union all select deleted_at, deleted_by, 'deleted', id, data from private.deleted_jobs) x
    left join public.staff s on s.user_id = x.by
    order by x.at;
  end if;
end $$;

-- Whether a PDF belongs to a job, or did when that job was deleted.
create or replace function private.in_a_job(file_name text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.jobs where data -> 'files' @> jsonb_build_array(jsonb_build_object('id', replace(file_name, '.pdf', ''))))
    or exists (select 1 from private.deleted_jobs where data -> 'files' @> jsonb_build_array(jsonb_build_object('id', replace(file_name, '.pdf', ''))))
$$;

-- Access: nobody without a login, and only staff with one.
alter table public.staff enable row level security;
alter table public.jobs enable row level security;
alter table private.deleted_jobs enable row level security;
alter table public.history enable row level security;
alter table public.records enable row level security;

revoke all on public.staff, public.jobs, public.history, public.records from public, anon, authenticated;
revoke all on private.deleted_jobs from public, anon, authenticated;
revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_staff(), private.in_a_job(text) to authenticated;
grant select on public.staff, public.history to authenticated;
grant select, insert, update, delete on public.jobs, public.records to authenticated;

drop policy if exists "Staff see the staff list" on public.staff;
create policy "Staff see the staff list" on public.staff for select to authenticated
  using ((select private.is_staff()));

drop policy if exists "Staff read the history" on public.history;
create policy "Staff read the history" on public.history for select to authenticated
  using ((select private.is_staff()));

drop policy if exists "Staff manage jobs" on public.jobs;
create policy "Staff manage jobs" on public.jobs for all to authenticated
  using ((select private.is_staff())) with check ((select private.is_staff()));

drop policy if exists "Staff manage records" on public.records;
create policy "Staff manage records" on public.records for all to authenticated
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

create or replace trigger record_company after insert or update or delete on public.settings
  for each row execute function private.record_other('company');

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
-- Only after it is taken off its job, so that the history always has who did it.
create policy "Staff delete documents" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and (select private.is_staff()) and not private.in_a_job(name));
