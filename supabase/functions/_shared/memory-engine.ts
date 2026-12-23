export interface EnemyState {
  id: string;
  name: string;
  hp_current: number;
  hp_max: number;
  armor_class: number;
  conditions?: string[];
}

export interface CombatState {
  active: boolean;
  round: number;
  current_turn_index: number;
  initiative_order: Array<{
    id: string;
    name: string;
    type: 'player' | 'enemy';
    initiative: number;
    hp_current: number;
  }>;
}

export interface CampaignStateSnapshotData {
  current_location: string;
  active_enemies: EnemyState[];
  active_conditions: string[];
  combat_state: CombatState | null;
  party_summary: Record<string, unknown>;
}

export interface CampaignStateRecord extends CampaignStateSnapshotData {
  campaign_id: string;
  version: number;
  last_event_sequence: number;
}

export interface CampaignEventRecord {
  id: string;
  campaign_id: string;
  sequence_number: number;
  event_type: string;
  payload: Record<string, unknown>;
  summary: string;
  is_public: boolean;
  created_at: string;
}

export interface CampaignSnapshotRecord {
  state_version: number;
  last_event_sequence: number;
  state_data: CampaignStateSnapshotData;
}

export interface ContextMessage {
  role: 'player' | 'dm' | 'system' | 'dice' | 'event';
  author: string;
  content: string;
  created_at: string;
}

export interface ContextEntity {
  id: string;
  entity_type: string;
  name: string;
  description: string;
  is_known_to_players: boolean;
}

export interface ContextSecret {
  id: string;
  title: string;
  content: string;
  revealed_at: string | null;
}

export interface ContextPartyMember {
  userName: string;
  characterName: string | null;
  race?: string;
  className?: string;
  level?: number;
  hp?: string;
  ac?: number;
  status?: string;
}

export interface MemoryContextInput {
  state: CampaignStateRecord;
  partyMembers?: ContextPartyMember[];
  recentMessages: ContextMessage[];
  recentEvents: CampaignEventRecord[];
  latestSummary: string | null;
  entities: ContextEntity[];
  secrets: ContextSecret[];
  playerActionText: string;
  includeSecrets: boolean;
  limits?: {
    maxMessages?: number;
    maxEvents?: number;
    maxEntities?: number;
    maxSecrets?: number;
    maxSummaryChars?: number;
  };
}

export interface BoundedDmContext {
  currentState: {
    location: string;
    version: number;
    lastEventSequence: number;
    activeEnemies: EnemyState[];
    activeConditions: string[];
    combat: CombatState | null;
  };
  partyMembers: ContextPartyMember[];
  sessionSummary: string | null;
  recentEvents: Array<{ seq: number; type: string; summary: string }>;
  recentMessages: Array<{ role: string; author: string; content: string }>;
  relevantEntities: Array<{ type: string; name: string; description: string }>;
  dmPrivateSecrets: Array<{ title: string; content: string }>;
}

export const DEFAULT_SNAPSHOT_INTERVAL = 10;

export function createInitialCampaignState(
  campaignId: string,
  location = 'Taberna "El Último Hogar"',
): CampaignStateRecord {
  return {
    campaign_id: campaignId,
    version: 0,
    last_event_sequence: 0,
    current_location: location,
    active_enemies: [],
    active_conditions: [],
    combat_state: null,
    party_summary: {},
  };
}

export function shouldCreateSnapshot(
  currentSequence: number,
  lastSnapshotSequence: number,
  interval = DEFAULT_SNAPSHOT_INTERVAL,
): boolean {
  if (interval <= 0) return false;
  return currentSequence > lastSnapshotSequence && currentSequence - lastSnapshotSequence >= interval;
}

export function createSnapshotFromState(state: CampaignStateRecord): CampaignSnapshotRecord {
  return {
    state_version: state.version,
    last_event_sequence: state.last_event_sequence,
    state_data: {
      current_location: state.current_location,
      active_enemies: state.active_enemies.map((e) => ({ ...e })),
      active_conditions: [...state.active_conditions],
      combat_state: state.combat_state
        ? {
            ...state.combat_state,
            initiative_order: state.combat_state.initiative_order.map((entry) => ({ ...entry })),
          }
        : null,
      party_summary: { ...state.party_summary },
    },
  };
}

export function applyEventToState(
  state: CampaignStateRecord,
  event: CampaignEventRecord,
): CampaignStateRecord {
  // Ignore already-applied or out-of-order stale events to keep replay idempotent.
  if (event.sequence_number <= state.last_event_sequence) {
    return state;
  }

  const next: CampaignStateRecord = {
    ...state,
    version: state.version + 1,
    last_event_sequence: event.sequence_number,
    active_enemies: state.active_enemies.map((e) => ({ ...e })),
    active_conditions: [...state.active_conditions],
    combat_state: state.combat_state
      ? {
          ...state.combat_state,
          initiative_order: state.combat_state.initiative_order.map((entry) => ({ ...entry })),
        }
      : null,
    party_summary: { ...state.party_summary },
  };

  const payload = event.payload ?? {};

  switch (event.event_type) {
    case 'location_changed': {
      if (typeof payload.location === 'string' && payload.location.trim().length > 0) {
        next.current_location = payload.location.trim();
      }
      break;
    }
    case 'enemy_added': {
      const id = typeof payload.id === 'string' ? payload.id : '';
      const name = typeof payload.name === 'string' ? payload.name : '';
      if (id && name && !next.active_enemies.some((e) => e.id === id)) {
        next.active_enemies.push({
          id,
          name,
          hp_current: typeof payload.hp_current === 'number' ? payload.hp_current : 10,
          hp_max: typeof payload.hp_max === 'number' ? payload.hp_max : 10,
          armor_class: typeof payload.armor_class === 'number' ? payload.armor_class : 12,
          conditions: Array.isArray(payload.conditions) ? payload.conditions.map(String) : [],
        });
      }
      break;
    }
    case 'enemy_defeated': {
      const id = typeof payload.id === 'string' ? payload.id : '';
      if (id) {
        next.active_enemies = next.active_enemies.filter((e) => e.id !== id);
        if (next.combat_state) {
          next.combat_state.initiative_order = next.combat_state.initiative_order.filter(
            (entry) => entry.id !== id,
          );
        }
      }
      break;
    }
    case 'condition_added': {
      const cond = typeof payload.condition === 'string' ? payload.condition.trim() : '';
      if (cond && !next.active_conditions.includes(cond)) {
        next.active_conditions.push(cond);
      }
      break;
    }
    case 'condition_removed': {
      const cond = typeof payload.condition === 'string' ? payload.condition.trim() : '';
      if (cond) {
        next.active_conditions = next.active_conditions.filter((c) => c !== cond);
      }
      break;
    }
    case 'combat_started': {
      if (Array.isArray(payload.initiative_order)) {
        next.combat_state = {
          active: true,
          round: 1,
          current_turn_index: 0,
          initiative_order: payload.initiative_order as CombatState['initiative_order'],
        };
      }
      break;
    }
    case 'combat_turn_advanced': {
      if (next.combat_state && next.combat_state.initiative_order.length > 0) {
        const nextIndex =
          (next.combat_state.current_turn_index + 1) % next.combat_state.initiative_order.length;
        next.combat_state.round += nextIndex === 0 ? 1 : 0;
        next.combat_state.current_turn_index = nextIndex;
      }
      break;
    }
    case 'combat_ended': {
      next.combat_state = null;
      break;
    }
    case 'party_member_updated': {
      const memberId = typeof payload.character_id === 'string' ? payload.character_id : '';
      if (memberId && payload.summary && typeof payload.summary === 'object') {
        next.party_summary[memberId] = payload.summary;
      }
      break;
    }
    default:
      // narrative_beat, dice_roll, item_obtained, etc. advance version/sequence cleanly.
      break;
  }

  return next;
}

export function reconstructStateFromSnapshot(
  campaignId: string,
  snapshot: CampaignSnapshotRecord | null,
  events: CampaignEventRecord[],
): CampaignStateRecord {
  let state: CampaignStateRecord = snapshot
    ? {
        campaign_id: campaignId,
        version: snapshot.state_version,
        last_event_sequence: snapshot.last_event_sequence,
        current_location: snapshot.state_data.current_location,
        active_enemies: snapshot.state_data.active_enemies.map((e) => ({ ...e })),
        active_conditions: [...snapshot.state_data.active_conditions],
        combat_state: snapshot.state_data.combat_state
          ? {
              ...snapshot.state_data.combat_state,
              initiative_order: snapshot.state_data.combat_state.initiative_order.map((e) => ({
                ...e,
              })),
            }
          : null,
        party_summary: { ...snapshot.state_data.party_summary },
      }
    : createInitialCampaignState(campaignId);

  const ordered = [...events]
    .filter((e) => e.sequence_number > state.last_event_sequence)
    .sort((a, b) => a.sequence_number - b.sequence_number);

  for (const event of ordered) {
    state = applyEventToState(state, event);
  }

  return state;
}

function tokenizeKeywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .split(/[^a-z0-9]+/)
      .filter((token) => token.length >= 3),
  );
}

export function selectRelevantEntities(
  entities: ContextEntity[],
  actionText: string,
  maxEntities: number,
  includeUnknown: boolean,
): ContextEntity[] {
  const keywords = tokenizeKeywords(actionText);
  const pool = includeUnknown ? entities : entities.filter((e) => e.is_known_to_players);

  const scored = pool.map((entity) => {
    const haystack = tokenizeKeywords(`${entity.name} ${entity.entity_type} ${entity.description}`);
    let score = 0;
    for (const kw of keywords) {
      if (haystack.has(kw)) {
        score += 1;
      }
    }
    return { entity, score };
  });

  scored.sort((a, b) => b.score - a.score || a.entity.name.localeCompare(b.entity.name));
  return scored.slice(0, maxEntities).map((s) => s.entity);
}

export function buildBoundedContext(input: MemoryContextInput): BoundedDmContext {
  const maxMessages = input.limits?.maxMessages ?? 12;
  const maxEvents = input.limits?.maxEvents ?? 10;
  const maxEntities = input.limits?.maxEntities ?? 8;
  const maxSecrets = input.limits?.maxSecrets ?? 6;
  const maxSummaryChars = input.limits?.maxSummaryChars ?? 1400;

  const trimmedSummary = input.latestSummary
    ? input.latestSummary.slice(0, maxSummaryChars)
    : null;

  const recentEvents = [...input.recentEvents]
    .sort((a, b) => b.sequence_number - a.sequence_number)
    .slice(0, maxEvents)
    .reverse()
    .map((e) => ({
      seq: e.sequence_number,
      type: e.event_type,
      summary: e.summary,
    }));

  const recentMessages = input.recentMessages
    .slice(-maxMessages)
    .map((m) => ({
      role: m.role,
      author: m.author,
      content: m.content.slice(0, 800),
    }));

  const relevantEntities = selectRelevantEntities(
    input.entities,
    `${input.playerActionText} ${input.state.current_location}`,
    maxEntities,
    input.includeSecrets,
  ).map((e) => ({
    type: e.entity_type,
    name: e.name,
    description: e.description.slice(0, 400),
  }));

  const dmPrivateSecrets = input.includeSecrets
    ? input.secrets
        .filter((s) => !s.revealed_at)
        .slice(0, maxSecrets)
        .map((s) => ({
          title: s.title,
          content: s.content.slice(0, 500),
        }))
    : [];

  return {
    currentState: {
      location: input.state.current_location,
      version: input.state.version,
      lastEventSequence: input.state.last_event_sequence,
      activeEnemies: input.state.active_enemies,
      activeConditions: input.state.active_conditions,
      combat: input.state.combat_state,
    },
    partyMembers: input.partyMembers ?? [],
    sessionSummary: trimmedSummary,
    recentEvents,
    recentMessages,
    relevantEntities,
    dmPrivateSecrets,
  };
}
