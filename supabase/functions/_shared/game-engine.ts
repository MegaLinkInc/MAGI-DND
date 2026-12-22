import { performRoll, type DieType, type RollMode, type RollResult } from './dice-service.ts';

export type IntentKind =
  | 'narrative'
  | 'skill_check'
  | 'attack'
  | 'saving_throw'
  | 'movement'
  | 'rest'
  | 'unknown';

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
}

export interface ValidatedGameResolution {
  intent: IntentKind;
  eventType: string;
  eventSummary: string;
  rollResult: RollResult | null;
  newLocation: string | null;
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

export function sanitizeProposedIntent(raw: unknown): ProposedAiIntent {
  if (!raw || typeof raw !== 'object') {
    return { intent: 'narrative', summary: 'Acción narrativa', requiresRoll: false };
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
    const modifier = typeof r.modifier === 'number' && Number.isFinite(r.modifier)
      ? Math.max(-20, Math.min(30, Math.floor(r.modifier)))
      : 0;
    const dc = typeof r.dc === 'number' && Number.isFinite(r.dc)
      ? Math.max(1, Math.min(40, Math.floor(r.dc)))
      : undefined;
    const count = typeof r.count === 'number' && Number.isFinite(r.count)
      ? Math.max(1, Math.min(20, Math.floor(r.count)))
      : 1;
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

  return {
    intent,
    summary,
    requiresRoll: Boolean(requiresRoll && roll),
    roll,
    proposedLocation,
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
    (!rollResult || rollResult.outcome === 'success' || rollResult.outcome === 'critical_success' || rollResult.outcome === 'neutral');

  const eventType = isLocationChange
    ? 'location_changed'
    : rollResult
      ? `${proposed.intent}_resolved`
      : 'narrative_beat';

  const eventPayload: Record<string, unknown> = {
    intent: proposed.intent,
    ...(isLocationChange ? { location: proposed.proposedLocation } : {}),
    ...(rollResult ? { roll: rollResult } : {}),
  };

  return {
    intent: proposed.intent,
    eventType,
    eventSummary: proposed.summary,
    rollResult,
    newLocation: isLocationChange ? proposed.proposedLocation ?? null : null,
    eventPayload,
  };
}
