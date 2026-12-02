-- Non-destructive migration for Telegram Bot account linking and draft-only
-- voice entry ingestion.
-- Preserves all Week 2, Week 3, and Week 5 tables, RLS policies, and RPCs.
begin;

create table if not exists public.telegram_links (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  telegram_chat_id bigint not null unique,
  telegram_username text,
  default_form_version_id uuid not null,
  linked_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (default_form_version_id, owner_id)
    references public.form_versions(id, owner_id)
    on delete restrict
);

create table if not exists public.telegram_link_codes (
  code text primary key check (code ~ '^[A-Z0-9]{8}$'),
  owner_id uuid not null references auth.users(id) on delete cascade,
  form_version_id uuid not null,
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (form_version_id, owner_id)
    references public.form_versions(id, owner_id)
    on delete cascade
);

create index if not exists telegram_links_chat_idx
  on public.telegram_links (telegram_chat_id);
create index if not exists telegram_link_codes_owner_idx
  on public.telegram_link_codes (owner_id, created_at desc);

alter table public.telegram_links enable row level security;
alter table public.telegram_link_codes enable row level security;

revoke all on public.telegram_links, public.telegram_link_codes from anon, authenticated;
grant select, delete on public.telegram_links to authenticated;
grant update (default_form_version_id, updated_at) on public.telegram_links to authenticated;
grant select, insert, delete on public.telegram_link_codes to authenticated;

drop policy if exists telegram_links_owner_read on public.telegram_links;
create policy telegram_links_owner_read
  on public.telegram_links
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists telegram_links_owner_update on public.telegram_links;
create policy telegram_links_owner_update
  on public.telegram_links
  for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists telegram_links_owner_delete on public.telegram_links;
create policy telegram_links_owner_delete
  on public.telegram_links
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists telegram_link_codes_owner_read on public.telegram_link_codes;
create policy telegram_link_codes_owner_read
  on public.telegram_link_codes
  for select
  to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists telegram_link_codes_owner_insert on public.telegram_link_codes;
create policy telegram_link_codes_owner_insert
  on public.telegram_link_codes
  for insert
  to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists telegram_link_codes_owner_delete on public.telegram_link_codes;
create policy telegram_link_codes_owner_delete
  on public.telegram_link_codes
  for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- Generates an 8-character single-use link code (15-minute TTL) for the
-- signed-in user and chosen form version. Runs with caller permissions.
create or replace function public.create_telegram_link_code(
  p_form_version_id uuid
)
returns table (
  code text,
  form_version_id uuid,
  expires_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  v_alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  v_code text := '';
  v_expires timestamptz := now() + interval '15 minutes';
  v_idx integer;
  v_attempt integer := 0;
begin
  if caller is null then
    raise exception 'Authentication required';
  end if;

  if not exists (
    select 1
      from public.form_versions fv
     where fv.id = p_form_version_id
       and fv.owner_id = caller
  ) then
    raise exception 'Form version not found' using errcode = 'P0002';
  end if;

  delete from public.telegram_link_codes tlc
   where tlc.owner_id = caller
     and (tlc.consumed_at is null or tlc.expires_at < now());

  loop
    v_attempt := v_attempt + 1;
    v_code := '';
    for i in 1..8 loop
      v_idx := 1 + floor(random() * length(v_alphabet))::integer;
      v_code := v_code || substr(v_alphabet, v_idx, 1);
    end loop;

    begin
      insert into public.telegram_link_codes (
        code,
        owner_id,
        form_version_id,
        expires_at
      )
      values (
        v_code,
        caller,
        p_form_version_id,
        v_expires
      );
      exit;
    exception
      when unique_violation then
        if v_attempt >= 10 then
          raise exception 'Could not allocate link code';
        end if;
    end;
  end loop;

  return query select v_code, p_form_version_id, v_expires;
end;
$$;

revoke all on function public.create_telegram_link_code(uuid) from public, anon;
grant execute on function public.create_telegram_link_code(uuid) to authenticated;

-- Atomically consumes a one-time link code from the Telegram bot webhook and
-- links the Telegram chat to the VoiceDoc user's account.
create or replace function public.consume_telegram_link_code(
  p_code text,
  p_chat_id bigint,
  p_username text default null
)
returns table (
  linked boolean,
  form_title text,
  version integer
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_clean_code text := upper(btrim(coalesce(p_code, '')));
  v_row public.telegram_link_codes%rowtype;
  v_title text;
  v_version integer;
begin
  if p_chat_id is null or v_clean_code !~ '^[A-Z0-9]{8}$' then
    return query select false, null::text, null::integer;
    return;
  end if;

  select *
    into v_row
    from public.telegram_link_codes tlc
   where tlc.code = v_clean_code
     and tlc.consumed_at is null
     and tlc.expires_at > now()
     for update;

  if v_row.code is null then
    return query select false, null::text, null::integer;
    return;
  end if;

  update public.telegram_link_codes tlc
     set consumed_at = now()
   where tlc.code = v_row.code;

  -- Rebind this Telegram chat if it was previously linked to another account.
  delete from public.telegram_links tl
   where tl.telegram_chat_id = p_chat_id
     and tl.owner_id <> v_row.owner_id;

  insert into public.telegram_links (
    owner_id,
    telegram_chat_id,
    telegram_username,
    default_form_version_id,
    linked_at,
    updated_at
  )
  values (
    v_row.owner_id,
    p_chat_id,
    nullif(btrim(coalesce(p_username, '')), ''),
    v_row.form_version_id,
    now(),
    now()
  )
  on conflict (owner_id) do update
    set telegram_chat_id = excluded.telegram_chat_id,
        telegram_username = excluded.telegram_username,
        default_form_version_id = excluded.default_form_version_id,
        updated_at = now();

  select f.title, fv.version
    into v_title, v_version
    from public.form_versions fv
    join public.forms f
      on f.id = fv.form_id
     and f.owner_id = fv.owner_id
   where fv.id = v_row.form_version_id
     and fv.owner_id = v_row.owner_id;

  return query select true, v_title, v_version;
end;
$$;

revoke all on function public.consume_telegram_link_code(text, bigint, text) from public, authenticated;
grant execute on function public.consume_telegram_link_code(text, bigint, text) to anon;

-- Resolves the active form version and JSON Schema for a linked Telegram chat.
create or replace function public.get_telegram_chat_context(
  p_chat_id bigint
)
returns table (
  form_version_id uuid,
  form_title text,
  version integer,
  schema_json jsonb
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_chat_id is null then
    return;
  end if;

  return query
  select fv.id, f.title, fv.version, fv.schema_json
    from public.telegram_links tl
    join public.form_versions fv
      on fv.id = tl.default_form_version_id
     and fv.owner_id = tl.owner_id
    join public.forms f
      on f.id = fv.form_id
     and f.owner_id = fv.owner_id
   where tl.telegram_chat_id = p_chat_id;
end;
$$;

revoke all on function public.get_telegram_chat_context(bigint) from public, authenticated;
grant execute on function public.get_telegram_chat_context(bigint) to anon;

-- Creates an unconfirmed draft entry (status = 'draft', confirmed_at = null)
-- from a verified Telegram voice note. Never creates confirmed records.
create or replace function public.create_telegram_draft_entry(
  p_chat_id bigint,
  p_form_version_id uuid,
  p_data jsonb
)
returns table (
  id uuid,
  status text,
  created_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_owner_id uuid;
begin
  if p_chat_id is null or p_form_version_id is null then
    raise exception 'Invalid Telegram draft parameters';
  end if;

  if p_data is null or jsonb_typeof(p_data) <> 'object' then
    raise exception 'Invalid entry data';
  end if;

  select tl.owner_id
    into v_owner_id
    from public.telegram_links tl
   where tl.telegram_chat_id = p_chat_id;

  if v_owner_id is null then
    raise exception 'Telegram chat is not linked' using errcode = 'P0002';
  end if;

  if not exists (
    select 1
      from public.form_versions fv
     where fv.id = p_form_version_id
       and fv.owner_id = v_owner_id
  ) then
    raise exception 'Form version not found' using errcode = 'P0002';
  end if;

  return query
  insert into public.entries (
    owner_id,
    form_version_id,
    status,
    data,
    confirmed_at
  )
  values (
    v_owner_id,
    p_form_version_id,
    'draft',
    p_data,
    null
  )
  returning entries.id, entries.status, entries.created_at;
end;
$$;

revoke all on function public.create_telegram_draft_entry(bigint, uuid, jsonb) from public, authenticated;
grant execute on function public.create_telegram_draft_entry(bigint, uuid, jsonb) to anon;

commit;