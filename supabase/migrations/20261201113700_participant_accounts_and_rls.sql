alter table public.assessments
  add column collect_participant_name boolean not null default true;

update public.assessments
set collect_participant_name = false
where slug in (
  'tdah-adulto',
  'rastreio-burnout',
  'rastreio-tea-adultos',
  'rastreio-sintomas-depressivos'
);

create table public.assessment_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null default '' check (length(full_name) <= 120),
  email text not null,
  whatsapp text not null default '' check (length(whatsapp) <= 40),
  email_confirmed_at timestamptz,
  registration_consent_at timestamptz,
  registration_consent_version text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.assessment_profiles enable row level security;
revoke all on public.assessment_profiles from public, anon, authenticated;
grant select on public.assessment_profiles to authenticated;
grant update (full_name, whatsapp) on public.assessment_profiles to authenticated;

create policy "participants and clinic staff read assessment profiles"
  on public.assessment_profiles
  for select
  to authenticated
  using (
    user_id = auth.uid()
    or public.has_role(auth.uid(), 'admin')
    or public.has_role(auth.uid(), 'equipe')
  );

create policy "participants update own assessment profile"
  on public.assessment_profiles
  for update
  to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

create or replace function public.set_assessment_profile_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at = now();
  return new;
end
$$;

create trigger assessment_profiles_updated_at
  before update on public.assessment_profiles
  for each row
  execute function public.set_assessment_profile_updated_at();

create or replace function public.sync_assessment_profile_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    if new.email is not null then
      insert into public.assessment_profiles as current_profile (
        user_id,
        full_name,
        email,
        whatsapp,
        email_confirmed_at,
        registration_consent_at,
        registration_consent_version
      )
      values (
        new.id,
        coalesce(
          nullif(btrim(new.raw_user_meta_data ->> 'full_name'), ''),
          nullif(btrim(new.raw_user_meta_data ->> 'name'), ''),
          ''
        ),
        lower(new.email),
        coalesce(btrim(new.raw_user_meta_data ->> 'whatsapp'), ''),
        new.email_confirmed_at,
        case
          when new.raw_user_meta_data ->> 'registration_consent' = 'true' then now()
          else null
        end,
        case
          when new.raw_user_meta_data ->> 'registration_consent' = 'true'
            then new.raw_user_meta_data ->> 'registration_consent_version'
          else null
        end
      )
      on conflict (user_id) do nothing;
    end if;
  else
    update public.assessment_profiles
    set email = lower(new.email),
        email_confirmed_at = new.email_confirmed_at,
        updated_at = now()
    where user_id = new.id
      and new.email is not null;
  end if;

  return new;
end
$$;

revoke all on function public.sync_assessment_profile_auth_user() from public, anon, authenticated;

create trigger on_auth_user_assessment_profile
  after insert or update of email, email_confirmed_at on auth.users
  for each row
  execute function public.sync_assessment_profile_auth_user();

create or replace function public.complete_assessment_profile(
  _full_name text,
  _whatsapp text,
  _consent_accepted boolean,
  _consent_version text
)
returns void
language plpgsql
security definer
set search_path = public, auth, pg_temp
as $$
declare
  current_user_id uuid := auth.uid();
  current_email text;
  current_email_confirmed_at timestamptz;
begin
  if current_user_id is null then
    raise exception 'Authentication is required';
  end if;

  if not coalesce(_consent_accepted, false)
    or _consent_version is distinct from '2026-12-01-v1'
  then
    raise exception 'Registration privacy consent is required';
  end if;

  if length(btrim(coalesce(_full_name, ''))) not between 1 and 120 then
    raise exception 'Name must contain between 1 and 120 characters';
  end if;

  if length(btrim(coalesce(_whatsapp, ''))) not between 8 and 40 then
    raise exception 'WhatsApp must contain between 8 and 40 characters';
  end if;

  select email, email_confirmed_at
  into current_email, current_email_confirmed_at
  from auth.users
  where id = current_user_id;

  if current_email is null or current_email_confirmed_at is null then
    raise exception 'A verified email address is required';
  end if;

  insert into public.assessment_profiles as current_profile (
    user_id,
    full_name,
    email,
    whatsapp,
    email_confirmed_at,
    registration_consent_at,
    registration_consent_version
  )
  values (
    current_user_id,
    btrim(_full_name),
    lower(current_email),
    btrim(_whatsapp),
    current_email_confirmed_at,
    now(),
    _consent_version
  )
  on conflict (user_id) do update
  set full_name = excluded.full_name,
      email = excluded.email,
      whatsapp = excluded.whatsapp,
      email_confirmed_at = excluded.email_confirmed_at,
      registration_consent_at = excluded.registration_consent_at,
      registration_consent_version = excluded.registration_consent_version,
      updated_at = now();
end
$$;

revoke all on function public.complete_assessment_profile(text, text, boolean, text)
  from public, anon, authenticated;
grant execute on function public.complete_assessment_profile(text, text, boolean, text)
  to authenticated;

create or replace function public.has_role(_user_id uuid, _role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when auth.role() = 'service_role' or _user_id = auth.uid() then exists (
      select 1
      from public.user_roles
      where user_id = _user_id
        and role = _role
        and is_active
    )
    else false
  end
$$;

revoke all on function public.has_role(uuid, public.app_role) from public, anon;
grant execute on function public.has_role(uuid, public.app_role) to authenticated, service_role;

drop policy if exists "own roles" on public.user_roles;
revoke all on public.user_roles from public, anon, authenticated;

create or replace function public.grant_admin_by_email()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.email is not null
    and new.email_confirmed_at is not null
    and exists (
      select 1
      from public.admin_email_allowlist
      where email = lower(new.email)
    )
  then
    insert into public.user_roles(user_id, role)
    values (new.id, 'admin')
    on conflict (user_id, role) do nothing;
  end if;

  return new;
end
$$;

drop trigger if exists on_auth_user_admin on auth.users;
create trigger on_auth_user_admin
  after insert or update of email, email_confirmed_at on auth.users
  for each row
  execute function public.grant_admin_by_email();

alter table public.triagens
  add column respondent_user_id uuid references auth.users(id) on delete set null,
  add column respondent_name text not null default '';

create index triagens_respondent_user_id_idx
  on public.triagens (respondent_user_id);

drop policy if exists "public insert" on public.triagens;
revoke all on public.triagens from public, anon;
grant insert on public.triagens to authenticated;

create policy "authenticated participants insert own triage"
  on public.triagens
  for insert
  to authenticated
  with check (
    respondent_user_id = auth.uid()
    and lgpd_consent = true
    and crm_status = 'novo'
    and internal_notes = ''
    and exists (
      select 1
      from public.assessment_profiles as profile
      where profile.user_id = auth.uid()
        and profile.full_name = respondent_name
        and profile.email = patient_email
        and profile.whatsapp = patient_whatsapp
        and profile.email_confirmed_at is not null
        and profile.registration_consent_at is not null
        and profile.registration_consent_version = '2026-12-01-v1'
    )
    and exists (
      select 1
      from public.assessments as assessment
      where assessment.id = assessment_id
        and assessment.status = 'published'
    )
  );

revoke select on public.assessments from public, anon;
drop policy if exists "published assessments read" on public.assessments;
drop policy if exists "published assessments read anon" on public.assessments;
drop policy if exists "published assessments read authenticated" on public.assessments;
grant select on public.assessments to authenticated;

create policy "authenticated participants read published assessments"
  on public.assessments
  for select
  to authenticated
  using (status = 'published');
