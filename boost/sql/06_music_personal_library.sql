-- SHAMLOKO BOOST: personal music library, R&B chart and Discover placements
-- Additive migration. Run once after existing BOOST migrations.
begin;

alter table boost.music_chart_entries drop constraint if exists music_chart_entries_chart_name_check;
alter table boost.music_chart_entries add constraint music_chart_entries_chart_name_check check (chart_name in ('Hot 100','Pop','Hip-Hop','R&B'));
alter table boost.music_submissions drop constraint if exists music_submissions_requested_chart_check;
alter table boost.music_submissions add constraint music_submissions_requested_chart_check check (requested_chart in ('Hot 100','Pop','Hip-Hop','R&B'));

create table if not exists boost.user_music_library (id uuid primary key default gen_random_uuid(), user_id uuid not null references boost.profiles(id) on delete cascade, track_id uuid not null references boost.music_chart_entries(id) on delete cascade, library_type text not null check (library_type in ('liked','played')), play_count integer not null default 0 check (play_count >= 0), last_played_at timestamptz, created_at timestamptz not null default now(), unique(user_id,track_id,library_type));
create index if not exists user_music_library_user_type_idx on boost.user_music_library(user_id,library_type,play_count desc,last_played_at desc);
alter table boost.user_music_library enable row level security;
drop policy if exists user_music_library_read on boost.user_music_library;
create policy user_music_library_read on boost.user_music_library for select to authenticated using(user_id=auth.uid() or boost.is_admin());
drop policy if exists user_music_library_insert on boost.user_music_library;
create policy user_music_library_insert on boost.user_music_library for insert to authenticated with check(user_id=auth.uid());
drop policy if exists user_music_library_update on boost.user_music_library;
create policy user_music_library_update on boost.user_music_library for update to authenticated using(user_id=auth.uid()) with check(user_id=auth.uid());
drop policy if exists user_music_library_delete on boost.user_music_library;
create policy user_music_library_delete on boost.user_music_library for delete to authenticated using(user_id=auth.uid());
grant select,insert,update,delete on boost.user_music_library to authenticated;

create table if not exists boost.discover_music_placements (id uuid primary key default gen_random_uuid(), track_id uuid not null unique references boost.music_chart_entries(id) on delete cascade, featured_by uuid not null references boost.profiles(id), payment_verified boolean not null default false, is_active boolean not null default false, created_at timestamptz not null default now());
alter table boost.discover_music_placements enable row level security;
drop policy if exists discover_music_public_read on boost.discover_music_placements;
create policy discover_music_public_read on boost.discover_music_placements for select to authenticated using((is_active=true and payment_verified=true) or boost.is_admin());
drop policy if exists discover_music_admin_write on boost.discover_music_placements;
create policy discover_music_admin_write on boost.discover_music_placements for all to authenticated using(boost.is_admin()) with check(boost.is_admin());
grant select,insert,update,delete on boost.discover_music_placements to authenticated;

commit;
