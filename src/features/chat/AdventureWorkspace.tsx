import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { getRouteHash } from '@/app/router';
import { getCurrentSession } from '@/services/auth';
import {
  createCharacter,
  getCampaignState,
  listCampaignCharacters,
  listCampaignEvents,
  listCampaignMembers,
  listCampaignMessages,
  requestCampaignSummary,
  submitPlayerAction,
  updateAbsenceBehavior,
} from '@/services/repositories/adventure';
import { requireSupabaseClient } from '@/services/supabase';
import type {
  CampaignEvent,
  CampaignMember,
  CampaignState,
  Character,
  ChatMessage,
} from '@/types/database';

type WorkspaceTab = 'chat' | 'characters' | 'history';

function modLabel(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

export function AdventureWorkspace({ campaignId }: { campaignId: string }) {
  const [tab, setTab] = useState<WorkspaceTab>('chat');
  const [userId, setUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [state, setState] = useState<CampaignState | null>(null);
  const [members, setMembers] = useState<CampaignMember[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [onlineCount, setOnlineCount] = useState(0);

  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [actionText, setActionText] = useState('');
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Character creation fields
  const [charName, setCharName] = useState('');
  const [charRace, setCharRace] = useState('Humano');
  const [charClass, setCharClass] = useState('Guerrero');
  const [charLevel, setCharLevel] = useState(1);

  const refreshAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const session = await getCurrentSession();
      if (!session) {
        setError('Inicia sesión para entrar a esta campaña.');
        return;
      }
      setUserId(session.user.id);

      const [msgs, st, mems, chars, evts] = await Promise.all([
        listCampaignMessages(campaignId),
        getCampaignState(campaignId),
        listCampaignMembers(campaignId),
        listCampaignCharacters(campaignId),
        listCampaignEvents(campaignId),
      ]);

      setMessages(msgs);
      setState(st);
      setMembers(mems);
      setCharacters(chars);
      setEvents(evts);

      const mine = chars.find((c) => c.owner_id === session.user.id);
      if (mine) setSelectedCharId(mine.id);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la campaña.');
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  // Realtime subscription for messages, state, and presence
  useEffect(() => {
    if (!userId) return;
    const client = requireSupabaseClient();
    const channel = client
      .channel(`campaign:${campaignId}`, { config: { presence: { key: userId } } })
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages', filter: `campaign_id=eq.${campaignId}` },
        (payload) => {
          const next = payload.new as ChatMessage;
          setMessages((prev) => (prev.some((m) => m.id === next.id) ? prev : [...prev, next]));
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'campaign_state', filter: `campaign_id=eq.${campaignId}` },
        (payload) => {
          setState(payload.new as CampaignState);
        },
      )
      .on('presence', { event: 'sync' }, () => {
        const presenceState = channel.presenceState();
        setOnlineCount(Object.keys(presenceState).length);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({ user_id: userId, online_at: new Date().toISOString() });
        }
      });

    return () => {
      void client.removeChannel(channel);
    };
  }, [campaignId, userId]);

  const handleSendAction = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!actionText.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await submitPlayerAction({
        campaignId,
        characterId: selectedCharId || null,
        actionText: actionText.trim(),
        idempotencyKey: crypto.randomUUID(),
      });
      setActionText('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error al procesar acción con el Dungeon Master.');
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      const created = await createCharacter({
        campaignId,
        ownerId: userId,
        name: charName,
        race: charRace,
        className: charClass,
        level: charLevel,
        hpMax: 12,
        armorClass: 13,
        stats: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
      });
      setCharacters((prev) => [...prev, created]);
      setSelectedCharId(created.id);
      setCharName('');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo crear el personaje.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateSummary = async () => {
    setBusy(true);
    setError(null);
    try {
      const result = await requestCampaignSummary(campaignId);
      setSummaryText(result.summary);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'No se pudo generar el resumen.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return (
      <section className="card">
        <p className="muted-text">Abriendo la mesa de la taberna...</p>
      </section>
    );
  }

  return (
    <div className="form-stack">
      <section className="card">
        <div className="section-header" style={{ marginBottom: '0.75rem' }}>
          <div>
            <h2>{state?.current_location ?? 'Taberna "El Último Hogar"'}</h2>
            <p className="muted-text" style={{ fontSize: '0.84rem' }}>
              {members.length} miembros · {onlineCount} en línea · Versión de estado{' '}
              <code>v{state?.version ?? 0}</code>
            </p>
          </div>
          <div className="tab-group" role="tablist">
            {(['chat', 'characters', 'history'] as WorkspaceTab[]).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                className={`tab-btn ${tab === t ? 'active' : ''}`}
                onClick={() => setTab(t)}
              >
                {t === 'chat' ? 'Chat DM' : t === 'characters' ? 'Personajes' : 'Historial'}
              </button>
            ))}
          </div>
        </div>
        <a href={getRouteHash('campaigns')} style={{ fontSize: '0.84rem' }}>
          ← Volver a campañas
        </a>
      </section>

      {error && (
        <p className="feedback error" role="alert">
          {error}
        </p>
      )}

      {tab === 'chat' && (
        <section className="card form-stack">
          <div className="chat-log" aria-live="polite">
            {messages.length === 0 ? (
              <p className="muted-text">
                La taberna está en silencio. Escribe tu primera acción para que el Dungeon Master
                comience la historia.
              </p>
            ) : (
              messages.map((msg) => (
                <article key={msg.id} className={`chat-msg role-${msg.role}`}>
                  <header className="chat-msg-meta">
                    <strong>
                      {msg.role === 'dm'
                        ? 'Dungeon Master'
                        : msg.role === 'dice'
                          ? 'Tirada de dados'
                          : msg.role === 'system'
                            ? 'Sistema'
                            : 'Jugador'}
                    </strong>
                    <span>{new Date(msg.created_at).toLocaleTimeString()}</span>
                  </header>
                  <p>{msg.content}</p>
                </article>
              ))
            )}
          </div>

          <form className="form-stack" onSubmit={handleSendAction}>
            {characters.length > 0 && (
              <label className="field">
                <span>Actuar como</span>
                <select value={selectedCharId} onChange={(e) => setSelectedCharId(e.target.value)}>
                  <option value="">(Sin personaje asignado)</option>
                  {characters.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.class_name} Nv.{c.level}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label className="field">
              <span>Tu acción</span>
              <textarea
                rows={2}
                value={actionText}
                onChange={(e) => setActionText(e.target.value)}
                placeholder="Ej. Me acerco a la barra y pregunto por los rumores de la cripta..."
                maxLength={1500}
                required
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {busy ? 'El DM está narrando...' : 'Enviar acción'}
            </button>
          </form>
        </section>
      )}

      {tab === 'characters' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <section className="card form-stack">
            <h3>Personajes D&amp;D 5e</h3>
            {characters.length === 0 ? (
              <p className="muted-text">Aún no hay personajes creados en esta campaña.</p>
            ) : (
              characters.map((c) => (
                <article key={c.id} className="status-item" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
                  <div className="section-header" style={{ marginBottom: '0.25rem' }}>
                    <strong>{c.name}</strong>
                    <span className="pill">
                      {c.race} · {c.class_name} Nv.{c.level}
                    </span>
                  </div>
                  <div className="muted-text" style={{ fontSize: '0.84rem' }}>
                    HP {c.hp_current}/{c.hp_max} · CA {c.armor_class} · Comp. +{c.proficiency_bonus}
                  </div>
                  <div className="stats-grid">
                    <span>STR {c.stats.str} ({modLabel(c.stats.str)})</span>
                    <span>DEX {c.stats.dex} ({modLabel(c.stats.dex)})</span>
                    <span>CON {c.stats.con} ({modLabel(c.stats.con)})</span>
                    <span>INT {c.stats.int} ({modLabel(c.stats.int)})</span>
                    <span>WIS {c.stats.wis} ({modLabel(c.stats.wis)})</span>
                    <span>CHA {c.stats.cha} ({modLabel(c.stats.cha)})</span>
                  </div>
                </article>
              ))
            )}
          </section>

          <div className="form-stack">
            <section className="card">
              <h3 style={{ marginBottom: '0.75rem' }}>Crear personaje</h3>
              <form className="form-stack" onSubmit={handleCreateChar}>
                <label className="field">
                  <span>Nombre</span>
                  <input value={charName} onChange={(e) => setCharName(e.target.value)} required />
                </label>
                <label className="field">
                  <span>Raza</span>
                  <input value={charRace} onChange={(e) => setCharRace(e.target.value)} required />
                </label>
                <label className="field">
                  <span>Clase</span>
                  <input value={charClass} onChange={(e) => setCharClass(e.target.value)} required />
                </label>
                <label className="field">
                  <span>Nivel</span>
                  <input
                    type="number"
                    min={1}
                    max={20}
                    value={charLevel}
                    onChange={(e) => setCharLevel(Number(e.target.value))}
                    required
                  />
                </label>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  Guardar personaje
                </button>
              </form>
            </section>

            {userId && (
              <section className="card">
                <h3 style={{ marginBottom: '0.5rem' }}>Comportamiento si estoy ausente</h3>
                <div className="actions-row" style={{ justifyContent: 'flex-start' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void updateAbsenceBehavior(campaignId, userId, 'defensive')}
                  >
                    Defensivo
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={() => void updateAbsenceBehavior(campaignId, userId, 'skip')}
                  >
                    Omitir turno
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      )}

      {tab === 'history' && (
        <section className="card form-stack">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <h3>Historial y resumen de campaña</h3>
            <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => void handleGenerateSummary()}>
              Generar resumen
            </button>
          </div>
          {summaryText && (
            <div className="chat-msg role-dm">
              <p>{summaryText}</p>
            </div>
          )}
          <ul className="status-list">
            {events.length === 0 ? (
              <li className="muted-text">Aún no hay eventos registrados.</li>
            ) : (
              events.map((evt) => (
                <li key={evt.id} className="status-item">
                  <span>
                    <code>#{evt.sequence_number}</code> {evt.summary || evt.event_type}
                  </span>
                  <span className="pill">{evt.event_type}</span>
                </li>
              ))
            )}
          </ul>
        </section>
      )}
    </div>
  );
}
