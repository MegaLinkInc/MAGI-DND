import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { getCampaignRouteHash, getRouteHash, navigateToCampaign } from '@/app/router';
import { getCurrentSession } from '@/services/auth';
import { getPublicAppConfig } from '@/services/env';
import {
  createCampaign,
  joinCampaignByCode,
  listMyCampaigns,
} from '@/services/repositories/campaigns';
import type { Campaign } from '@/types/database';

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
      setError(err instanceof Error ? err.message : 'No se pudieron cargar las campañas.');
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
        <p className="muted-text">Cargando campañas...</p>
      </section>
    );
  }

  if (!authenticated) {
    return (
      <section className="card">
        <div className="section-header">
          <h2>Campañas</h2>
          <span className="pill warn">Sesión requerida</span>
        </div>
        <p className="muted-text" style={{ marginBottom: '1rem' }}>
          Inicia sesión para crear una campaña D&amp;D 5e o unirte mediante un código de invitación.
        </p>
        <a className="btn btn-primary" href={getRouteHash('auth')}>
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
      setError(err instanceof Error ? err.message : 'No se pudo crear la campaña.');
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
      setError(err instanceof Error ? err.message : 'Código de invitación inválido.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid-2" style={{ alignItems: 'start' }}>
      <section className="card">
        <div className="section-header">
          <h2>Mis campañas</h2>
          <span className="pill">{campaigns.length}</span>
        </div>
        {error && (
          <p className="feedback error" role="alert" style={{ marginBottom: '0.8rem' }}>
            {error}
          </p>
        )}
        {notice && (
          <p className="feedback ok" role="status" style={{ marginBottom: '0.8rem' }}>
            {notice}
          </p>
        )}

        {campaigns.length === 0 ? (
          <p className="muted-text">Aún no formas parte de ninguna campaña.</p>
        ) : (
          <ul className="status-list">
            {campaigns.map((campaign) => (
              <li key={campaign.id} className="status-item">
                <div>
                  <strong>{campaign.title}</strong>
                  <div className="muted-text" style={{ fontSize: '0.82rem' }}>
                    {campaign.status.toUpperCase()} · Máx. {campaign.max_players} jugadores
                  </div>
                </div>
                <a className="btn btn-secondary" href={getCampaignRouteHash(campaign.id)}>
                  Entrar
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="form-stack">
        <section className="card">
          <div className="section-header">
            <h3>Crear campaña</h3>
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
              <span>Descripción</span>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Gancho inicial o tono de la aventura"
              />
            </label>
            <button type="submit" className="btn btn-primary" disabled={submitting}>
              Crear campaña
            </button>
          </form>
        </section>

        <section className="card">
          <div className="section-header">
            <h3>Unirse con código</h3>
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
              Unirme
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
