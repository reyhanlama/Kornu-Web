-- Run once in the Supabase SQL editor for the Kornu project.
create table if not exists public.kornu_readings (
  user_id uuid not null references auth.users(id) on delete cascade,
  reading_id text not null,
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  updated_at timestamptz not null default now(),
  primary key (user_id, reading_id)
);

alter table public.kornu_readings enable row level security;
revoke all on table public.kornu_readings from anon, authenticated;
grant select, insert, update, delete on table public.kornu_readings to authenticated;

drop policy if exists "Kornu readers select their own readings" on public.kornu_readings;
create policy "Kornu readers select their own readings"
on public.kornu_readings for select to authenticated
using (user_id = (select auth.uid()));

drop policy if exists "Kornu readers insert their own readings" on public.kornu_readings;
create policy "Kornu readers insert their own readings"
on public.kornu_readings for insert to authenticated
with check (user_id = (select auth.uid()));

drop policy if exists "Kornu readers update their own readings" on public.kornu_readings;
create policy "Kornu readers update their own readings"
on public.kornu_readings for update to authenticated
using (user_id = (select auth.uid()))
with check (user_id = (select auth.uid()));

drop policy if exists "Kornu readers delete their own readings" on public.kornu_readings;
create policy "Kornu readers delete their own readings"
on public.kornu_readings for delete to authenticated
using (user_id = (select auth.uid()));

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'kornu-assets', 'kornu-assets', false, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/gif',
    'application/epub+zip', 'application/x-mobipocket-ebook',
    'application/vnd.amazon.ebook', 'application/x-fictionbook+xml',
    'application/zip', 'application/vnd.comicbook+zip']
)
on conflict (id) do update set
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Kornu readers see their own images" on storage.objects;
create policy "Kornu readers see their own images"
on storage.objects for select to authenticated
using (bucket_id = 'kornu-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Kornu readers upload their own images" on storage.objects;
create policy "Kornu readers upload their own images"
on storage.objects for insert to authenticated
with check (bucket_id = 'kornu-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Kornu readers update their own images" on storage.objects;
create policy "Kornu readers update their own images"
on storage.objects for update to authenticated
using (bucket_id = 'kornu-assets' and (storage.foldername(name))[1] = (select auth.uid())::text)
with check (bucket_id = 'kornu-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

drop policy if exists "Kornu readers delete their own images" on storage.objects;
create policy "Kornu readers delete their own images"
on storage.objects for delete to authenticated
using (bucket_id = 'kornu-assets' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- Revision-safe saves for a fresh deployment. Existing projects use migrations/ in order.
-- Install before deploying the revision-aware client. Does not delete existing content.
alter table public.kornu_readings add column if not exists revision bigint not null default 1;

create or replace function public.bump_kornu_revision()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := clock_timestamp();
  return new;
end;
$$;
drop trigger if exists kornu_revision on public.kornu_readings;
create trigger kornu_revision before update on public.kornu_readings
for each row execute function public.bump_kornu_revision();

create or replace function public.save_kornu_reading(p_reading_id text, p_data jsonb, p_expected_revision bigint default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  owner_id uuid := auth.uid();
  current_row public.kornu_readings%rowtype;
begin
  if owner_id is null then raise exception 'Sign in to save readings.' using errcode = '42501'; end if;
  if p_reading_id is null or length(p_reading_id) > 100 or p_reading_id !~ '^[a-zA-Z0-9_-]+$'
    or jsonb_typeof(p_data) is distinct from 'object'
    or p_data->'item'->>'id' is distinct from p_reading_id
    or jsonb_typeof(p_data->'marks') is distinct from 'array' then
    raise exception 'Invalid reading payload.' using errcode = '22023';
  end if;
  -- Serialize inserts and updates for this owner's reading, including first-save races.
  perform pg_advisory_xact_lock(hashtextextended(owner_id::text || ':' || p_reading_id, 0));
  select * into current_row from public.kornu_readings
    where user_id = owner_id and reading_id = p_reading_id for update;
  if found then
    if p_expected_revision is distinct from current_row.revision then
      return jsonb_build_object('status','conflict','revision',current_row.revision,'data',current_row.data);
    end if;
    update public.kornu_readings set data = p_data
      where user_id = owner_id and reading_id = p_reading_id returning * into current_row;
  else
    if p_expected_revision is not null then
      return jsonb_build_object('status','conflict','revision',null,'data',null);
    end if;
    insert into public.kornu_readings(user_id,reading_id,data)
      values(owner_id,p_reading_id,p_data) returning * into current_row;
  end if;
  return jsonb_build_object('status','saved','revision',current_row.revision);
end;
$$;
revoke all on function public.save_kornu_reading(text,jsonb,bigint) from public, anon;
grant execute on function public.save_kornu_reading(text,jsonb,bigint) to authenticated;

-- Apply only after the new client has been deployed and a revision save was verified.
-- Older clients can still read and retain edits locally, but can no longer overwrite rows.
revoke insert, update, delete on public.kornu_readings from authenticated;
drop policy if exists "Kornu readers update their own images" on storage.objects;
