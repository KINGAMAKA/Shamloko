-- FAMILY TREE: INVITE PREVIEW + AUTOMATIC EDITOR ACCESS + REALTIME SYNC
-- Run once in Supabase Dashboard > SQL Editor after the existing FT3 setup.
-- This migration preserves all existing ft3 people and relationship records.

-- Ensure new account creation has its network bootstrap RPC.
create or replace function public.ft3_create_network()
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_network_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in is required to create a family network'; end if;
  insert into public.ft3_networks(owner_id) values(auth.uid()) returning id into v_network_id;
  insert into public.ft3_memberships(network_id,user_id,role,status)
  values(v_network_id,auth.uid(),'owner','active')
  on conflict(network_id,user_id) do update set role='owner',status='active';
  return v_network_id;
end;
$$;

-- Public, token-authorized preview. The token is the invitation capability.
-- Notes are deliberately omitted from the pre-registration preview.
create or replace function public.ft3_preview_invite(p_token uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_network_id uuid;
  v_result jsonb;
begin
  select i.network_id into v_network_id
  from public.ft3_invites i
  where i.token=p_token and i.revoked_at is null and i.expires_at>now();
  if v_network_id is null then raise exception 'This invitation is invalid or has expired'; end if;
  select jsonb_build_object(
    'network_id',v_network_id,
    'people',coalesce((
      select jsonb_agg((to_jsonb(p)-'notes') order by p.created_at)
      from public.ft3_people p where p.network_id=v_network_id
    ),'[]'::jsonb),
    'links',coalesce((
      select jsonb_agg(to_jsonb(r))
      from public.ft3_relationships r where r.network_id=v_network_id
    ),'[]'::jsonb)
  ) into v_result;
  return v_result;
end;
$$;

-- A valid invitation grants editor access to the existing network after auth.
create or replace function public.ft3_join_invite(p_token uuid)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_network_id uuid;
begin
  if auth.uid() is null then raise exception 'Sign in or create an account first'; end if;
  select i.network_id into v_network_id
  from public.ft3_invites i
  where i.token=p_token and i.revoked_at is null and i.expires_at>now();
  if v_network_id is null then raise exception 'This invitation is invalid or has expired'; end if;
  insert into public.ft3_memberships(network_id,user_id,role,status)
  values(v_network_id,auth.uid(),'editor','active')
  on conflict(network_id,user_id) do update
    set role=case when public.ft3_memberships.role='owner' then 'owner' else 'editor' end,
        status='active';
  return v_network_id;
end;
$$;

grant execute on function public.ft3_create_network() to authenticated;
grant execute on function public.ft3_preview_invite(uuid) to anon, authenticated;
grant execute on function public.ft3_join_invite(uuid) to authenticated;

-- Enable database change events for both shared data tables.
do $$
begin
  alter publication supabase_realtime add table public.ft3_people;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.ft3_relationships;
exception when duplicate_object then null;
end $$;

-- Ensure RLS remains enabled; the existing FT3 editor policies continue to
-- authorize writes only for active owners/editors.
alter table public.ft3_people enable row level security;
alter table public.ft3_relationships enable row level security;

-- End migration.
