import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  getCurrentSession,
  onAuthStateChange,
  signInWithEmail,
  signOut,
  signUpWithEmail,
} from '@/services/auth';
import { getPublicAppConfig } from '@/services/env';

type AuthMode = 'login' | 'register';

export function AuthPanel() {
  const config = getPublicAppConfig();
  const [mode, setMode] = useState<AuthMode>('login');
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [loading, setLoading] = useState(config.isSupabaseConfigured);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!config.isSupabaseConfigured) {
      return;
    }

    let mounted = true;
    getCurrentSession()
      .then((current) => {
        if (mounted) {
          setSession(current);
        }
      })
      .catch((err: unknown) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'No se pudo comprobar la sesión.');
        }
      })
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    const unsubscribe = onAuthStateChange((nextSession) => {
      setSession(nextSession);
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, [config.isSupabaseConfigured]);

  if (!config.isSupabaseConfigured) {
    return (
      <section className="card">
        <div className="section-header">
          <h2>Acceso de jugadores</h2>
          <span className="pill warn">Falta configuración pública</span>
        </div>
        <p className="muted-text">
          El cliente de Supabase Auth ya está implementado. Para activarlo en este entorno, define{' '}
          <code>VITE_SUPABASE_URL</code> y <code>VITE_SUPABASE_ANON_KEY</code> (clave pública del
          proyecto <code>zfuurwypueuwffadqmuf</code>) en <code>.env</code> o en las variables de
          GitHub Pages.
        </p>
      </section>
    );
  }

  if (loading) {
    return (
      <section className="card">
        <p className="muted-text">Verificando sesión...</p>
      </section>
    );
  }

  if (session) {
    return (
      <section className="card">
        <div className="section-header">
          <h2>Sesión activa</h2>
          <span className="pill ok">Autenticado</span>
        </div>
        <ul className="status-list" style={{ marginBottom: '1rem' }}>
          <li className="status-item">
            <span>Correo</span>
            <code>{session.user.email ?? 'sin correo'}</code>
          </li>
          <li className="status-item">
            <span>ID de usuario</span>
            <code>{session.user.id}</code>
          </li>
        </ul>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={submitting}
          onClick={async () => {
            setSubmitting(true);
            setError(null);
            try {
              await signOut();
            } catch (err: unknown) {
              setError(err instanceof Error ? err.message : 'No se pudo cerrar sesión.');
            } finally {
              setSubmitting(false);
            }
          }}
        >
          Cerrar sesión
        </button>
      </section>
    );
  }

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    setNotice(null);

    try {
      if (mode === 'login') {
        await signInWithEmail(email, password);
      } else {
        const result = await signUpWithEmail({ email, password, displayName });
        if (!result.session) {
          setNotice('Cuenta creada. Revisa tu correo para confirmar la dirección antes de entrar.');
        }
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Error de autenticación.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="card auth-card">
      <div className="section-header">
        <h2>{mode === 'login' ? 'Entrar a la taberna' : 'Crear cuenta'}</h2>
        <div className="tab-group" role="tablist" aria-label="Modo de acceso">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`tab-btn ${mode === 'login' ? 'active' : ''}`}
            onClick={() => {
              setMode('login');
              setError(null);
              setNotice(null);
            }}
          >
            Iniciar sesión
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            className={`tab-btn ${mode === 'register' ? 'active' : ''}`}
            onClick={() => {
              setMode('register');
              setError(null);
              setNotice(null);
            }}
          >
            Registrarse
          </button>
        </div>
      </div>

      <form className="form-stack" onSubmit={handleSubmit}>
        {mode === 'register' && (
          <label className="field">
            <span>Nombre de jugador</span>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Ej. Lyra"
              minLength={2}
              maxLength={48}
              required
            />
          </label>
        )}

        <label className="field">
          <span>Correo electrónico</span>
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="aventurero@correo.com"
            autoComplete="email"
            required
          />
        </label>

        <label className="field">
          <span>Contraseña</span>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Mínimo 6 caracteres"
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
            minLength={6}
            required
          />
        </label>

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

        <button type="submit" className="btn btn-primary" disabled={submitting}>
          {submitting
            ? 'Procesando...'
            : mode === 'login'
              ? 'Iniciar sesión'
              : 'Crear cuenta'}
        </button>
      </form>
    </section>
  );
}
