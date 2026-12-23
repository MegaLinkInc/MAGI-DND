import { describe, expect, it } from 'vitest';
import {
  abilityModifier,
  performRoll,
  proficiencyBonusForLevel,
  secureRollDie,
} from '../supabase/functions/_shared/dice-service';
import {
  applyCharacterDelta,
  resolveIntent,
  sanitizeCharacterUpdates,
  sanitizeProposedIntent,
} from '../supabase/functions/_shared/game-engine';

describe('D&D 5e DiceService', () => {
  it('calculates D&D 5e ability modifiers and proficiency bonus', () => {
    expect(abilityModifier(10)).toBe(0);
    expect(abilityModifier(18)).toBe(4);
    expect(abilityModifier(8)).toBe(-1);
    expect(proficiencyBonusForLevel(1)).toBe(2);
    expect(proficiencyBonusForLevel(5)).toBe(3);
    expect(proficiencyBonusForLevel(17)).toBe(6);
  });

  it('produces cryptographically bounded rolls across all supported dice', () => {
    for (const sides of [4, 6, 8, 10, 12, 20, 100]) {
      const value = secureRollDie(sides);
      expect(value).toBeGreaterThanOrEqual(1);
      expect(value).toBeLessThanOrEqual(sides);
    }
  });

  it('handles advantage, critical success, critical failure, and DC checks', () => {
    const seq = [4, 17];
    const adv = performRoll(
      { die: 'd20', mode: 'advantage', modifier: 3, dc: 18 },
      () => seq.shift() ?? 10,
    );
    expect(adv.rolls).toEqual([4, 17]);
    expect(adv.keptRolls).toEqual([17]);
    expect(adv.total).toBe(20);
    expect(adv.outcome).toBe('success');

    const crit = performRoll({ die: 'd20', dc: 30 }, () => 20);
    expect(crit.outcome).toBe('critical_success');

    const fumble = performRoll({ die: 'd20', dc: 2 }, () => 1);
    expect(fumble.outcome).toBe('critical_failure');
  });
});

describe('GameEngine validation', () => {
  it('sanitizes invalid AI payloads safely and clamps modifiers', () => {
    const sanitized = sanitizeProposedIntent({
      intent: 'skill_check',
      summary: 'Abrir cofre con ganzúa',
      requiresRoll: true,
      roll: { die: 'd999', modifier: 999, dc: 15, checkType: 'Sleight of Hand' },
    });

    expect(sanitized.requiresRoll).toBe(true);
    expect(sanitized.roll?.die).toBe('d20');
    expect(sanitized.roll?.modifier).toBe(30);
    expect(sanitized.roll?.dc).toBe(15);
  });

  it('only applies location_changed when movement check succeeds', () => {
    const failedMove = resolveIntent(
      {
        intent: 'movement',
        summary: 'Saltar el foso',
        requiresRoll: true,
        roll: { die: 'd20', dc: 15, modifier: 0 },
        proposedLocation: 'Lado Norte',
      },
      () => 5,
    );
    expect(failedMove.eventType).toBe('movement_resolved');
    expect(failedMove.newLocation).toBeNull();

    const succeededMove = resolveIntent(
      {
        intent: 'movement',
        summary: 'Saltar el foso',
        requiresRoll: true,
        roll: { die: 'd20', dc: 15, modifier: 0 },
        proposedLocation: 'Lado Norte',
      },
      () => 16,
    );
    expect(succeededMove.eventType).toBe('location_changed');
    expect(succeededMove.newLocation).toBe('Lado Norte');
  });

  it('applies character damage absorbing hp_temp first, clamps bounds, and tracks conditions/items', () => {
    const updates = sanitizeCharacterUpdates([
      {
        characterName: 'Ulises',
        hpDelta: -7,
        xpDelta: 50,
        addConditions: ['envenenado'],
        removeConditions: ['bendecido'],
        addItems: [{ name: 'Poción de curación', quantity: 1 }],
        removeItems: [{ name: 'Antorcha', quantity: 1 }],
      },
      { characterName: 'SinCambios', hpDelta: 0, xpDelta: 0 },
    ]);

    expect(updates).toHaveLength(1);
    const applied = applyCharacterDelta(
      {
        id: 'char-1',
        name: 'Ulises',
        hp_current: 12,
        hp_max: 12,
        hp_temp: 3,
        xp: 100,
        is_alive: true,
        conditions: ['bendecido'],
      },
      updates[0]!,
    );

    expect(applied.hpTemp).toBe(0);
    expect(applied.hpCurrent).toBe(8);
    expect(applied.xp).toBe(150);
    expect(applied.conditions).toEqual(['envenenado']);
    expect(applied.summary).toContain('-7 HP (8/12)');
    expect(applied.summary).toContain('+50 XP');
    expect(applied.summary).toContain('+1x Poción de curación');
  });
});
