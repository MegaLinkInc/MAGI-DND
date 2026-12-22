import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { getPublicAppConfig } from '@/services/env';

let cachedClient: SupabaseClient | null = null;

/**
 * Returns the shared Supabase client using ONLY public anon/publishable credentials.
 * Returns null when environment variables are not configured so the UI can degrade cleanly.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (cachedClient) {
    return cachedClient;
  }

  const config = getPublicAppConfig();
  if (!config.isSupabaseConfigured) {
    return null;
  }

  cachedClient = createClient(config.supabaseUrl, config.supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });

  return cachedClient;
}

export function requireSupabaseClient(): SupabaseClient {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Supabase no está configurado. Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.',
    );
  }
  return client;
}
