-- SHAMLOKO multi-person job postings and selection
-- Run once in Supabase SQL Editor before deploying the updated index.html.

alter table public.jobs
  add column if not exists positions_needed integer not null default 1;

alter table public.jobs
  drop constraint if exists jobs_positions_needed_positive;
alter table public.jobs
  add constraint jobs_positions_needed_positive check (positions_needed >= 1 and positions_needed <= 500);

-- Select one applicant without rejecting the other pending applicants.
-- A job remains published until the requested number of people has been accepted.
create or replace function public.select_job_applicant_slot(p_application uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_job_id uuid;
  v_poster_id uuid;
  v_required integer;
  v_accepted integer;
  v_status text;
begin
  select ja.job_id, j.poster_id, coalesce(j.positions_needed, 1)
    into v_job_id, v_poster_id, v_required
  from public.job_applications ja
  join public.jobs j on j.id = ja.job_id
  where ja.id = p_application
  for update of ja, j;

  if v_job_id is null then
    raise exception 'Application not found';
  end if;
  if auth.uid() is distinct from v_poster_id then
    raise exception 'Only the job poster can select an applicant';
  end if;

  update public.job_applications
    set status = 'accepted'
  where id = p_application and status = 'pending';

  if not found then
    raise exception 'This application is no longer pending';
  end if;

  select count(*) into v_accepted
  from public.job_applications
  where job_id = v_job_id and status = 'accepted';

  if v_accepted >= v_required then
    update public.jobs set status = 'assigned' where id = v_job_id;
    v_status := 'assigned';
  else
    update public.jobs set status = 'published' where id = v_job_id;
    v_status := 'published';
  end if;

  return jsonb_build_object('job_id', v_job_id, 'accepted', v_accepted,
                            'positions_needed', v_required, 'job_status', v_status);
end;
$$;

revoke all on function public.select_job_applicant_slot(uuid) from public;
grant execute on function public.select_job_applicant_slot(uuid) to authenticated;

-- Keep expired jobs out of listings via the app's deadline filter. This migration
-- intentionally does not physically delete job or application records.
-- SHAMLOKO profile photo likes and comments
-- Run once in Supabase SQL Editor before deploying this update.

create table if not exists public.profile_post_likes (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.profile_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique(post_id,user_id)
);

create table if not exists public.profile_post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.profile_posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  comment text not null check (char_length(trim(comment)) between 1 and 1000),
  created_at timestamptz not null default now()
);

create index if not exists profile_post_likes_post_id_idx on public.profile_post_likes(post_id);
create index if not exists profile_post_comments_post_id_created_idx on public.profile_post_comments(post_id,created_at);

alter table public.profile_post_likes enable row level security;
alter table public.profile_post_comments enable row level security;

drop policy if exists "Profile post likes are visible to everyone" on public.profile_post_likes;
create policy "Profile post likes are visible to everyone" on public.profile_post_likes for select using (true);
drop policy if exists "Members can like profile posts" on public.profile_post_likes;
create policy "Members can like profile posts" on public.profile_post_likes for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Members can remove their profile post likes" on public.profile_post_likes;
create policy "Members can remove their profile post likes" on public.profile_post_likes for delete to authenticated using (auth.uid() = user_id);

drop policy if exists "Profile post comments are visible to everyone" on public.profile_post_comments;
create policy "Profile post comments are visible to everyone" on public.profile_post_comments for select using (true);
drop policy if exists "Members can comment on profile posts" on public.profile_post_comments;
create policy "Members can comment on profile posts" on public.profile_post_comments for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Members can delete their profile post comments" on public.profile_post_comments;
create policy "Members can delete their profile post comments" on public.profile_post_comments for delete to authenticated using (auth.uid() = user_id);

-- iShamloco feature update: member job preferences, service provider directory,
-- expanded issue reports, first-free application and admin post moderation.

alter table public.profiles
  add column if not exists job_preferences text[] not null default '{}';

-- Reports can be about a job or about the platform/member experience generally.
alter table public.reports alter column job_id drop not null;
alter table public.reports
  add column if not exists report_type text not null default 'Job listing report',
  add column if not exists details text,
  add column if not exists contact_details text;

create table if not exists public.service_providers (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 2 and 120),
  category text not null check (char_length(trim(category)) between 2 and 80),
  description text,
  phone text not null,
  website text,
  district_id integer references public.districts(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','active','rejected','suspended')),
  created_at timestamptz not null default now()
);
create index if not exists service_providers_status_created_idx
  on public.service_providers(status, created_at desc);
create index if not exists service_providers_district_idx
  on public.service_providers(district_id);
alter table public.service_providers enable row level security;
drop policy if exists "Active service providers are public" on public.service_providers;
create policy "Active service providers are public" on public.service_providers
  for select using (status = 'active' or auth.uid() = owner_id);
drop policy if exists "Members can submit service provider listings" on public.service_providers;
create policy "Members can submit service provider listings" on public.service_providers
  for insert to authenticated with check (auth.uid() = owner_id and status = 'pending');
drop policy if exists "Owners can update pending service provider listings" on public.service_providers;
create policy "Owners can update pending service provider listings" on public.service_providers
  for update to authenticated using (auth.uid() = owner_id and status = 'pending')
  with check (auth.uid() = owner_id and status = 'pending');

-- The database, not the browser, enforces that only the first application is free.
create or replace function public.submit_first_free_job_application(
  p_job_id uuid,
  p_intro text,
  p_proposed_price_zmw numeric default null,
  p_estimated_time text default null,
  p_portfolio_url text default null
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user uuid := auth.uid();
  v_count integer;
  v_job public.jobs%rowtype;
  v_application uuid;
begin
  if v_user is null then raise exception 'AUTHENTICATION_REQUIRED'; end if;
  perform pg_advisory_xact_lock(hashtextextended(v_user::text, 0));
  select * into v_job from public.jobs
    where id = p_job_id and status in ('published','applications_open') and deleted_at is null
    for update;
  if not found then raise exception 'JOB_NOT_AVAILABLE'; end if;
  if v_job.poster_id = v_user then raise exception 'CANNOT_APPLY_TO_OWN_JOB'; end if;
  select count(*) into v_count from public.job_applications where applicant_id = v_user;
  if v_count > 0 then raise exception 'FREE_APPLICATION_ALREADY_USED'; end if;
  if exists(select 1 from public.job_applications where job_id = p_job_id and applicant_id = v_user) then
    raise exception 'ALREADY_APPLIED';
  end if;
  insert into public.job_applications(job_id, applicant_id, intro, proposed_price_zmw, estimated_time, portfolio_url)
  values(p_job_id, v_user, p_intro, p_proposed_price_zmw, p_estimated_time, p_portfolio_url)
  returning id into v_application;
  return jsonb_build_object('application_id', v_application, 'free', true);
end;
$$;
revoke all on function public.submit_first_free_job_application(uuid,text,numeric,text,text) from public;
grant execute on function public.submit_first_free_job_application(uuid,text,numeric,text,text) to authenticated;

-- Admin-only moderation functions reuse the existing admin_stats authorization gate.
create or replace function public.admin_review_service_provider(p_provider uuid, p_status text)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform public.admin_stats();
  if p_status not in ('active','rejected','suspended') then raise exception 'Invalid provider status'; end if;
  update public.service_providers set status=p_status where id=p_provider;
  if not found then raise exception 'Service provider not found'; end if;
end; $$;
revoke all on function public.admin_review_service_provider(uuid,text) from public;
grant execute on function public.admin_review_service_provider(uuid,text) to authenticated;

create or replace function public.admin_delete_profile_post(p_post uuid)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform public.admin_stats();
  delete from public.profile_posts where id=p_post;
  if not found then raise exception 'Post not found'; end if;
end; $$;
revoke all on function public.admin_delete_profile_post(uuid) from public;
grant execute on function public.admin_delete_profile_post(uuid) to authenticated;

create or replace function public.admin_list_service_providers()
returns table(id uuid,name text,category text,description text,phone text,website text,status text,created_at timestamptz,full_name text)
language plpgsql security definer set search_path=public as $$
begin
  perform public.admin_stats();
  return query select sp.id,sp.name,sp.category,sp.description,sp.phone,sp.website,sp.status,sp.created_at,p.full_name
    from public.service_providers sp left join public.profiles p on p.id=sp.owner_id
    order by sp.created_at desc limit 300;
end; $$;
revoke all on function public.admin_list_service_providers() from public;
grant execute on function public.admin_list_service_providers() to authenticated;

create or replace function public.admin_list_profile_posts()
returns table(id uuid, caption text, image_url text, created_at timestamptz, full_name text)
language plpgsql security definer set search_path=public as $$
begin
  perform public.admin_stats();
  return query select pp.id,pp.caption,pp.image_url,pp.created_at,p.full_name
    from public.profile_posts pp left join public.profiles p on p.id=pp.user_id
    order by pp.created_at desc limit 300;
end; $$;
revoke all on function public.admin_list_profile_posts() from public;
grant execute on function public.admin_list_profile_posts() to authenticated;

-- iShamloco Explore categories, professional credentials and separate rental directory
-- Ensure the physical-job location choice exists before the updated frontend queries it.
alter table public.jobs
  add column if not exists location_mode text,
  add column if not exists neighbourhood text;

alter table public.service_providers
  add column if not exists qualifications text,
  add column if not exists experience text;

create table if not exists public.homes_for_rent (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 5 and 160),
  description text,
  rent_zmw numeric(12,2) not null check (rent_zmw > 0),
  property_type text not null default 'House',
  bedrooms integer not null default 0 check (bedrooms >= 0),
  bathrooms integer not null default 0 check (bathrooms >= 0),
  district_id integer references public.districts(id) on delete set null,
  neighbourhood text,
  phone text not null,
  status text not null default 'pending' check (status in ('pending','active','rejected','suspended')),
  created_at timestamptz not null default now()
);
create index if not exists homes_for_rent_status_created_idx
  on public.homes_for_rent(status, created_at desc);
create index if not exists homes_for_rent_district_idx
  on public.homes_for_rent(district_id);
alter table public.homes_for_rent enable row level security;
drop policy if exists "Active rental homes are public" on public.homes_for_rent;
create policy "Active rental homes are public" on public.homes_for_rent
  for select using (status = 'active' or auth.uid() = owner_id);
drop policy if exists "Members can submit rental homes" on public.homes_for_rent;
create policy "Members can submit rental homes" on public.homes_for_rent
  for insert to authenticated with check (auth.uid() = owner_id and status = 'pending');
drop policy if exists "Owners can edit pending rental homes" on public.homes_for_rent;
create policy "Owners can edit pending rental homes" on public.homes_for_rent
  for update to authenticated using (auth.uid() = owner_id and status = 'pending')
  with check (auth.uid() = owner_id and status = 'pending');

-- Admin moderation uses the existing admin_stats authorization gate.
create or replace function public.admin_review_rental_home(p_home uuid, p_status text)
returns void language plpgsql security definer set search_path=public as $$
begin
  perform public.admin_stats();
  if p_status not in ('active','rejected','suspended') then raise exception 'Invalid rental status'; end if;
  update public.homes_for_rent set status=p_status where id=p_home;
  if not found then raise exception 'Rental listing not found'; end if;
end; $$;
revoke all on function public.admin_review_rental_home(uuid,text) from public;
grant execute on function public.admin_review_rental_home(uuid,text) to authenticated;

create or replace function public.admin_list_rental_homes()
returns table(id uuid,title text,description text,rent_zmw numeric,property_type text,bedrooms integer,bathrooms integer,district_id integer,neighbourhood text,phone text,status text,created_at timestamptz,full_name text)
language plpgsql security definer set search_path=public as $$
begin
  perform public.admin_stats();
  return query select h.id,h.title,h.description,h.rent_zmw,h.property_type,h.bedrooms,h.bathrooms,h.district_id,h.neighbourhood,h.phone,h.status,h.created_at,p.full_name
    from public.homes_for_rent h left join public.profiles p on p.id=h.owner_id
    order by h.created_at desc limit 300;
end; $$;
revoke all on function public.admin_list_rental_homes() from public;
grant execute on function public.admin_list_rental_homes() to authenticated;
