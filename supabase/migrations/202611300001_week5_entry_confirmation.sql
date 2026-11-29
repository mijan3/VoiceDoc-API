-- Non-destructive migration for human review, revision logging, and explicit
-- draft confirmation (status = 'confirmed').
-- Preserves all Week 2 and Week 3 tables, RLS policies, and RPCs.
begin;

create index if not exists entry_revisions_entry_created_idx
  on public.entry_revisions (entry_id, created_at desc);

-- Allow authenticated owners to update their own draft entries (e.g., to
-- confirm a draft) while preventing edits to already-confirmed entries.
grant update (data, status, confirmed_at) on public.entries to authenticated;

drop policy if exists entries_confirm_draft on public.entries;
create policy entries_confirm_draft
  on public.entries
  for update
  to authenticated
  using (
    owner_id = (select auth.uid())
    and status = 'draft'
  )
  with check (
    owner_id = (select auth.uid())
    and (
      (status = 'draft' and confirmed_at is null)
      or (status = 'confirmed' and confirmed_at is not null)
    )
  );

-- Allow authenticated owners to insert revision records for their own entries.
grant insert on public.entry_revisions to authenticated;

drop policy if exists revisions_create on public.entry_revisions;
create policy revisions_create
  on public.entry_revisions
  for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1
        from public.entries e
       where e.id = entry_id
         and e.owner_id = (select auth.uid())
    )
  );

-- Atomically logs any human edits to entry_revisions and transitions a draft
-- entry to confirmed with confirmed_at = now().
-- Runs with caller permissions (SECURITY INVOKER) so RLS remains active.
create or replace function public.confirm_entry(
  p_entry_id uuid,
  p_revised_data jsonb
)
returns table (
  id uuid,
  form_version_id uuid,
  status text,
  data jsonb,
  confirmed_at timestamptz,
  created_at timestamptz
)
language plpgsql
security invoker
set search_path = ''
as $$
declare
  caller uuid := auth.uid();
  v_entry public.entries%rowtype;
begin
  if caller is null then
    raise exception 'Authentication required';
  end if;

  if p_entry_id is null then
    raise exception 'Invalid entry id';
  end if;

  if p_revised_data is null or jsonb_typeof(p_revised_data) <> 'object' then
    raise exception 'Invalid entry data';
  end if;

  select *
    into v_entry
    from public.entries e
   where e.id = p_entry_id
     and e.owner_id = caller
     for update;

  if v_entry.id is null then
    raise exception 'Entry not found' using errcode = 'P0002';
  end if;

  if v_entry.status <> 'draft' then
    raise exception 'Entry is already confirmed' using errcode = 'P0001';
  end if;

  if v_entry.data is distinct from p_revised_data then
    insert into public.entry_revisions (
      entry_id,
      owner_id,
      previous_data,
      revised_data
    )
    values (
      v_entry.id,
      caller,
      v_entry.data,
      p_revised_data
    );
  end if;

  return query
  update public.entries e
     set data = p_revised_data,
         status = 'confirmed',
         confirmed_at = now()
   where e.id = v_entry.id
     and e.owner_id = caller
     and e.status = 'draft'
  returning e.id, e.form_version_id, e.status, e.data, e.confirmed_at, e.created_at;
end;
$$;

revoke all on function public.confirm_entry(uuid, jsonb) from public, anon;
grant execute on function public.confirm_entry(uuid, jsonb) to authenticated;

commit;