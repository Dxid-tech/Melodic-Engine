export type Language = 'es' | 'en';
export type NavTab = 'home' | 'search' | 'library' | 'settings';
export type PlatformId =
  | 'youtube'
  | 'soundcloud'
  | 'spotify'
  | 'deezer'
  | 'yandex'
  | 'vk'
  | 'radio'
  | 'all';
export type LibrarySubtab = 'all' | 'playlists' | 'albums' | 'artists';
export type SearchChip = 'all' | 'tracks' | 'albums' | 'artists' | 'playlists';
export type SortMode = 'recent' | 'alpha' | 'count';
export type RepeatMode = 'off' | 'all' | 'one';
export type MiniPlayerStyle = 'pill' | 'standard' | 'minimal' | 'deck';
export type PlayerLayout = 'standard' | 'vinyl' | 'big';
export type PlayerBackground = 'none' | 'tint' | 'unified' | 'cover' | 'color';
export type AudioQuality = 'low' | 'medium' | 'high' | 'max';
export type RestoreMode = 'nothing' | 'track' | 'queue' | 'both';
export type EqPresetId = 'flat' | 'bass' | 'pop' | 'rock' | 'electronic' | 'vocal' | 'jazz' | 'custom';

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  platform: 'youtube' | 'soundcloud' | 'spotify' | 'deezer' | 'vk' | 'yandex' | 'radio' | 'local';
  cover?: string;
  duration: number;
  youtubeId?: string | null;
  src: string;
  year?: string;
  genre?: string;
  mime?: string;
  codec?: string;
}

export interface Playlist {
  id: string;
  name: string;
  desc?: string;
  tracks: Track[];
  created: number;
}

export interface ImportedArtist {
  id: string;
  name: string;
  genre?: string;
  cover?: string;
  addedAt: number;
}

export interface UserProfile {
  name: string;
  handle: string;
  tags: string;
}

export interface YouTubeAccount {
  email?: string;
  name?: string;
  photoUrl?: string;
  provider?: string;
  connectedAt: number;
}

export type SettingsSubpageKey =
  | 'edit_profile'
  | 'security'
  | 'privacy'
  | 'subscription'
  | 'taste'
  | 'statistics'
  | 'notifications'
  | 'general'
  | 'audio'
  | 'cache'
  | 'proxy'
  | 'view'
  | 'player'
  | 'miniplayer'
  | 'customization'
  | 'import_menu';
