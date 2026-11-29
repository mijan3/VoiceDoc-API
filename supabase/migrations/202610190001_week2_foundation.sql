-- Apply once to an EMPTY VoiceDoc development project, as the migration administrator.
-- This migration creates objects; it does not drop existing application tables.
begin;
create table public.forms (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (char_length(btrim(title)) between 1 and 80),
  created_at timestamptz not null default now(),
  unique (id, owner_id)
);
create table public.form_versions (
  id uuid primary key default gen_random_uuid(),
  form_id uuid not null,
  owner_id uuid not null,
  version integer not null check (version > 0),
  schema_json jsonb not null check (jsonb_typeof(schema_json) = 'object'),
  created_at timestamptz not null default now(),
  foreign key (form_id, owner_id) references public.forms(id, owner_id) on delete cascade,
  unique (form_id, version),
  unique (id, owner_id)
);
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  form_version_id uuid not null,
  status text not null default 'draft' check (status in ('draft', 'confirmed')),
  data jsonb not null default '{}' check (jsonb_typeof(data) = 'object'),
  confirmed_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (form_version_id, owner_id) references public.form_versions(id, owner_id) on delete cascade,
  check ((status = 'draft' and confirmed_at is null) or (status = 'confirmed' and confirmed_at is not null)),
  unique (id, owner_id)
);
-- Reserved for later processing/correction work. No client writes are allowed yet.
create table public.processing_jobs (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null,
  owner_id uuid not null,
  state text not null default 'queued' check (state in ('queued','running','failed','completed')),
  attempts integer not null default 0 check (attempts between 0 and 3),
  error_code text,
  created_at timestamptz not null default now(),
  foreign key (entry_id, owner_id) references public.entries(id, owner_id) on delete cascade
);
create table public.entry_revisions (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null,
  owner_id uuid not null,
  previous_data jsonb not null,
  revised_data jsonb not null,
  created_at timestamptz not null default now(),
  foreign key (entry_id, owner_id) references public.entries(id, owner_id) on delete cascade
);
create index forms_owner_idx on public.forms(owner_id);
create index versions_owner_idx on public.form_versions(owner_id);
create index entries_owner_idx on public.entries(owner_id);
create index jobs_owner_idx on public.processing_jobs(owner_id);
create index revisions_owner_idx on public.entry_revisions(owner_id);

alter table public.forms enable row level security;
alter table public.form_versions enable row level security;
alter table public.entries enable row level security;
alter table public.processing_jobs enable row level security;
alter table public.entry_revisions enable row level security;
revoke all on public.forms, public.form_versions, public.entries, public.processing_jobs, public.entry_revisions from anon, authenticated;
grant select, insert, delete on public.forms to authenticated;
grant update (title) on public.forms to authenticated;
grant select, insert on public.form_versions to authenticated;
grant select, insert on public.entries to authenticated;
grant select on public.processing_jobs, public.entry_revisions to authenticated;

create policy forms_read on public.forms for select to authenticated using (owner_id = (select auth.uid()));
create policy forms_create on public.forms for insert to authenticated with check (owner_id = (select auth.uid()));
create policy forms_rename on public.forms for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy forms_delete on public.forms for delete to authenticated using (owner_id = (select auth.uid()));
create policy versions_read on public.form_versions for select to authenticated using (owner_id = (select auth.uid()));
create policy versions_create on public.form_versions for insert to authenticated with check (owner_id = (select auth.uid()));
create policy entries_read on public.entries for select to authenticated using (owner_id = (select auth.uid()));
create policy entries_create_draft on public.entries for insert to authenticated with check (
  owner_id = (select auth.uid()) and status = 'draft' and confirmed_at is null
);
create policy jobs_read on public.processing_jobs for select to authenticated using (owner_id = (select auth.uid()));
create policy revisions_read on public.entry_revisions for select to authenticated using (owner_id = (select auth.uid()));

-- Runs with the caller's permissions; RLS remains active. Transactional form + v1 creation.
create function public.create_sales_form(p_title text) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare new_form uuid; caller uuid := auth.uid();
begin
  if caller is null then raise exception 'Authentication required'; end if;
  if p_title is null or char_length(btrim(p_title)) not between 1 and 80 then
    raise exception 'Invalid title';
  end if;
  insert into public.forms(owner_id, title) values (caller, btrim(p_title)) returning id into new_form;
  insert into public.form_versions(form_id, owner_id, version, schema_json)
  values (new_form, caller, 1, '{"type":"object","required":["customer_name","product","quantity","unit_price"],"properties":{"customer_name":{"type":"string"},"product":{"type":"string"},"quantity":{"type":"integer","minimum":1},"unit_price":{"type":"number","minimum":0},"payment_status":{"enum":["Paid","Unpaid","Unknown"]}}}'::jsonb);
  return new_form;
end;
$$;
revoke all on function public.create_sales_form(text) from public, anon;
grant execute on function public.create_sales_form(text) to authenticated;

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('voice-notes', 'voice-notes', false, 2097152, array['audio/wav','audio/mpeg','audio/ogg','audio/webm']);
create policy voice_upload on storage.objects for insert to authenticated with check (
  bucket_id = 'voice-notes' and (storage.foldername(name))[1] = (select auth.uid()::text)
);
create policy voice_read on storage.objects for select to authenticated using (
  bucket_id = 'voice-notes' and (storage.foldername(name))[1] = (select auth.uid()::text)
  and owner_id = (select auth.uid()::text)
);
create policy voice_delete on storage.objects for delete to authenticated using (
  bucket_id = 'voice-notes' and (storage.foldername(name))[1] = (select auth.uid()::text)
  and owner_id = (select auth.uid()::text)
);
commit;
