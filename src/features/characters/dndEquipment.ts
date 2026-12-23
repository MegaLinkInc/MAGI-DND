import type { CharacterInventoryItem } from '@/types/database';

export type EquipmentSlotId =
  | 'head'
  | 'neck'
  | 'back'
  | 'armor'
  | 'main_hand'
  | 'off_hand'
  | 'hands'
  | 'ring'
  | 'belt'
  | 'feet';

export interface EquipmentSlotMeta {
  id: EquipmentSlotId;
  label: string;
  shortLabel: string;
}

export const EQUIPMENT_SLOTS: EquipmentSlotMeta[] = [
  { id: 'head', label: 'Cabeza', shortLabel: 'Cabeza' },
  { id: 'neck', label: 'Amuleto / Cuello', shortLabel: 'Cuello' },
  { id: 'back', label: 'Capa / Espalda', shortLabel: 'Capa' },
  { id: 'armor', label: 'Armadura / Torso', shortLabel: 'Armadura' },
  { id: 'main_hand', label: 'Mano principal', shortLabel: 'Arma' },
  { id: 'off_hand', label: 'Mano secundaria', shortLabel: 'Escudo / 2ª' },
  { id: 'hands', label: 'Guantes / Brazales', shortLabel: 'Manos' },
  { id: 'ring', label: 'Anillos', shortLabel: 'Anillo' },
  { id: 'belt', label: 'Cinturón / Bolsa', shortLabel: 'Cinturón' },
  { id: 'feet', label: 'Botas / Pies', shortLabel: 'Botas' },
];

export type EncumbranceStatus = 'normal' | 'encumbered' | 'heavy' | 'overloaded';

export interface EncumbranceInfo {
  totalWeight: number;
  carryCapacity: number;
  encumberedAt: number;
  heavyAt: number;
  percent: number;
  status: EncumbranceStatus;
  label: string;
}

export interface PaperDollLoadout {
  equippedBySlot: Record<EquipmentSlotId, CharacterInventoryItem[]>;
  backpack: CharacterInventoryItem[];
  equippedCount: number;
}

function normalizeText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

/**
 * Classifies an equipped D&D 5e item into a humanoid paper-doll slot using Spanish/English keywords.
 */
export function inferEquipmentSlot(
  item: Pick<CharacterInventoryItem, 'item_name' | 'description'>,
): EquipmentSlotId {
  const text = normalizeText(`${item.item_name} ${item.description}`);

  if (/(yelmo|casco|capucha|corona|diadema|sombrero|helm|hood|crown|circlet)/.test(text)) {
    return 'head';
  }
  if (/(amuleto|collar|colgante|medallon|simbolo sagrado|amulet|necklace|pendant)/.test(text)) {
    return 'neck';
  }
  if (/(capa|manto|cloak|cape|mantle)/.test(text)) {
    return 'back';
  }
  if (/(armadura|cota|coraza|pechera|cuero|tunica|malla|placas|armor|mail|breastplate|leather|robe)/.test(text)) {
    return 'armor';
  }
  if (/(escudo|broquel|rodela|shield|buckler|orbe|grimorio|tome|grimoire|orb)/.test(text)) {
    return 'off_hand';
  }
  if (/(guante|brazal|manopla|glove|gauntlet|bracer)/.test(text)) {
    return 'hands';
  }
  if (/(anillo|sello|sortija|ring|signet)/.test(text)) {
    return 'ring';
  }
  if (/(cinturon|faja|bolsa|carcaj|belt|sash|quiver|pouch)/.test(text)) {
    return 'belt';
  }
  if (/(bota|greba|sandalia|zapato|boot|greave|shoe)/.test(text)) {
    return 'feet';
  }
  if (/(espada|daga|arco|ballesta|hacha|lanza|martillo|maza|alabarda|estoque|baston|vara|varita|sword|dagger|bow|axe|spear|hammer|mace|rapier|staff|wand)/.test(text)) {
    return 'main_hand';
  }

  return 'main_hand';
}

export function buildPaperDollLoadout(items: CharacterInventoryItem[]): PaperDollLoadout {
  const equippedBySlot: Record<EquipmentSlotId, CharacterInventoryItem[]> = {
    head: [],
    neck: [],
    back: [],
    armor: [],
    main_hand: [],
    off_hand: [],
    hands: [],
    ring: [],
    belt: [],
    feet: [],
  };
  const backpack: CharacterInventoryItem[] = [];
  let equippedCount = 0;

  for (const item of items) {
    if (item.equipped) {
      const slot = inferEquipmentSlot(item);
      equippedBySlot[slot].push(item);
      equippedCount += 1;
    } else {
      backpack.push(item);
    }
  }

  return { equippedBySlot, backpack, equippedCount };
}

/**
 * Computes D&D 5e carrying capacity and encumbrance thresholds based on Strength score.
 * Capacity = STR * 15 lb | Encumbered > STR * 5 | Heavily encumbered > STR * 10.
 */
export function computeDnd5eEncumbrance(
  strengthScore: number,
  items: Pick<CharacterInventoryItem, 'weight' | 'quantity'>[],
): EncumbranceInfo {
  const str = Math.max(1, Math.floor(strengthScore));
  const totalWeight = items.reduce(
    (sum, item) => sum + Number(item.weight || 0) * Math.max(0, item.quantity),
    0,
  );
  const encumberedAt = str * 5;
  const heavyAt = str * 10;
  const carryCapacity = str * 15;
  const percent = Math.min(100, Math.round((totalWeight / carryCapacity) * 100));

  let status: EncumbranceStatus = 'normal';
  let label = 'Ligero';
  if (totalWeight > carryCapacity) {
    status = 'overloaded';
    label = 'Excede capacidad';
  } else if (totalWeight > heavyAt) {
    status = 'heavy';
    label = 'Muy cargado (-20 pies)';
  } else if (totalWeight > encumberedAt) {
    status = 'encumbered';
    label = 'Sobrecargado (-10 pies)';
  }

  return {
    totalWeight,
    carryCapacity,
    encumberedAt,
    heavyAt,
    percent,
    status,
    label,
  };
}
