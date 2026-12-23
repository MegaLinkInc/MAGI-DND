import { useState } from 'react';
import { IconShield, IconSword } from '@/components/Icons';
import type { Character, CharacterInventoryItem } from '@/types/database';

function modLabel(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

export interface CharacterInventoryDrawerProps {
  character: Character;
  items: CharacterInventoryItem[];
}

export function CharacterInventoryDrawer({
  character,
  items,
}: CharacterInventoryDrawerProps) {
  const [showJson, setShowJson] = useState(false);

  const totalWeight = items.reduce(
    (sum, item) => sum + Number(item.weight || 0) * Math.max(0, item.quantity),
    0,
  );

  const sheetJson = {
    name: character.name,
    race: character.race,
    class: character.class_name,
    level: character.level,
    xp: character.xp,
    hp: { current: character.hp_current, max: character.hp_max, temp: character.hp_temp },
    armorClass: character.armor_class,
    proficiencyBonus: character.proficiency_bonus,
    stats: character.stats,
    skills: character.skills,
    spells: character.spells,
    conditions: character.conditions,
    inventory: items.map((i) => ({
      name: i.item_name,
      quantity: i.quantity,
      weight: i.weight,
      equipped: i.equipped,
      description: i.description,
    })),
  };

  return (
    <div className="inventory-drawer">
      {/* Quick stats summary */}
      <div className="inventory-meta-row">
        <span className="pill ok">
          <IconShield size={12} /> CA {character.armor_class}
        </span>
        <span className="pill info">XP {character.xp}</span>
        {character.hp_temp > 0 && <span className="pill magic">+{character.hp_temp} HP temp</span>}
        <span className="muted-text" style={{ fontSize: '0.74rem' }}>
          Peso: {totalWeight.toFixed(1)} lb
        </span>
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

      {/* Inventory header (read-only: controlled by Dungeon Master) */}
      <div className="inventory-header">
        <strong className="inventory-title">
          <IconSword size={14} /> Inventario ({items.length})
        </strong>
        <button
          type="button"
          className="btn btn-ghost inventory-mini-btn"
          onClick={() => setShowJson((v) => !v)}
        >
          {showJson ? 'Ocultar JSON' : 'JSON'}
        </button>
      </div>

      {items.length === 0 ? (
        <p className="inventory-empty">
          La mochila está vacía. El Dungeon Master agregará equipo, botín y objetos según avance
          la historia (<code>/dm ...</code>).
        </p>
      ) : (
        <ul className="inventory-list" aria-label={`Inventario de ${character.name}`}>
          {items.map((item) => (
            <li key={item.id} className={`inventory-item ${item.equipped ? 'equipped' : ''}`}>
              <div className="inventory-item-main">
                <div className="inventory-item-title">
                  <strong>{item.item_name}</strong>
                  <div className="actions-row" style={{ gap: '0.3rem' }}>
                    {item.equipped && <span className="pill ok">Equipado</span>}
                    <code>x{item.quantity}</code>
                  </div>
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
        Solo el Dungeon Master modifica tus stats, salud e inventario.
      </p>

      {showJson && (
        <pre className="inventory-json">{JSON.stringify(sheetJson, null, 2)}</pre>
      )}
    </div>
  );
}
