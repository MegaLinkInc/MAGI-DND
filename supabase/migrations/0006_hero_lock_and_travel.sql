-- Persistent hero / traveling character linked to user profile.
-- A character is locked ("atrapado") in its current campaign until that campaign is archived (finalizada).

-- 1. Allow characters to exist freely in the tavern (campaign_id NULL) when not inside a campaign.
alter table public.characters
  alter column campaign_id drop not null;

-- 2. Link each player profile to their active traveling character.
alter table public.profiles
  add column if not exists active_character_id uuid references public.characters (id) on delete set null;

create index if not exists idx_profiles_active_character_id
  on public.profiles (active_character_id);

-- 3. Update RLS so players can view/create their own characters even when free in the tavern (campaign_id IS NULL).
drop policy if exists "characters_select_member" on public.characters;
create policy "characters_select_member"
  on public.characters for select to authenticated
  using (
    owner_id = auth.uid()
    or (campaign_id is not null and public.is_campaign_member(campaign_id))
  );

drop policy if exists "characters_insert_own" on public.characters;
create policy "characters_insert_own"
  on public.characters for insert to authenticated
  with check (
    owner_id = auth.uid()
    and (campaign_id is null or public.is_campaign_member(campaign_id))
  );

drop policy if exists "characters_update_own_notes" on public.characters;
create policy "characters_update_own_notes"
  on public.characters for update to authenticated
  using (
    owner_id = auth.uid()
    and (campaign_id is null or public.is_campaign_member(campaign_id))
  )
  with check (owner_id = auth.uid());

-- 4. Atomic RPC to move a character to a destination campaign.
--    Blocks travel if the character is currently inside another campaign that is NOT archived.
create or replace function public.travel_character_to_campaign_tx(
  p_character_id uuid,
  p_campaign_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_char public.characters%rowtype;
  v_dest public.campaigns%rowtype;
  v_current_camp public.campaigns%rowtype;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_char
  from public.characters
  where id = p_character_id
  for update;

  if not found or v_char.owner_id <> v_user_id then
    raise exception 'No tienes permiso para mover este personaje.';
  end if;

  select * into v_dest
  from public.campaigns
  where id = p_campaign_id;

  if not found then
    raise exception 'Campaña destino no encontrada.';
  end if;

  if not public.is_campaign_member(p_campaign_id) then
    raise exception 'Debes ser miembro de la campaña destino primero.';
  end if;

  if v_dest.status = 'archived' then
    raise exception 'No puedes enviar tu personaje a una campaña ya finalizada.';
  end if;

  -- If already in the destination campaign, just ensure it is linked as active.
  if v_char.campaign_id = p_campaign_id then
    update public.profiles
    set active_character_id = p_character_id
    where id = v_user_id;

    return jsonb_build_object(
      'character_id', v_char.id,
      'campaign_id', p_campaign_id,
      'moved', false
    );
  end if;

  -- Block travel if the character is trapped in another non-archived campaign.
  if v_char.campaign_id is not null then
    select * into v_current_camp
    from public.campaigns
    where id = v_char.campaign_id;

    if found and v_current_camp.status <> 'archived' then
      raise exception 'El personaje "%" está atrapado en "%" hasta que esa campaña finalice.',
        v_char.name, v_current_camp.title;
    end if;
  end if;

  -- Move character while preserving HP, XP, stats, conditions, and inventory.
  update public.characters
  set campaign_id = p_campaign_id
  where id = p_character_id;

  update public.profiles
  set active_character_id = p_character_id
  where id = v_user_id;

  return jsonb_build_object(
    'character_id', v_char.id,
    'campaign_id', p_campaign_id,
    'moved', true
  );
end;
$$;

revoke all on function public.travel_character_to_campaign_tx(uuid, uuid) from public;
grant execute on function public.travel_character_to_campaign_tx(uuid, uuid) to authenticated;
