import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { getRouteHash } from '@/app/router';
import { CharacterAvatar } from '@/features/characters/CharacterAvatar';
import { getCurrentSession } from '@/services/auth';
import { formatError } from '@/services/errors';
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
import {
  deleteCampaign,
  getCampaign,
  listCampaignInvitations,
  updateCampaignStatus,
  type CampaignInvitation,
} from '@/services/repositories/campaigns';
import { requireSupabaseClient } from '@/services/supabase';
import type {
  Campaign,
  CampaignEvent,
  CampaignMember,
  CampaignState,
  CampaignStatus,
  Character,
  ChatMessage,
} from '@/types/database';

type WorkspaceTab = 'chat' | 'characters' | 'history' | 'room';

const STATUS_LABELS: Record<CampaignStatus, string> = {
  lobby: 'En espera (Lobby)',
  active: 'Activa',
  paused: 'Pausada',
  archived: 'Finalizada',
};

function modLabel(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

export function AdventureWorkspace({ campaignId }: { campaignId: string }) {
  const [tab, setTab] = useState<WorkspaceTab>('chat');
  const [userId, setUserId] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [invitations, setInvitations] = useState<CampaignInvitation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [state, setState] = useState<CampaignState | null>(null);
  const [members, setMembers] = useState<CampaignMember[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());

  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [actionText, setActionText] = useState('');
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Character creation fields
  const [charName, setCharName] = useState('');
  const [charRace, setCharRace] = useState('Humano');
  const [charClass, setCharClass] = useState('Guerrero');
  const [charLevel, setCharLevel] = useState(1);

  const isOwner = Boolean(campaign && userId && campaign.owner_id === userId);
  const isArchived = campaign?.status === 'archived';

  const characterById = useMemo(() => {
    const map = new Map<string, Character>();
    for (const c of characters) map.set(c.id, c);
    return map;
  }, [characters]);

  const memberByUserId = useMemo(() => {
    const map = new Map<string, CampaignMember>();
    for (const m of members) map.set(m.user_id, m);
    return map;
  }, [members]);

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

      const [camp, invs, msgs, st, mems, chars, evts] = await Promise.all([
        getCampaign(campaignId),
        listCampaignInvitations(campaignId),
        listCampaignMessages(campaignId),
        getCampaignState(campaignId),
        listCampaignMembers(campaignId),
        listCampaignCharacters(campaignId),
        listCampaignEvents(campaignId),
      ]);

      setCampaign(camp);
      setInvitations(invs);
      setMessages(msgs);
      setState(st);
      setMembers(mems);
      setCharacters(chars);
      setEvents(evts);

      const mine = chars.find((c) => c.owner_id === session.user.id);
      if (mine) setSelectedCharId(mine.id);
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo cargar la campaña.'));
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
        setOnlineUserIds(new Set(Object.keys(presenceState)));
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
    setNotice(null);
    try {
      await submitPlayerAction({
        campaignId,
        characterId: selectedCharId || null,
        actionText: actionText.trim(),
        idempotencyKey: crypto.randomUUID(),
      });
      setActionText('');
    } catch (err: unknown) {
      setError(formatError(err, 'Error al procesar acción con el Dungeon Master.'));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChar = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    setBusy(true);
    setError(null);
    setNotice(null);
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
      setNotice(`Personaje "${created.name}" guardado.`);
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo crear el personaje.'));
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
      setError(formatError(err, 'No se pudo generar el resumen.'));
    } finally {
      setBusy(false);
    }
  };

  const handleStatusChange = async (nextStatus: CampaignStatus) => {
    if (
      nextStatus === 'archived' &&
      !window.confirm('¿Finalizar esta campaña? Podrás seguir consultando su historial, pero quedará marcada como finalizada.')
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateCampaignStatus(campaignId, nextStatus);
      setCampaign(updated);
      setNotice(`Estado actualizado a: ${STATUS_LABELS[nextStatus]}.`);
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo actualizar el estado de la campaña.'));
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteCampaign = async () => {
    const label = campaign?.title ?? 'esta campaña';
    if (
      !window.confirm(
        `¿Eliminar permanentemente "${label}"? Se borrarán mensajes, personajes y eventos. Esta acción no se puede deshacer.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await deleteCampaign(campaignId);
      window.location.hash = getRouteHash('campaigns');
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo eliminar la campaña. Verifica que aplicaste 0004_campaign_delete_policy.sql.'));
      setBusy(false);
    }
  };

  const handleCopyInvite = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(code);
      setTimeout(() => setCopiedCode(null), 2000);
    } catch {
      setNotice(`Código de invitación: ${code}`);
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
            <h2>{campaign?.title ?? state?.current_location ?? 'Taberna "El Último Hogar"'}</h2>
            <p className="muted-text" style={{ fontSize: '0.84rem' }}>
              {state?.current_location ?? 'Taberna "El Último Hogar"'} · {members.length} miembros ·{' '}
              {onlineUserIds.size} en línea · <code>v{state?.version ?? 0}</code>
            </p>
          </div>
          <div className="tab-group" role="tablist">
            {(['chat', 'characters', 'history', 'room'] as WorkspaceTab[]).map((t) => (
              <button
                key={t}
                type="button"
                role="tab"
                aria-selected={tab === t}
                className={`tab-btn ${tab === t ? 'active' : ''}`}
                onClick={() => setTab(t)}
              >
                {t === 'chat'
                  ? 'Chat DM'
                  : t === 'characters'
                    ? 'Personajes'
                    : t === 'history'
                      ? 'Historial'
                      : 'Sala'}
              </button>
            ))}
          </div>
        </div>
        <div className="actions-row" style={{ justifyContent: 'space-between', marginTop: 0 }}>
          <a href={getRouteHash('campaigns')} style={{ fontSize: '0.84rem' }}>
            ← Volver a campañas
          </a>
          {campaign && (
            <span className={`pill ${campaign.status === 'active' ? 'ok' : campaign.status === 'archived' ? 'warn' : ''}`}>
              {STATUS_LABELS[campaign.status]}
            </span>
          )}
        </div>
      </section>

      {error && (
        <p className="feedback error" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p className="feedback ok" role="status">
          {notice}
        </p>
      )}

      {tab === 'chat' && (
        <>
          {characters.length > 0 && (
            <section className="party-strip" aria-label="Estado del grupo">
              {characters.map((c) => (
                <CharacterAvatar
                  key={c.id}
                  character={c}
                  isOnline={onlineUserIds.has(c.owner_id)}
                  absenceBehavior={memberByUserId.get(c.owner_id)?.absence_behavior}
                  compact
                />
              ))}
            </section>
          )}

          <section className="card form-stack">
            <div className="chat-log" aria-live="polite">
              {messages.length === 0 ? (
                <p className="muted-text">
                  La taberna está en silencio. Escribe tu primera acción para que el Dungeon Master
                  comience la historia.
                </p>
              ) : (
                messages.map((msg) => {
                  const char = msg.character_id ? characterById.get(msg.character_id) : undefined;
                  const authorLabel =
                    msg.role === 'dm'
                      ? 'Dungeon Master'
                      : msg.role === 'dice'
                        ? 'Tirada de dados'
                        : msg.role === 'system'
                          ? 'Sistema'
                          : char
                            ? `${char.name} (${char.class_name})`
                            : 'Jugador';
                  return (
                    <article key={msg.id} className={`chat-msg role-${msg.role}`}>
                      <header className="chat-msg-meta">
                        <strong>{authorLabel}</strong>
                        <span>{new Date(msg.created_at).toLocaleTimeString()}</span>
                      </header>
                      <p>{msg.content}</p>
                    </article>
                  );
                })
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
                  placeholder={
                    isArchived
                      ? 'Esta campaña ya fue finalizada.'
                      : 'Ej. Me acerco a la barra y pregunto por los rumores de la cripta...'
                  }
                  maxLength={1500}
                  disabled={isArchived}
                  required
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={busy || isArchived}>
                {isArchived
                  ? 'Campaña finalizada'
                  : busy
                    ? 'El DM está narrando...'
                    : 'Enviar acción'}
              </button>
            </form>
          </section>
        </>
      )}

      {tab === 'characters' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <section className="card form-stack">
            <h3>Personajes D&amp;D 5e</h3>
            {characters.length === 0 ? (
              <p className="muted-text">Aún no hay personajes creados en esta campaña.</p>
            ) : (
              characters.map((c) => (
                <article
                  key={c.id}
                  className="status-item"
                  style={{ flexDirection: 'column', alignItems: 'stretch', gap: '0.6rem' }}
                >
                  <CharacterAvatar
                    character={c}
                    isOnline={onlineUserIds.has(c.owner_id)}
                    absenceBehavior={memberByUserId.get(c.owner_id)?.absence_behavior}
                  />
                  <div className="muted-text" style={{ fontSize: '0.82rem' }}>
                    {c.race} · Comp. +{c.proficiency_bonus} · Vel. {c.speed} pies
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
                <button type="submit" className="btn btn-primary" disabled={busy || isArchived}>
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
                    onClick={async () => {
                      await updateAbsenceBehavior(campaignId, userId, 'defensive');
                      setNotice('Modo ausencia actualizado: Defensivo.');
                      await refreshAll();
                    }}
                  >
                    Defensivo
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={async () => {
                      await updateAbsenceBehavior(campaignId, userId, 'skip');
                      setNotice('Modo ausencia actualizado: Omitir turno.');
                      await refreshAll();
                    }}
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
            <button
              type="button"
              className="btn btn-secondary"
              disabled={busy}
              onClick={() => void handleGenerateSummary()}
            >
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

      {tab === 'room' && (
        <div className="grid-2" style={{ alignItems: 'start' }}>
          <section className="card form-stack">
            <h3>Información de la sala</h3>
            <ul className="status-list">
              <li className="status-item">
                <span>Título</span>
                <strong>{campaign?.title ?? '—'}</strong>
              </li>
              <li className="status-item">
                <span>Estado</span>
                <span className="pill">{campaign ? STATUS_LABELS[campaign.status] : '—'}</span>
              </li>
              <li className="status-item">
                <span>Ubicación actual</span>
                <span>{state?.current_location ?? '—'}</span>
              </li>
              <li className="status-item">
                <span>Miembros / Capacidad</span>
                <span>
                  {members.length} / {campaign?.max_players ?? 6}
                </span>
              </li>
              <li className="status-item">
                <span>En línea ahora</span>
                <span>{onlineUserIds.size}</span>
              </li>
              <li className="status-item">
                <span>Versión de estado</span>
                <code>v{state?.version ?? 0}</code>
              </li>
              <li className="status-item">
                <span>Último evento</span>
                <code>#{state?.last_event_sequence ?? 0}</code>
              </li>
            </ul>
            {campaign?.description && (
              <p className="muted-text" style={{ fontSize: '0.9rem' }}>
                {campaign.description}
              </p>
            )}
          </section>

          <div className="form-stack">
            <section className="card form-stack">
              <h3>Invitar jugadores</h3>
              {invitations.length === 0 ? (
                <p className="muted-text">
                  {isOwner
                    ? 'No hay códigos activos para esta campaña.'
                    : 'Solo el creador de la campaña puede ver el código de invitación.'}
                </p>
              ) : (
                invitations.map((inv) => (
                  <div key={inv.id} className="invite-code-box">
                    <div>
                      <code>{inv.code}</code>
                      <div className="muted-text" style={{ fontSize: '0.78rem' }}>
                        Usos: {inv.uses_count}
                        {inv.max_uses ? ` / ${inv.max_uses}` : ''}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="btn btn-secondary"
                      onClick={() => void handleCopyInvite(inv.code)}
                    >
                      {copiedCode === inv.code ? 'Copiado' : 'Copiar'}
                    </button>
                  </div>
                ))
              )}
            </section>

            {isOwner && campaign && (
              <section className="card form-stack">
                <h3>Administrar campaña</h3>
                <div className="actions-row" style={{ justifyContent: 'flex-start', marginTop: 0 }}>
                  {campaign.status === 'lobby' && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void handleStatusChange('active')}
                    >
                      Iniciar campaña
                    </button>
                  )}
                  {campaign.status === 'active' && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => void handleStatusChange('paused')}
                    >
                      Pausar
                    </button>
                  )}
                  {campaign.status === 'paused' && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={busy}
                      onClick={() => void handleStatusChange('active')}
                    >
                      Reanudar
                    </button>
                  )}
                  {campaign.status !== 'archived' && (
                    <button
                      type="button"
                      className="btn btn-secondary"
                      disabled={busy}
                      onClick={() => void handleStatusChange('archived')}
                    >
                      Finalizar campaña
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busy}
                    onClick={() => void handleDeleteCampaign()}
                  >
                    Eliminar campaña
                  </button>
                </div>
              </section>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
