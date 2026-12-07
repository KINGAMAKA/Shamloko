-- SHAMLOKO BOOST: admin music catalogue, creator song submissions and media posts.
-- Additive migration. Run AFTER 03_creator_music_home.sql.
-- All objects remain inside the BOOST schema / dedicated BOOST storage buckets.

begin;

-- Preserve the existing chart table name used by the current BOOST frontend.
create table if not exists boost.music_chart_entries (
  id uuid primary key default gen_random_uuid(),
  position integer not null check (position > 0),
  song_title text not null,
  artist_name text not null,
  genre text,
  audio_url text,
  chart_name text not null check (chart_name in ('Hot 100','Pop','Hip-Hop')),
  chart_period text not null default 'Current chart',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Compatibility columns for the earlier draft migration that used content/media_urls.
alter table boost.creator_posts add column if not exists body text not null default '';
alter table boost.creator_posts drop constraint if exists creator_posts_content_or_media;
alter table boost.creator_posts add column if not exists media_url text;
alter table boost.creator_posts
  add column if not exists media_type text not null default 'image'
  check (media_type in ('image','video','none'));
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='boost' and table_name='creator_posts' and column_name='content') then
    execute 'update boost.creator_posts set body=content where body='''' and content is not null';
  end if;
  if exists (select 1 from information_schema.columns where table_schema='boost' and table_name='creator_posts' and column_name='media_urls') then
    execute 'update boost.creator_posts set media_url=media_urls[1] where media_url is null and cardinality(media_urls)>0';
  end if;
end $$;

-- Ensure creator follow and comment objects are available even after a partial prior migration.
create table if not exists boost.creator_follows (
  creator_id uuid not null references boost.creator_profiles(user_id) on delete cascade,
  follower_id uuid not null references boost.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(creator_id,follower_id),
  constraint no_self_follow check(creator_id <> follower_id)
);
create table if not exists boost.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references boost.creator_posts(id) on delete cascade,
  user_id uuid not null references boost.profiles(id) on delete cascade,
  body text not null check(length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
alter table boost.post_comments add column if not exists body text;
do $$
begin
  if exists (select 1 from information_schema.columns where table_schema='boost' and table_name='post_comments' and column_name='comment') then
    execute 'update boost.post_comments set body=comment where body is null';
    execute 'alter table boost.post_comments alter column comment drop not null';
  end if;
end $$;

alter table boost.creator_follows enable row level security;
drop policy if exists creator_follows_read on boost.creator_follows;
create policy creator_follows_read on boost.creator_follows for select to authenticated using(follower_id=auth.uid() or creator_id=auth.uid() or boost.is_admin());
drop policy if exists creator_follows_insert on boost.creator_follows;
create policy creator_follows_insert on boost.creator_follows for insert to authenticated with check(follower_id=auth.uid() and creator_id<>auth.uid());
drop policy if exists creator_follows_delete on boost.creator_follows;
create policy creator_follows_delete on boost.creator_follows for delete to authenticated using(follower_id=auth.uid());

alter table boost.post_comments enable row level security;
drop policy if exists post_comments_read on boost.post_comments;
create policy post_comments_read on boost.post_comments for select to authenticated using(true);
drop policy if exists post_comments_write on boost.post_comments;
create policy post_comments_write on boost.post_comments for insert to authenticated with check(user_id=auth.uid());
drop policy if exists post_comments_remove on boost.post_comments;
create policy post_comments_remove on boost.post_comments for delete to authenticated using(user_id=auth.uid() or boost.is_admin());
grant select,insert,delete on boost.post_comments,boost.creator_follows to authenticated;

create index if not exists music_chart_public_idx
  on boost.music_chart_entries(chart_name,published,position);

-- Ensure the expected social post table exists even if the earlier feed migration was not fully applied.
create table if not exists boost.creator_posts (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references boost.creator_profiles(user_id) on delete cascade,
  body text not null default '',
  media_url text,
  status text not null default 'published' check (status in ('draft','published','hidden')),
  created_at timestamptz not null default now(),
  constraint creator_posts_content_check check (length(trim(body)) > 0 or media_url is not null)
);
alter table boost.creator_posts enable row level security;
drop policy if exists creator_posts_read on boost.creator_posts;
create policy creator_posts_read on boost.creator_posts for select to authenticated
  using (status='published' or creator_id=auth.uid() or boost.is_admin());
drop policy if exists creator_posts_insert on boost.creator_posts;
create policy creator_posts_insert on boost.creator_posts for insert to authenticated
  with check (creator_id=auth.uid() and exists(select 1 from boost.user_roles r where r.user_id=auth.uid() and r.role in ('creator','admin')));
drop policy if exists creator_posts_update on boost.creator_posts;
create policy creator_posts_update on boost.creator_posts for update to authenticated
  using (creator_id=auth.uid() or boost.is_admin()) with check (creator_id=auth.uid() or boost.is_admin());
drop policy if exists creator_posts_delete on boost.creator_posts;
create policy creator_posts_delete on boost.creator_posts for delete to authenticated
  using (creator_id=auth.uid() or boost.is_admin());

-- Creator-submitted songs. K25 payment is verified manually by an admin.
create table if not exists boost.music_submissions (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references boost.creator_profiles(user_id) on delete cascade,
  song_title text not null check (length(trim(song_title)) > 0),
  artist_name text not null check (length(trim(artist_name)) > 0),
  genre text,
  audio_url text not null,
  requested_chart text not null default 'Hot 100'
    check (requested_chart in ('Hot 100','Pop','Hip-Hop')),
  requested_position integer check (requested_position is null or requested_position > 0),
  payment_amount numeric(8,2) not null default 25.00 check (payment_amount = 25.00),
  payment_reference text,
  payment_verified boolean not null default false,
  status text not null default 'pending'
    check (status in ('pending','approved','rejected')),
  admin_note text,
  chart_entry_id uuid references boost.music_chart_entries(id) on delete set null,
  submitted_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid
);
create index if not exists music_submissions_creator_idx
  on boost.music_submissions(creator_id,submitted_at desc);
create index if not exists music_submissions_review_idx
  on boost.music_submissions(status,payment_verified,submitted_at);

alter table boost.music_submissions enable row level security;
alter table boost.music_chart_entries enable row level security;
grant usage on schema boost to authenticated;
grant select,insert,update,delete on boost.creator_posts to authenticated;
grant select,insert,update,delete on boost.music_chart_entries to authenticated;

-- Recreate admin-only chart management policy, retaining public read of published songs.
drop policy if exists music_chart_read on boost.music_chart_entries;
create policy music_chart_read on boost.music_chart_entries
  for select to authenticated using (published = true or boost.is_admin());
drop policy if exists music_chart_admin_write on boost.music_chart_entries;
create policy music_chart_admin_write on boost.music_chart_entries
  for all to authenticated using (boost.is_admin()) with check (boost.is_admin());

drop policy if exists music_submissions_read on boost.music_submissions;
create policy music_submissions_read on boost.music_submissions
  for select to authenticated using (creator_id = auth.uid() or boost.is_admin());
drop policy if exists music_submissions_insert on boost.music_submissions;
create policy music_submissions_insert on boost.music_submissions
  for insert to authenticated with check (
    creator_id = auth.uid()
    and exists (select 1 from boost.user_roles r where r.user_id = auth.uid() and r.role = 'creator')
    and status = 'pending'
    and payment_amount = 25.00
    and payment_verified = false
  );
drop policy if exists music_submissions_admin_update on boost.music_submissions;
create policy music_submissions_admin_update on boost.music_submissions
  for update to authenticated using (boost.is_admin()) with check (boost.is_admin());

-- Approval requires admin role AND verified K25 payment. Chart position is set by admin.
create or replace function boost.approve_music_submission(
  p_submission_id uuid,
  p_chart_name text,
  p_position integer,
  p_chart_period text default 'Current chart'
) returns uuid
language plpgsql security definer set search_path = boost, public as $$
declare
  v_sub boost.music_submissions%rowtype;
  v_entry_id uuid;
begin
  if auth.uid() is null or not boost.is_admin() then
    raise exception 'Only the BOOST administrator can approve music';
  end if;
  if p_chart_name not in ('Hot 100','Pop','Hip-Hop') then
    raise exception 'Choose a valid chart category';
  end if;
  if p_position is null or p_position < 1 then
    raise exception 'Chart position must be at least 1';
  end if;
  select * into v_sub from boost.music_submissions
    where id = p_submission_id for update;
  if not found then raise exception 'Submission not found'; end if;
  if v_sub.status <> 'pending' then raise exception 'This submission has already been reviewed'; end if;
  if not v_sub.payment_verified then raise exception 'Verify the K25 payment before approval'; end if;

  insert into boost.music_chart_entries
    (position,song_title,artist_name,genre,audio_url,chart_name,chart_period,published)
  values
    (p_position,v_sub.song_title,v_sub.artist_name,v_sub.genre,v_sub.audio_url,p_chart_name,
     coalesce(nullif(trim(p_chart_period),''),'Current chart'),true)
  returning id into v_entry_id;

  update boost.music_submissions set
    status='approved', requested_chart=p_chart_name, requested_position=p_position,
    chart_entry_id=v_entry_id, reviewed_at=now(), reviewed_by=auth.uid()
  where id=p_submission_id;

  insert into boost.notifications(user_id,title,body)
  values(v_sub.creator_id,'Your song has been approved',
    'Your K25 submission is approved and has been added to '||p_chart_name||' at position #'||p_position||'.');
  insert into boost.admin_audit_logs(admin_id,action,target,details)
  values(auth.uid(),'approve_music_submission',p_submission_id::text,
    jsonb_build_object('chart',p_chart_name,'position',p_position,'chart_entry_id',v_entry_id));
  return v_entry_id;
end;
$$;

create or replace function boost.reject_music_submission(p_submission_id uuid,p_note text default null)
returns void language plpgsql security definer set search_path = boost, public as $$
declare v_sub boost.music_submissions%rowtype;
begin
  if auth.uid() is null or not boost.is_admin() then raise exception 'Only the BOOST administrator can reject music'; end if;
  select * into v_sub from boost.music_submissions where id=p_submission_id for update;
  if not found then raise exception 'Submission not found'; end if;
  if v_sub.status <> 'pending' then raise exception 'This submission has already been reviewed'; end if;
  update boost.music_submissions set status='rejected',admin_note=p_note,reviewed_at=now(),reviewed_by=auth.uid()
    where id=p_submission_id;
  insert into boost.notifications(user_id,title,body)
  values(v_sub.creator_id,'Music submission update',coalesce(nullif(trim(p_note),''),'Your song submission was not approved.'));
  insert into boost.admin_audit_logs(admin_id,action,target,details)
  values(auth.uid(),'reject_music_submission',p_submission_id::text,jsonb_build_object('note',p_note));
end;
$$;

-- Dedicated public media buckets. Files are stored under the uploader's UUID folder.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values
 ('boost-music','boost-music',true,52428800,array['audio/mpeg','audio/mp4','audio/aac','audio/wav','audio/ogg','audio/x-wav']),
 ('boost-posts','boost-posts',true,52428800,array['image/jpeg','image/png','image/webp','image/gif','video/mp4','video/webm','video/quicktime'])
on conflict (id) do update set public=true,file_size_limit=52428800,allowed_mime_types=excluded.allowed_mime_types;

drop policy if exists boost_music_upload_own on storage.objects;
create policy boost_music_upload_own on storage.objects for insert to authenticated
  with check (bucket_id='boost-music' and (storage.foldername(name))[1]=auth.uid()::text
    and exists(select 1 from boost.user_roles r where r.user_id=auth.uid() and r.role='creator'));
drop policy if exists boost_music_admin_upload on storage.objects;
create policy boost_music_admin_upload on storage.objects for insert to authenticated
  with check (bucket_id='boost-music' and boost.is_admin());
drop policy if exists boost_music_owner_delete on storage.objects;
create policy boost_music_owner_delete on storage.objects for delete to authenticated
  using (bucket_id='boost-music' and ((storage.foldername(name))[1]=auth.uid()::text or boost.is_admin()));
drop policy if exists boost_posts_upload_own on storage.objects;
create policy boost_posts_upload_own on storage.objects for insert to authenticated
  with check (bucket_id='boost-posts' and (storage.foldername(name))[1]=auth.uid()::text
    and exists(select 1 from boost.user_roles r where r.user_id=auth.uid() and r.role in ('creator','admin')));
drop policy if exists boost_posts_owner_delete on storage.objects;
create policy boost_posts_owner_delete on storage.objects for delete to authenticated
  using (bucket_id='boost-posts' and ((storage.foldername(name))[1]=auth.uid()::text or boost.is_admin()));

-- Public bucket reads are handled by Supabase Storage because the buckets are public.
grant select,insert,update,delete on boost.music_submissions to authenticated;
grant select,insert,update,delete on boost.music_chart_entries to authenticated;
grant execute on function boost.approve_music_submission(uuid,text,integer,text) to authenticated;
grant execute on function boost.reject_music_submission(uuid,text) to authenticated;

commit;

-- Ask PostgREST to refresh its schema cache so newly-created tables/functions are visible.
notify pgrst, 'reload schema';
