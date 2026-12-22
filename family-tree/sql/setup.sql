-- FAMILY TREE FRESH SETUP (FT3)
-- Run this entire script once in Supabase Dashboard > SQL Editor.
-- It creates new ft3_* objects and does NOT delete or modify old ft_* tables.

create extension if not exists pgcrypto;

create table if not exists public.ft3_networks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'My Family Network',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ft3_memberships (
  id uuid primary key default gen_random_uuid(),
  network_id uuid not null references public.ft3_networks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null default 'viewer' check (role in ('owner','editor','viewer')),
  status text not null default 'active' check (status in ('pending','active','revoked')),
  created_at timestamptz not null default now(),
  unique(network_id,user_id)
);

create table if not exists public.ft3_people (
  id uuid primary key default gen_random_uuid(),
  network_id uuid not null references public.ft3_networks(id) on delete cascade,
  full_name text not null check (length(trim(full_name)) between 1 and 160),
  birth_date date,
  sex text check (sex is null or sex in ('Female','Male','Other')),
  photo_url text,
  notes text,
  deceased boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Relationship direction:
-- parent: person_id is the CHILD; related_person_id is the PARENT.
-- spouse/sibling: person_id and related_person_id are the linked people.
-- A spouse is NEVER inferred to be a parent.
create table if not exists public.ft3_relationships (
  id uuid primary key default gen_random_uuid(),
  network_id uuid not null references public.ft3_networks(id) on delete cascade,
  person_id uuid not null references public.ft3_people(id) on delete cascade,
  related_person_id uuid not null references public.ft3_people(id) on delete cascade,
  relationship_type text not null check (relationship_type in ('parent','spouse','sibling')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (person_id <> related_person_id),
  unique(network_id,person_id,related_person_id,relationship_type)
);

create table if not exists public.ft3_invites (
  id uuid primary key default gen_random_uuid(),
  network_id uuid not null references public.ft3_networks(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default (now() + interval '30 days'),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.ft3_access_requests (
  id uuid primary key default gen_random_uuid(),
  network_id uuid not null references public.ft3_networks(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  invite_id uuid references public.ft3_invites(id) on delete set null,
  requested_role text not null default 'viewer' check (requested_role in ('viewer','editor')),
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users(id) on delete set null,
  unique(network_id,user_id)
);

create index if not exists ft3_people_network_idx on public.ft3_people(network_id);
create index if not exists ft3_relationships_network_idx on public.ft3_relationships(network_id);
create index if not exists ft3_relationships_person_idx on public.ft3_relationships(person_id,related_person_id);
create index if not exists ft3_memberships_user_idx on public.ft3_memberships(user_id,status);

create or replace function public.ft3_is_owner(p_network_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.ft3_networks n where n.id=p_network_id and n.owner_id=auth.uid()) $$;

create or replace function public.ft3_is_member(p_network_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.ft3_memberships m where m.network_id=p_network_id and m.user_id=auth.uid() and m.status='active') $$;

create or replace function public.ft3_can_edit(p_network_id uuid)
returns boolean language sql stable security definer set search_path=public
as $$ select exists(select 1 from public.ft3_memberships m where m.network_id=p_network_id and m.user_id=auth.uid() and m.status='active' and m.role in ('owner','editor')) $$;

alter table public.ft3_networks enable row level security;
alter table public.ft3_memberships enable row level security;
alter table public.ft3_people enable row level security;
alter table public.ft3_relationships enable row level security;
alter table public.ft3_invites enable row level security;
alter table public.ft3_access_requests enable row level security;

drop policy if exists ft3_network_insert_owner on public.ft3_networks;
create policy ft3_network_insert_owner on public.ft3_networks for insert to authenticated with check(owner_id=auth.uid());
drop policy if exists ft3_network_read_member on public.ft3_networks;
create policy ft3_network_read_member on public.ft3_networks for select to authenticated using(public.ft3_is_member(id));
drop policy if exists ft3_network_update_owner on public.ft3_networks;
create policy ft3_network_update_owner on public.ft3_networks for update to authenticated using(owner_id=auth.uid()) with check(owner_id=auth.uid());

drop policy if exists ft3_membership_read_self_or_owner on public.ft3_memberships;
create policy ft3_membership_read_self_or_owner on public.ft3_memberships for select to authenticated using(user_id=auth.uid() or public.ft3_is_owner(network_id));
drop policy if exists ft3_membership_insert_self_owner on public.ft3_memberships;
create policy ft3_membership_insert_self_owner on public.ft3_memberships for insert to authenticated with check(user_id=auth.uid() and role='owner' and status='active' and public.ft3_is_owner(network_id));
drop policy if exists ft3_membership_update_owner on public.ft3_memberships;
create policy ft3_membership_update_owner on public.ft3_memberships for update to authenticated using(public.ft3_is_owner(network_id)) with check(public.ft3_is_owner(network_id));

drop policy if exists ft3_people_member_all on public.ft3_people;
drop policy if exists ft3_people_read_member on public.ft3_people;
drop policy if exists ft3_people_insert_editor on public.ft3_people;
drop policy if exists ft3_people_update_editor on public.ft3_people;
drop policy if exists ft3_people_delete_editor on public.ft3_people;
create policy ft3_people_read_member on public.ft3_people for select to authenticated using(public.ft3_is_member(network_id));
create policy ft3_people_insert_editor on public.ft3_people for insert to authenticated with check(public.ft3_can_edit(network_id));
create policy ft3_people_update_editor on public.ft3_people for update to authenticated using(public.ft3_can_edit(network_id)) with check(public.ft3_can_edit(network_id));
create policy ft3_people_delete_editor on public.ft3_people for delete to authenticated using(public.ft3_can_edit(network_id));
drop policy if exists ft3_relationship_member_all on public.ft3_relationships;
drop policy if exists ft3_relationship_read_member on public.ft3_relationships;
drop policy if exists ft3_relationship_insert_editor on public.ft3_relationships;
drop policy if exists ft3_relationship_update_editor on public.ft3_relationships;
drop policy if exists ft3_relationship_delete_editor on public.ft3_relationships;
create policy ft3_relationship_read_member on public.ft3_relationships for select to authenticated using(public.ft3_is_member(network_id));
create policy ft3_relationship_insert_editor on public.ft3_relationships for insert to authenticated with check(public.ft3_can_edit(network_id));
create policy ft3_relationship_update_editor on public.ft3_relationships for update to authenticated using(public.ft3_can_edit(network_id)) with check(public.ft3_can_edit(network_id));
create policy ft3_relationship_delete_editor on public.ft3_relationships for delete to authenticated using(public.ft3_can_edit(network_id));
drop policy if exists ft3_invite_owner_all on public.ft3_invites;
create policy ft3_invite_owner_all on public.ft3_invites for all to authenticated using(public.ft3_is_owner(network_id)) with check(public.ft3_is_owner(network_id));
drop policy if exists ft3_access_request_self_read on public.ft3_access_requests;
create policy ft3_access_request_self_read on public.ft3_access_requests for select to authenticated using(user_id=auth.uid() or public.ft3_is_owner(network_id));

create or replace function public.ft3_create_invite(p_network_id uuid)
returns uuid language plpgsql security definer set search_path=public
as $$ declare v_token uuid; begin
  if not exists(select 1 from public.ft3_networks where id=p_network_id and owner_id=auth.uid()) then raise exception 'Only the network owner can create invitations'; end if;
  insert into public.ft3_invites(network_id,created_by) values(p_network_id,auth.uid()) returning token into v_token;
  return v_token;
end $$;

create or replace function public.ft3_get_invite_network(p_token uuid)
returns uuid language sql stable security definer set search_path=public
as $$ select network_id from public.ft3_invites where token=p_token and revoked_at is null and expires_at>now() $$;

create or replace function public.ft3_request_access(p_token uuid)
returns uuid language plpgsql security definer set search_path=public
as $$ declare v_inv public.ft3_invites; v_id uuid; begin
  select * into v_inv from public.ft3_invites where token=p_token and revoked_at is null and expires_at>now();
  if not found then raise exception 'Invitation is invalid or expired'; end if;
  insert into public.ft3_access_requests(network_id,user_id,invite_id) values(v_inv.network_id,auth.uid(),v_inv.id)
  on conflict(network_id,user_id) do update set status=case when public.ft3_access_requests.status='approved' then 'approved' else 'pending' end,invite_id=excluded.invite_id,created_at=now() returning id into v_id;
  return v_id;
end $$;

create or replace function public.ft3_review_access(p_request_id uuid,p_approve boolean,p_role text default 'viewer')
returns void language plpgsql security definer set search_path=public
as $$ declare v_req public.ft3_access_requests; begin
  select * into v_req from public.ft3_access_requests where id=p_request_id for update;
  if not found or not exists(select 1 from public.ft3_networks n where n.id=v_req.network_id and n.owner_id=auth.uid()) then raise exception 'Only the owner can review this request'; end if;
  update public.ft3_access_requests set status=case when p_approve then 'approved' else 'rejected' end,reviewed_at=now(),reviewed_by=auth.uid() where id=p_request_id;
  if p_approve then insert into public.ft3_memberships(network_id,user_id,role,status) values(v_req.network_id,v_req.user_id,case when p_role='editor' then 'editor' else 'viewer' end,'active') on conflict(network_id,user_id) do update set role=excluded.role,status='active'; end if;
end $$;

grant select,insert,update,delete on public.ft3_networks,public.ft3_memberships,public.ft3_people,public.ft3_relationships,public.ft3_invites,public.ft3_access_requests to authenticated;
grant execute on function public.ft3_is_member(uuid) to authenticated;
grant execute on function public.ft3_can_edit(uuid) to authenticated;
grant execute on function public.ft3_is_owner(uuid) to authenticated;
grant execute on function public.ft3_create_invite(uuid) to authenticated;
grant execute on function public.ft3_request_access(uuid) to authenticated;
grant execute on function public.ft3_get_invite_network(uuid) to authenticated;
grant execute on function public.ft3_review_access(uuid,boolean,text) to authenticated;

-- Private photo bucket. The app uploads to ft3-photos/<network-id>/...
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('ft3-photos','ft3-photos',true,5242880,array['image/jpeg','image/png','image/webp'])
on conflict(id) do update set public=true,file_size_limit=5242880,allowed_mime_types=array['image/jpeg','image/png','image/webp'];

drop policy if exists ft3_photo_upload_member on storage.objects;
create policy ft3_photo_upload_member on storage.objects for insert to authenticated with check(bucket_id='ft3-photos' and public.ft3_can_edit((storage.foldername(name))[1]::uuid));
drop policy if exists ft3_photo_update_member on storage.objects;
create policy ft3_photo_update_member on storage.objects for update to authenticated using(bucket_id='ft3-photos' and public.ft3_can_edit((storage.foldername(name))[1]::uuid)) with check(bucket_id='ft3-photos' and public.ft3_can_edit((storage.foldername(name))[1]::uuid));
drop policy if exists ft3_photo_delete_member on storage.objects;
create policy ft3_photo_delete_member on storage.objects for delete to authenticated using(bucket_id='ft3-photos' and public.ft3_can_edit((storage.foldername(name))[1]::uuid));

-- End. Existing ft_* objects and their data are untouched.
