import { requireSupabaseClient } from '@/services/supabase';
import type {
  CampaignEvent,
  CampaignMember,
  CampaignState,
  Character,
  CharacterInventoryItem,
  ChatMessage,
  MessageReaction,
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

async function extractFunctionError(error: unknown): Promise<Error> {
  if (error && typeof error === 'object' && 'context' in error) {
    const context = (error as { context?: Response }).context;
    if (context && typeof context.json === 'function') {
      try {
        const body = (await context.clone().json()) as { error?: string; message?: string };
        const msg = body?.error || body?.message;
        if (typeof msg === 'string' && msg.trim()) {
          return new Error(msg.trim());
        }
      } catch {
        // Fallback to raw text below.
      }
      try {
        const text = await context.text();
        if (text.trim()) {
          return new Error(text.trim().slice(0, 300));
        }
      } catch {
        // Fallback to original error message.
      }
    }
  }
  return error instanceof Error ? error : new Error('Edge Function error');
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
  if (error) throw await extractFunctionError(error);
  return data as { ok: boolean; narration?: string; error?: string };
}

export async function requestCampaignSummary(campaignId: string): Promise<{ summary: string }> {
  const client = requireSupabaseClient();
  const { data, error } = await client.functions.invoke('campaign-summary', {
    body: { campaignId },
  });
  if (error) throw await extractFunctionError(error);
  return data as { summary: string };
}

export async function sendGroupMessage(input: {
  campaignId: string;
  senderId: string;
  characterId: string | null;
  content: string;
  idempotencyKey: string;
}): Promise<ChatMessage> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('messages')
    .insert({
      campaign_id: input.campaignId,
      sender_id: input.senderId,
      character_id: input.characterId,
      role: 'player',
      content: input.content,
      status: 'processed',
      idempotency_key: `group:${input.idempotencyKey}`,
    })
    .select('*')
    .single();

  if (error) throw error;
  return data as ChatMessage;
}

export async function listMessageReactions(campaignId: string): Promise<MessageReaction[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('message_reactions')
    .select('*')
    .eq('campaign_id', campaignId)
    .order('created_at', { ascending: true });

  if (error) {
    // Gracefully return empty if migration 0005 hasn't been executed yet.
    return [];
  }
  return (data ?? []) as MessageReaction[];
}

export async function toggleMessageReaction(input: {
  campaignId: string;
  messageId: string;
  userId: string;
  emoji: string;
  existingReactionId?: string;
}): Promise<'added' | 'removed'> {
  const client = requireSupabaseClient();
  if (input.existingReactionId) {
    const { error } = await client
      .from('message_reactions')
      .delete()
      .eq('id', input.existingReactionId);
    if (error) throw error;
    return 'removed';
  }

  const { error } = await client.from('message_reactions').insert({
    campaign_id: input.campaignId,
    message_id: input.messageId,
    user_id: input.userId,
    emoji: input.emoji,
  });
  if (error) throw error;
  return 'added';
}

export async function listCampaignInventory(
  characterIds: string[],
): Promise<CharacterInventoryItem[]> {
  if (characterIds.length === 0) return [];
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('character_inventory')
    .select('id, character_id, item_name, quantity, weight, description, equipped')
    .in('character_id', characterIds)
    .order('item_name', { ascending: true });

  if (error) return [];
  return (data ?? []) as CharacterInventoryItem[];
}

export async function addInventoryItem(input: {
  characterId: string;
  itemName: string;
  quantity?: number;
  weight?: number;
  description?: string;
  equipped?: boolean;
}): Promise<CharacterInventoryItem> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('character_inventory')
    .insert({
      character_id: input.characterId,
      item_name: input.itemName.trim(),
      quantity: Math.max(1, Math.floor(input.quantity ?? 1)),
      weight: Math.max(0, Number(input.weight ?? 0)),
      description: input.description?.trim() ?? '',
      equipped: Boolean(input.equipped),
    })
    .select('id, character_id, item_name, quantity, weight, description, equipped')
    .single();

  if (error) throw error;
  return data as CharacterInventoryItem;
}

export async function updateInventoryItem(
  itemId: string,
  patch: { quantity?: number; equipped?: boolean },
): Promise<CharacterInventoryItem> {
  const client = requireSupabaseClient();
  const payload: Record<string, unknown> = {};
  if (typeof patch.quantity === 'number') {
    payload.quantity = Math.max(0, Math.floor(patch.quantity));
  }
  if (typeof patch.equipped === 'boolean') {
    payload.equipped = patch.equipped;
  }

  const { data, error } = await client
    .from('character_inventory')
    .update(payload)
    .eq('id', itemId)
    .select('id, character_id, item_name, quantity, weight, description, equipped')
    .single();

  if (error) throw error;
  return data as CharacterInventoryItem;
}

export async function deleteInventoryItem(itemId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('character_inventory').delete().eq('id', itemId);
  if (error) throw error;
}
