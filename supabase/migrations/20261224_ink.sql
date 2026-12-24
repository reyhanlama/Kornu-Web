-- Handwriting from the iPad app. Adds one table and one function; existing readings, marks and notes are not touched.
-- Ink lives in its own table because the web app rebuilds a reading's data from fixed fields and would drop it there.
-- One row is a few strokes written together, so two devices never overwrite each other's writing.
create table if not exists public.kornu_ink (
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  reading_id text not null check (reading_id ~ '^[a-zA-Z0-9_-]{1,100}$'),
  edited_at bigint not null,                     -- when it was last written on, in milliseconds
  deleted boolean not null default false,        -- erased ink is hidden, not destroyed
  anchor jsonb not null check (jsonb_typeof(anchor) = 'object'),
  strokes jsonb not null check (jsonb_typeof(strokes) = 'array'),  -- for drawing anywhere
  drawing text not null,                         -- the PencilKit original, for editing on iPad
  updated_at timestamptz not null default now(),
  primary key (user_id, id),
  check (octet_length(strokes::text) + octet_length(drawing) < 4000000)
);
create index if not exists kornu_ink_reading on public.kornu_ink (user_id, reading_id);

alter table public.kornu_ink enable row level security;
revoke all on table public.kornu_ink from anon, authenticated;
grant select, insert, update on table public.kornu_ink to authenticated;

drop policy if exists "Kornu readers see their own ink" on public.kornu_ink;
create policy "Kornu readers see their own ink" on public.kornu_ink for select to authenticated
using (user_id = (select auth.uid()));
drop policy if exists "Kornu readers add their own ink" on public.kornu_ink;
create policy "Kornu readers add their own ink" on public.kornu_ink for insert to authenticated
with check (user_id = (select auth.uid()));
drop policy if exists "Kornu readers change their own ink" on public.kornu_ink;
create policy "Kornu readers change their own ink" on public.kornu_ink for update to authenticated
using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- Saves many pieces at once. An older edit never replaces a newer one. Erasing keeps the strokes on the hidden row.
create or replace function public.save_kornu_ink(p_rows jsonb)
returns integer language plpgsql security invoker set search_path = '' as $$
declare
  saved integer := 0;
  erased integer := 0;
begin
  if auth.uid() is null then raise exception 'Sign in to save handwriting.' using errcode = '42501'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'Invalid handwriting.' using errcode = '22023';
  end if;
  insert into public.kornu_ink as ink (user_id, id, reading_id, edited_at, deleted, anchor, strokes, drawing)
  select auth.uid(), (r->>'id')::uuid, r->>'reading_id', (r->>'edited_at')::bigint, false, r->'anchor', r->'strokes', r->>'drawing'
  from jsonb_array_elements(p_rows) r where coalesce((r->>'deleted')::boolean, false) = false
  on conflict (user_id, id) do update set
    edited_at = excluded.edited_at, deleted = false, anchor = excluded.anchor, strokes = excluded.strokes,
    drawing = excluded.drawing, updated_at = clock_timestamp()
  where excluded.edited_at >= ink.edited_at;
  get diagnostics saved = row_count;
  update public.kornu_ink ink set deleted = true, edited_at = (r->>'edited_at')::bigint, updated_at = clock_timestamp()
  from jsonb_array_elements(p_rows) r
  where (r->>'deleted')::boolean and ink.user_id = auth.uid() and ink.id = (r->>'id')::uuid and (r->>'edited_at')::bigint >= ink.edited_at;
  get diagnostics erased = row_count;
  return saved + erased;
end;
$$;
revoke all on function public.save_kornu_ink(jsonb) from public, anon;
grant execute on function public.save_kornu_ink(jsonb) to authenticated;

-- Lets an open web page show ink as it is written. Row-level security applies to these messages too.
do $$ begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
    and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'kornu_ink') then
    alter publication supabase_realtime add table public.kornu_ink;
  end if;
end $$;
