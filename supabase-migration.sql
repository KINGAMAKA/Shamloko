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
