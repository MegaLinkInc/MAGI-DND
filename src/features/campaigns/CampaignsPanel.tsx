import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { getCampaignRouteHash, getRouteHash, navigateToCampaign } from '@/app/router';
import { IconCompass, IconFlame, IconKey, IconScroll, IconUsers } from '@/components/Icons';
import { getCurrentSession } from '@/services/auth';
import { getPublicAppConfig } from '@/services/env';
import { formatError } from '@/services/errors';
import {
  createCampaign,
  joinCampaignByCode,
  listMyCampaigns,
} from '@/services/repositories/campaigns';
import type { Campaign, CampaignStatus } from '@/types/database';

const STATUS_META: Record<CampaignStatus, { label: string; tone: string }> = {
  lobby: { label: 'En espera', tone: 'info' },
  active: { label: 'Activa', tone: 'ok' },
  paused: { label: 'Pausada', tone: 'warn' },
  archived: { label: 'Finalizada', tone: '' },
};

export function CampaignsPanel() {
  const config = getPublicAppConfig();
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [loading, setLoading] = useState(config.isSupabaseConfigured);
  const [authenticated, setAuthenticated] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const loadCampaigns = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const session = await getCurrentSession();
      if (!session) {
        setAuthenticated(false);
        setCampaigns([]);
        return;
      }
      setAuthenticated(true);
      const data = await listMyCampaigns();
      setCampaigns(data);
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
          Inicia sesión para reunirte en una mesa, crear una campaña D&amp;D 5e o unirte con un
          código de invitación.
        </p>
        <a className="btn btn-primary" href={getRouteHash('auth')}>
          <IconKey size={16} />
          Ir a acceso
        </a>
      </section>
    );
  }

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
              Elige una mesa para continuar la historia o abre una nueva campaña con tus aliados.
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
                        Máx. {campaign.max_players} · D&amp;D 5e
                      </span>
                      <a className="btn btn-primary" href={getCampaignRouteHash(campaign.id)}>
                        Entrar
                      </a>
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
