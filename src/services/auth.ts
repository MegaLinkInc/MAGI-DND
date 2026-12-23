import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient, requireSupabaseClient } from '@/services/supabase';

export interface AuthCredentials {
  email: string;
  password: string;
  displayName?: string;
}

export async function getCurrentSession(): Promise<Session | null> {
  const client = getSupabaseClient();
  if (!client) {
    return null;
  }
  const { data, error } = await client.auth.getSession();
  if (error) {
    throw error;
  }
  return data.session;
}

export async function signInWithEmail(email: string, password: string): Promise<Session | null> {
  const client = requireSupabaseClient();
  const { data, error } = await client.auth.signInWithPassword({
    email: email.trim(),
    password,
  });
  if (error) {
    throw error;
  }
  return data.session;
}

export async function signUpWithEmail({
  email,
  password,
  displayName,
}: AuthCredentials): Promise<{ user: User | null; session: Session | null }> {
  const client = requireSupabaseClient();
  const trimmedName = displayName?.trim() || email.split('@')[0] || 'Aventurero';

  const redirectTo =
    typeof window !== 'undefined'
      ? `${window.location.origin}${import.meta.env.BASE_URL ?? '/'}`
      : undefined;

  const { data, error } = await client.auth.signUp({
    email: email.trim(),
    password,
    options: {
      emailRedirectTo: redirectTo,
      data: {
        display_name: trimmedName,
      },
    },
  });

  if (error) {
    throw error;
  }

  return {
    user: data.user,
    session: data.session,
  };
}

export async function sendPasswordResetEmail(email: string): Promise<void> {
  const client = requireSupabaseClient();
  const redirectTo =
    typeof window !== 'undefined'
      ? `${window.location.origin}${import.meta.env.BASE_URL ?? '/'}#/auth`
      : undefined;

  const { error } = await client.auth.resetPasswordForEmail(email.trim(), {
    redirectTo,
  });
  if (error) {
    throw error;
  }
}

export async function updatePassword(newPassword: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.auth.updateUser({
    password: newPassword,
  });
  if (error) {
    throw error;
  }
}

export async function signOut(): Promise<void> {
  const client = getSupabaseClient();
  if (!client) {
    return;
  }
  const { error } = await client.auth.signOut();
  if (error) {
    throw error;
  }
}

export function onAuthStateChange(
  callback: (session: Session | null, event: string) => void,
): () => void {
  const client = getSupabaseClient();
  if (!client) {
    return () => {};
  }
  const { data } = client.auth.onAuthStateChange((event, session) => {
    callback(session, event);
  });
  return () => data.subscription.unsubscribe();
}
