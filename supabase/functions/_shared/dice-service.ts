export type DieType = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';
export type RollMode = 'normal' | 'advantage' | 'disadvantage';
export type CheckOutcome =
  | 'success'
  | 'failure'
  | 'critical_success'
  | 'critical_failure'
  | 'neutral';

export const DIE_SIDES: Record<DieType, number> = {
  d4: 4,
  d6: 6,
  d8: 8,
  d10: 10,
  d12: 12,
  d20: 20,
  d100: 100,
};

export interface RollRequest {
  die: DieType;
  count?: number;
  modifier?: number;
  dc?: number;
  mode?: RollMode;
  checkType?: string;
  isSecret?: boolean;
}

export interface RollResult {
  die: DieType;
  count: number;
  modifier: number;
  rolls: number[];
  keptRolls: number[];
  naturalTotal: number;
  total: number;
  dc: number | null;
  checkType: string;
  mode: RollMode;
  outcome: CheckOutcome;
  isSecret: boolean;
}

/**
 * Generates a cryptographically secure integer in [1, sides] without modulo bias.
 */
export function secureRollDie(sides: number): number {
  if (!Number.isInteger(sides) || sides < 2) {
    throw new Error(`Invalid die sides: ${sides}`);
  }
  const maxUint32 = 0xffffffff;
  const limit = maxUint32 - (maxUint32 % sides);
  const buffer = new Uint32Array(1);

  while (true) {
    crypto.getRandomValues(buffer);
    const value = buffer[0] ?? 0;
    if (value < limit) {
      return (value % sides) + 1;
    }
  }
}

export function abilityModifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export function proficiencyBonusForLevel(level: number): number {
  const clamped = Math.max(1, Math.min(20, Math.floor(level)));
  return Math.floor((clamped - 1) / 4) + 2;
}

export function performRoll(
  request: RollRequest,
  rng: (sides: number) => number = secureRollDie,
): RollResult {
  const sides = DIE_SIDES[request.die];
  const mode: RollMode = request.mode ?? 'normal';
  const count = Math.max(1, Math.min(50, Math.floor(request.count ?? 1)));
  const modifier = Math.floor(request.modifier ?? 0);
  const dc = typeof request.dc === 'number' ? Math.floor(request.dc) : null;
  const checkType = request.checkType?.trim() || 'check';

  let rolls: number[] = [];
  let keptRolls: number[] = [];

  if (request.die === 'd20' && count === 1 && mode !== 'normal') {
    const a = rng(20);
    const b = rng(20);
    rolls = [a, b];
    keptRolls = [mode === 'advantage' ? Math.max(a, b) : Math.min(a, b)];
  } else {
    rolls = Array.from({ length: count }, () => rng(sides));
    keptRolls = [...rolls];
  }

  const naturalTotal = keptRolls.reduce((sum, v) => sum + v, 0);
  const total = naturalTotal + modifier;

  let outcome: CheckOutcome = 'neutral';
  if (request.die === 'd20' && count === 1 && keptRolls[0] === 20) {
    outcome = 'critical_success';
  } else if (request.die === 'd20' && count === 1 && keptRolls[0] === 1) {
    outcome = 'critical_failure';
  } else if (dc !== null) {
    outcome = total >= dc ? 'success' : 'failure';
  }

  return {
    die: request.die,
    count,
    modifier,
    rolls,
    keptRolls,
    naturalTotal,
    total,
    dc,
    checkType,
    mode,
    outcome,
    isSecret: Boolean(request.isSecret),
  };
}
