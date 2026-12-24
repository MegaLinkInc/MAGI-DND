import { useEffect, useState } from 'react';
import { getRouteHash, parseHashRoute, type AppRoute } from '@/app/router';
import {
  IconBook,
  IconCompass,
  IconD20,
  IconFlame,
  IconKey,
  IconShield,
  IconUsers,
} from '@/components/Icons';
import { AuthPanel } from '@/features/auth/AuthPanel';
import { CampaignsPanel } from '@/features/campaigns/CampaignsPanel';
import { AdventureWorkspace } from '@/features/chat/AdventureWorkspace';
import { getPublicAppConfig } from '@/services/env';

const NAV_ITEMS: Array<{
  name: Exclude<AppRoute['name'], 'campaign'>;
  label: string;
  icon: typeof IconFlame;
}> = [
  { name: 'landing', label: 'Taberna', icon: IconFlame },
  { name: 'campaigns', label: 'Campañas', icon: IconCompass },
  { name: 'auth', label: 'Acceso', icon: IconKey },
  { name: 'status', label: 'Estado', icon: IconShield },
];

export function App() {
  const [route, setRoute] = useState<AppRoute>(() =>
    typeof window === 'undefined' ? { name: 'landing' } : parseHashRoute(window.location.hash),
  );

  useEffect(() => {
    const handleHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  const isRoom = route.name === 'campaign';

  return (
    <div className={`app-shell ${isRoom ? 'in-room' : ''}`}>
      <header className="topbar">
        <div className="topbar-left">
          {isRoom && (
            <a
              className="mobile-back-btn"
              href={getRouteHash('campaigns')}
              aria-label="Volver a campañas"
            >
              ←
            </a>
          )}
          <a className="brand" href={getRouteHash('landing')}>
            <span className="brand-mark" aria-hidden="true">
              <img src={`${import.meta.env.BASE_URL}icons/tavern.svg`} alt="" />
            </span>
            <span>The Last Tavern</span>
          </a>
        </div>

        <nav className={`nav-links ${isRoom ? 'hide-on-room-mobile' : ''}`} aria-label="Navegación principal">
          {NAV_ITEMS.map(({ name, label, icon: Icon }) => (
            <a
              key={name}
              href={getRouteHash(name)}
              className={`nav-link ${route.name === name || (isRoom && name === 'campaigns') ? 'active' : ''}`}
            >
              <Icon size={18} />
              <span>{label}</span>
            </a>
          ))}
        </nav>
      </header>

      <main className={`page-container ${isRoom ? 'wide' : ''}`}>
        {route.name === 'landing' && <LandingView />}
        {route.name === 'auth' && <AuthPanel />}
        {route.name === 'campaigns' && <CampaignsPanel />}
        {route.name === 'campaign' && <AdventureWorkspace campaignId={route.campaignId} />}
        {route.name === 'status' && <StatusView />}
      </main>

      <footer className={`footer ${isRoom ? 'hide-on-room-mobile' : ''}`}>
        The Last Tavern · D&amp;D 5e · La historia pertenece a los jugadores; la memoria pertenece al
        sistema.
      </footer>
    </div>
  );
}

function LandingView() {
  const heroBg = `url(${import.meta.env.BASE_URL}images/tavern-hero.jpg)`;
  const tableBg = `url(${import.meta.env.BASE_URL}images/tavern-table.jpg)`;

  return (
    <>
      <section className="hero-banner" style={{ backgroundImage: heroBg }}>
        <div className="hero-banner-content">
          <span className="hero-kicker">The Golden Tavern · D&amp;D 5e</span>
          <h1>The Last Tavern</h1>
          <p>
            Un refugio entre aventuras. Reúne a tu grupo, cruza la puerta de madera oscura y vive
            campañas multijugador dirigidas por un Dungeon Master con memoria persistente.
          </p>
          <div className="actions-row">
            <a className="btn btn-primary" href={getRouteHash('campaigns')}>
              <IconCompass size={17} />
              Entrar a las campañas
            </a>
            <a className="btn btn-secondary" href={getRouteHash('auth')}>
              <IconKey size={17} />
              Acceso de jugadores
            </a>
          </div>
        </div>
      </section>

      <section className="grid-3" aria-label="Pilares de la experiencia">
        <article className="card feature-card">
          <div className="feature-icon">
            <IconBook size={18} />
          </div>
          <h3>Memoria fuera de la IA</h3>
          <p>
            Estado, eventos confirmados, resúmenes de sesión, entidades del mundo y secretos
            privados del Dungeon Master resguardados en PostgreSQL.
          </p>
        </article>
        <article className="card feature-card">
          <div className="feature-icon">
            <IconD20 size={18} />
          </div>
          <h3>D&amp;D 5e determinista</h3>
          <p>
            Las tiradas de dados se resuelven en el servidor con aleatoriedad criptográfica. Gemini
            interpreta y narra; la memoria y las reglas deciden.
          </p>
        </article>
        <article className="card feature-card">
          <div className="feature-icon">
            <IconUsers size={18} />
          </div>
          <h3>Multijugador asíncrono</h3>
          <p>
            Chat compartido en tiempo real para que la aventura avance aunque no todos estén
            conectados en la misma hora.
          </p>
        </article>
      </section>

      <div className="ornament-divider" aria-hidden="true">
        <span>La Crónica</span>
      </div>

      <section className="chronicle-showcase" aria-label="Vista previa de una sesión">
        <div
          className="chronicle-media"
          style={{ backgroundImage: tableBg }}
          role="img"
          aria-label="Mesa de taberna con dado de 20 caras, brújula de latón, pergamino sellado y diario de campaña"
        />
        <div className="chronicle-body">
          <span className="hero-kicker" style={{ textShadow: 'none' }}>
            Escena en vivo · Dungeon Master
          </span>
          <h2>Cada tirada deja huella en el mundo</h2>
          <blockquote className="chronicle-quote">
            “La cera carmesí cede con un chasquido seco. Bajo la luz titilante de la vela, el mapa
            revela un pasaje olvidado bajo la taberna...”
          </blockquote>
          <div className="chronicle-roll">
            <IconD20 size={15} />
            <span>Investigación · d20 (16) + 3 = 19 · Éxito</span>
          </div>
          <div className="actions-row" style={{ marginTop: '0.25rem' }}>
            <a className="btn btn-primary" href={getRouteHash('campaigns')}>
              Abrir tu mesa
            </a>
          </div>
        </div>
      </section>
    </>
  );
}

function StatusView() {
  const config = getPublicAppConfig();

  return (
    <div className="grid-2">
      <section className="card">
        <div className="section-header">
          <h2>Entorno actual</h2>
          <span className="pill ok">The Golden Tavern v1.0</span>
        </div>
        <ul className="status-list">
          <li className="status-item">
            <span>Frontend</span>
            <code>React 19 + TypeScript + Vite</code>
          </li>
          <li className="status-item">
            <span>Base path (GitHub Pages)</span>
            <code>{config.basePath}</code>
          </li>
          <li className="status-item">
            <span>Sistema de reglas</span>
            <code>D&amp;D 5e</code>
          </li>
          <li className="status-item">
            <span>Proveedor IA</span>
            <code>Gemini (AIProvider)</code>
          </li>
          <li className="status-item">
            <span>Supabase URL</span>
            <span className={`pill ${config.supabaseUrl ? 'ok' : 'warn'}`}>
              {config.supabaseUrl ? 'Configurada' : 'Sin .env'}
            </span>
          </li>
          <li className="status-item">
            <span>Supabase Anon Key</span>
            <span className={`pill ${config.supabaseAnonKey ? 'ok' : 'warn'}`}>
              {config.supabaseAnonKey ? 'Configurada' : 'Sin .env'}
            </span>
          </li>
        </ul>
      </section>

      <section className="card">
        <div className="section-header">
          <h2>Fases del proyecto</h2>
        </div>
        <ul className="status-list">
          <li className="status-item">
            <span>Fase 1 — Fundación, PWA y CI</span>
            <span className="pill ok">Lista</span>
          </li>
          <li className="status-item">
            <span>Fase 2 — Supabase, Auth, migraciones y RLS</span>
            <span className="pill ok">Lista</span>
          </li>
          <li className="status-item">
            <span>Fase 3 — Campaign Memory Engine</span>
            <span className="pill ok">Lista</span>
          </li>
          <li className="status-item">
            <span>Fase 4 — Multijugador y Realtime</span>
            <span className="pill ok">Lista</span>
          </li>
          <li className="status-item">
            <span>Fase 5 — Dungeon Master (Gemini + Dice)</span>
            <span className="pill ok">Lista</span>
          </li>
          <li className="status-item">
            <span>Fase 6 — Personajes, Sala y Avatares</span>
            <span className="pill ok">Lista</span>
          </li>
        </ul>
      </section>
    </div>
  );
}
