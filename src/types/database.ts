export type CampaignStatus = 'lobby' | 'active' | 'paused' | 'archived';
export type CampaignRole = 'owner' | 'player';
export type MemberStatus = 'active' | 'absent' | 'left';
export type AbsenceBehavior = 'defensive' | 'skip';
export type MessageRole = 'player' | 'dm' | 'system' | 'dice' | 'event';
export type MessageStatus = 'pending' | 'processed' | 'failed';
export type DieType = 'd4' | 'd6' | 'd8' | 'd10' | 'd12' | 'd20' | 'd100';
export type RollOutcome =
  | 'success'
  | 'failure'
  | 'critical_success'
  | 'critical_failure'
  | 'neutral';

export interface Dnd5eAbilityScores {
  str: number;
  dex: number;
  con: number;
  int: number;
  wis: number;
  cha: number;
}

export interface Profile {
  id: string;
  display_name: string;
  avatar_url: string | null;
  active_character_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Campaign {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  ruleset: 'dnd5e';
  status: CampaignStatus;
  max_players: number;
  current_turn_number: number;
  created_at: string;
  updated_at: string;
}

export interface CampaignMember {
  campaign_id: string;
  user_id: string;
  role: CampaignRole;
  status: MemberStatus;
  absence_behavior: AbsenceBehavior;
  joined_at: string;
  last_seen_at: string;
}

export interface Character {
  id: string;
  campaign_id: string | null;
  owner_id: string;
  name: string;
  race: string;
  class_name: string;
  level: number;
  background: string;
  alignment: string;
  hp_current: number;
  hp_max: number;
  hp_temp: number;
  armor_class: number;
  initiative_bonus: number;
  speed: number;
  proficiency_bonus: number;
  xp: number;
  is_alive: boolean;
  stats: Dnd5eAbilityScores;
  skills: Record<string, boolean | number>;
  spells: unknown[];
  conditions: string[];
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ChatMessage {
  id: string;
  campaign_id: string;
  sender_id: string | null;
  character_id: string | null;
  role: MessageRole;
  content: string;
  status: MessageStatus;
  idempotency_key: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export interface CampaignState {
  campaign_id: string;
  version: number;
  last_event_sequence: number;
  current_location: string;
  active_enemies: unknown[];
  active_conditions: string[];
  combat_state: Record<string, unknown> | null;
  party_summary: Record<string, unknown>;
  updated_at: string;
}

export interface CampaignEvent {
  id: string;
  campaign_id: string;
  sequence_number: number;
  event_type: string;
  actor_user_id: string | null;
  actor_character_id: string | null;
  message_id: string | null;
  payload: Record<string, unknown>;
  summary: string;
  is_public: boolean;
  created_at: string;
}

export interface CreateCampaignResult {
  campaign_id: string;
  invite_code: string;
}

export interface JoinCampaignResult {
  campaign_id: string;
  already_member: boolean;
}

export interface MessageReaction {
  id: string;
  campaign_id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface CharacterInventoryItem {
  id: string;
  character_id: string;
  item_name: string;
  quantity: number;
  weight: number;
  description: string;
  equipped: boolean;
}
