import { performRoll, type DieType, type RollMode, type RollResult } from './dice-service.ts';

export type IntentKind =
  | 'narrative'
  | 'skill_check'
  | 'attack'
  | 'saving_throw'
  | 'movement'
  | 'rest'
  | 'unknown';

export interface ProposedItemDelta {
  name: string;
  quantity: number;
  description?: string;
}

export interface ProposedCharacterUpdate {
  characterName: string;
  hpDelta: number;
  xpDelta: number;
  addConditions: string[];
  removeConditions: string[];
  addItems: ProposedItemDelta[];
  removeItems: ProposedItemDelta[];
}

export interface CharacterMutableState {
  id: string;
  name: string;
  hp_current: number;
  hp_max: number;
  hp_temp: number;
  xp: number;
  is_alive: boolean;
  conditions: string[];
}

export interface AppliedCharacterChange {
  characterId: string;
  characterName: string;
  hpCurrent: number;
  hpTemp: number;
  hpMax: number;
  xp: number;
  isAlive: boolean;
  conditions: string[];
  addItems: ProposedItemDelta[];
  removeItems: ProposedItemDelta[];
  summary: string;
}

export interface ProposedAiIntent {
  intent: IntentKind;
  summary: string;
  requiresRoll: boolean;
  roll?: {
    die: DieType;
    count?: number;
    modifier?: number;
    dc?: number;
    mode?: RollMode;
    checkType?: string;
    isSecret?: boolean;
  };
  proposedLocation?: string | null;
  characterUpdates?: ProposedCharacterUpdate[];
}

export interface ValidatedGameResolution {
  intent: IntentKind;
  eventType: string;
  eventSummary: string;
  rollResult: RollResult | null;
  newLocation: string | null;
  characterUpdates: ProposedCharacterUpdate[];
  eventPayload: Record<string, unknown>;
}

const VALID_DICE = new Set<DieType>(['d4', 'd6', 'd8', 'd10', 'd12', 'd20', 'd100']);
const VALID_INTENTS = new Set<IntentKind>([
  'narrative',
  'skill_check',
  'attack',
  'saving_throw',
  'movement',
  'rest',
  'unknown',
]);

function clampInt(value: unknown, min: number, max: number, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return fallback;
  }
  return Math.max(min, Math.min(max, Math.floor(value)));
}

function sanitizeStringList(raw: unknown, maxItems = 4, maxLen = 40): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const cleaned = item.trim().slice(0, maxLen);
    if (!cleaned) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(cleaned);
    if (out.length >= maxItems) break;
  }
  return out;
}

function sanitizeItemList(raw: unknown, maxItems = 4): ProposedItemDelta[] {
  if (!Array.isArray(raw)) return [];
  const out: ProposedItemDelta[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const name = typeof rec.name === 'string' ? rec.name.trim().slice(0, 80) : '';
    if (!name) continue;
    const quantity = clampInt(rec.quantity, 1, 20, 1);
    const description =
      typeof rec.description === 'string' && rec.description.trim()
        ? rec.description.trim().slice(0, 200)
        : undefined;
    out.push({ name, quantity, ...(description ? { description } : {}) });
    if (out.length >= maxItems) break;
  }
  return out;
}

export function sanitizeCharacterUpdates(raw: unknown): ProposedCharacterUpdate[] {
  if (!Array.isArray(raw)) return [];
  const out: ProposedCharacterUpdate[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const characterName =
      typeof rec.characterName === 'string' ? rec.characterName.trim().slice(0, 60) : '';
    if (!characterName) continue;

    const hpDelta = clampInt(rec.hpDelta, -50, 50, 0);
    const xpDelta = clampInt(rec.xpDelta, 0, 2000, 0);
    const addConditions = sanitizeStringList(rec.addConditions);
    const removeConditions = sanitizeStringList(rec.removeConditions);
    const addItems = sanitizeItemList(rec.addItems);
    const removeItems = sanitizeItemList(rec.removeItems);

    if (
      hpDelta === 0 &&
      xpDelta === 0 &&
      addConditions.length === 0 &&
      removeConditions.length === 0 &&
      addItems.length === 0 &&
      removeItems.length === 0
    ) {
      continue;
    }

    out.push({
      characterName,
      hpDelta,
      xpDelta,
      addConditions,
      removeConditions,
      addItems,
      removeItems,
    });
    if (out.length >= 5) break;
  }

  return out;
}

export function applyCharacterDelta(
  current: CharacterMutableState,
  delta: ProposedCharacterUpdate,
): AppliedCharacterChange {
  let hpCurrent = current.hp_current;
  let hpTemp = current.hp_temp;
  const hpMax = Math.max(1, current.hp_max);
  const parts: string[] = [];

  if (delta.hpDelta < 0) {
    let remainingDamage = Math.abs(delta.hpDelta);
    if (hpTemp > 0) {
      const absorbed = Math.min(hpTemp, remainingDamage);
      hpTemp -= absorbed;
      remainingDamage -= absorbed;
    }
    hpCurrent = Math.max(0, hpCurrent - remainingDamage);
    parts.push(`${delta.hpDelta} HP (${hpCurrent}/${hpMax})`);
  } else if (delta.hpDelta > 0) {
    hpCurrent = Math.min(hpMax, hpCurrent + delta.hpDelta);
    parts.push(`+${delta.hpDelta} HP (${hpCurrent}/${hpMax})`);
  }

  const xp = Math.max(0, current.xp + delta.xpDelta);
  if (delta.xpDelta > 0) {
    parts.push(`+${delta.xpDelta} XP`);
  }

  let conditions = [...current.conditions];
  if (delta.removeConditions.length > 0) {
    const toRemove = new Set(delta.removeConditions.map((c) => c.toLowerCase()));
    conditions = conditions.filter((c) => !toRemove.has(c.toLowerCase()));
    parts.push(`-estado: ${delta.removeConditions.join(', ')}`);
  }
  if (delta.addConditions.length > 0) {
    const existing = new Set(conditions.map((c) => c.toLowerCase()));
    const added: string[] = [];
    for (const cond of delta.addConditions) {
      if (!existing.has(cond.toLowerCase())) {
        conditions.push(cond);
        existing.add(cond.toLowerCase());
        added.push(cond);
      }
    }
    if (added.length > 0) {
      parts.push(`+estado: ${added.join(', ')}`);
    }
  }

  if (delta.addItems.length > 0) {
    parts.push(`+${delta.addItems.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`);
  }
  if (delta.removeItems.length > 0) {
    parts.push(`-${delta.removeItems.map((i) => `${i.quantity}x ${i.name}`).join(', ')}`);
  }

  const isAlive = current.is_alive;
  if (hpCurrent === 0 && current.hp_current > 0) {
    parts.push('inconsciente');
  }

  return {
    characterId: current.id,
    characterName: current.name,
    hpCurrent,
    hpTemp,
    hpMax,
    xp,
    isAlive,
    conditions,
    addItems: delta.addItems,
    removeItems: delta.removeItems,
    summary: parts.length > 0 ? `${current.name}: ${parts.join(' · ')}` : `${current.name}: sin cambios`,
  };
}

export function sanitizeProposedIntent(raw: unknown): ProposedAiIntent {
  if (!raw || typeof raw !== 'object') {
    return {
      intent: 'narrative',
      summary: 'Acción narrativa',
      requiresRoll: false,
      characterUpdates: [],
    };
  }

  const obj = raw as Record<string, unknown>;
  const intentRaw = typeof obj.intent === 'string' ? obj.intent : 'narrative';
  const intent: IntentKind = VALID_INTENTS.has(intentRaw as IntentKind)
    ? (intentRaw as IntentKind)
    : 'narrative';
  const summary =
    typeof obj.summary === 'string' && obj.summary.trim().length > 0
      ? obj.summary.trim().slice(0, 240)
      : 'Acción del jugador';
  const requiresRoll = Boolean(obj.requiresRoll);

  let roll: ProposedAiIntent['roll'];
  if (requiresRoll && obj.roll && typeof obj.roll === 'object') {
    const r = obj.roll as Record<string, unknown>;
    const dieCandidate = typeof r.die === 'string' ? r.die : 'd20';
    const die: DieType = VALID_DICE.has(dieCandidate as DieType) ? (dieCandidate as DieType) : 'd20';
    const modifier = clampInt(r.modifier, -20, 30, 0);
    const dc =
      typeof r.dc === 'number' && Number.isFinite(r.dc) ? clampInt(r.dc, 1, 40, 12) : undefined;
    const count = clampInt(r.count, 1, 20, 1);
    const mode: RollMode =
      r.mode === 'advantage' || r.mode === 'disadvantage' ? r.mode : 'normal';

    roll = {
      die,
      count,
      modifier,
      dc,
      mode,
      checkType: typeof r.checkType === 'string' ? r.checkType.trim().slice(0, 60) : intent,
      isSecret: Boolean(r.isSecret),
    };
  }

  const proposedLocation =
    typeof obj.proposedLocation === 'string' && obj.proposedLocation.trim().length > 0
      ? obj.proposedLocation.trim().slice(0, 120)
      : null;

  const characterUpdates = sanitizeCharacterUpdates(obj.characterUpdates);

  return {
    intent,
    summary,
    requiresRoll: Boolean(requiresRoll && roll),
    roll,
    proposedLocation,
    characterUpdates,
  };
}

export function resolveIntent(
  proposed: ProposedAiIntent,
  rng?: (sides: number) => number,
): ValidatedGameResolution {
  const rollResult =
    proposed.requiresRoll && proposed.roll ? performRoll(proposed.roll, rng) : null;

  const isLocationChange =
    proposed.intent === 'movement' &&
    Boolean(proposed.proposedLocation) &&
    (!rollResult ||
      rollResult.outcome === 'success' ||
      rollResult.outcome === 'critical_success' ||
      rollResult.outcome === 'neutral');

  const characterUpdates = proposed.characterUpdates ?? [];

  const eventType = isLocationChange
    ? 'location_changed'
    : rollResult
      ? `${proposed.intent}_resolved`
      : characterUpdates.length > 0
        ? 'character_updated'
        : 'narrative_beat';

  const eventPayload: Record<string, unknown> = {
    intent: proposed.intent,
    ...(isLocationChange ? { location: proposed.proposedLocation } : {}),
    ...(rollResult ? { roll: rollResult } : {}),
    ...(characterUpdates.length > 0 ? { characterUpdates } : {}),
  };

  return {
    intent: proposed.intent,
    eventType,
    eventSummary: proposed.summary,
    rollResult,
    newLocation: isLocationChange ? proposed.proposedLocation ?? null : null,
    characterUpdates,
    eventPayload,
  };
}
