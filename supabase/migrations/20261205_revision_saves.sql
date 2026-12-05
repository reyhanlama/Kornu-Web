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
