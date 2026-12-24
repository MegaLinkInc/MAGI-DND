import { useEffect, useState, type FormEvent } from 'react';
import type { Session } from '@supabase/supabase-js';
import {
  getCurrentSession,
  onAuthStateChange,
  sendPasswordResetEmail,
  signInWithEmail,
  signOut,
  signUpWithEmail,
  updatePassword,
} from '@/services/auth';
import { getPublicAppConfig } from '@/services/env';
import { formatError } from '@/services/errors';

type AuthMode = 'login' | 'register' | 'forgot' | 'reset';

function hasRecoveryHash(): boolean {
  return typeof window !== 'undefined' && window.location.hash.includes('type=recovery');
}

export function AuthPanel() {
  const config = getPublicAppConfig();
  const [mode, setMode] = useState<AuthMode>(() => (hasRecoveryHash() ? 'reset' : 'login'));
  const [session, setSession] = useState<Session | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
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
          setError(formatError(err, 'No se pudo comprobar la sesión.'));
        }
      })
      .finally(() => {
        if (mounted) {
          setLoading(false);
        }
      });

    const unsubscribe = onAuthStateChange((nextSession, event) => {
      setSession(nextSession);
      if (event === 'PASSWORD_RECOVERY') {
        setMode('reset');
        setError(null);
        setNotice('Ingresa tu nueva contraseña para completar la recuperación.');
      }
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

  const switchMode = (nextMode: AuthMode) => {
    setMode(nextMode);
    setError(null);
    setNotice(null);
  };

  if (mode === 'reset') {
    const handleResetSubmit = async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      if (password !== confirmPassword) {
        setError('Las contraseñas no coinciden.');
        return;
      }
      setSubmitting(true);
      setError(null);
      setNotice(null);
      try {
        await updatePassword(password);
        setPassword('');
        setConfirmPassword('');
        setNotice('Contraseña actualizada correctamente.');
        setMode('login');
      } catch (err: unknown) {
        setError(formatError(err, 'No se pudo actualizar la contraseña.'));
      } finally {
        setSubmitting(false);
      }
    };

    return (
      <section className="card auth-card">
        <div className="section-header">
          <h2>Nueva contraseña</h2>
        </div>
        <form className="form-stack" onSubmit={handleResetSubmit}>
          <label className="field">
            <span>Nueva contraseña</span>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Mínimo 6 caracteres"
              autoComplete="new-password"
              minLength={6}
              required
            />
          </label>
          <label className="field">
            <span>Confirmar nueva contraseña</span>
            <input
              type="password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repite la contraseña"
              autoComplete="new-password"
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
            {submitting ? 'Guardando...' : 'Guardar nueva contraseña'}
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => switchMode('login')}
          >
            Cancelar
          </button>
        </form>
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
        {notice && (
          <p className="feedback ok" role="status" style={{ marginBottom: '1rem' }}>
            {notice}
          </p>
        )}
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
        <div className="actions-row" style={{ justifyContent: 'flex-start', marginTop: 0 }}>
          <button
            type="button"
            className="btn btn-secondary"
            disabled={submitting}
            onClick={() => switchMode('reset')}
          >
            Cambiar contraseña
          </button>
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
                setError(formatError(err, 'No se pudo cerrar sesión.'));
              } finally {
                setSubmitting(false);
              }
            }}
          >
            Cerrar sesión
          </button>
        </div>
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
      } else if (mode === 'register') {
        const result = await signUpWithEmail({ email, password, displayName });
        if (!result.session) {
          setNotice('Cuenta creada. Revisa tu correo para confirmar la dirección antes de entrar.');
        }
      } else if (mode === 'forgot') {
        await sendPasswordResetEmail(email);
        setNotice(
          'Si el correo existe, te enviamos un enlace para restablecer tu contraseña. Revisa también spam.',
        );
      }
    } catch (err: unknown) {
      setError(formatError(err, 'Error de autenticación.'));
    } finally {
      setSubmitting(false);
    }
  };

  const authArtBg = `url(${import.meta.env.BASE_URL}images/tavern-table.jpg)`;

  return (
    <section className="auth-shell">
      <div
        className="auth-art"
        style={{ backgroundImage: authArtBg }}
        role="img"
        aria-label="Mesa iluminada por una vela con diario de campaña, brújula y dado de 20 caras"
      >
        <div className="auth-art-copy">
          <span className="hero-kicker">The Last Tavern</span>
          <h3>Tu asiento junto al fuego</h3>
          <p>
            Retoma tu campaña, consulta el inventario de tu héroe y sigue la crónica donde la
            dejaste.
          </p>
        </div>
      </div>

      <div className="auth-body">
        <div className="section-header" style={{ marginBottom: 0 }}>
          <h2>
            {mode === 'login'
              ? 'Entrar a la taberna'
              : mode === 'register'
                ? 'Crear cuenta'
                : 'Recuperar contraseña'}
          </h2>
          <div className="tab-group" role="tablist" aria-label="Modo de acceso">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'login' || mode === 'forgot'}
              className={`tab-btn ${mode === 'login' || mode === 'forgot' ? 'active' : ''}`}
              onClick={() => switchMode('login')}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'register'}
              className={`tab-btn ${mode === 'register' ? 'active' : ''}`}
              onClick={() => switchMode('register')}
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

        {mode !== 'forgot' && (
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
        )}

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
              : mode === 'register'
                ? 'Crear cuenta'
                : 'Enviar enlace de recuperación'}
        </button>

        {mode === 'login' && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => switchMode('forgot')}
          >
            ¿Olvidaste tu contraseña?
          </button>
        )}

        {mode === 'forgot' && (
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => switchMode('login')}
          >
            Volver a iniciar sesión
          </button>
        )}
      </form>
      </div>
    </section>
  );
}
