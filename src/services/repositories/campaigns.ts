import { requireSupabaseClient } from '@/services/supabase';
import type {
  Campaign,
  CreateCampaignResult,
  JoinCampaignResult,
} from '@/types/database';

export async function listMyCampaigns(): Promise<Campaign[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('campaigns')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    throw error;
  }

  return (data ?? []) as Campaign[];
}

export async function createCampaign(input: {
  title: string;
  description?: string;
  maxPlayers?: number;
}): Promise<CreateCampaignResult> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc('create_campaign_tx', {
    p_title: input.title,
    p_description: input.description ?? '',
    p_max_players: input.maxPlayers ?? 6,
  });

  if (error) {
    throw error;
  }

  return data as CreateCampaignResult;
}

export async function joinCampaignByCode(code: string): Promise<JoinCampaignResult> {
  const client = requireSupabaseClient();
  const { data, error } = await client.rpc('join_campaign_by_code_tx', {
    p_code: code.trim().toUpperCase(),
  });

  if (error) {
    throw error;
  }

  return data as JoinCampaignResult;
}
