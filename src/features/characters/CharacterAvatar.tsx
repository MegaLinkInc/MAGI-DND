import type { AbsenceBehavior, Character } from '@/types/database';

function getClassAccent(className: string): string {
  const normalized = className.toLowerCase();
  if (normalized.includes('guerr') || normalized.includes('barb') || normalized.includes('fight')) {
    return '#b86a3a';
  }
  if (normalized.includes('mago') || normalized.includes('hech') || normalized.includes('wiz') || normalized.includes('sorc')) {
    return '#5f87b8';
  }
  if (normalized.includes('píc') || normalized.includes('pic') || normalized.includes('rogue') || normalized.includes('ases')) {
    return '#6b8e78';
  }
  if (normalized.includes('clér') || normalized.includes('cler') || normalized.includes('palad')) {
    return '#d4a85c';
  }
  if (normalized.includes('bardo') || normalized.includes('bard') || normalized.includes('bruj') || normalized.includes('warlock')) {
    return '#9a68a8';
  }
  if (normalized.includes('dru') || normalized.includes('expl') || normalized.includes('ranger')) {
    return '#4d8a64';
  }
  return '#d4a85c';
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '??';
  if (parts.length === 1) return parts[0]!.slice(0, 2).toUpperCase();
  return `${parts[0]![0] ?? ''}${parts[1]![0] ?? ''}`.toUpperCase();
}

export interface CharacterAvatarProps {
  character: Character;
  isOnline: boolean;
  absenceBehavior?: AbsenceBehavior;
  compact?: boolean;
}

export function CharacterAvatar({
  character,
  isOnline,
  absenceBehavior,
  compact = false,
}: CharacterAvatarProps) {
  const accent = getClassAccent(character.class_name);
  const hpPercent = Math.max(0, Math.min(100, Math.round((character.hp_current / Math.max(1, character.hp_max)) * 100)));
  const isDown = !character.is_alive || character.hp_current <= 0;

  const presenceLabel = isDown
    ? !character.is_alive
      ? 'Caído'
      : 'Inconsciente'
    : isOnline
      ? 'En línea'
      : absenceBehavior === 'defensive'
        ? 'Ausente · Defensivo'
        : 'Ausente';

  const statusTone = isDown ? 'down' : isOnline ? 'online' : 'absent';

  return (
    <div className={`avatar-card ${compact ? 'compact' : ''}`}>
      <div className="avatar-ring-wrap">
        <div
          className="avatar-badge"
          style={{ borderColor: accent, boxShadow: `0 0 0 1px ${accent}40` }}
          aria-hidden="true"
        >
          {getInitials(character.name)}
        </div>
        <span className={`status-dot ${statusTone}`} title={presenceLabel} />
      </div>

      <div className="avatar-info">
        <div className="avatar-head">
          <strong>{character.name}</strong>
          <span className="avatar-meta">
            {character.class_name} Nv.{character.level}
          </span>
        </div>

        <div className="hp-bar-row">
          <div className="hp-bar" role="progressbar" aria-valuenow={character.hp_current} aria-valuemin={0} aria-valuemax={character.hp_max}>
            <div
              className={`hp-bar-fill ${hpPercent <= 25 ? 'low' : hpPercent <= 55 ? 'mid' : 'high'}`}
              style={{ width: `${hpPercent}%` }}
            />
          </div>
          <span className="hp-label">
            {character.hp_current}/{character.hp_max} HP
          </span>
        </div>

        <div className="avatar-tags">
          <span className={`status-pill ${statusTone}`}>{presenceLabel}</span>
          <span className="avatar-stat-chip">CA {character.armor_class}</span>
          {character.conditions.slice(0, 2).map((cond) => (
            <span key={cond} className="avatar-cond-chip">
              {cond}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}
