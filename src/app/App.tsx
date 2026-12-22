import { useEffect, useState } from 'react';
import { getRouteHash, parseHashRoute, type AppRoute } from '@/app/router';
import { AuthPanel } from '@/features/auth/AuthPanel';
import { CampaignsPanel } from '@/features/campaigns/CampaignsPanel';
import { AdventureWorkspace } from '@/features/chat/AdventureWorkspace';
import { getPublicAppConfig } from '@/services/env';

const NAV_ITEMS: Array<{ name: Exclude<AppRoute['name'], 'campaign'>; label: string }> = [
  { name: 'landing', label: 'Inicio' },
  { name: 'campaigns', label: 'Campañas' },
  { name: 'auth', label: 'Acceso' },
  { name: 'status', label: 'Estado técnico' },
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

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href={getRouteHash('landing')}>
          <span className="brand-mark" aria-hidden="true">
            TLT
          </span>
          <span>The Last Tavern</span>
        </a>

        <nav className="nav-links" aria-label="Navegación principal">
          {NAV_ITEMS.map((item) => (
            <a
              key={item.name}
              href={getRouteHash(item.name)}
              className={`nav-link ${route.name === item.name ? 'active' : ''}`}
            >
              {item.label}
            </a>
          ))}
        </nav>
      </header>

      <main className="page-container">
        {route.name === 'landing' && <LandingView />}
        {route.name === 'auth' && <AuthPanel />}
        {route.name === 'campaigns' && <CampaignsPanel />}
        {route.name === 'campaign' && <AdventureWorkspace campaignId={route.campaignId} />}
        {route.name === 'status' && <StatusView />}
      </main>

      <footer className="footer">
        The Last Tavern · D&amp;D 5e · Supabase + Gemini · La memoria pertenece al sistema.
      </footer>
    </div>
  );
}

function LandingView() {
  return (
    <>
      <section className="card hero">
        <span className="pill">Fase 2 · Supabase listo</span>
        <h1>The Last Tavern</h1>
        <p className="hero-subtitle">
          RPG narrativo multijugador e impulsado por IA bajo reglas de D&amp;D 5e. Las campañas
          viven en PostgreSQL con memoria persistente, dados criptográficos y juego asíncrono.
        </p>
        <div className="actions-row">
          <a className="btn btn-primary" href={getRouteHash('auth')}>
            Acceso de jugadores
          </a>
          <a className="btn btn-secondary" href={getRouteHash('status')}>
            Ver estado de fases
          </a>
        </div>
      </section>

      <section className="grid-3" aria-label="Pilares arquitectónicos">
        <article className="card feature-card">
          <h3>Memoria fuera de la IA</h3>
          <p>
            Estado actual, eventos confirmados, resúmenes de sesión, entidades del mundo y secretos
            privados del Dungeon Master en PostgreSQL.
          </p>
        </article>
        <article className="card feature-card">
          <h3>D&amp;D 5e determinista</h3>
          <p>
            Las tiradas de dados se ejecutan en el backend con aleatoriedad criptográfica. El modelo
            Gemini interpreta y narra; no altera el estado.
          </p>
        </article>
        <article className="card feature-card">
          <h3>Multijugador asíncrono</h3>
          <p>
            Chat compartido con Supabase Realtime para jugar en grupo aunque no todos estén
            conectados al mismo tiempo.
          </p>
        </article>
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
          <span className="pill ok">Fases 1–6 implementadas</span>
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
            <span>Enrutamiento</span>
            <code>Hash routing</code>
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
          <h2>Hoja de ruta</h2>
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
            <span>Fase 6 — Personajes 5e, ausencias y resúmenes</span>
            <span className="pill ok">Lista</span>
          </li>
        </ul>
      </section>
    </div>
  );
}
