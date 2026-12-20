-- Family Tree v2: uses the SAME Supabase project/auth users as iShamloco.
-- Safe additive migration: creates new ft_v2_* objects and does not alter existing Shamloko tables.
create extension if not exists pgcrypto;

create table if not exists public.ft_networks_v2 (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null default 'My Family',
  data jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.ft_members_v2 (
  network_id uuid not null references public.ft_networks_v2(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','editor','viewer')),
  joined_at timestamptz not null default now(),
  primary key(network_id,user_id)
);

create table if not exists public.ft_invites_v2 (
  id uuid primary key default gen_random_uuid(),
  network_id uuid not null references public.ft_networks_v2(id) on delete cascade,
  person_local_id text not null,
  token_hash text not null unique,
  created_by uuid not null references auth.users(id) on delete cascade,
  expires_at timestamptz not null default now()+interval '7 days',
  accepted_by uuid references auth.users(id) on delete set null,
  accepted_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists ft_members_v2_user_idx on public.ft_members_v2(user_id);
create index if not exists ft_invites_v2_network_idx on public.ft_invites_v2(network_id);

alter table public.ft_networks_v2 enable row level security;
alter table public.ft_members_v2 enable row level security;
alter table public.ft_invites_v2 enable row level security;

create or replace function public.ft_v2_is_member(p_network_id uuid)
returns boolean language sql stable security definer set search_path=public,auth as $$
  select exists(select 1 from public.ft_members_v2 where network_id=p_network_id and user_id=auth.uid());
$$;
create or replace function public.ft_v2_can_edit(p_network_id uuid)
returns boolean language sql stable security definer set search_path=public,auth as $$
  select exists(select 1 from public.ft_members_v2 where network_id=p_network_id and user_id=auth.uid() and role in ('owner','editor'));
$$;

drop policy if exists ft_v2_network_read on public.ft_networks_v2;
create policy ft_v2_network_read on public.ft_networks_v2 for select to authenticated using (public.ft_v2_is_member(id));
drop policy if exists ft_v2_network_update on public.ft_networks_v2;
create policy ft_v2_network_update on public.ft_networks_v2 for update to authenticated using (public.ft_v2_can_edit(id)) with check (public.ft_v2_can_edit(id));
drop policy if exists ft_v2_member_read on public.ft_members_v2;
create policy ft_v2_member_read on public.ft_members_v2 for select to authenticated using (user_id=auth.uid());
-- Invites are accessed only through the security-definer RPCs below.

create or replace function public.ft_v2_create_network(p_name text,p_data jsonb)
returns uuid language plpgsql security definer set search_path=public,auth as $$
declare v_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in is required'; end if;
  insert into public.ft_networks_v2(owner_id,name,data) values(auth.uid(),coalesce(nullif(trim(p_name),''),'My Family'),coalesce(p_data,'[]'::jsonb)) returning id into v_id;
  insert into public.ft_members_v2(network_id,user_id,role) values(v_id,auth.uid(),'owner');
  return v_id;
end; $$;

create or replace function public.ft_v2_save_network(p_network_id uuid,p_data jsonb)
returns boolean language plpgsql security definer set search_path=public,auth as $$
begin
  if auth.uid() is null or not exists(select 1 from public.ft_members_v2 where network_id=p_network_id and user_id=auth.uid() and role in ('owner','editor')) then
    raise exception 'You do not have permission to edit this family tree';
  end if;
  update public.ft_networks_v2 set data=coalesce(p_data,'[]'::jsonb),updated_at=now() where id=p_network_id;
  return true;
end; $$;

create or replace function public.ft_v2_create_invite(p_network_id uuid,p_person_local_id text)
returns text language plpgsql security definer set search_path=public,auth as $$
declare v_token text; v_data jsonb;
begin
  if auth.uid() is null or not exists(select 1 from public.ft_members_v2 where network_id=p_network_id and user_id=auth.uid() and role in ('owner','editor')) then
    raise exception 'Only a family editor can invite relatives';
  end if;
  select data into v_data from public.ft_networks_v2 where id=p_network_id;
  if not exists(select 1 from jsonb_array_elements(coalesce(v_data,'[]'::jsonb)) x where x->>'id'=p_person_local_id) then raise exception 'The selected family profile no longer exists'; end if;
  v_token=encode(gen_random_bytes(24),'hex');
  insert into public.ft_invites_v2(network_id,person_local_id,token_hash,created_by) values(p_network_id,p_person_local_id,encode(digest(v_token,'sha256'),'hex'),auth.uid());
  return v_token;
end; $$;

create or replace function public.ft_v2_get_invite_tree(p_token text)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare v_inv public.ft_invites_v2%rowtype; v_data jsonb;
begin
  if p_token is null or length(p_token)<20 then return null; end if;
  select * into v_inv from public.ft_invites_v2 where token_hash=encode(digest(p_token,'sha256'),'hex') and accepted_at is null and expires_at>now();
  if not found then return null; end if;
  select data into v_data from public.ft_networks_v2 where id=v_inv.network_id;
  return jsonb_build_object('network_id',v_inv.network_id,'data',coalesce(v_data,'[]'::jsonb),'person_local_id',v_inv.person_local_id);
end; $$;

create or replace function public.ft_v2_accept_invite(p_token text,p_full_name text)
returns uuid language plpgsql security definer set search_path=public,auth as $$
declare v_inv public.ft_invites_v2%rowtype; v_data jsonb; v_people jsonb; v_found boolean:=false; v_name text;
begin
  if auth.uid() is null then raise exception 'Sign in or create a Shamloko account first'; end if;
  v_name=coalesce(nullif(trim(p_full_name),''),'Family member');
  select * into v_inv from public.ft_invites_v2 where token_hash=encode(digest(p_token,'sha256'),'hex') and accepted_at is null and expires_at>now() for update;
  if not found then raise exception 'This invitation is invalid, expired, or already used'; end if;
  select data into v_data from public.ft_networks_v2 where id=v_inv.network_id for update;
  select coalesce(jsonb_agg(case when x->>'id'=v_inv.person_local_id then (x || jsonb_build_object('name',v_name,'linked_user_id',auth.uid()::text,'role',coalesce(x->>'role','Family member'))) else x end order by ord),'[]'::jsonb),bool_or(x->>'id'=v_inv.person_local_id)
    into v_people,v_found from jsonb_array_elements(coalesce(v_data,'[]'::jsonb)) with ordinality as a(x,ord);
  if not coalesce(v_found,false) then raise exception 'The invited family profile no longer exists'; end if;
  -- The app stores people as a JSON array, so replace the complete data value with that array.
  update public.ft_networks_v2 set data=v_people,updated_at=now() where id=v_inv.network_id;
  insert into public.ft_members_v2(network_id,user_id,role) values(v_inv.network_id,auth.uid(),'editor') on conflict(network_id,user_id) do update set role='editor';
  update public.ft_invites_v2 set accepted_by=auth.uid(),accepted_at=now() where id=v_inv.id;
  return v_inv.network_id;
end; $$;

revoke all on function public.ft_v2_create_network(text,jsonb) from public;
revoke all on function public.ft_v2_save_network(uuid,jsonb) from public;
revoke all on function public.ft_v2_create_invite(uuid,text) from public;
revoke all on function public.ft_v2_get_invite_tree(text) from public;
revoke all on function public.ft_v2_accept_invite(text,text) from public;
grant execute on function public.ft_v2_create_network(text,jsonb) to authenticated;
grant execute on function public.ft_v2_save_network(uuid,jsonb) to authenticated;
grant execute on function public.ft_v2_create_invite(uuid,text) to authenticated;
grant execute on function public.ft_v2_get_invite_tree(text) to anon,authenticated;
grant execute on function public.ft_v2_accept_invite(text,text) to authenticated;
