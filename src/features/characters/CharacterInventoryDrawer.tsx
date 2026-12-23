import { useMemo, useState } from 'react';
import { IconD20, IconShield, IconSword } from '@/components/Icons';
import {
  buildPaperDollLoadout,
  computeDnd5eEncumbrance,
  EQUIPMENT_SLOTS,
  type EquipmentSlotId,
} from '@/features/characters/dndEquipment';
import type { Character, CharacterInventoryItem } from '@/types/database';

function modLabel(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

const LEFT_SLOTS: EquipmentSlotId[] = ['head', 'neck', 'back', 'armor', 'ring'];
const RIGHT_SLOTS: EquipmentSlotId[] = ['main_hand', 'off_hand', 'hands', 'belt', 'feet'];

function slotMeta(id: EquipmentSlotId) {
  return EQUIPMENT_SLOTS.find((s) => s.id === id)!;
}

export interface CharacterInventoryDrawerProps {
  character: Character;
  items: CharacterInventoryItem[];
}

export function CharacterInventoryDrawer({
  character,
  items,
}: CharacterInventoryDrawerProps) {
  const [selectedSlot, setSelectedSlot] = useState<EquipmentSlotId>('main_hand');
  const [showJson, setShowJson] = useState(false);

  const loadout = useMemo(() => buildPaperDollLoadout(items), [items]);
  const encumbrance = useMemo(
    () => computeDnd5eEncumbrance(character.stats.str, items),
    [character.stats.str, items],
  );

  const selectedMeta = slotMeta(selectedSlot);
  const selectedItems = loadout.equippedBySlot[selectedSlot];

  const hasItem = (id: EquipmentSlotId) => loadout.equippedBySlot[id].length > 0;

  const sheetJson = {
    name: character.name,
    race: character.race,
    class: character.class_name,
    level: character.level,
    xp: character.xp,
    hp: { current: character.hp_current, max: character.hp_max, temp: character.hp_temp },
    armorClass: character.armor_class,
    proficiencyBonus: character.proficiency_bonus,
    speed: character.speed,
    carryCapacityLb: encumbrance.carryCapacity,
    stats: character.stats,
    skills: character.skills,
    spells: character.spells,
    conditions: character.conditions,
    equipped: Object.fromEntries(
      EQUIPMENT_SLOTS.map((slot) => [
        slot.id,
        loadout.equippedBySlot[slot.id].map((i) => i.item_name),
      ]),
    ),
    backpack: loadout.backpack.map((i) => ({
      name: i.item_name,
      quantity: i.quantity,
      weight: i.weight,
      description: i.description,
    })),
  };

  const renderSlotButton = (slotId: EquipmentSlotId) => {
    const meta = slotMeta(slotId);
    const slotItems = loadout.equippedBySlot[slotId];
    const occupied = slotItems.length > 0;
    const isActive = selectedSlot === slotId;

    return (
      <button
        key={slotId}
        type="button"
        className={`doll-slot ${occupied ? 'occupied' : ''} ${isActive ? 'active' : ''}`}
        onClick={() => setSelectedSlot(slotId)}
        aria-pressed={isActive}
        title={`${meta.label}: ${occupied ? slotItems.map((i) => i.item_name).join(', ') : 'Vacía'}`}
      >
        <span className="doll-slot-label">{meta.shortLabel}</span>
        <span className="doll-slot-value">
          {occupied ? slotItems[0]!.item_name : '—'}
        </span>
      </button>
    );
  };

  return (
    <div className="inventory-drawer">
      {/* D&D 5e Vital Strip */}
      <div className="inventory-meta-row">
        <span className="pill ok">
          <IconShield size={12} /> CA {character.armor_class}
        </span>
        <span className="pill info">Comp. +{character.proficiency_bonus}</span>
        <span className="pill">Vel. {character.speed} pies</span>
        <span className="pill magic">XP {character.xp}</span>
        {character.hp_temp > 0 && <span className="pill warn">+{character.hp_temp} HP temp</span>}
      </div>

      {/* Ability Scores */}
      <div className="stats-grid" aria-label={`Atributos de ${character.name}`}>
        {(
          [
            ['STR', character.stats.str],
            ['DEX', character.stats.dex],
            ['CON', character.stats.con],
            ['INT', character.stats.int],
            ['WIS', character.stats.wis],
            ['CHA', character.stats.cha],
          ] as const
        ).map(([label, val]) => (
          <div key={label} className="stat-box">
            <span className="stat-box-label">{label}</span>
            <span className="stat-box-val">{val}</span>
            <span className="stat-box-mod">{modLabel(val)}</span>
          </div>
        ))}
      </div>

      {/* RPG Paper Doll (Humanoid Equipment Diagram) */}
      <div className="doll-section">
        <div className="inventory-header">
          <strong className="inventory-title">
            <IconSword size={14} /> Equipo ({loadout.equippedCount})
          </strong>
          <span className="muted-text" style={{ fontSize: '0.72rem' }}>
            Toca una ranura
          </span>
        </div>

        <div className="paper-doll">
          <div className="doll-col">{LEFT_SLOTS.map(renderSlotButton)}</div>

          <div className="doll-figure" aria-hidden="true">
            <svg viewBox="0 0 120 220" className="doll-svg">
              {/* Subtle glowing silhouette */}
              <circle
                cx="60"
                cy="28"
                r="17"
                className={hasItem('head') ? 'doll-part equipped' : 'doll-part'}
              />
              {/* Neck */}
              <rect
                x="53"
                y="45"
                width="14"
                height="10"
                rx="4"
                className={hasItem('neck') ? 'doll-part equipped' : 'doll-part'}
              />
              {/* Cloak / Back halo */}
              <path
                d="M32 58 L88 58 L98 158 L22 158 Z"
                className={hasItem('back') ? 'doll-cloak equipped' : 'doll-cloak'}
              />
              {/* Torso / Armor */}
              <path
                d="M36 56 L84 56 L78 122 L42 122 Z"
                className={hasItem('armor') ? 'doll-part equipped' : 'doll-part'}
              />
              {/* Belt */}
              <rect
                x="41"
                y="118"
                width="38"
                height="9"
                rx="3"
                className={hasItem('belt') ? 'doll-part equipped' : 'doll-part'}
              />
              {/* Left Arm (Main hand visual) */}
              <path
                d="M36 58 L22 112 L31 116 L41 72 Z"
                className={hasItem('main_hand') ? 'doll-part equipped' : 'doll-part'}
              />
              {/* Right Arm (Off hand visual) */}
              <path
                d="M84 58 L98 112 L89 116 L79 72 Z"
                className={hasItem('off_hand') ? 'doll-part equipped' : 'doll-part'}
              />
              {/* Hands / Rings */}
              <circle
                cx="25"
                cy="120"
                r="6"
                className={hasItem('hands') || hasItem('ring') ? 'doll-part equipped' : 'doll-part'}
              />
              <circle
                cx="95"
                cy="120"
                r="6"
                className={hasItem('hands') || hasItem('ring') ? 'doll-part equipped' : 'doll-part'}
              />
              {/* Legs */}
              <path
                d="M43 127 L57 127 L55 186 L44 186 Z"
                className="doll-part"
              />
              <path
                d="M63 127 L77 127 L76 186 L65 186 Z"
                className="doll-part"
              />
              {/* Boots */}
              <rect
                x="40"
                y="186"
                width="17"
                height="13"
                rx="4"
                className={hasItem('feet') ? 'doll-part equipped' : 'doll-part'}
              />
              <rect
                x="63"
                y="186"
                width="17"
                height="13"
                rx="4"
                className={hasItem('feet') ? 'doll-part equipped' : 'doll-part'}
              />
            </svg>
          </div>

          <div className="doll-col">{RIGHT_SLOTS.map(renderSlotButton)}</div>
        </div>

        {/* Selected Slot Inspector */}
        <div className="doll-inspector">
          <div className="doll-inspector-head">
            <strong>{selectedMeta.label}</strong>
            <span className={`pill ${selectedItems.length > 0 ? 'ok' : ''}`}>
              {selectedItems.length > 0 ? 'Equipada' : 'Vacía'}
            </span>
          </div>
          {selectedItems.length === 0 ? (
            <p className="muted-text" style={{ fontSize: '0.78rem' }}>
              Sin objeto equipado en esta ranura. El DM la actualiza según la historia.
            </p>
          ) : (
            <ul className="inventory-list" style={{ marginTop: '0.3rem' }}>
              {selectedItems.map((item) => (
                <li key={item.id} className="inventory-item equipped">
                  <div className="inventory-item-title">
                    <strong>{item.item_name}</strong>
                    <code>x{item.quantity}</code>
                  </div>
                  {(item.description || item.weight > 0) && (
                    <p className="inventory-item-desc">
                      {item.description}
                      {item.description && item.weight > 0 ? ' · ' : ''}
                      {item.weight > 0 ? `${item.weight} lb` : ''}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* D&D 5e Carrying Capacity Bar */}
      <div className="encumbrance-box">
        <div className="inventory-header">
          <span className="muted-text" style={{ fontSize: '0.74rem' }}>
            Carga (FUE × 15): <strong>{encumbrance.totalWeight.toFixed(1)}</strong> /{' '}
            {encumbrance.carryCapacity} lb
          </span>
          <span
            className={`pill ${
              encumbrance.status === 'normal'
                ? 'ok'
                : encumbrance.status === 'overloaded'
                  ? 'danger'
                  : 'warn'
            }`}
          >
            {encumbrance.label}
          </span>
        </div>
        <div
          className="hp-bar"
          role="progressbar"
          aria-valuenow={encumbrance.totalWeight}
          aria-valuemin={0}
          aria-valuemax={encumbrance.carryCapacity}
        >
          <div
            className={`hp-bar-fill ${
              encumbrance.status === 'normal'
                ? 'high'
                : encumbrance.status === 'overloaded'
                  ? 'low'
                  : 'mid'
            }`}
            style={{ width: `${encumbrance.percent}%` }}
          />
        </div>
      </div>

      {/* Backpack (Unequipped items) */}
      <div className="inventory-header">
        <strong className="inventory-title">
          <IconD20 size={14} /> Mochila ({loadout.backpack.length})
        </strong>
        <button
          type="button"
          className="btn btn-ghost inventory-mini-btn"
          onClick={() => setShowJson((v) => !v)}
        >
          {showJson ? 'Ocultar JSON' : 'JSON'}
        </button>
      </div>

      {loadout.backpack.length === 0 ? (
        <p className="inventory-empty">
          La mochila está vacía. Usa <code>/dm ...</code> para explorar, saquear o revisar tu
          equipo.
        </p>
      ) : (
        <ul className="inventory-list" aria-label={`Mochila de ${character.name}`}>
          {loadout.backpack.map((item) => (
            <li key={item.id} className="inventory-item">
              <div className="inventory-item-main">
                <div className="inventory-item-title">
                  <strong>{item.item_name}</strong>
                  <code>x{item.quantity}</code>
                </div>
                {(item.description || item.weight > 0) && (
                  <p className="inventory-item-desc">
                    {item.description}
                    {item.description && item.weight > 0 ? ' · ' : ''}
                    {item.weight > 0 ? `${item.weight} lb c/u` : ''}
                  </p>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      <p className="muted-text" style={{ fontSize: '0.72rem', textAlign: 'center' }}>
        Solo el Dungeon Master modifica tus stats, equipo y mochila.
      </p>

      {showJson && <pre className="inventory-json">{JSON.stringify(sheetJson, null, 2)}</pre>}
    </div>
  );
}
