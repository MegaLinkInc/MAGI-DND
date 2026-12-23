import { requireSupabaseClient } from '@/services/supabase';
import type {
  Campaign,
  CampaignStatus,
  CreateCampaignResult,
  JoinCampaignResult,
} from '@/types/database';

export interface CampaignInvitation {
  id: string;
  campaign_id: string;
  code: string;
  max_uses: number | null;
  uses_count: number;
  expires_at: string | null;
  revoked_at: string | null;
  created_at: string;
}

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

export async function getCampaign(campaignId: string): Promise<Campaign | null> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('campaigns')
    .select('*')
    .eq('id', campaignId)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return (data as Campaign | null) ?? null;
}

export async function listCampaignInvitations(campaignId: string): Promise<CampaignInvitation[]> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('campaign_invitations')
    .select('*')
    .eq('campaign_id', campaignId)
    .is('revoked_at', null)
    .order('created_at', { ascending: false });

  if (error) {
    // Non-owners cannot read invitations due to RLS; return empty list cleanly.
    return [];
  }

  return (data ?? []) as CampaignInvitation[];
}

export async function updateCampaignStatus(
  campaignId: string,
  status: CampaignStatus,
): Promise<Campaign> {
  const client = requireSupabaseClient();
  const { data, error } = await client
    .from('campaigns')
    .update({ status })
    .eq('id', campaignId)
    .select('*')
    .single();

  if (error) {
    throw error;
  }

  return data as Campaign;
}

export async function deleteCampaign(campaignId: string): Promise<void> {
  const client = requireSupabaseClient();
  const { error } = await client.from('campaigns').delete().eq('id', campaignId);
  if (error) {
    throw error;
  }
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
