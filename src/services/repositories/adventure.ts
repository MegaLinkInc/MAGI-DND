import { requireSupabaseClient } from '@/services/supabase';
import type {
  CampaignEvent,
  CampaignMember,
  CampaignState,
  Character,
  ChatMessage,
} from '@/types/database';

export async function listCampaignMessages(campaignId: string): Promise<ChatMessage[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('messages')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: true })
    .limit(100);

  if (error) throw error;
  return (data ?? []) as ChatMessage[];
}

export async function getCampaignState(campaignId: string): Promise<CampaignState | null> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('campaign_state')
    .select('*')
    .eq('campaign_id', campaignId)
    .maybeSingle();

  if (error) throw error;
  return (data as CampaignState | null) ?? null;
}

export async function listCampaignMembers(campaignId: string): Promise<CampaignMember[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('campaign_members')
    .select('*')
    .eq('campaign_id', campaignId)
    .neq('status', 'left');

  if (error) throw error;
  return (data ?? []) as CampaignMember[];
}

export async function listCampaignEvents(campaignId: string): Promise<CampaignEvent[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('campaign_events')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('sequence_number', { ascending: false })
    .limit(50);

  if (error) throw error;
  return (data ?? []) as CampaignEvent[];
}

export async function listCampaignCharacters(campaignId: string): Promise<Character[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('characters')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Character[];
}

export async function createCharacter(input: {
  campaignId: string;
  ownerId: string;
  name: string;
  race: string;
  className: string;
  level: number;
  hpMax: number;
  armorClass: number;
  stats: Character['stats'];
}): Promise<Character> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('characters')
    .insert({
      campaign_id: input.campaignId,
      owner_id: input.ownerId,
      name: input.name.trim(),
      race: input.race.trim(),
      class_name: input.className.trim(),
      level: input.level,
      hp_current: input.hpMax,
      hp_max: input.hpMax,
      armor_class: input.armorClass,
      proficiency_bonus: Math.floor((input.level - 1) / 4) + 2,
      stats: input.stats,
    })
    .select('*')
    .single();

  if (error) throw error;
  return data as Character;
}

export async function updateAbsenceBehavior(
  campaignId: string,
  userId: string,
  behavior: 'defensive' | 'skip',
): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client
    .from('campaign_members')
    .update({ absence_behavior: behavior, last_seen_at: new Date().toISOString() })
    .eq('campaign_id', campaignId)
    .eq('user_id', userId);

  if (error) throw error;
}

export async function submitPlayerAction(input: {
  campaignId: string;
  characterId: string | null;
  actionText: string;
  idempotencyKey: string;
}): Promise<{ ok: boolean; narration?: string; error?: string }> {
  const client = requireSupabaseClient();
  const { data, error } = await client.functions.invoke('process-action', {
    body: input,
  });
  if (error) throw error;
  return data as { ok: boolean; narration?: string; error?: string };
}

export async function requestCampaignSummary(campaignId: string): Promise<{ summary: string }> {
  const client = requireSupabaseClient();
  const { data, error } = await client.functions.invoke('campaign-summary', {
    body: { campaignId },
  });
  if (error) throw error;
  return data as { summary: string };
}
