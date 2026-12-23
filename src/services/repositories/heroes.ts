import { requireSupabaseClient } from '@/services/supabase';
import type { Campaign, Character, Profile } from '@/types/database';

export interface HeroLockStatus {
  isLocked: boolean;
  campaignId: string | null;
  campaignTitle: string | null;
  reason: string;
}

/**
 * Pure invariant helper: a character is trapped ("atrapado") if and only if
 * it belongs to a campaign whose status is NOT 'archived'.
 */
export function getHeroLockStatus(
  character: Pick<Character, 'name' | 'campaign_id'>,
  campaigns: Array<Pick<Campaign, 'id' | 'title' | 'status'>>,
): HeroLockStatus {
  if (!character.campaign_id) {
    return {
      isLocked: false,
      campaignId: null,
      campaignTitle: null,
      reason: `${character.name} está libre en la taberna.`,
    };
  }

  const current = campaigns.find((c) => c.id === character.campaign_id);
  if (!current) {
    return {
      isLocked: true,
      campaignId: character.campaign_id,
      campaignTitle: null,
      reason: `${character.name} está en otra campaña activa.`,
    };
  }

  if (current.status === 'archived') {
    return {
      isLocked: false,
      campaignId: current.id,
      campaignTitle: current.title,
      reason: `${character.name} terminó "${current.title}" y puede viajar a otra campaña.`,
    };
  }

  return {
    isLocked: true,
    campaignId: current.id,
    campaignTitle: current.title,
    reason: `${character.name} está atrapado en "${current.title}" hasta que finalice.`,
  };
}

export async function getMyProfile(userId: string): Promise<Profile | null> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .maybeSingle();

  if (error) return null;
  return (data as Profile | null) ?? null;
}

export async function listMyCharacters(userId: string): Promise<Character[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('characters')
    .select('*')
    .eq('owner_id', userId)
    .order('created_at', { ascending: true });

  if (error) throw error;
  return (data ?? []) as Character[];
}

export async function setActiveCharacter(userId: string, characterId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client
    .from('profiles')
    .update({ active_character_id: characterId })
    .eq('id', userId);

  if (error) throw error;
}

export async function createTavernHero(input: {
  ownerId: string;
  name: string;
  race: string;
  className: string;
  level?: number;
}): Promise<Character> {
  const client = requireSupabaseClient();
  const level = Math.max(1, Math.min(20, input.level ?? 1));
  const { data, error } = await client
    .from('characters')
    .insert({
      campaign_id: null,
      owner_id: input.ownerId,
      name: input.name.trim(),
      race: input.race.trim(),
      class_name: input.className.trim(),
      level,
      hp_current: 12,
      hp_max: 12,
      armor_class: 13,
      proficiency_bonus: Math.floor((level - 1) / 4) + 2,
      stats: { str: 15, dex: 14, con: 13, int: 12, wis: 10, cha: 8 },
    })
    .select('*')
    .single();

  if (error) throw error;
  const created = data as Character;

  await setActiveCharacter(input.ownerId, created.id).catch(() => {});
  return created;
}

export async function travelCharacterToCampaign(
  characterId: string,
  campaignId: string,
): Promise<{ character_id: string; campaign_id: string; moved: boolean }> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc('travel_character_to_campaign_tx', {
    p_character_id: characterId,
    p_campaign_id: campaignId,
  });

  if (error) throw error;
  return data as { character_id: string; campaign_id: string; moved: boolean };
}
