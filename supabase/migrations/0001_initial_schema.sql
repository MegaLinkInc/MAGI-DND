-- The Last Tavern (MAGI-DND) — Initial Schema (D&D 5e)
-- Phase 2: Core tables, RLS policies, Realtime publication, and transactional RPCs.

create extension if not exists pgcrypto;

-- ============================================================================
-- Helpers
-- ============================================================================

create or replace function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================================
-- Users & Campaigns
-- ============================================================================

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(trim(display_name)) between 2 and 48),
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  v_name := coalesce(
    nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'Aventurero'
  );
  insert into public.profiles (id, display_name)
  values (new.id, left(v_name, 48))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create table if not exists public.campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete restrict,
  title text not null check (char_length(trim(title)) between 3 and 80),
  description text not null default '',
  ruleset text not null default 'dnd5e' check (ruleset in ('dnd5e')),
  status text not null default 'lobby' check (status in ('lobby', 'active', 'paused', 'archived')),
  max_players smallint not null default 6 check (max_players between 1 and 12),
  current_turn_number integer not null default 0 check (current_turn_number >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_campaigns_owner_id on public.campaigns (owner_id);

create trigger trg_campaigns_updated_at
  before update on public.campaigns
  for each row execute function public.set_updated_at();

create table if not exists public.campaign_members (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  role text not null default 'player' check (role in ('owner', 'player')),
  status text not null default 'active' check (status in ('active', 'absent', 'left')),
  absence_behavior text not null default 'defensive' check (absence_behavior in ('defensive', 'skip')),
  joined_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (campaign_id, user_id)
);

create index if not exists idx_campaign_members_user_id on public.campaign_members (user_id);

create table if not exists public.campaign_settings (
  campaign_id uuid primary key references public.campaigns (id) on delete cascade,
  language text not null default 'es' check (language in ('es', 'en')),
  ai_provider text not null default 'gemini' check (ai_provider in ('gemini', 'openai', 'anthropic')),
  max_message_length integer not null default 1200 check (max_message_length between 100 and 4000),
  ruleset_config jsonb not null default '{"edition":"5e","ability_scores":"standard_array","crit_double_dice":true}'::jsonb,
  updated_at timestamptz not null default now()
);

create trigger trg_campaign_settings_updated_at
  before update on public.campaign_settings
  for each row execute function public.set_updated_at();

create table if not exists public.campaign_invitations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  code text not null unique check (char_length(trim(code)) between 6 and 20),
  created_by uuid not null references public.profiles (id) on delete restrict,
  max_uses integer check (max_uses is null or max_uses > 0),
  uses_count integer not null default 0 check (uses_count >= 0),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_campaign_invitations_campaign_id on public.campaign_invitations (campaign_id);

-- ============================================================================
-- Characters (D&D 5e)
-- ============================================================================

create table if not exists public.characters (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete restrict,
  name text not null check (char_length(trim(name)) between 2 and 60),
  race text not null,
  class_name text not null,
  level smallint not null default 1 check (level between 1 and 20),
  background text not null default '',
  alignment text not null default '',
  hp_current integer not null default 10 check (hp_current >= 0),
  hp_max integer not null default 10 check (hp_max > 0),
  hp_temp integer not null default 0 check (hp_temp >= 0),
  armor_class smallint not null default 10 check (armor_class between 1 and 40),
  initiative_bonus smallint not null default 0,
  speed smallint not null default 30 check (speed >= 0),
  proficiency_bonus smallint not null default 2 check (proficiency_bonus between 2 and 6),
  xp integer not null default 0 check (xp >= 0),
  is_alive boolean not null default true,
  stats jsonb not null default '{"str":10,"dex":10,"con":10,"int":10,"wis":10,"cha":10}'::jsonb,
  skills jsonb not null default '{}'::jsonb,
  spells jsonb not null default '[]'::jsonb,
  conditions jsonb not null default '[]'::jsonb,
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, owner_id, name)
);

create index if not exists idx_characters_campaign_id on public.characters (campaign_id);
create index if not exists idx_characters_owner_id on public.characters (owner_id);

create trigger trg_characters_updated_at
  before update on public.characters
  for each row execute function public.set_updated_at();

create table if not exists public.character_inventory (
  id uuid primary key default gen_random_uuid(),
  character_id uuid not null references public.characters (id) on delete cascade,
  item_name text not null check (char_length(trim(item_name)) between 1 and 100),
  quantity integer not null default 1 check (quantity >= 0),
  weight numeric(8, 2) not null default 0 check (weight >= 0),
  description text not null default '',
  equipped boolean not null default false,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_character_inventory_character_id on public.character_inventory (character_id);

create trigger trg_character_inventory_updated_at
  before update on public.character_inventory
  for each row execute function public.set_updated_at();

-- ============================================================================
-- Communication
-- ============================================================================

create table if not exists public.messages (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  sender_id uuid references public.profiles (id) on delete set null,
  character_id uuid references public.characters (id) on delete set null,
  role text not null check (role in ('player', 'dm', 'system', 'dice', 'event')),
  content text not null check (char_length(content) between 1 and 8000),
  status text not null default 'processed' check (status in ('pending', 'processed', 'failed')),
  idempotency_key text,
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (campaign_id, idempotency_key)
);

create index if not exists idx_messages_campaign_created on public.messages (campaign_id, created_at desc);

-- ============================================================================
-- Game Engine & Memory
-- ============================================================================

create table if not exists public.campaign_events (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  sequence_number bigint not null,
  event_type text not null,
  actor_user_id uuid references public.profiles (id) on delete set null,
  actor_character_id uuid references public.characters (id) on delete set null,
  message_id uuid references public.messages (id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  summary text not null default '',
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  unique (campaign_id, sequence_number)
);

create index if not exists idx_campaign_events_campaign_seq on public.campaign_events (campaign_id, sequence_number desc);

create table if not exists public.campaign_state (
  campaign_id uuid primary key references public.campaigns (id) on delete cascade,
  version bigint not null default 0,
  last_event_sequence bigint not null default 0,
  current_location text not null default 'Taberna "El Último Hogar"',
  active_enemies jsonb not null default '[]'::jsonb,
  active_conditions jsonb not null default '[]'::jsonb,
  combat_state jsonb,
  party_summary jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create trigger trg_campaign_state_updated_at
  before update on public.campaign_state
  for each row execute function public.set_updated_at();

create table if not exists public.campaign_snapshots (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  state_version bigint not null,
  last_event_sequence bigint not null,
  state_data jsonb not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_campaign_snapshots_campaign_seq on public.campaign_snapshots (campaign_id, last_event_sequence desc);

create table if not exists public.dice_rolls (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  message_id uuid references public.messages (id) on delete set null,
  character_id uuid references public.characters (id) on delete set null,
  requested_by uuid references public.profiles (id) on delete set null,
  die_type text not null check (die_type in ('d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100')),
  count smallint not null default 1 check (count between 1 and 50),
  modifier integer not null default 0,
  rolls jsonb not null,
  total integer not null,
  dc integer,
  check_type text not null default 'check',
  outcome text check (outcome in ('success', 'failure', 'critical_success', 'critical_failure', 'neutral')),
  is_secret boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists idx_dice_rolls_campaign_created on public.dice_rolls (campaign_id, created_at desc);

create table if not exists public.memory_summaries (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  summary_type text not null default 'session' check (summary_type in ('session', 'arc', 'recap')),
  from_sequence bigint not null default 0,
  to_sequence bigint not null default 0,
  content text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_memory_summaries_campaign_seq on public.memory_summaries (campaign_id, to_sequence desc);

create table if not exists public.world_entities (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  entity_type text not null check (entity_type in ('npc', 'creature', 'location', 'faction', 'item', 'lore')),
  name text not null,
  description text not null default '',
  attributes jsonb not null default '{}'::jsonb,
  is_known_to_players boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_world_entities_campaign_id on public.world_entities (campaign_id);

create trigger trg_world_entities_updated_at
  before update on public.world_entities
  for each row execute function public.set_updated_at();

create table if not exists public.world_relationships (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  source_entity_id uuid not null references public.world_entities (id) on delete cascade,
  target_entity_id uuid not null references public.world_entities (id) on delete cascade,
  relationship_type text not null,
  notes text not null default '',
  is_known_to_players boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists idx_world_relationships_campaign_id on public.world_relationships (campaign_id);

-- Private Dungeon Master memory: ZERO client policies (service_role only).
create table if not exists public.campaign_secrets (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  entity_id uuid references public.world_entities (id) on delete set null,
  title text not null,
  content text not null,
  revealed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_campaign_secrets_campaign_id on public.campaign_secrets (campaign_id);

create table if not exists public.quests (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  title text not null,
  description text not null default '',
  status text not null default 'active' check (status in ('active', 'completed', 'failed', 'hidden')),
  progress jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_quests_campaign_id on public.quests (campaign_id);

create trigger trg_quests_updated_at
  before update on public.quests
  for each row execute function public.set_updated_at();

-- ============================================================================
-- RLS Helper Functions (SECURITY DEFINER to avoid policy recursion)
-- ============================================================================

create or replace function public.is_campaign_member(p_campaign_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.campaign_members cm
    where cm.campaign_id = p_campaign_id
      and cm.user_id = auth.uid()
      and cm.status <> 'left'
  );
$$;

create or replace function public.is_campaign_owner(p_campaign_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.campaigns c
    where c.id = p_campaign_id
      and c.owner_id = auth.uid()
  );
$$;

-- ============================================================================
-- Enable Row Level Security
-- ============================================================================

alter table public.profiles enable row level security;
alter table public.campaigns enable row level security;
alter table public.campaign_members enable row level security;
alter table public.campaign_settings enable row level security;
alter table public.campaign_invitations enable row level security;
alter table public.characters enable row level security;
alter table public.character_inventory enable row level security;
alter table public.messages enable row level security;
alter table public.campaign_events enable row level security;
alter table public.campaign_state enable row level security;
alter table public.campaign_snapshots enable row level security;
alter table public.dice_rolls enable row level security;
alter table public.memory_summaries enable row level security;
alter table public.world_entities enable row level security;
alter table public.world_relationships enable row level security;
alter table public.campaign_secrets enable row level security;
alter table public.quests enable row level security;

-- profiles
create policy "profiles_select_self_or_comembers"
  on public.profiles for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.campaign_members m1
      join public.campaign_members m2 on m1.campaign_id = m2.campaign_id
      where m1.user_id = auth.uid()
        and m2.user_id = profiles.id
        and m1.status <> 'left'
        and m2.status <> 'left'
    )
  );

create policy "profiles_update_self"
  on public.profiles for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- campaigns
create policy "campaigns_select_member"
  on public.campaigns for select to authenticated
  using (public.is_campaign_member(id));

create policy "campaigns_update_owner"
  on public.campaigns for update to authenticated
  using (public.is_campaign_owner(id))
  with check (owner_id = auth.uid());

-- campaign_members
create policy "campaign_members_select_member"
  on public.campaign_members for select to authenticated
  using (public.is_campaign_member(campaign_id));

create policy "campaign_members_update_self_prefs"
  on public.campaign_members for update to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and role = (
      select cm.role
      from public.campaign_members cm
      where cm.campaign_id = campaign_members.campaign_id
        and cm.user_id = auth.uid()
    )
  );

-- campaign_settings
create policy "campaign_settings_select_member"
  on public.campaign_settings for select to authenticated
  using (public.is_campaign_member(campaign_id));

create policy "campaign_settings_update_owner"
  on public.campaign_settings for update to authenticated
  using (public.is_campaign_owner(campaign_id))
  with check (public.is_campaign_owner(campaign_id));

-- campaign_invitations (owner only)
create policy "campaign_invitations_select_owner"
  on public.campaign_invitations for select to authenticated
  using (public.is_campaign_owner(campaign_id));

create policy "campaign_invitations_insert_owner"
  on public.campaign_invitations for insert to authenticated
  with check (public.is_campaign_owner(campaign_id) and created_by = auth.uid());

create policy "campaign_invitations_update_owner"
  on public.campaign_invitations for update to authenticated
  using (public.is_campaign_owner(campaign_id))
  with check (public.is_campaign_owner(campaign_id));

-- characters
create policy "characters_select_member"
  on public.characters for select to authenticated
  using (public.is_campaign_member(campaign_id));

create policy "characters_insert_own"
  on public.characters for insert to authenticated
  with check (public.is_campaign_member(campaign_id) and owner_id = auth.uid());

create policy "characters_update_own_notes"
  on public.characters for update to authenticated
  using (public.is_campaign_member(campaign_id) and owner_id = auth.uid())
  with check (owner_id = auth.uid());

-- character_inventory (read-only for members; mutations via backend/Edge Functions)
create policy "character_inventory_select_member"
  on public.character_inventory for select to authenticated
  using (
    exists (
      select 1
      from public.characters c
      where c.id = character_inventory.character_id
        and public.is_campaign_member(c.campaign_id)
    )
  );

-- messages (players can ONLY insert role='player' messages as themselves)
create policy "messages_select_member"
  on public.messages for select to authenticated
  using (public.is_campaign_member(campaign_id));

create policy "messages_insert_player_only"
  on public.messages for insert to authenticated
  with check (
    public.is_campaign_member(campaign_id)
    and sender_id = auth.uid()
    and role = 'player'
  );

-- Read-only authoritative game tables (written strictly by service_role / RPC)
create policy "campaign_events_select_public"
  on public.campaign_events for select to authenticated
  using (public.is_campaign_member(campaign_id) and is_public = true);

create policy "campaign_state_select_member"
  on public.campaign_state for select to authenticated
  using (public.is_campaign_member(campaign_id));

create policy "campaign_snapshots_select_member"
  on public.campaign_snapshots for select to authenticated
  using (public.is_campaign_member(campaign_id));

create policy "dice_rolls_select_public"
  on public.dice_rolls for select to authenticated
  using (public.is_campaign_member(campaign_id) and is_secret = false);

create policy "memory_summaries_select_member"
  on public.memory_summaries for select to authenticated
  using (public.is_campaign_member(campaign_id));

create policy "world_entities_select_known"
  on public.world_entities for select to authenticated
  using (public.is_campaign_member(campaign_id) and is_known_to_players = true);

create policy "world_relationships_select_known"
  on public.world_relationships for select to authenticated
  using (public.is_campaign_member(campaign_id) and is_known_to_players = true);

create policy "quests_select_visible"
  on public.quests for select to authenticated
  using (public.is_campaign_member(campaign_id) and status <> 'hidden');

-- NOTE: campaign_secrets intentionally has NO policies for anon/authenticated.

-- ============================================================================
-- Transactional RPCs
-- ============================================================================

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

  -- Backfill profile if the user signed up before the trigger was created.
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

create or replace function public.join_campaign_by_code_tx(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_inv public.campaign_invitations%rowtype;
  v_current_count integer;
  v_max_players smallint;
  v_already_member boolean;
begin
  if v_user_id is null then
    raise exception 'Authentication required';
  end if;

  select * into v_inv
  from public.campaign_invitations
  where upper(code) = upper(trim(p_code))
  for update;

  if not found then
    raise exception 'Invalid invitation code';
  end if;

  if v_inv.revoked_at is not null then
    raise exception 'Invitation code has been revoked';
  end if;

  if v_inv.expires_at is not null and v_inv.expires_at < now() then
    raise exception 'Invitation code has expired';
  end if;

  select exists (
    select 1 from public.campaign_members
    where campaign_id = v_inv.campaign_id
      and user_id = v_user_id
      and status <> 'left'
  ) into v_already_member;

  if v_already_member then
    return jsonb_build_object(
      'campaign_id', v_inv.campaign_id,
      'already_member', true
    );
  end if;

  if v_inv.max_uses is not null and v_inv.uses_count >= v_inv.max_uses then
    raise exception 'Invitation code reached max uses';
  end if;

  select count(*) into v_current_count
  from public.campaign_members
  where campaign_id = v_inv.campaign_id
    and status <> 'left';

  select max_players into v_max_players
  from public.campaigns
  where id = v_inv.campaign_id;

  if v_current_count >= v_max_players then
    raise exception 'Campaign is full';
  end if;

  insert into public.campaign_members (campaign_id, user_id, role, status)
  values (v_inv.campaign_id, v_user_id, 'player', 'active')
  on conflict (campaign_id, user_id)
  do update set status = 'active', last_seen_at = now();

  update public.campaign_invitations
  set uses_count = uses_count + 1
  where id = v_inv.id;

  return jsonb_build_object(
    'campaign_id', v_inv.campaign_id,
    'already_member', false
  );
end;
$$;

revoke all on function public.join_campaign_by_code_tx(text) from public;
grant execute on function public.join_campaign_by_code_tx(text) to authenticated;

-- Backend-only atomic commit for DM turns (Phase 3 & 5).
create or replace function public.commit_dm_turn_tx(
  p_campaign_id uuid,
  p_expected_version bigint,
  p_idempotency_key text,
  p_event_type text,
  p_event_payload jsonb,
  p_event_summary text,
  p_dm_message text,
  p_new_location text default null,
  p_combat_state jsonb default null,
  p_active_enemies jsonb default null,
  p_actor_user_id uuid default null,
  p_actor_character_id uuid default null,
  p_source_message_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_state public.campaign_state%rowtype;
  v_next_seq bigint;
  v_event_id uuid;
  v_dm_msg_id uuid;
begin
  -- Idempotency check
  select id into v_dm_msg_id
  from public.messages
  where campaign_id = p_campaign_id
    and idempotency_key = p_idempotency_key;

  if found then
    return jsonb_build_object(
      'duplicate', true,
      'dm_message_id', v_dm_msg_id
    );
  end if;

  -- Lock campaign_state row for optimistic concurrency check
  select * into v_state
  from public.campaign_state
  where campaign_id = p_campaign_id
  for update;

  if not found then
    raise exception 'Campaign state not found';
  end if;

  if v_state.version <> p_expected_version then
    raise exception 'State version conflict: expected %, actual %', p_expected_version, v_state.version;
  end if;

  v_next_seq := v_state.last_event_sequence + 1;

  insert into public.messages (
    campaign_id, role, content, status, idempotency_key
  )
  values (
    p_campaign_id, 'dm', p_dm_message, 'processed', p_idempotency_key
  )
  returning id into v_dm_msg_id;

  insert into public.campaign_events (
    campaign_id, sequence_number, event_type,
    actor_user_id, actor_character_id, message_id,
    payload, summary, is_public
  )
  values (
    p_campaign_id, v_next_seq, p_event_type,
    p_actor_user_id, p_actor_character_id, coalesce(p_source_message_id, v_dm_msg_id),
    coalesce(p_event_payload, '{}'::jsonb), coalesce(p_event_summary, ''), true
  )
  returning id into v_event_id;

  update public.campaign_state
  set version = version + 1,
      last_event_sequence = v_next_seq,
      current_location = coalesce(p_new_location, current_location),
      combat_state = coalesce(p_combat_state, combat_state),
      active_enemies = coalesce(p_active_enemies, active_enemies)
  where campaign_id = p_campaign_id;

  if p_source_message_id is not null then
    update public.messages
    set status = 'processed'
    where id = p_source_message_id and campaign_id = p_campaign_id;
  end if;

  return jsonb_build_object(
    'duplicate', false,
    'dm_message_id', v_dm_msg_id,
    'event_id', v_event_id,
    'sequence_number', v_next_seq,
    'new_version', v_state.version + 1
  );
end;
$$;

-- Strictly backend-only (service_role)
revoke all on function public.commit_dm_turn_tx(
  uuid, bigint, text, text, jsonb, text, text, text, jsonb, jsonb, uuid, uuid, uuid
) from public, anon, authenticated;
grant execute on function public.commit_dm_turn_tx(
  uuid, bigint, text, text, jsonb, text, text, text, jsonb, jsonb, uuid, uuid, uuid
) to service_role;

-- ============================================================================
-- Realtime Publication
-- ============================================================================

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    alter publication supabase_realtime add table public.messages;
    alter publication supabase_realtime add table public.campaign_state;
    alter publication supabase_realtime add table public.campaign_members;
  end if;
exception
  when duplicate_object then null;
end;
$$;
