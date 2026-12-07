-- BOOST creator feed + Zambian music charts + K1 creator rewards.
-- Additive migration. Run once in Supabase SQL Editor after confirming the existing BOOST schema.
create extension if not exists pgcrypto;

create table if not exists boost.creator_posts (
  id uuid primary key default gen_random_uuid(),
  creator_id uuid not null references boost.creator_profiles(user_id) on delete cascade,
  body text not null default '',
  media_url text,
  status text not null default 'published' check (status in ('draft','published','hidden')),
  created_at timestamptz not null default now(),
  constraint creator_posts_content_check check (length(trim(body)) > 0 or media_url is not null)
);
create index if not exists creator_posts_feed_idx on boost.creator_posts(status,created_at desc);

create table if not exists boost.post_likes (
  post_id uuid not null references boost.creator_posts(id) on delete cascade,
  user_id uuid not null references boost.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(post_id,user_id)
);
create table if not exists boost.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references boost.creator_posts(id) on delete cascade,
  user_id uuid not null references boost.profiles(id) on delete cascade,
  body text not null check(length(trim(body)) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_idx on boost.post_comments(post_id,created_at);
create table if not exists boost.creator_follows (
  creator_id uuid not null references boost.creator_profiles(user_id) on delete cascade,
  follower_id uuid not null references boost.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key(creator_id,follower_id),
  constraint no_self_follow check(creator_id <> follower_id)
);

create table if not exists boost.music_chart_entries (
  id uuid primary key default gen_random_uuid(),
  position integer not null check(position > 0),
  song_title text not null,
  artist_name text not null,
  genre text,
  audio_url text,
  chart_name text not null check(chart_name in ('Hot 100','Pop','Hip-Hop')),
  chart_period text not null default 'Unpublished period',
  published boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists music_chart_public_idx on boost.music_chart_entries(chart_name,published,position);

alter table boost.creator_posts enable row level security;
alter table boost.post_likes enable row level security;
alter table boost.post_comments enable row level security;
alter table boost.creator_follows enable row level security;
alter table boost.music_chart_entries enable row level security;

drop policy if exists creator_posts_read on boost.creator_posts;
create policy creator_posts_read on boost.creator_posts for select to authenticated using(status='published' or creator_id=auth.uid() or boost.is_admin());
drop policy if exists creator_posts_insert on boost.creator_posts;
create policy creator_posts_insert on boost.creator_posts for insert to authenticated with check(creator_id=auth.uid() and exists(select 1 from boost.user_roles r where r.user_id=auth.uid() and r.role in ('creator','admin')));
drop policy if exists creator_posts_update on boost.creator_posts;
create policy creator_posts_update on boost.creator_posts for update to authenticated using(creator_id=auth.uid() or boost.is_admin()) with check(creator_id=auth.uid() or boost.is_admin());
drop policy if exists creator_posts_delete on boost.creator_posts;
create policy creator_posts_delete on boost.creator_posts for delete to authenticated using(creator_id=auth.uid() or boost.is_admin());

drop policy if exists post_likes_read on boost.post_likes;
create policy post_likes_read on boost.post_likes for select to authenticated using(true);
drop policy if exists post_likes_write on boost.post_likes;
create policy post_likes_write on boost.post_likes for insert to authenticated with check(user_id=auth.uid());
drop policy if exists post_likes_remove on boost.post_likes;
create policy post_likes_remove on boost.post_likes for delete to authenticated using(user_id=auth.uid());

drop policy if exists post_comments_read on boost.post_comments;
create policy post_comments_read on boost.post_comments for select to authenticated using(true);
drop policy if exists post_comments_write on boost.post_comments;
create policy post_comments_write on boost.post_comments for insert to authenticated with check(user_id=auth.uid());
drop policy if exists post_comments_remove on boost.post_comments;
create policy post_comments_remove on boost.post_comments for delete to authenticated using(user_id=auth.uid() or boost.is_admin());

drop policy if exists creator_follows_read on boost.creator_follows;
create policy creator_follows_read on boost.creator_follows for select to authenticated using(follower_id=auth.uid() or creator_id=auth.uid() or boost.is_admin());
drop policy if exists creator_follows_insert on boost.creator_follows;
create policy creator_follows_insert on boost.creator_follows for insert to authenticated with check(follower_id=auth.uid() and creator_id<>auth.uid());
drop policy if exists creator_follows_delete on boost.creator_follows;
create policy creator_follows_delete on boost.creator_follows for delete to authenticated using(follower_id=auth.uid());

drop policy if exists music_chart_read on boost.music_chart_entries;
create policy music_chart_read on boost.music_chart_entries for select to authenticated using(published=true or boost.is_admin());
drop policy if exists music_chart_admin_write on boost.music_chart_entries;
create policy music_chart_admin_write on boost.music_chart_entries for all to authenticated using(boost.is_admin()) with check(boost.is_admin());

-- K1 reward: one atomic, ledger-backed transfer. No browser can choose another amount.
create or replace function boost.send_creator_reward(p_creator_id uuid, p_amount numeric default 1)
returns void language plpgsql security definer set search_path=boost,public as $$
declare v_sender uuid := auth.uid(); v_reference text := 'creator-reward-'||gen_random_uuid()::text; v_balance numeric;
begin
  if v_sender is null then raise exception 'Sign in first'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 1 then raise exception 'A reward must be between K0.01 and K1.00'; end if;
  if p_creator_id=v_sender then raise exception 'You cannot reward yourself'; end if;
  if not exists(select 1 from creator_profiles where user_id=p_creator_id) then raise exception 'Creator not found'; end if;
  perform 1 from wallets where user_id=v_sender for update;
  select coalesce(sum(amount),0) into v_balance from wallet_transactions where user_id=v_sender and bucket='available';
  if v_balance < p_amount then raise exception 'Insufficient available wallet balance. Add funds and wait for confirmation.'; end if;
  insert into wallet_transactions(user_id,bucket,amount,type,reference,note,created_by)
  values(v_sender,'available',-p_amount,'creator_reward_sent',v_reference,'Reward sent to creator',v_sender);
  insert into wallet_transactions(user_id,bucket,amount,type,reference,note,created_by)
  values(p_creator_id,'available',p_amount,'creator_reward_received',v_reference||'-credit','Creator reward received',v_sender);
  insert into notifications(user_id,title,body) values(p_creator_id,'You received a BOOST reward','A supporter sent you a reward of K'||to_char(p_amount,'FM999990.00')||'.');
end $$;

revoke all on boost.creator_posts,boost.post_likes,boost.post_comments,boost.creator_follows,boost.music_chart_entries from anon;
grant select,insert,update,delete on boost.creator_posts,boost.post_likes,boost.post_comments,boost.creator_follows to authenticated;
grant select,insert,update,delete on boost.music_chart_entries to authenticated;
grant execute on function boost.send_creator_reward(uuid,numeric) to authenticated;
