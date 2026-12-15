export type UserStatus = 'online' | 'away' | 'dnd' | 'invisible' | 'offline' | 'playing';

export interface Profile {
  id: string;
  handle: string;
  display_name: string;
  avatar_url: string | null;
  status: UserStatus;
  custom_status: string | null;
  playing_game?: string | null;
  bio: string | null;
  pts_balance: number;
  points_balance?: number;
  last_daily_claim_at: string | null;
  daily_streak_days?: number;
  streak_week_start?: string | null;
  last_claim_date?: string | null;
  active_theme: string;
  active_frame?: string | null;
  active_title?: string | null;
  profile_track_id?: string | null;
  steam_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProfileQuote {
  id: string;
  profile_id: string;
  author_id: string | null;
  quote_text: string;
  created_at: string;
  author?: Profile | null;
}

export type FriendshipStatus = 'pending' | 'accepted' | 'blocked';

export interface Friendship {
  id: string;
  requester_id: string;
  addressee_id: string;
  status: FriendshipStatus;
  created_at: string;
  updated_at: string;
  requester?: Profile;
  addressee?: Profile;
}

export type RoomType = 'dm' | 'group';

export interface Room {
  id: string;
  name: string | null;
  type: RoomType;
  created_by: string | null;
  avatar_url: string | null;
  gauss_auto_enabled?: boolean;
  gauss_last_auto_at?: string | null;
  created_at: string;
}

export type MessageType = 'text' | 'image' | 'sticker' | 'meme' | 'system' | 'bet' | 'track' | 'audio';

export interface Message {
  id: string;
  room_id: string;
  sender_id: string | null;
  content: string | null;
  message_type: MessageType;
  attachment_url: string | null;
  metadata: Record<string, unknown>;
  reply_to_id: string | null;
  edited_at: string | null;
  expires_at?: string | null;
  created_at: string;
}

export interface Track {
  id: string;
  uploader_id: string | null;
  title: string;
  artist: string;
  duration_sec: number;
  source_url: string;
  cover_url: string | null;
  is_public: boolean;
  plays_count: number;
  created_at: string;
}

export interface Playlist {
  id: string;
  owner_id: string;
  title: string;
  description: string | null;
  cover_url: string | null;
  is_public: boolean;
  created_at: string;
}

export type UserGameStatus = 'playing' | 'completed' | 'wishlist' | 'dropped';

export interface UserGame {
  id: string;
  user_id: string;
  title: string;
  platform: string | null;
  status: UserGameStatus;
  hours_played: number;
  rating: number | null;
  cover_url: string | null;
  is_favorite: boolean;
  created_at: string;
}

export type BetStatus = 'open' | 'accepted' | 'settled' | 'refunded' | 'cancelled';

export interface Bet {
  id: string;
  room_id: string | null;
  creator_id: string;
  opponent_id: string | null;
  title: string;
  amount: number;
  status: BetStatus;
  winner_id: string | null;
  expires_at: string;
  settled_at: string | null;
  created_at: string;
}

export type MissionKind = 'auto' | 'game';
export type AutoMissionRule = 'send_meme' | 'react_message' | 'start_stream' | 'voice_chat';

export interface Mission {
  id: string;
  user_id: string;
  room_id?: string | null;
  code: string;
  title: string;
  description: string | null;
  reward_pts: number;
  progress: number;
  target: number;
  reward_claimed?: boolean;
  completed_at: string | null;
  mission_date: string;
  kind?: MissionKind;
  auto_rule?: AutoMissionRule | null;
  claimed_by?: string | null;
  claimed_by_handle?: string | null;
  ai_verdict?: string | null;
  expires_at?: string | null;
}

export interface AvatarHistoryItem {
  id: string;
  user_id: string;
  avatar_url: string;
  is_current: boolean;
  deactivated_at: string | null;
  created_at: string;
}

export type StickerOrMemeKind = 'sticker' | 'meme';

export interface StickerOrMeme {
  id: string;
  owner_id: string | null;
  room_id: string | null;
  title: string;
  kind: StickerOrMemeKind;
  image_url: string;
  is_shared: boolean;
  tags?: string[];
  created_at: string;
}

export interface MessageReaction {
  id: string;
  message_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface RoomMember {
  room_id: string;
  user_id: string;
  role: 'owner' | 'admin' | 'member';
  last_read_at: string;
  joined_at: string;
  profile?: Profile;
}

export type GameInviteChoice = 'join' | 'later' | 'pass';

export interface GameInviteMetadata {
  kind: 'game_invite';
  game_title: string;
  mode?: string;
  max_players?: number;
  responses?: Record<string, GameInviteChoice>;
}

export interface RoomWithMeta extends Room {
  topic?: string | null;
  unread_count: number;
  members: RoomMember[];
}

export interface MessageWithMeta extends Message {
  sender?: Profile | null;
  reactions: MessageReaction[];
  reply_to?: Message | null;
}

export interface DailyCoopGame {
  id: string;
  game_date: string;
  title: string;
  genre: string | null;
  max_players: number;
  description: string | null;
  image_url: string | null;
  cover_url?: string | null;
  external_url: string | null;
  created_at: string;
}

export type ShopCategory =
  | 'nick_color'
  | 'avatar_frame'
  | 'profile_bg'
  | 'message_fx'
  | 'custom_prefix'
  | 'self_challenge_pass'
  | 'entrance_banner'
  | 'custom_title'
  | 'title_style'
  | 'visualizer_fx';

export interface PtsLedgerEntry {
  id: string;
  user_id: string;
  delta: number;
  balance_after: number;
  reason: string;
  ref_id: string | null;
  created_at: string;
}

export type RoomEffectId =
  | 'snow'
  | 'autumn'
  | 'spring'
  | 'summer'
  | 'rain'
  | 'matrix';

export type PenaltyType =
  | 'forced_title'
  | 'sticker_mute'
  | 'kick_stun'
  | 'duct_tape';

export interface UserPurchase {
  id: string;
  user_id: string;
  item_id: string;
  category: ShopCategory;
  payload: Record<string, unknown>;
  expires_at: string;
  created_at: string;
}

export interface RoomEffect {
  id: string;
  room_id: string;
  effect_id: RoomEffectId;
  applied_by: string | null;
  expires_at: string;
  created_at: string;
}

export interface UserPenalty {
  id: string;
  target_user_id: string;
  applied_by: string | null;
  room_id: string | null;
  penalty_type: PenaltyType;
  payload: Record<string, unknown>;
  expires_at: string;
  created_at: string;
}
