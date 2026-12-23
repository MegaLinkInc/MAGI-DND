import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { getCampaignRouteHash, getRouteHash, navigateToCampaign } from '@/app/router';
import { IconCompass, IconFlame, IconKey, IconScroll, IconUsers } from '@/components/Icons';
import { CharacterAvatar } from '@/features/characters/CharacterAvatar';
import { getCurrentSession } from '@/services/auth';
import { getPublicAppConfig } from '@/services/env';
import { formatError } from '@/services/errors';
import {
  createCampaign,
  joinCampaignByCode,
  listMyCampaigns,
} from '@/services/repositories/campaigns';
import {
  createTavernHero,
  getHeroLockStatus,
  getMyProfile,
  listMyCharacters,
  setActiveCharacter,
  travelCharacterToCampaign,
} from '@/services/repositories/heroes';
import type { Campaign, CampaignStatus, Character } from '@/types/database';

const STATUS_META: Record<CampaignStatus, { label: string; tone: string }> = {
  lobby: { label: 'En espera', tone: 'info' },
  active: { label: 'Activa', tone: 'ok' },
  paused: { label: 'Pausada', tone: 'warn' },
  archived: { label: 'Finalizada', tone: '' },
};

export function CampaignsPanel() {
  const config = getPublicAppConfig();
  const [userId, setUserId] = useState<string | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [myChars, setMyChars] = useState<Character[]>([]);
  const [activeCharId, setActiveCharId] = useState<string | null>(null);
  const [loading, setLoading] = useState(config.isSupabaseConfigured);
  const [authenticated, setAuthenticated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [heroName, setHeroName] = useState('');
  const [heroRace, setHeroRace] = useState('Humano');
  const [heroClass, setHeroClass] = useState('Guerrero');
  const [submitting, setSubmitting] = useState(false);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const session = await getCurrentSession();
      if (!session) {
        setAuthenticated(false);
        setUserId(null);
        setCampaigns([]);
        setMyChars([]);
        return;
      }
      setAuthenticated(true);
      setUserId(session.user.id);

      const [data, profile, chars] = await Promise.all([
        listMyCampaigns(),
        getMyProfile(session.user.id),
        listMyCharacters(session.user.id),
      ]);
      setCampaigns(data);
      setMyChars(chars);

      const linked =
        profile?.active_character_id && chars.some((c) => c.id === profile.active_character_id)
          ? profile.active_character_id
          : chars[0]?.id ?? null;
      setActiveCharId(linked);
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudieron cargar las campañas.'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (config.isSupabaseConfigured) {
      void loadCampaigns();
    }
  }, [config.isSupabaseConfigured, loadCampaigns]);

  const activeHero = useMemo(
    () => myChars.find((c) => c.id === activeCharId) ?? null,
    [myChars, activeCharId],
  );

  const lockStatus = useMemo(
    () => (activeHero ? getHeroLockStatus(activeHero, campaigns) : null),
    [activeHero, campaigns],
  );

  if (!config.isSupabaseConfigured) {
    return (
      <section className="card">
        <div className="section-header">
          <h2>Campañas</h2>
          <span className="pill warn">Falta configuración pública</span>
        </div>
        <p className="muted-text">
          Configura <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> para crear
          campañas, generar códigos de invitación y entrar al chat en tiempo real.
        </p>
      </section>
    );
  }

  if (loading) {
    return (
      <section className="card">
        <p className="muted-text">Abriendo el tablón de la taberna...</p>
      </section>
    );
  }

  if (!authenticated) {
    return (
      <section className="card auth-card">
        <div className="section-header">
          <h2>Bienvenido a la taberna</h2>
          <span className="pill warn">Sesión requerida</span>
        </div>
        <p className="narration-text" style={{ marginBottom: '1.1rem' }}>
          Inicia sesión para reunirte en una mesa, vincular tu héroe y viajar entre campañas D&amp;D
          5e.
        </p>
        <a className="btn btn-primary" href={getRouteHash('auth')}>
          <IconKey size={16} />
          Ir a acceso
        </a>
      </section>
    );
  }

  const handleCreateHero = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!userId) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const created = await createTavernHero({
        ownerId: userId,
        name: heroName,
        race: heroRace,
        className: heroClass,
      });
      setHeroName('');
      setNotice(`Tu héroe "${created.name}" fue vinculado a tu cuenta.`);
      await loadCampaigns();
    } catch (err: unknown) {
      setError(
        formatError(
          err,
          'No se pudo crear el héroe. Verifica haber ejecutado 0006_hero_lock_and_travel.sql.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSelectHero = async (characterId: string) => {
    if (!userId) return;
    setActiveCharId(characterId);
    try {
      await setActiveCharacter(userId, characterId);
    } catch {
      // Non-fatal if migration 0006 isn't applied yet.
    }
  };

  const handleTravel = async (campaignId: string) => {
    if (!activeHero) return;
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      await travelCharacterToCampaign(activeHero.id, campaignId);
      navigateToCampaign(campaignId);
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo viajar a esa campaña.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreate = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await createCampaign({ title, description });
      setTitle('');
      setDescription('');
      setNotice(`Campaña creada. Código de invitación: ${result.invite_code}`);
      await loadCampaigns();
    } catch (err: unknown) {
      setError(formatError(err, 'No se pudo crear la campaña.'));
    } finally {
      setSubmitting(false);
    }
  };

  const handleJoin = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);
    try {
      const result = await joinCampaignByCode(inviteCode);
      setInviteCode('');
      navigateToCampaign(result.campaign_id);
    } catch (err: unknown) {
      setError(formatError(err, 'Código de invitación inválido.'));
    } finally {
      setSubmitting(false);
    }
  };

  const heroBg = `url(${import.meta.env.BASE_URL}images/tavern-hero.jpg)`;

  return (
    <div className="form-stack">
      <section className="lobby-hero" style={{ backgroundImage: heroBg }}>
        <div className="lobby-hero-inner">
          <div>
            <span className="pill" style={{ marginBottom: '0.5rem' }}>
              <IconFlame size={13} /> Vestíbulo de la taberna
            </span>
            <h2>Tus Aventuras</h2>
            <p className="narration-text" style={{ fontSize: '0.96rem', maxWidth: '540px' }}>
              Tu héroe te acompaña de mesa en mesa, pero queda atrapado en cada campaña hasta que
              finalice.
            </p>
          </div>
          <span className="pill ok">
            <IconUsers size={13} /> {campaigns.length}{' '}
            {campaigns.length === 1 ? 'campaña' : 'campañas'}
          </span>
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

      {/* Linked Hero Card */}
      <section className="card form-stack">
        <div className="section-header" style={{ marginBottom: 0 }}>
          <h3>Tu héroe vinculado</h3>
          {lockStatus && (
            <span className={`pill ${lockStatus.isLocked ? 'warn' : 'ok'}`}>
              {lockStatus.isLocked ? 'Atrapado en campaña' : 'Libre en la taberna'}
            </span>
          )}
        </div>

        {activeHero ? (
          <div className="form-stack" style={{ gap: '0.65rem' }}>
            <CharacterAvatar character={activeHero} isOnline compact />
            {lockStatus && (
              <p className="muted-text" style={{ fontSize: '0.86rem' }}>
                {lockStatus.reason}
              </p>
            )}
            {myChars.length > 1 && (
              <label className="composer-actor-row">
                <span className="composer-actor-label">Cambiar héroe:</span>
                <select
                  value={activeCharId ?? ''}
                  onChange={(e) => void handleSelectHero(e.target.value)}
                >
                  {myChars.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} — {c.class_name} Nv.{c.level}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        ) : (
          <form className="grid-3" onSubmit={handleCreateHero} style={{ marginTop: 0, alignItems: 'end' }}>
            <label className="field">
              <span>Nombre del héroe</span>
              <input
                value={heroName}
                onChange={(e) => setHeroName(e.target.value)}
                placeholder="Ej. Lyra"
                required
              />
            </label>
            <label className="field">
              <span>Raza</span>
              <input value={heroRace} onChange={(e) => setHeroRace(e.target.value)} required />
            </label>
            <label className="field">
              <span>Clase</span>
              <input value={heroClass} onChange={(e) => setHeroClass(e.target.value)} required />
            </label>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              Vincular héroe
            </button>
          </form>
        )}
      </section>

      <div className="grid-2" style={{ alignItems: 'start' }}>
        <section className="card form-stack">
          <div className="section-header" style={{ marginBottom: 0 }}>
            <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
              <IconScroll size={18} /> Campañas recientes
            </h3>
          </div>

          {campaigns.length === 0 ? (
            <p className="muted-text">Aún no formas parte de ninguna campaña.</p>
          ) : (
            <div className="form-stack">
              {campaigns.map((campaign) => {
                const status = STATUS_META[campaign.status];
                const heroIsHere = activeHero?.campaign_id === campaign.id;
                const canTravelHere =
                  Boolean(activeHero) &&
                  !heroIsHere &&
                  !lockStatus?.isLocked &&
                  campaign.status !== 'archived';

                return (
                  <article key={campaign.id} className="campaign-card">
                    <div className="section-header" style={{ marginBottom: 0 }}>
                      <h3>{campaign.title}</h3>
                      <span className={`pill ${status.tone}`}>{status.label}</span>
                    </div>
                    {campaign.description && (
                      <p className="campaign-card-desc">{campaign.description}</p>
                    )}
                    <div className="campaign-card-footer">
                      <span className="muted-text" style={{ fontSize: '0.8rem' }}>
                        <IconUsers size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                        Máx. {campaign.max_players}
                        {heroIsHere ? ' · Tu héroe está aquí' : ''}
                      </span>
                      <div className="actions-row" style={{ gap: '0.4rem' }}>
                        {canTravelHere && activeHero && (
                          <button
                            type="button"
                            className="btn btn-secondary"
                            disabled={submitting}
                            onClick={() => void handleTravel(campaign.id)}
                          >
                            Viajar con {activeHero.name}
                          </button>
                        )}
                        <a className="btn btn-primary" href={getCampaignRouteHash(campaign.id)}>
                          Entrar
                        </a>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <div className="form-stack">
          <section className="card">
            <div className="section-header" style={{ marginBottom: '0.85rem' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <IconCompass size={18} /> Crear campaña
              </h3>
            </div>
            <form className="form-stack" onSubmit={handleCreate}>
              <label className="field">
                <span>Título</span>
                <input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Sombras de Waterdeep"
                  minLength={3}
                  maxLength={80}
                  required
                />
              </label>
              <label className="field">
                <span>Descripción / gancho inicial</span>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Tono de la aventura o escena inicial"
                />
              </label>
              <button type="submit" className="btn btn-primary" disabled={submitting}>
                {submitting ? 'Creando mesa...' : 'Crear campaña'}
              </button>
            </form>
          </section>

          <section className="card">
            <div className="section-header" style={{ marginBottom: '0.85rem' }}>
              <h3 style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                <IconKey size={18} /> Unirse con código
              </h3>
            </div>
            <form className="form-stack" onSubmit={handleJoin}>
              <label className="field">
                <span>Código de invitación</span>
                <input
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                  placeholder="Ej. A1B2C3D4"
                  minLength={6}
                  maxLength={20}
                  required
                />
              </label>
              <button type="submit" className="btn btn-secondary" disabled={submitting}>
                Unirme a la mesa
              </button>
            </form>
          </section>
        </div>
      </div>
    </div>
  );
}
