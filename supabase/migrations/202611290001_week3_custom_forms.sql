-- Non-destructive migration for dynamic custom forms and append-only schema versioning.
-- Preserves all Week 2 tables, RLS policies, and public.create_sales_form(text).
begin;

create index if not exists form_versions_form_version_desc_idx
  on public.form_versions (form_id, version desc);

-- Transactional custom form + v1 JSON Schema creation.
-- Runs with caller permissions (SECURITY INVOKER) so RLS remains active.
create or replace function public.create_custom_form(
  p_title text,
  p_schema_json jsonb
)
returns table (
  form_id uuid,
  form_version_id uuid,
  version integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  v_form_id uuid;
  v_version_id uuid;
begin
  if caller is null then
    raise exception 'Authentication required';
  end if;

  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then
    raise exception 'Invalid title';
  end if;

  if p_schema_json is null
     or jsonb_typeof(p_schema_json) <> 'object'
     or coalesce(p_schema_json->>'type', '') <> 'object'
     or jsonb_typeof(p_schema_json->'properties') <> 'object'
     or p_schema_json->'properties' = '{}'::jsonb then
    raise exception 'Invalid form schema';
  end if;

  insert into public.forms (owner_id, title)
  values (caller, btrim(p_title))
  returning id into v_form_id;

  insert into public.form_versions (form_id, owner_id, version, schema_json)
  values (v_form_id, caller, 1, p_schema_json)
  returning id into v_version_id;

  return query select v_form_id, v_version_id, 1;
end;
$$;

revoke all on function public.create_custom_form(text, jsonb) from public, anon;
grant execute on function public.create_custom_form(text, jsonb) to authenticated;

-- Transactional form update: updates title and appends version N+1 without
-- overwriting earlier form_versions rows.
-- Runs with caller permissions (SECURITY INVOKER) so RLS remains active.
create or replace function public.create_form_version(
  p_form_id uuid,
  p_title text,
  p_schema_json jsonb
)
returns table (
  form_id uuid,
  form_version_id uuid,
  version integer
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  v_locked_id uuid;
  v_next_version integer;
  v_version_id uuid;
begin
  if caller is null then
    raise exception 'Authentication required';
  end if;

  if p_form_id is null then
    raise exception 'Invalid form id';
  end if;

  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then
    raise exception 'Invalid title';
  end if;

  if p_schema_json is null
     or jsonb_typeof(p_schema_json) <> 'object'
     or coalesce(p_schema_json->>'type', '') <> 'object'
     or jsonb_typeof(p_schema_json->'properties') <> 'object'
     or p_schema_json->'properties' = '{}'::jsonb then
    raise exception 'Invalid form schema';
  end if;

  -- Row lock prevents concurrent version-number races; RLS enforces ownership.
  select f.id
    into v_locked_id
    from public.forms f
   where f.id = p_form_id
     and f.owner_id = caller
     for update;

  if v_locked_id is null then
    raise exception 'Form not found' using errcode = 'P0002';
  end if;

  update public.forms f
     set title = btrim(p_title)
   where f.id = p_form_id
     and f.owner_id = caller;

  select coalesce(max(fv.version), 0) + 1
    into v_next_version
    from public.form_versions fv
   where fv.form_id = p_form_id
     and fv.owner_id = caller;

  insert into public.form_versions (form_id, owner_id, version, schema_json)
  values (p_form_id, caller, v_next_version, p_schema_json)
  returning id into v_version_id;

  return query select p_form_id, v_version_id, v_next_version;
end;
$$;

revoke all on function public.create_form_version(uuid, text, jsonb) from public, anon;
grant execute on function public.create_form_version(uuid, text, jsonb) to authenticated;

commit;