import { describe, expect, it } from 'vitest';
import {
  buildPaperDollLoadout,
  computeDnd5eEncumbrance,
  inferEquipmentSlot,
} from '@/features/characters/dndEquipment';

describe('D&D 5e equipment paper-doll helpers', () => {
  it('classifies equipped items into appropriate humanoid slots in Spanish and English', () => {
    expect(inferEquipmentSlot({ item_name: 'Espada larga', description: '1d8 cortante' })).toBe('main_hand');
    expect(inferEquipmentSlot({ item_name: 'Escudo de madera', description: '+2 CA' })).toBe('off_hand');
    expect(inferEquipmentSlot({ item_name: 'Cota de malla', description: 'Armadura pesada' })).toBe('armor');
    expect(inferEquipmentSlot({ item_name: 'Yelmo de hierro', description: '' })).toBe('head');
    expect(inferEquipmentSlot({ item_name: 'Capa élfica', description: '' })).toBe('back');
    expect(inferEquipmentSlot({ item_name: 'Anillo de protección', description: '' })).toBe('ring');
    expect(inferEquipmentSlot({ item_name: 'Botas de sigilo', description: '' })).toBe('feet');
  });

  it('separates equipped items into slots and unequipped items into backpack', () => {
    const loadout = buildPaperDollLoadout([
      {
        id: '1',
        character_id: 'c1',
        item_name: 'Espada corta',
        quantity: 1,
        weight: 2,
        description: '',
        equipped: true,
      },
      {
        id: '2',
        character_id: 'c1',
        item_name: 'Poción de curación',
        quantity: 2,
        weight: 0.5,
        description: 'Recupera 2d4+2 HP',
        equipped: false,
      },
    ]);

    expect(loadout.equippedCount).toBe(1);
    expect(loadout.equippedBySlot.main_hand[0]?.item_name).toBe('Espada corta');
    expect(loadout.backpack).toHaveLength(1);
    expect(loadout.backpack[0]?.item_name).toBe('Poción de curación');
  });

  it('computes D&D 5e carrying capacity and encumbrance tiers from Strength', () => {
    // STR 10 -> cap 150, encumbered > 50, heavy > 100
    expect(computeDnd5eEncumbrance(10, [{ weight: 10, quantity: 2 }]).status).toBe('normal');
    expect(computeDnd5eEncumbrance(10, [{ weight: 30, quantity: 2 }]).status).toBe('encumbered');
    expect(computeDnd5eEncumbrance(10, [{ weight: 60, quantity: 2 }]).status).toBe('heavy');
    expect(computeDnd5eEncumbrance(10, [{ weight: 80, quantity: 2 }]).status).toBe('overloaded');
  });
});
