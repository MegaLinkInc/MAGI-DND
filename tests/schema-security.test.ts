import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const migrationPath = resolve(process.cwd(), 'supabase/migrations/0001_initial_schema.sql');
const sql = readFileSync(migrationPath, 'utf8');

const CORE_TABLES = [
  'profiles',
  'campaigns',
  'campaign_members',
  'campaign_settings',
  'campaign_invitations',
  'characters',
  'character_inventory',
  'messages',
  'campaign_events',
  'campaign_state',
  'campaign_snapshots',
  'dice_rolls',
  'memory_summaries',
  'world_entities',
  'world_relationships',
  'campaign_secrets',
  'quests',
];

describe('0001_initial_schema.sql security invariants', () => {
  it('enables RLS on every core table', () => {
    for (const table of CORE_TABLES) {
      expect(sql).toContain(`alter table public.${table} enable row level security;`);
    }
  });

  it('defines zero client policies for campaign_secrets', () => {
    expect(sql).not.toMatch(/on public\.campaign_secrets for (select|insert|update|delete)/i);
  });

  it('restricts player message inserts to role=player only', () => {
    expect(sql).toMatch(/create policy "messages_insert_player_only"/);
    expect(sql).toMatch(/role = 'player'/);
  });

  it('revokes commit_dm_turn_tx from public/anon/authenticated and grants only to service_role', () => {
    expect(sql).toMatch(/from public, anon, authenticated;/);
    expect(sql).toMatch(/to service_role;/);
  });

  it('exposes transactional RPCs for campaign creation and join', () => {
    expect(sql).toContain('create or replace function public.create_campaign_tx');
    expect(sql).toContain('create or replace function public.join_campaign_by_code_tx');
  });

  it('publishes only public multiplayer tables to supabase_realtime', () => {
    expect(sql).toContain('alter publication supabase_realtime add table public.messages;');
    expect(sql).toContain('alter publication supabase_realtime add table public.campaign_state;');
    expect(sql).toContain('alter publication supabase_realtime add table public.campaign_members;');
    expect(sql).not.toContain('add table public.campaign_secrets');
  });
});
