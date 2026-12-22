import { describe, expect, it } from 'vitest';
import { getRouteHash, parseHashRoute } from '@/app/router';
import { getPublicAppConfig } from '@/services/env';

describe('hash router', () => {
  it('defaults empty or unknown hashes to landing', () => {
    expect(parseHashRoute('')).toEqual({ name: 'landing' });
    expect(parseHashRoute('#/unknown')).toEqual({ name: 'landing' });
  });

  it('parses known routes and strips query strings', () => {
    expect(parseHashRoute('#/auth')).toEqual({ name: 'auth' });
    expect(parseHashRoute('#/campaigns?invite=ABC123')).toEqual({ name: 'campaigns' });
    expect(parseHashRoute('#/status')).toEqual({ name: 'status' });
  });

  it('returns canonical hashes for route names', () => {
    expect(getRouteHash('landing')).toBe('#/');
    expect(getRouteHash('auth')).toBe('#/auth');
    expect(getRouteHash('campaigns')).toBe('#/campaigns');
    expect(getRouteHash('status')).toBe('#/status');
  });
});

describe('public app config', () => {
  it('reports unconfigured when Supabase keys are missing', () => {
    const config = getPublicAppConfig({ BASE_URL: '/MAGI-DND/' });
    expect(config.isSupabaseConfigured).toBe(false);
    expect(config.basePath).toBe('/MAGI-DND/');
  });

  it('reports configured when URL and anon key are present', () => {
    const config = getPublicAppConfig({
      VITE_SUPABASE_URL: 'https://zfuurwypueuwffadqmuf.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'public-anon-key',
      BASE_URL: '/MAGI-DND/',
    });
    expect(config.isSupabaseConfigured).toBe(true);
    expect(config.supabaseUrl).toBe('https://zfuurwypueuwffadqmuf.supabase.co');
  });
});
