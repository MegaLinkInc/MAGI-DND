import { describe, expect, it } from 'vitest';
import {
  buildBoundedContext,
  createInitialCampaignState,
  createSnapshotFromState,
  reconstructStateFromSnapshot,
  shouldCreateSnapshot,
  type CampaignEventRecord,
} from '../supabase/functions/_shared/memory-engine';

function makeEvent(
  sequence_number: number,
  event_type: string,
  payload: Record<string, unknown>,
  summary = event_type,
): CampaignEventRecord {
  return {
    id: `evt-${sequence_number}`,
    campaign_id: 'camp-1',
    sequence_number,
    event_type,
    payload,
    summary,
    is_public: true,
    created_at: '2026-12-22T00:00:00Z',
  };
}

describe('Campaign Memory Engine', () => {
  it('reconstructs state after restart from snapshot plus newer events only', () => {
    const base = createInitialCampaignState('camp-1');
    const initialEvents = [
      makeEvent(1, 'location_changed', { location: 'Cripta de Ceniza' }, 'Entran a la cripta'),
      makeEvent(2, 'enemy_added', { id: 'gob-1', name: 'Goblin Guardia', hp_current: 7, hp_max: 7, armor_class: 15 }),
      makeEvent(3, 'condition_added', { condition: 'oscuridad' }),
    ];

    const midState = reconstructStateFromSnapshot('camp-1', null, initialEvents);
    expect(midState.current_location).toBe('Cripta de Ceniza');
    expect(midState.active_enemies).toHaveLength(1);
    expect(midState.active_conditions).toEqual(['oscuridad']);

    const snapshot = createSnapshotFromState(midState);

    // Simulate app restart with duplicate event #3 and new events #4-#5
    const afterRestartEvents = [
      makeEvent(3, 'condition_added', { condition: 'oscuridad' }),
      makeEvent(4, 'enemy_defeated', { id: 'gob-1' }, 'Goblin derrotado'),
      makeEvent(5, 'location_changed', { location: 'Cámara del Altar' }, 'Avanzan al altar'),
    ];

    const recovered = reconstructStateFromSnapshot('camp-1', snapshot, afterRestartEvents);
    expect(recovered.current_location).toBe('Cámara del Altar');
    expect(recovered.active_enemies).toHaveLength(0);
    expect(recovered.active_conditions).toEqual(['oscuridad']);
    expect(recovered.last_event_sequence).toBe(5);
    expect(recovered.version).toBe(5);
    expect(base.version).toBe(0);
  });

  it('triggers snapshots according to interval', () => {
    expect(shouldCreateSnapshot(9, 0, 10)).toBe(false);
    expect(shouldCreateSnapshot(10, 0, 10)).toBe(true);
    expect(shouldCreateSnapshot(20, 10, 10)).toBe(true);
  });

  it('never leaks DM private secrets or unknown entities when includeSecrets is false', () => {
    const state = createInitialCampaignState('camp-1', 'Taberna del Cuervo');
    const playerContext = buildBoundedContext({
      state,
      recentMessages: [],
      recentEvents: [],
      latestSummary: 'Resumen inicial',
      entities: [
        { id: '1', entity_type: 'npc', name: 'Bram el Tabernero', description: 'Atiende la barra', is_known_to_players: true },
        { id: '2', entity_type: 'npc', name: 'Traidor Oculto', description: 'Trabaja para el culto', is_known_to_players: false },
      ],
      secrets: [
        { id: 's1', title: 'Veneno', content: 'La cerveza tiene veneno', revealed_at: null },
      ],
      playerActionText: 'Hablo con Bram en la taberna',
      includeSecrets: false,
    });

    expect(playerContext.dmPrivateSecrets).toHaveLength(0);
    expect(playerContext.relevantEntities.map((e) => e.name)).toEqual(['Bram el Tabernero']);

    const dmContext = buildBoundedContext({
      state,
      recentMessages: [],
      recentEvents: [],
      latestSummary: 'Resumen inicial',
      entities: [
        { id: '1', entity_type: 'npc', name: 'Bram el Tabernero', description: 'Atiende la barra', is_known_to_players: true },
        { id: '2', entity_type: 'npc', name: 'Traidor Oculto', description: 'Trabaja para el culto', is_known_to_players: false },
      ],
      secrets: [
        { id: 's1', title: 'Veneno', content: 'La cerveza tiene veneno', revealed_at: null },
      ],
      playerActionText: 'Hablo con Bram en la taberna',
      includeSecrets: true,
    });

    expect(dmContext.dmPrivateSecrets).toHaveLength(1);
    expect(dmContext.relevantEntities).toHaveLength(2);
  });

  it('caps recent messages and events to keep prompt context bounded', () => {
    const state = createInitialCampaignState('camp-1');
    const events = Array.from({ length: 20 }, (_, i) =>
      makeEvent(i + 1, 'narrative_beat', {}, `Evento ${i + 1}`),
    );
    const messages = Array.from({ length: 25 }, (_, i) => ({
      role: 'player' as const,
      author: 'Lyra',
      content: `Mensaje ${i + 1}`,
      created_at: '2026-12-22T00:00:00Z',
    }));

    const ctx = buildBoundedContext({
      state,
      recentMessages: messages,
      recentEvents: events,
      latestSummary: 'A'.repeat(2000),
      entities: [],
      secrets: [],
      playerActionText: 'Exploro la sala',
      includeSecrets: false,
      limits: { maxMessages: 5, maxEvents: 4, maxSummaryChars: 200 },
    });

    expect(ctx.recentMessages).toHaveLength(5);
    expect(ctx.recentEvents).toHaveLength(4);
    expect(ctx.sessionSummary?.length).toBe(200);
  });

  it('preserves active partyMembers and distinct character authors in DM context', () => {
    const state = createInitialCampaignState('camp-1');
    const ctx = buildBoundedContext({
      state,
      partyMembers: [
        { userName: 'Martin', characterName: 'Zemikiel', race: 'Aasimar', className: 'Paladin', level: 1, hp: '12/12', ac: 16, status: 'activo' },
        { userName: 'Ulises', characterName: 'Ulises', race: 'Humano', className: 'Guerrero', level: 1, hp: '12/12', ac: 13, status: 'activo' },
      ],
      recentMessages: [
        { role: 'player', author: 'Zemikiel (Paladin, jugador: Martin)', content: 'Caí del cielo sin recuerdos.', created_at: '2026-12-23T10:09:52Z' },
        { role: 'player', author: 'Ulises (Guerrero, jugador: Ulises)', content: 'Saludo a Zemikiel', created_at: '2026-12-23T10:14:44Z' },
      ],
      recentEvents: [],
      latestSummary: null,
      entities: [],
      secrets: [],
      playerActionText: 'Saludo a Zemikiel',
      includeSecrets: true,
    });

    expect(ctx.partyMembers).toHaveLength(2);
    expect(ctx.partyMembers.map((p) => p.characterName)).toEqual(['Zemikiel', 'Ulises']);
    expect(ctx.recentMessages[0]?.author).toContain('Zemikiel');
    expect(ctx.recentMessages[1]?.author).toContain('Ulises');
  });
});
