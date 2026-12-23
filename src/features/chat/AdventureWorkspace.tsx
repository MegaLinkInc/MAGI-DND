import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { getRouteHash } from '@/app/router';
import {
  IconCompass,
  IconCopy,
  IconD20,
  IconInfo,
  IconScroll,
  IconSend,
  IconShield,
  IconUsers,
} from '@/components/Icons';
import { FormattedMessage } from '@/components/FormattedMessage';
import { parseChatCommand } from '@/features/chat/chatCommands';
import { CharacterAvatar } from '@/features/characters/CharacterAvatar';
import { getCurrentSession } from '@/services/auth';
import { formatError } from '@/services/errors';
import {
  createCharacter,
  getCampaignState,
  listCampaignCharacters,
  listCampaignEvents,
  listCampaignInventory,
  listCampaignMembers,
  listCampaignMessages,
  listMessageReactions,
  requestCampaignSummary,
  sendGroupMessage,
  submitPlayerAction,
  toggleMessageReaction,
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
  CharacterInventoryItem,
  ChatMessage,
  MessageReaction,
} from '@/types/database';

const QUICK_REACTIONS = ['😂', '🔥', '⚔️', '🎲', '💀', '❤️'];

type MobilePane = 'room' | 'chat' | 'party';
type SideTab = 'characters' | 'history';

const STATUS_META: Record<CampaignStatus, { label: string; tone: string }> = {
  lobby: { label: 'Lobby', tone: 'info' },
  active: { label: 'Activa', tone: 'ok' },
  paused: { label: 'Pausada', tone: 'warn' },
  archived: { label: 'Finalizada', tone: '' },
};

function modLabel(score: number): string {
  const m = Math.floor((score - 10) / 2);
  return m >= 0 ? `+${m}` : `${m}`;
}

export function AdventureWorkspace({ campaignId }: { campaignId: string }) {
  const [mobilePane, setMobilePane] = useState<MobilePane>('chat');
  const [sideTab, setSideTab] = useState<SideTab>('characters');
  const [userId, setUserId] = useState<string | null>(null);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [invitations, setInvitations] = useState<CampaignInvitation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reactions, setReactions] = useState<MessageReaction[]>([]);
  const [reactionPickerMsgId, setReactionPickerMsgId] = useState<string | null>(null);
  const [state, setState] = useState<CampaignState | null>(null);
  const [members, setMembers] = useState<CampaignMember[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [inventory, setInventory] = useState<CharacterInventoryItem[]>([]);
  const [jsonSheetCharId, setJsonSheetCharId] = useState<string | null>(null);
  const [events, setEvents] = useState<CampaignEvent[]>([]);
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(new Set());
  const [liveStatus, setLiveStatus] = useState<'connecting' | 'live' | 'sync'>('connecting');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const [selectedCharId, setSelectedCharId] = useState<string>('');
  const [actionText, setActionText] = useState('');
  const [summaryText, setSummaryText] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [showCreateChar, setShowCreateChar] = useState(false);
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

      const [camp, invs, msgs, reacts, st, mems, chars, evts] = await Promise.all([
        getCampaign(campaignId),
        listCampaignInvitations(campaignId),
        listCampaignMessages(campaignId),
        listMessageReactions(campaignId),
        getCampaignState(campaignId),
        listCampaignMembers(campaignId),
        listCampaignCharacters(campaignId),
        listCampaignEvents(campaignId),
      ]);

      setCampaign(camp);
      setInvitations(invs);
      setMessages(msgs);
      setReactions(reacts);
      setState(st);
      setMembers(mems);
      setCharacters(chars);
      setEvents(evts);
      const invItems = await listCampaignInventory(chars.map((c) => c.id));
      setInventory(invItems);

      const mine = chars.find((c) => c.owner_id === session.user.id);
      if (mine) setSelectedCharId(mine.id);
      if (chars.length === 0) setShowCreateChar(true);
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo cargar la campaña.'));
    } finally {
      setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  const syncMessagesAndState = useCallback(async () => {
    try {
      const [msgs, reacts, st, chars] = await Promise.all([
        listCampaignMessages(campaignId),
        listMessageReactions(campaignId),
        getCampaignState(campaignId),
        listCampaignCharacters(campaignId),
      ]);
      setMessages(msgs);
      setReactions(reacts);
      setCharacters(chars);
      if (st) setState(st);
      const invItems = await listCampaignInventory(chars.map((c) => c.id));
      setInventory(invItems);
    } catch {
      // Silent background sync; explicit actions surface errors.
    }
  }, [campaignId]);

  // Realtime subscription for messages, reactions, state, characters, members, and presence
  useEffect(() => {
    if (!userId) return;
    setLiveStatus('connecting');
    const client = requireSupabaseClient();
    const channel = client
      .channel(`campaign:${campaignId}`, { config: { presence: { key: userId } } })
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'messages', filter: `campaign_id=eq.${campaignId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const next = payload.new as ChatMessage;
            setMessages((prev) => (prev.some((m) => m.id === next.id) ? prev : [...prev, next]));
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as ChatMessage;
            setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
          }
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'message_reactions', filter: `campaign_id=eq.${campaignId}` },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const next = payload.new as MessageReaction;
            setReactions((prev) => (prev.some((r) => r.id === next.id) ? prev : [...prev, next]));
          } else if (payload.eventType === 'DELETE') {
            const deletedId = (payload.old as { id?: string }).id;
            if (deletedId) {
              setReactions((prev) => prev.filter((r) => r.id !== deletedId));
            }
          }
        },
      )
      .on(
        'postgres_changes',
        { event: 'UPDATE', schema: 'public', table: 'campaign_state', filter: `campaign_id=eq.${campaignId}` },
        (payload) => {
          setState(payload.new as CampaignState);
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'campaign_members', filter: `campaign_id=eq.${campaignId}` },
        () => {
          void listCampaignMembers(campaignId).then(setMembers).catch(() => {});
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'characters', filter: `campaign_id=eq.${campaignId}` },
        () => {
          void listCampaignCharacters(campaignId).then(setCharacters).catch(() => {});
        },
      )
      .on('presence', { event: 'sync' }, () => {
        const presenceState = channel.presenceState();
        setOnlineUserIds(new Set(Object.keys(presenceState)));
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          setLiveStatus('live');
          await channel.track({ user_id: userId, online_at: new Date().toISOString() });
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          setLiveStatus('sync');
        }
      });

    // Safety-net polling when tab is visible so mobile/suspended sockets never miss messages.
    const pollId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncMessagesAndState();
      }
    }, 6000);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncMessagesAndState();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.clearInterval(pollId);
      document.removeEventListener('visibilitychange', handleVisibility);
      void client.removeChannel(channel);
    };
  }, [campaignId, userId, syncMessagesAndState]);

  // Auto-scroll to latest message
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages.length]);

  const parsedInput = useMemo(() => parseChatCommand(actionText), [actionText]);

  const handleToggleReaction = async (messageId: string, emoji: string) => {
    if (!userId) return;
    setReactionPickerMsgId(null);
    const existing = reactions.find(
      (r) => r.message_id === messageId && r.user_id === userId && r.emoji === emoji,
    );
    try {
      await toggleMessageReaction({
        campaignId,
        messageId,
        userId,
        emoji,
        existingReactionId: existing?.id,
      });
      await syncMessagesAndState();
    } catch (err: unknown) {
      setError(
        formatError(
          err,
          'No se pudo guardar la reacción. Verifica haber ejecutado 0005_message_reactions.sql.',
        ),
      );
    }
  };

  const handleSendAction = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    const parsed = parseChatCommand(actionText);
    if (!parsed.content) {
      if (parsed.isIncompleteCommand) {
        setError('Escribe una acción después de /dm (ej: /dm exploro la barra).');
      }
      return;
    }

    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (parsed.mode === 'dm') {
        await submitPlayerAction({
          campaignId,
          characterId: selectedCharId || null,
          actionText: parsed.content,
          idempotencyKey: crypto.randomUUID(),
        });
      } else {
        const sent = await sendGroupMessage({
          campaignId,
          senderId: userId,
          characterId: selectedCharId || null,
          content: parsed.content,
          idempotencyKey: crypto.randomUUID(),
        });
        setMessages((prev) => (prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]));
      }
      setActionText('');
      void syncMessagesAndState();
    } catch (err: unknown) {
      setError(
        formatError(
          err,
          parsed.mode === 'dm'
            ? 'Error al procesar acción con el Dungeon Master.'
            : 'No se pudo enviar el mensaje.',
        ),
      );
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
      setShowCreateChar(false);
      setNotice(`Personaje "${created.name}" se unió a la mesa.`);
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
      !window.confirm(
        '¿Finalizar esta campaña? Podrás consultar su historial, pero quedará marcada como finalizada.',
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await updateCampaignStatus(campaignId, nextStatus);
      setCampaign(updated);
      setNotice(`Estado actualizado a: ${STATUS_META[nextStatus].label}.`);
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
      setError(
        formatError(
          err,
          'No se pudo eliminar la campaña. Verifica haber ejecutado 0004_campaign_delete_policy.sql.',
        ),
      );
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

  const statusMeta = campaign ? STATUS_META[campaign.status] : STATUS_META.lobby;

  return (
    <div className="form-stack">
      {/* Mobile pane switcher */}
      <div className="room-mobile-nav tab-group" role="tablist" aria-label="Secciones de la sala">
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'room'}
          className={`tab-btn ${mobilePane === 'room' ? 'active' : ''}`}
          onClick={() => setMobilePane('room')}
        >
          <IconInfo size={15} /> Sala
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'chat'}
          className={`tab-btn ${mobilePane === 'chat' ? 'active' : ''}`}
          onClick={() => setMobilePane('chat')}
        >
          <IconScroll size={15} /> Chat
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'party'}
          className={`tab-btn ${mobilePane === 'party' ? 'active' : ''}`}
          onClick={() => setMobilePane('party')}
        >
          <IconUsers size={15} /> Grupo
        </button>
      </div>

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

      <div className="room-layout">
        {/* LEFT SIDEBAR: Campaign info, Invite & Controls */}
        <aside className={`room-sidebar ${mobilePane !== 'room' ? 'hide-mobile' : ''}`}>
          <section className="card form-stack">
            <a href={getRouteHash('campaigns')} className="muted-text" style={{ fontSize: '0.82rem' }}>
              ← Volver a campañas
            </a>
            <div style={{ display: 'grid', gap: '0.4rem' }}>
              <h2 style={{ fontSize: '1.2rem' }}>{campaign?.title ?? 'Campaña'}</h2>
              <div>
                <span className={`pill ${statusMeta.tone}`}>{statusMeta.label}</span>
              </div>
              {campaign?.description && (
                <p className="muted-text" style={{ fontSize: '0.84rem' }}>
                  {campaign.description}
                </p>
              )}
            </div>

            <ul className="status-list">
              <li className="status-item">
                <span>Miembros</span>
                <strong>
                  {members.length} / {campaign?.max_players ?? 6}
                </strong>
              </li>
              <li className="status-item">
                <span>En línea</span>
                <strong style={{ color: 'var(--success)' }}>{onlineUserIds.size}</strong>
              </li>
              <li className="status-item">
                <span>Estado</span>
                <code>v{state?.version ?? 0}</code>
              </li>
              <li className="status-item">
                <span>Eventos</span>
                <code>#{state?.last_event_sequence ?? 0}</code>
              </li>
            </ul>
          </section>

          <section className="card form-stack">
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <IconUsers size={16} /> Invitaciones
            </h3>
            {invitations.length === 0 ? (
              <p className="muted-text" style={{ fontSize: '0.82rem' }}>
                {isOwner
                  ? 'Sin códigos activos.'
                  : 'Solo el creador puede ver el código de invitación.'}
              </p>
            ) : (
              invitations.map((inv) => (
                <div key={inv.id} className="invite-code-box">
                  <div>
                    <code>{inv.code}</code>
                    <div className="muted-text" style={{ fontSize: '0.72rem' }}>
                      Usos: {inv.uses_count}
                      {inv.max_uses ? ` / ${inv.max_uses}` : ''}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    style={{ minHeight: 34, padding: '0.3rem 0.6rem', fontSize: '0.8rem' }}
                    onClick={() => void handleCopyInvite(inv.code)}
                  >
                    <IconCopy size={14} />
                    {copiedCode === inv.code ? 'Copiado' : 'Copiar'}
                  </button>
                </div>
              ))
            )}
          </section>

          {isOwner && campaign && (
            <section className="card form-stack">
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <IconShield size={16} /> Administración
              </h3>
              <div className="form-stack">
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
                    Pausar campaña
                  </button>
                )}
                {campaign.status === 'paused' && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy}
                    onClick={() => void handleStatusChange('active')}
                  >
                    Reanudar campaña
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
        </aside>

        {/* CENTER: Dominant Narrative Chat */}
        <section className={`room-center ${mobilePane !== 'chat' ? 'hide-mobile' : ''}`}>
          <div className="card chat-card">
            <header className="chat-card-header">
              <div className="room-location-title">
                <IconCompass size={16} style={{ flexShrink: 0 }} />
                <span className="truncate-text">
                  {state?.current_location ?? 'Taberna "El Último Hogar"'}
                </span>
              </div>
              <div className="actions-row chat-header-badges" style={{ gap: '0.4rem' }}>
                <span className={`pill live-pill ${liveStatus === 'live' ? 'ok' : 'warn'}`}>
                  <span className={`live-dot ${liveStatus === 'live' ? 'ok' : 'warn'}`} />
                  {liveStatus === 'live' ? 'En vivo' : liveStatus === 'connecting' ? '...' : 'Sync'}
                </span>
                <span className="pill hide-mobile-inline">
                  <IconD20 size={13} /> D&amp;D 5e
                </span>
              </div>
            </header>

            <div className="chat-log" aria-live="polite">
              {messages.length === 0 ? (
                <p className="narration-text muted-text">
                  El fuego crepita en la chimenea de roble oscuro. Escribe al grupo o usa{' '}
                  <code>/dm tu acción</code> para invocar al Dungeon Master.
                </p>
              ) : (
                messages.map((msg) => {
                  const char = msg.character_id ? characterById.get(msg.character_id) : undefined;
                  const isSelf = msg.role === 'player' && Boolean(userId && msg.sender_id === userId);
                  const isOtherPlayer = msg.role === 'player' && !isSelf;

                  const authorLabel =
                    msg.role === 'dm'
                      ? 'Dungeon Master'
                      : msg.role === 'dice'
                        ? 'Tirada de dados'
                        : msg.role === 'system'
                          ? 'Sistema'
                          : char
                            ? `${char.name} · ${char.class_name}`
                            : isSelf
                              ? 'Tú'
                              : 'Aventurero';

                  // Aggregate reactions per emoji for this message
                  const msgReactions = reactions.filter((r) => r.message_id === msg.id);
                  const grouped = new Map<string, { count: number; mine: boolean }>();
                  for (const r of msgReactions) {
                    const current = grouped.get(r.emoji) ?? { count: 0, mine: false };
                    current.count += 1;
                    if (userId && r.user_id === userId) current.mine = true;
                    grouped.set(r.emoji, current);
                  }

                  const pickerOpen = reactionPickerMsgId === msg.id;

                  return (
                    <article
                      key={msg.id}
                      className={`chat-msg role-${msg.role} ${isSelf ? 'is-self' : ''} ${isOtherPlayer ? 'is-other' : ''}`}
                    >
                      <header className="chat-msg-meta">
                        <strong>{authorLabel}</strong>
                        <span>{new Date(msg.created_at).toLocaleTimeString()}</span>
                      </header>
                      <FormattedMessage content={msg.content} />

                      <div className="reaction-bar">
                        {Array.from(grouped.entries()).map(([emoji, info]) => (
                          <button
                            key={emoji}
                            type="button"
                            className={`reaction-chip ${info.mine ? 'mine' : ''}`}
                            onClick={() => void handleToggleReaction(msg.id, emoji)}
                            aria-label={`Reacción ${emoji} (${info.count})`}
                          >
                            <span>{emoji}</span>
                            <span>{info.count}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          className="reaction-add-btn"
                          onClick={() => setReactionPickerMsgId(pickerOpen ? null : msg.id)}
                          aria-label="Agregar reacción"
                        >
                          {pickerOpen ? '×' : '+'}
                        </button>
                        {pickerOpen && (
                          <div className="reaction-picker" role="menu" aria-label="Elegir reacción">
                            {QUICK_REACTIONS.map((emoji) => (
                              <button
                                key={emoji}
                                type="button"
                                className="reaction-picker-item"
                                onClick={() => void handleToggleReaction(msg.id, emoji)}
                              >
                                {emoji}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    </article>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            <form className="chat-composer" onSubmit={handleSendAction}>
              {error && (
                <p className="feedback error" role="alert" style={{ padding: '0.45rem 0.65rem', fontSize: '0.82rem' }}>
                  {error}
                </p>
              )}
              <div className="composer-actor-row">
                {characters.length > 0 && (
                  <>
                    <span className="composer-actor-label">Como:</span>
                    <select
                      value={selectedCharId}
                      onChange={(e) => setSelectedCharId(e.target.value)}
                      aria-label="Actuar como personaje"
                    >
                      <option value="">Sin personaje</option>
                      {characters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name} — {c.class_name} Nv.{c.level}
                        </option>
                      ))}
                    </select>
                  </>
                )}
                <button
                  type="button"
                  className={`dm-cmd-chip ${parsedInput.mode === 'dm' ? 'active' : ''}`}
                  onClick={() => {
                    if (parsedInput.mode === 'dm') {
                      setActionText(parsedInput.content);
                    } else {
                      setActionText(`/dm ${actionText.trimStart()}`);
                    }
                  }}
                  title="Activar o quitar comando /dm"
                >
                  /dm
                </button>
              </div>

              <div className="chat-composer-row">
                <textarea
                  rows={2}
                  value={actionText}
                  onChange={(e) => setActionText(e.target.value)}
                  placeholder={
                    isArchived
                      ? 'Esta campaña ha finalizado.'
                      : parsedInput.mode === 'dm'
                        ? 'Acción para el Dungeon Master...'
                        : 'Mensaje al grupo (o /dm <acción> para invocar al DM)...'
                  }
                  maxLength={1500}
                  disabled={isArchived}
                  required
                />
                <button
                  type="submit"
                  className="btn btn-primary chat-send-btn"
                  disabled={busy || isArchived}
                  aria-label={
                    busy
                      ? 'Narrando'
                      : parsedInput.mode === 'dm'
                        ? 'Enviar al DM'
                        : 'Enviar mensaje'
                  }
                >
                  <IconSend size={18} />
                  <span className="chat-send-label">
                    {busy ? 'Narrando...' : parsedInput.mode === 'dm' ? 'Enviar al DM' : 'Enviar'}
                  </span>
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* RIGHT PANEL: Party Avatars, Character Sheet & History */}
        <aside className={`room-sidepanel ${mobilePane !== 'party' ? 'hide-mobile' : ''}`}>
          <section className="card form-stack">
            <div className="tab-group" role="tablist" style={{ width: '100%' }}>
              <button
                type="button"
                role="tab"
                aria-selected={sideTab === 'characters'}
                className={`tab-btn ${sideTab === 'characters' ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setSideTab('characters')}
              >
                Grupo
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={sideTab === 'history'}
                className={`tab-btn ${sideTab === 'history' ? 'active' : ''}`}
                style={{ flex: 1 }}
                onClick={() => setSideTab('history')}
              >
                Historial
              </button>
            </div>

            {sideTab === 'characters' && (
              <div className="form-stack">
                {characters.length === 0 ? (
                  <p className="muted-text" style={{ fontSize: '0.84rem' }}>
                    Aún no hay personajes en la mesa.
                  </p>
                ) : (
                  <div className="party-stack">
                    {characters.map((c) => {
                      const charItems = inventory.filter((item) => item.character_id === c.id);
                      const showingJson = jsonSheetCharId === c.id;
                      const sheetJson = {
                        name: c.name,
                        race: c.race,
                        class: c.class_name,
                        level: c.level,
                        xp: c.xp,
                        hp: { current: c.hp_current, max: c.hp_max, temp: c.hp_temp },
                        armorClass: c.armor_class,
                        proficiencyBonus: c.proficiency_bonus,
                        stats: c.stats,
                        skills: c.skills,
                        spells: c.spells,
                        conditions: c.conditions,
                        inventory: charItems.map((i) => ({
                          name: i.item_name,
                          quantity: i.quantity,
                          equipped: i.equipped,
                        })),
                      };

                      return (
                        <div key={c.id} className="form-stack" style={{ gap: '0.5rem' }}>
                          <CharacterAvatar
                            character={c}
                            isOnline={onlineUserIds.has(c.owner_id)}
                            absenceBehavior={memberByUserId.get(c.owner_id)?.absence_behavior}
                            compact
                          />
                          <div className="stats-grid" aria-label={`Atributos de ${c.name}`}>
                            {(
                              [
                                ['STR', c.stats.str],
                                ['DEX', c.stats.dex],
                                ['CON', c.stats.con],
                                ['INT', c.stats.int],
                                ['WIS', c.stats.wis],
                                ['CHA', c.stats.cha],
                              ] as const
                            ).map(([label, val]) => (
                              <div key={label} className="stat-box">
                                <span className="stat-box-label">{label}</span>
                                <span className="stat-box-val">{val}</span>
                                <span className="stat-box-mod">{modLabel(val)}</span>
                              </div>
                            ))}
                          </div>

                          <div className="actions-row" style={{ justifyContent: 'space-between', gap: '0.4rem' }}>
                            <span className="muted-text" style={{ fontSize: '0.76rem' }}>
                              XP: {c.xp} · Objetos: {charItems.length}
                            </span>
                            <button
                              type="button"
                              className="btn btn-ghost"
                              style={{ minHeight: 28, padding: '0.15rem 0.5rem', fontSize: '0.74rem' }}
                              onClick={() => setJsonSheetCharId(showingJson ? null : c.id)}
                            >
                              {showingJson ? 'Ocultar JSON' : 'Ver JSON'}
                            </button>
                          </div>

                          {charItems.length > 0 && (
                            <ul className="status-list" aria-label={`Inventario de ${c.name}`}>
                              {charItems.map((item) => (
                                <li key={item.id} className="status-item" style={{ padding: '0.35rem 0.6rem', fontSize: '0.78rem' }}>
                                  <span>{item.item_name}</span>
                                  <code>x{item.quantity}</code>
                                </li>
                              ))}
                            </ul>
                          )}

                          {showingJson && (
                            <pre
                              style={{
                                margin: 0,
                                padding: '0.65rem',
                                borderRadius: 'var(--radius-sm)',
                                background: 'var(--tavern-bg)',
                                border: '1px solid var(--border-subtle)',
                                color: 'var(--parchment)',
                                fontSize: '0.72rem',
                                overflowX: 'auto',
                                maxHeight: '220px',
                              }}
                            >
                              {JSON.stringify(sheetJson, null, 2)}
                            </pre>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={isArchived}
                  onClick={() => setShowCreateChar((v) => !v)}
                >
                  {showCreateChar ? 'Cerrar formulario' : 'Crear personaje'}
                </button>

                {showCreateChar && (
                  <form className="card-elevated form-stack" onSubmit={handleCreateChar}>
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
                )}

                {userId && (
                  <div className="card-elevated form-stack" style={{ gap: '0.5rem' }}>
                    <span className="muted-text" style={{ fontSize: '0.78rem' }}>
                      Modo si estoy ausente
                    </span>
                    <div className="actions-row" style={{ gap: '0.45rem' }}>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ flex: 1, minHeight: 36, fontSize: '0.8rem' }}
                        onClick={async () => {
                          await updateAbsenceBehavior(campaignId, userId, 'defensive');
                          setNotice('Modo ausencia: Defensivo.');
                          await refreshAll();
                        }}
                      >
                        Defensivo
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost"
                        style={{ flex: 1, minHeight: 36, fontSize: '0.8rem' }}
                        onClick={async () => {
                          await updateAbsenceBehavior(campaignId, userId, 'skip');
                          setNotice('Modo ausencia: Omitir.');
                          await refreshAll();
                        }}
                      >
                        Omitir
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {sideTab === 'history' && (
              <div className="form-stack">
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => void handleGenerateSummary()}
                >
                  <IconScroll size={15} /> Generar resumen
                </button>
                {summaryText && (
                  <div className="chat-msg role-dm" style={{ padding: '0.8rem 0.95rem' }}>
                    <FormattedMessage content={summaryText} />
                  </div>
                )}
                <ul className="status-list">
                  {events.length === 0 ? (
                    <li className="muted-text" style={{ fontSize: '0.84rem' }}>
                      Sin eventos registrados todavía.
                    </li>
                  ) : (
                    events.slice(0, 15).map((evt) => (
                      <li key={evt.id} className="status-item" style={{ fontSize: '0.8rem' }}>
                        <span>
                          <code>#{evt.sequence_number}</code> {evt.summary || evt.event_type}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
