-- Hotfix migration: allow extensions.gen_random_bytes() inside create_campaign_tx
-- and backfill public.profiles for users created before the trigger existed.

insert into public.profiles (id, display_name)
select
  u.id,
  left(
    coalesce(
      nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
      nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
      'Aventurero'
    ),
    48
  )
from auth.users u
on conflict (id) do nothing;

create or replace function public.create_campaign_tx(
  p_title text,
  p_description text default '',
  p_max_players smallint default 6
)
returns jsonb
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_user_id uuid := auth.uid();
  v_campaign_id uuid;
  v_code text;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  insert into public.profiles (id, display_name)
  select
    u.id,
    left(
      coalesce(
        nullif(trim(u.raw_user_meta_data ->> 'display_name'), ''),
        nullif(split_part(coalesce(u.email, ''), '@', 1), ''),
        'Aventurero'
      ),
      48
    )
  from auth.users u
  where u.id = v_user_id
  on conflict (id) do nothing;

  insert into public.campaigns (owner_id, title, description, max_players)
  values (v_user_id, trim(p_title), coalesce(p_description, ''), p_max_players)
  returning id into v_campaign_id;

  insert into public.campaign_members (campaign_id, user_id, role, status)
  values (v_campaign_id, v_user_id, 'owner', 'active');

  insert into public.campaign_settings (campaign_id)
  values (v_campaign_id);

  insert into public.campaign_state (campaign_id)
  values (v_campaign_id);

  v_code := upper(substr(encode(gen_random_bytes(5), 'hex'), 1, 8));

  insert into public.campaign_invitations (campaign_id, code, created_by, expires_at)
  values (v_campaign_id, v_code, v_user_id, now() + interval '30 days');

  return jsonb_build_object(
    'campaign_id', v_campaign_id,
    'invite_code', v_code
  );
end;
$$;

revoke all on function public.create_campaign_tx(text, text, smallint) from public;
grant execute on function public.create_campaign_tx(text, text, smallint) to authenticated;
