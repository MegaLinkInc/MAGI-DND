import { useState, type FormEvent } from 'react';
import { IconShield, IconSword } from '@/components/Icons';
import { formatError } from '@/services/errors';
import {
  addInventoryItem,
  deleteInventoryItem,
  updateInventoryItem,
} from '@/services/repositories/adventure';
import type { Character, CharacterInventoryItem } from '@/types/database';

function modLabel(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

export interface CharacterInventoryDrawerProps {
  character: Character;
  items: CharacterInventoryItem[];
  canEdit: boolean;
  isArchived: boolean;
  onChanged: () => Promise<void>;
}

export function CharacterInventoryDrawer({
  character,
  items,
  canEdit,
  isArchived,
  onChanged,
}: CharacterInventoryDrawerProps) {
  const [itemName, setItemName] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [weight, setWeight] = useState('');
  const [description, setDescription] = useState('');
  const [showAddForm, setShowAddForm] = useState(false);
  const [showJson, setShowJson] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const totalWeight = items.reduce(
    (sum, item) => sum + Number(item.weight || 0) * Math.max(0, item.quantity),
    0,
  );

  const editable = canEdit && !isArchived;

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

  const handleAdd = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!itemName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await addInventoryItem({
        characterId: character.id,
        itemName,
        quantity,
        weight: weight ? Number(weight) : 0,
        description,
      });
      setItemName('');
      setQuantity(1);
      setWeight('');
      setDescription('');
      setShowAddForm(false);
      await onChanged();
    } catch (err: unknown) {
      setError(
        formatError(
          err,
          'No se pudo agregar el objeto. Verifica haber ejecutado 0007_character_inventory_owner_writes.sql.',
        ),
      );
    } finally {
      setBusy(false);
    }
  };

  const handleQuantity = async (item: CharacterInventoryItem, delta: number) => {
    setBusy(true);
    setError(null);
    try {
      const nextQty = item.quantity + delta;
      if (nextQty <= 0) {
        await deleteInventoryItem(item.id);
      } else {
        await updateInventoryItem(item.id, { quantity: nextQty });
      }
      await onChanged();
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo actualizar la cantidad.'));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleEquipped = async (item: CharacterInventoryItem) => {
    setBusy(true);
    setError(null);
    try {
      await updateInventoryItem(item.id, { equipped: !item.equipped });
      await onChanged();
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo cambiar el estado equipado.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (item: CharacterInventoryItem) => {
    setBusy(true);
    setError(null);
    try {
      await deleteInventoryItem(item.id);
      await onChanged();
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo eliminar el objeto.'));
    } finally {
      setBusy(false);
    }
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

      {/* Inventory header */}
      <div className="inventory-header">
        <strong className="inventory-title">
          <IconSword size={14} /> Inventario ({items.length})
        </strong>
        <div className="actions-row" style={{ gap: '0.3rem' }}>
          {editable && (
            <button
              type="button"
              className="btn btn-secondary inventory-mini-btn"
              onClick={() => setShowAddForm((v) => !v)}
            >
              {showAddForm ? 'Cancelar' : '+ Objeto'}
            </button>
          )}
          <button
            type="button"
            className="btn btn-ghost inventory-mini-btn"
            onClick={() => setShowJson((v) => !v)}
          >
            {showJson ? 'Ocultar JSON' : 'JSON'}
          </button>
        </div>
      </div>

      {error && (
        <p className="feedback error" role="alert" style={{ padding: '0.45rem 0.65rem', fontSize: '0.78rem' }}>
          {error}
        </p>
      )}

      {/* Add item form */}
      {showAddForm && editable && (
        <form className="card-elevated form-stack inventory-add-form" onSubmit={handleAdd}>
          <label className="field">
            <span>Objeto</span>
            <input
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="Ej. Poción de curación"
              maxLength={100}
              required
            />
          </label>
          <div className="inventory-add-row">
            <label className="field">
              <span>Cantidad</span>
              <input
                type="number"
                min={1}
                max={99}
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                required
              />
            </label>
            <label className="field">
              <span>Peso (lb)</span>
              <input
                type="number"
                min={0}
                step="0.1"
                value={weight}
                onChange={(e) => setWeight(e.target.value)}
                placeholder="0"
              />
            </label>
          </div>
          <label className="field">
            <span>Descripción (opcional)</span>
            <input
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Recupera 2d4+2 HP"
              maxLength={200}
            />
          </label>
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? 'Guardando...' : 'Agregar a la mochila'}
          </button>
        </form>
      )}

      {/* Inventory items list */}
      {items.length === 0 ? (
        <p className="inventory-empty">
          La mochila está vacía. Usa <code>/dm encuentro ...</code> o <strong>+ Objeto</strong> para
          añadir equipo.
        </p>
      ) : (
        <ul className="inventory-list" aria-label={`Inventario de ${character.name}`}>
          {items.map((item) => (
            <li key={item.id} className={`inventory-item ${item.equipped ? 'equipped' : ''}`}>
              <div className="inventory-item-main">
                <div className="inventory-item-title">
                  <strong>{item.item_name}</strong>
                  {item.equipped && <span className="pill ok">Equipado</span>}
                </div>
                {(item.description || item.weight > 0) && (
                  <p className="inventory-item-desc">
                    {item.description}
                    {item.description && item.weight > 0 ? ' · ' : ''}
                    {item.weight > 0 ? `${item.weight} lb c/u` : ''}
                  </p>
                )}
              </div>

              <div className="inventory-item-actions">
                {editable ? (
                  <>
                    <div className="qty-stepper">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuantity(item, -1)}
                        aria-label={`Quitar uno de ${item.item_name}`}
                      >
                        −
                      </button>
                      <span>{item.quantity}</span>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleQuantity(item, 1)}
                        aria-label={`Agregar uno de ${item.item_name}`}
                      >
                        +
                      </button>
                    </div>
                    <button
                      type="button"
                      className="btn btn-ghost inventory-mini-btn"
                      disabled={busy}
                      onClick={() => void handleToggleEquipped(item)}
                    >
                      {item.equipped ? 'Quitar' : 'Equipar'}
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger inventory-mini-btn"
                      disabled={busy}
                      onClick={() => void handleDelete(item)}
                      aria-label={`Eliminar ${item.item_name}`}
                    >
                      ×
                    </button>
                  </>
                ) : (
                  <code>x{item.quantity}</code>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Optional JSON preview */}
      {showJson && (
        <pre className="inventory-json">{JSON.stringify(sheetJson, null, 2)}</pre>
      )}
    </div>
  );
}
