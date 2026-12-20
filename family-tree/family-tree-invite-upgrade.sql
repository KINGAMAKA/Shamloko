-- Shamloko Family Tree invitation and account-linking upgrade.
-- Run this AFTER family-tree-supabase-v2.sql in the SAME Shamloko Supabase project.

alter table public.ft_invites_v2
  add column if not exists landing_person_local_id text;

create or replace function public.ft_v2_get_my_network()
returns uuid
language sql
stable
security definer
set search_path=public,auth
as $$
  select m.network_id
  from public.ft_members_v2 m
  where m.user_id=auth.uid()
  order by case m.role when 'owner' then 0 when 'editor' then 1 else 2 end, m.joined_at asc
  limit 1;
$$;

create or replace function public.ft_v2_create_invite(p_network_id uuid,p_person_local_id text)
returns text
language plpgsql
security definer
set search_path=public,auth
as $$
declare
  v_token text;
  v_data jsonb;
  v_landing text;
begin
  if auth.uid() is null or not exists (
    select 1 from public.ft_members_v2
    where network_id=p_network_id and user_id=auth.uid() and role in ('owner','editor')
  ) then raise exception 'Your Shamloko account is not an editor of this family tree'; end if;

  select data into v_data from public.ft_networks_v2 where id=p_network_id;
  if not exists(select 1 from jsonb_array_elements(coalesce(v_data,'[]'::jsonb)) x where x->>'id'=p_person_local_id) then
    raise exception 'The selected family profile no longer exists';
  end if;

  -- Public viewers always land on the account owner's own family profile.
  select x->>'id' into v_landing
  from jsonb_array_elements(coalesce(v_data,'[]'::jsonb)) x
  where x->>'linked_user_id'=auth.uid()::text
  limit 1;
  if v_landing is null then
    select x->>'id' into v_landing
    from jsonb_array_elements(coalesce(v_data,'[]'::jsonb)) x
    where coalesce(x->>'role','')='You'
    limit 1;
  end if;
  if v_landing is null then v_landing:=p_person_local_id; end if;

  v_token=encode(gen_random_bytes(24),'hex');
  insert into public.ft_invites_v2(network_id,person_local_id,landing_person_local_id,token_hash,created_by)
  values(p_network_id,p_person_local_id,v_landing,encode(digest(v_token,'sha256'),'hex'),auth.uid());
  return v_token;
end;
$$;

-- A valid invitation remains viewable after one person has accepted it, until expiry.
create or replace function public.ft_v2_get_invite_tree(p_token text)
returns jsonb
language plpgsql
security definer
set search_path=public,auth
as $$
declare v_inv public.ft_invites_v2%rowtype; v_data jsonb;
begin
  if p_token is null or length(p_token)<20 then return null; end if;
  select * into v_inv from public.ft_invites_v2
  where token_hash=encode(digest(p_token,'sha256'),'hex') and expires_at>now();
  if not found then return null; end if;
  select data into v_data from public.ft_networks_v2 where id=v_inv.network_id;
  return jsonb_build_object(
    'network_id',v_inv.network_id,
    'data',coalesce(v_data,'[]'::jsonb),
    'person_local_id',v_inv.person_local_id,
    'landing_person_local_id',coalesce(v_inv.landing_person_local_id,v_inv.person_local_id)
  );
end;
$$;

-- Claim an unlinked suggested profile; if the invitation points at an already-linked owner
-- profile, create a new family member profile instead. Never overwrite the inviter's identity.
create or replace function public.ft_v2_accept_invite(p_token text,p_full_name text)
returns uuid
language plpgsql
security definer
set search_path=public,auth
as $$
declare
  v_inv public.ft_invites_v2%rowtype;
  v_data jsonb;
  v_people jsonb;
  v_found boolean:=false;
  v_target jsonb;
  v_name text;
  v_new_id text;
begin
  if auth.uid() is null then raise exception 'Sign in or create a Shamloko account first'; end if;
  v_name=coalesce(nullif(trim(p_full_name),''),'Family member');

  select * into v_inv from public.ft_invites_v2
  where token_hash=encode(digest(p_token,'sha256'),'hex') and expires_at>now()
  for update;
  if not found then raise exception 'This invitation is invalid or expired'; end if;
  if v_inv.accepted_by is not null and v_inv.accepted_by<>auth.uid() then
    raise exception 'This invitation has already been used to claim a family profile. You can still view the family tree.';
  end if;
  if v_inv.accepted_by=auth.uid() then return v_inv.network_id; end if;

  select data into v_data from public.ft_networks_v2 where id=v_inv.network_id for update;
  select x into v_target
  from jsonb_array_elements(coalesce(v_data,'[]'::jsonb)) x
  where x->>'id'=v_inv.person_local_id limit 1;
  v_found:=v_target is not null;
  if not v_found then raise exception 'The invited family profile no longer exists'; end if;

  if nullif(v_target->>'linked_user_id','') is null then
    select coalesce(jsonb_agg(
      case when x->>'id'=v_inv.person_local_id
        then x || jsonb_build_object('name',v_name,'linked_user_id',auth.uid()::text)
        else x end order by ord
    ),'[]'::jsonb)
    into v_people
    from jsonb_array_elements(coalesce(v_data,'[]'::jsonb)) with ordinality as a(x,ord);
  else
    v_new_id:='family-'||gen_random_uuid()::text;
    v_people:=coalesce(v_data,'[]'::jsonb) || jsonb_build_array(jsonb_build_object(
      'id',v_new_id,'name',v_name,'role','Family member','photo','','birth','','sex','',
      'order',jsonb_array_length(coalesce(v_data,'[]'::jsonb)),
      'fatherId','','motherId','','spouseId','','spouseIds',jsonb_build_array(),
      'childrenIds',jsonb_build_array(),'siblingIds',jsonb_build_array(),
      'linked_user_id',auth.uid()::text
    ));
  end if;

  update public.ft_networks_v2 set data=v_people,updated_at=now() where id=v_inv.network_id;
  insert into public.ft_members_v2(network_id,user_id,role)
  values(v_inv.network_id,auth.uid(),'editor')
  on conflict(network_id,user_id) do update set role='editor';
  update public.ft_invites_v2 set accepted_by=auth.uid(),accepted_at=now() where id=v_inv.id;
  return v_inv.network_id;
end;
$$;

revoke all on function public.ft_v2_get_my_network() from public;
grant execute on function public.ft_v2_get_my_network() to authenticated;
revoke all on function public.ft_v2_create_invite(uuid,text) from public;
grant execute on function public.ft_v2_create_invite(uuid,text) to authenticated;
revoke all on function public.ft_v2_get_invite_tree(text) from public;
grant execute on function public.ft_v2_get_invite_tree(text) to anon,authenticated;
revoke all on function public.ft_v2_accept_invite(text,text) from public;
grant execute on function public.ft_v2_accept_invite(text,text) to authenticated;
