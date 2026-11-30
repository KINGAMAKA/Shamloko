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


-- iShamloco combined marketplace + provider trial/subscription migration
-- Safe additive changes; ordinary member subscriptions are not modified.

alter table public.rental_properties add column if not exists listing_type text not null default 'rent';
alter table public.rental_properties drop constraint if exists rental_properties_listing_type_check;
alter table public.rental_properties add constraint rental_properties_listing_type_check check (listing_type in ('rent','sale'));

create table if not exists public.car_listings (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade,
 listing_type text not null check(listing_type in ('sale','hire','wanted')), title text not null check(char_length(trim(title)) between 4 and 150),
 description text, make text, model text, year integer check(year is null or year between 1950 and 2100),
 budget_zmw numeric check(budget_zmw is null or budget_zmw>0), price_zmw numeric check(price_zmw is null or price_zmw>0),
 district_id integer references public.districts(id), phone text, photo_urls text[] not null default '{}',
 status text not null default 'pending' check(status in ('pending','published','rejected','suspended','sold','rented')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists car_listings_public_idx on public.car_listings(status,created_at desc);
create table if not exists public.marketplace_listings (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade,
 category text not null, title text not null check(char_length(trim(title)) between 4 and 150), description text,
 price_zmw numeric check(price_zmw is null or price_zmw>0), condition text, district_id integer references public.districts(id),
 phone text, photo_urls text[] not null default '{}', status text not null default 'pending' check(status in ('pending','published','rejected','suspended','sold')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index if not exists marketplace_listings_public_idx on public.marketplace_listings(status,created_at desc);

alter table public.car_listings enable row level security;
alter table public.marketplace_listings enable row level security;
drop policy if exists car_listings_public_read on public.car_listings;
create policy car_listings_public_read on public.car_listings for select using(status='published' or owner_id=auth.uid());
drop policy if exists car_listings_owner_insert on public.car_listings;
create policy car_listings_owner_insert on public.car_listings for insert with check(owner_id=auth.uid() and status='pending');
drop policy if exists car_listings_owner_update on public.car_listings;
create policy car_listings_owner_update on public.car_listings for update using(owner_id=auth.uid() and status='pending') with check(owner_id=auth.uid() and status='pending');
drop policy if exists market_listings_public_read on public.marketplace_listings;
create policy market_listings_public_read on public.marketplace_listings for select using(status='published' or owner_id=auth.uid());
drop policy if exists market_listings_owner_insert on public.marketplace_listings;
create policy market_listings_owner_insert on public.marketplace_listings for insert with check(owner_id=auth.uid() and status='pending');
drop policy if exists market_listings_owner_update on public.marketplace_listings;
create policy market_listings_owner_update on public.marketplace_listings for update using(owner_id=auth.uid() and status='pending') with check(owner_id=auth.uid() and status='pending');

-- Separate provider subscription lifecycle: 30-day one-time trial, then Lite K9 / Pro K19.
create table if not exists public.provider_subscriptions (
 owner_id uuid primary key references public.profiles(id) on delete cascade,
 trial_started_at timestamptz not null default now(), trial_expires_at timestamptz not null default (now()+interval '30 days'),
 plan text check(plan in ('lite','pro')), paid_until timestamptz, status text not null default 'trial'
   check(status in ('trial','active','expired','pending')),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table if not exists public.provider_subscription_requests (
 id uuid primary key default gen_random_uuid(), owner_id uuid not null references public.profiles(id) on delete cascade,
 plan text not null check(plan in ('lite','pro')), amount_zmw numeric not null check(amount_zmw in (9,19)),
 network text not null check(network in ('MTN','Airtel','Zamtel')), reference text not null unique,
 status text not null default 'pending' check(status in ('pending','approved','rejected')),
 created_at timestamptz not null default now()
);
alter table public.provider_subscriptions enable row level security;
alter table public.provider_subscription_requests enable row level security;
drop policy if exists provider_sub_owner_read on public.provider_subscriptions;
create policy provider_sub_owner_read on public.provider_subscriptions for select using(owner_id=auth.uid() or public.is_admin());
drop policy if exists provider_req_owner_read on public.provider_subscription_requests;
create policy provider_req_owner_read on public.provider_subscription_requests for select using(owner_id=auth.uid() or public.is_admin());
drop policy if exists provider_req_owner_insert on public.provider_subscription_requests;
create policy provider_req_owner_insert on public.provider_subscription_requests for insert with check(owner_id=auth.uid() and status='pending');

create or replace function public.start_provider_trial()
returns trigger language plpgsql security definer set search_path=public as $$
begin
 insert into public.provider_subscriptions(owner_id) values(new.owner_id) on conflict(owner_id) do nothing;
 return new;
end; $$;
drop trigger if exists service_provider_start_trial on public.service_providers;
create trigger service_provider_start_trial after insert on public.service_providers for each row execute function public.start_provider_trial();

create or replace function public.admin_review_provider_subscription(p_request uuid,p_approve boolean)
returns void language plpgsql security definer set search_path=public as $$
declare r public.provider_subscription_requests%rowtype;
begin
 if not public.is_admin() then raise exception 'Not admin'; end if;
 select * into r from public.provider_subscription_requests where id=p_request for update;
 if not found or r.status<>'pending' then raise exception 'Pending provider payment request not found'; end if;
 update public.provider_subscription_requests set status=case when p_approve then 'approved' else 'rejected' end where id=p_request;
 if p_approve then
   insert into public.provider_subscriptions(owner_id,plan,paid_until,status,updated_at)
   values(r.owner_id,r.plan,now()+interval '30 days','active',now())
   on conflict(owner_id) do update set plan=excluded.plan,paid_until=greatest(coalesce(provider_subscriptions.paid_until,now()),now())+interval '30 days',status='active',updated_at=now();
 end if;
end; $$;
revoke all on function public.admin_review_provider_subscription(uuid,boolean) from public;
grant execute on function public.admin_review_provider_subscription(uuid,boolean) to authenticated;

-- Dedicated marketplace admin review RPCs.
create or replace function public.admin_list_car_listings()
returns table(id uuid,owner_id uuid,title text,listing_type text,status text,created_at timestamptz,owner_name text)
language plpgsql security definer set search_path=public as $$ begin
 if not public.is_admin() then raise exception 'Not admin'; end if;
 return query select c.id,c.owner_id,c.title,c.listing_type,c.status,c.created_at,p.full_name from public.car_listings c left join public.profiles p on p.id=c.owner_id order by c.created_at desc limit 500;
end; $$;
create or replace function public.admin_review_car_listing(p_listing uuid,p_status text)
returns void language plpgsql security definer set search_path=public as $$ begin
 if not public.is_admin() then raise exception 'Not admin'; end if;
 if p_status not in ('published','rejected','suspended','sold','rented') then raise exception 'Invalid status'; end if;
 update public.car_listings set status=p_status,updated_at=now() where id=p_listing;
end; $$;
create or replace function public.admin_list_marketplace_listings()
returns table(id uuid,owner_id uuid,title text,category text,status text,created_at timestamptz,owner_name text)
language plpgsql security definer set search_path=public as $$ begin
 if not public.is_admin() then raise exception 'Not admin'; end if;
 return query select m.id,m.owner_id,m.title,m.category,m.status,m.created_at,p.full_name from public.marketplace_listings m left join public.profiles p on p.id=m.owner_id order by m.created_at desc limit 500;
end; $$;
create or replace function public.admin_review_marketplace_listing(p_listing uuid,p_status text)
returns void language plpgsql security definer set search_path=public as $$ begin
 if not public.is_admin() then raise exception 'Not admin'; end if;
 if p_status not in ('published','rejected','suspended','sold') then raise exception 'Invalid status'; end if;
 update public.marketplace_listings set status=p_status,updated_at=now() where id=p_listing;
end; $$;
revoke all on function public.admin_list_car_listings() from public;
revoke all on function public.admin_review_car_listing(uuid,text) from public;
revoke all on function public.admin_list_marketplace_listings() from public;
revoke all on function public.admin_review_marketplace_listing(uuid,text) from public;
grant execute on function public.admin_list_car_listings() to authenticated;
grant execute on function public.admin_review_car_listing(uuid,text) to authenticated;
grant execute on function public.admin_list_marketplace_listings() to authenticated;
grant execute on function public.admin_review_marketplace_listing(uuid,text) to authenticated;

-- Provider listings remain hidden until the provider is admin-approved and trial/payment is current.
create or replace function public.provider_access_current(p_owner uuid)
returns boolean language sql stable security definer set search_path=public as $$
 select exists(select 1 from public.provider_subscriptions ps where ps.owner_id=p_owner and
   ((ps.status='trial' and ps.trial_expires_at>now()) or (ps.status='active' and ps.paid_until>now())))
$$;


-- Hide expired provider directory entries (owner can still view their own profile).
do $$ declare pol record; begin
 for pol in select policyname from pg_policies where schemaname='public' and tablename='service_providers' and cmd='SELECT' loop
  execute format('drop policy if exists %I on public.service_providers',pol.policyname);
 end loop;
end $$;
create policy service_providers_active_or_owner on public.service_providers for select
 using((status='active' and public.provider_access_current(owner_id)) or owner_id=auth.uid());

-- Replies to car wanted / sale / hire listings.
create table if not exists public.car_listing_responses (
 id uuid primary key default gen_random_uuid(), listing_id uuid not null references public.car_listings(id) on delete cascade,
 user_id uuid not null references public.profiles(id) on delete cascade,
 message text not null check(char_length(trim(message)) between 1 and 1000), phone text,
 created_at timestamptz not null default now()
);
create index if not exists car_listing_responses_listing_idx on public.car_listing_responses(listing_id,created_at);
alter table public.car_listing_responses enable row level security;
drop policy if exists car_responses_read on public.car_listing_responses;
create policy car_responses_read on public.car_listing_responses for select using(exists(select 1 from public.car_listings c where c.id=listing_id and (c.status='published' or c.owner_id=auth.uid())));
drop policy if exists car_responses_insert on public.car_listing_responses;
create policy car_responses_insert on public.car_listing_responses for insert with check(user_id=auth.uid() and exists(select 1 from public.car_listings c where c.id=listing_id and c.status='published'));


revoke all on function public.start_provider_trial() from public;
grant select,insert,update on public.car_listings,public.marketplace_listings,public.car_listing_responses,public.provider_subscription_requests to authenticated;
grant select on public.car_listings,public.marketplace_listings,public.car_listing_responses to anon;

-- Give already-registered providers their initial one-time trial as this feature launches.
insert into public.provider_subscriptions(owner_id)
select distinct owner_id from public.service_providers
on conflict(owner_id) do nothing;
grant select on public.provider_subscriptions to authenticated;

-- iShamloco universal listing photo uploads (additive migration)
-- Adds optional photo arrays to jobs, rentals and service-provider profiles.
-- Car and Buy & Sell tables already have photo_urls. Profile posts already use image_url.
alter table public.jobs add column if not exists photo_urls text[] not null default '{}';
alter table public.rental_properties add column if not exists photo_urls text[] not null default '{}';
alter table public.service_providers add column if not exists photo_urls text[] not null default '{}';

-- Public read bucket; authenticated members may upload only into their own user-id folder.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('post-photos', 'post-photos', true, 5242880, array['image/jpeg','image/png','image/webp','image/gif','image/avif'])
on conflict (id) do update set public = true, file_size_limit = 5242880,
  allowed_mime_types = array['image/jpeg','image/png','image/webp','image/gif','image/avif'];

drop policy if exists "Public can view iShamloco post photos" on storage.objects;
create policy "Public can view iShamloco post photos" on storage.objects
for select using (bucket_id = 'post-photos');

drop policy if exists "Members upload own iShamloco post photos" on storage.objects;
create policy "Members upload own iShamloco post photos" on storage.objects
for insert to authenticated
with check (bucket_id = 'post-photos' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "Members delete own iShamloco post photos" on storage.objects;
create policy "Members delete own iShamloco post photos" on storage.objects
for delete to authenticated
using (bucket_id = 'post-photos' and (storage.foldername(name))[1] = auth.uid()::text);
