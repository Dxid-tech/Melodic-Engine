import React, { useEffect, useState } from 'react';
import {
  Ban,
  Clock,
  Download,
  FileUp,
  FolderOpen,
  Heart,
  ImagePlus,
  Link2,
  ListEnd,
  ListPlus,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Share2,
  Trash2,
  User,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { EQ_FREQUENCIES, EQ_PRESETS } from '../lib/audioEngine';
import { fileToCoverDataUrl } from '../lib/audioMetadata';
import { formatTime } from '../lib/importers';
import { translate } from '../i18n';
import type {
  EqPresetId,
  Language,
  PlatformId,
  Playlist,
  Track,
  YouTubeAccount,
} from '../types';

export type ActiveSheet =
  | null
  | 'libPlus'
  | 'playlistModal'
  | 'playlistDetail'
  | 'importLink'
  | 'queue'
  | 'timer'
  | 'eq'
  | 'platform'
  | 'language'
  | 'services'
  | 'youtubeLogin'
  | 'trackContext'
  | 'playerMenu'
  | 'editTrack';

interface SheetShellProps {
  open: boolean;
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}

const SheetShell: React.FC<SheetShellProps> = ({ open, title, onClose, children }) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[65] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/70 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="relative z-10 w-full sm:max-w-lg max-h-[85vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-white/15 shadow-2xl overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1 bg-zinc-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
          <h2 className="font-display text-lg font-bold text-white truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
};

interface SheetsAndModalsProps {
  activeSheet: ActiveSheet;
  lang: Language;
  accentColor: string;
  platform: PlatformId;
  playlists: Playlist[];
  selectedPlaylist: Playlist | null;
  pendingTrackForPlaylist: Track | null;
  contextTrack: Track | null;
  currentTrack: Track | null;
  queue: Track[];
  currentIndex: number;
  likedTrackIds: Set<string>;
  connectedServices: string[];
  youtubeAccount: YouTubeAccount | null;
  youtubeSignedIn: boolean;
  youtubeSyncing: boolean;
  youtubeSyncError: string | null;
  youtubeApiKey: string;
  sleepLabel: string | null;
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: number[];
  eqPreamp: number;
  onClose: () => void;
  onOpenSheet: (s: ActiveSheet) => void;
  onCreatePlaylist: (name: string, desc: string) => void;
  onAddTrackToExistingPlaylist: (playlistId: string, track: Track) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onPlayQueue: (tracks: Track[], idx: number) => void;
  onJumpToQueueIndex: (idx: number) => void;
  onTriggerFileImport: () => void;
  onTriggerArtistsCsvImport: () => void;
  onTriggerAudioImport: () => void;
  onTriggerAudioFolderImport: () => void;
  onComposeQuickMix: () => void;
  importLinkError: string | null;
  onImportLink: (url: string, title?: string, artist?: string) => Promise<void>;
  onSelectTimer: (minutes: number | 'end' | 'off') => void;
  onToggleEqEnabled: (on: boolean) => void;
  onSelectEqPreset: (p: EqPresetId) => void;
  onChangeEqBand: (idx: number, val: number) => void;
  onChangeEqPreamp: (db: number) => void;
  onSelectPlatform: (p: PlatformId) => void;
  onSelectLanguage: (l: Language) => void;
  onToggleService: (s: string) => void;
  onGoogleSignInYouTube: () => Promise<void>;
  onSyncYouTubeLibrary: () => Promise<void>;
  onSignOutYoutube: () => void;
  onSaveYoutubeApiKey: (key: string) => void;
  onContextPlayNext: (t: Track) => void;
  onContextToQueue: (t: Track) => void;
  onContextLike: (t: Track) => void;
  onContextDownload: (t: Track) => void;
  onContextGoArtist: (t: Track) => void;
  onContextTaste: (t: Track) => void;
  onContextNotInterested: (t: Track) => void;
  onContextShare: (t: Track) => void;
  onContextAddToPlaylist: (t: Track) => void;
  onSaveTrackEdits: (trackId: string, patch: Partial<Track>) => void;
}

export const SheetsAndModals: React.FC<SheetsAndModalsProps> = ({
  activeSheet,
  lang,
  accentColor,
  platform,
  playlists,
  selectedPlaylist,
  pendingTrackForPlaylist,
  contextTrack,
  currentTrack,
  queue,
  currentIndex,
  likedTrackIds,
  connectedServices,
  youtubeAccount,
  youtubeSignedIn,
  youtubeSyncing,
  youtubeSyncError,
  youtubeApiKey,
  sleepLabel,
  eqEnabled,
  eqPreset,
  eqGains,
  eqPreamp,
  onClose,
  onOpenSheet,
  onCreatePlaylist,
  onAddTrackToExistingPlaylist,
  onRemoveTrackFromPlaylist,
  onDeletePlaylist,
  onPlayQueue,
  onJumpToQueueIndex,
  onTriggerFileImport,
  onTriggerArtistsCsvImport,
  onTriggerAudioImport,
  onTriggerAudioFolderImport,
  onComposeQuickMix,
  importLinkError,
  onImportLink,
  onSelectTimer,
  onToggleEqEnabled,
  onSelectEqPreset,
  onChangeEqBand,
  onChangeEqPreamp,
  onSelectPlatform,
  onSelectLanguage,
  onToggleService,
  onGoogleSignInYouTube,
  onSyncYouTubeLibrary,
  onSignOutYoutube,
  onSaveYoutubeApiKey,
  onContextPlayNext,
  onContextToQueue,
  onContextLike,
  onContextDownload,
  onContextGoArtist,
  onContextTaste,
  onContextNotInterested,
  onContextShare,
  onContextAddToPlaylist,
  onSaveTrackEdits,
}) => {
  const es = lang === 'es';
  const [plName, setPlName] = useState('');
  const [plDesc, setPlDesc] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkArtist, setLinkArtist] = useState('');
  const [importingLink, setImportingLink] = useState(false);
  const [signingInYt, setSigningInYt] = useState(false);

  const [ytKeyInput, setYtKeyInput] = useState(youtubeApiKey);

  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editCover, setEditCover] = useState('');
  const [visiblePlaylistCount, setVisiblePlaylistCount] = useState(120);
  const [visibleQueueCount, setVisibleQueueCount] = useState(120);

  useEffect(() => {
    setVisiblePlaylistCount(120);
  }, [activeSheet, selectedPlaylist?.id]);

  useEffect(() => {
    setVisibleQueueCount(120);
  }, [activeSheet, queue.length]);

  useEffect(() => {
    if (activeSheet === 'importLink') {
      setLinkUrl('');
      setLinkTitle('');
      setLinkArtist('');
    }
    if (activeSheet === 'youtubeLogin') {
      setYtKeyInput(youtubeApiKey);
    }
    if (activeSheet === 'editTrack' && currentTrack) {
      setEditTitle(currentTrack.title || '');
      setEditArtist(currentTrack.artist || '');
      setEditAlbum(currentTrack.album || '');
      setEditYear(currentTrack.year || '');
      setEditGenre(currentTrack.genre || '');
      setEditCover(currentTrack.cover || '');
    }
  }, [activeSheet, currentTrack, youtubeAccount, youtubeApiKey]);

  const sheetTitle = (() => {
    switch (activeSheet) {
      case 'libPlus':
        return translate(lang, 'import');
      case 'playlistModal':
        return pendingTrackForPlaylist ? translate(lang, 'addPlaylist') : translate(lang, 'newPlaylist');
      case 'playlistDetail':
        return selectedPlaylist?.name || 'Playlist';
      case 'importLink':
        return translate(lang, 'importLink');
      case 'queue':
        return translate(lang, 'queue');
      case 'timer':
        return translate(lang, 'timer');
      case 'eq':
        return translate(lang, 'equalizer');
      case 'platform':
        return translate(lang, 'platform');
      case 'language':
        return translate(lang, 'language');
      case 'services':
        return translate(lang, 'yourServices');
      case 'youtubeLogin':
        return 'YouTube';
      case 'trackContext':
        return contextTrack?.title || '';
      case 'playerMenu':
        return currentTrack?.title || '';
      case 'editTrack':
        return translate(lang, 'editTrack');
      default:
        return '';
    }
  })();

  const ActionButton = ({
    icon: Icon,
    label,
    sub,
    onClick,
    danger = false,
  }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    sub?: string;
    onClick: () => void;
    danger?: boolean;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-full min-h-[50px] flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-left hover:bg-white/[0.06] transition-colors ${
        danger ? 'text-rose-400' : 'text-zinc-100'
      }`}
    >
      <Icon className="w-5 h-5 shrink-0 opacity-80" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{label}</p>
        {sub && <p className="text-xs text-zinc-400 truncate">{sub}</p>}
      </div>
    </button>
  );

  return (
    <SheetShell open={!!activeSheet} title={sheetTitle} onClose={onClose}>
      {activeSheet === 'libPlus' && (
        <div className="space-y-1">
          <ActionButton
            icon={Plus}
            label={translate(lang, 'newPlaylist')}
            onClick={() => onOpenSheet('playlistModal')}
          />
          <ActionButton
            icon={FileUp}
            label={translate(lang, 'sheetImport')}
            sub="JSON, M3U, M3U8, CSV"
            onClick={() => {
              onClose();
              onTriggerFileImport();
            }}
          />
          <ActionButton
            icon={UserPlus}
            label={es ? 'Importar artistas (CSV)' : 'Import artists (CSV)'}
            sub={es ? 'Añade una lista CSV de artistas a tu biblioteca' : 'Add a CSV list of artists to your library'}
            onClick={() => {
              onClose();
              onTriggerArtistsCsvImport();
            }}
          />
          <ActionButton
            icon={Link2}
            label={translate(lang, 'sheetImportLink')}
            sub={translate(lang, 'importLinkHint')}
            onClick={() => onOpenSheet('importLink')}
          />
          <ActionButton
            icon={FolderOpen}
            label={translate(lang, 'sheetFolder')}
            sub="MP3, M4A, FLAC, OGG, WAV + JPG/PNG"
            onClick={() => {
              onClose();
              onTriggerAudioImport();
            }}
          />
          <ActionButton
            icon={FolderOpen}
            label={es ? 'Carpeta de música y carátulas' : 'Music folder & covers'}
            sub={es ? 'Carga toda una carpeta de MP3s y portadas' : 'Load an entire folder of MP3s & cover art'}
            onClick={() => {
              onClose();
              onTriggerAudioFolderImport();
            }}
          />
          <ActionButton
            icon={Wand2}
            label={translate(lang, 'sheetCompose')}
            onClick={() => {
              onClose();
              onComposeQuickMix();
            }}
          />
        </div>
      )}

      {activeSheet === 'playlistModal' && (
        <div className="space-y-5">
          {pendingTrackForPlaylist && playlists.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-400">
                {es ? 'Añadir a playlist existente' : 'Add to existing playlist'}
              </p>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      onAddTrackToExistingPlaylist(pl.id, pendingTrackForPlaylist);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-left"
                  >
                    <span className="text-sm font-medium text-white truncate">{pl.name}</span>
                    <span className="text-xs font-mono-tabular text-zinc-400">{pl.tracks.length}</span>
                  </button>
                ))}
              </div>
              <div className="border-t border-white/10 pt-3" />
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">{translate(lang, 'sheetName')}</label>
              <input
                value={plName}
                onChange={(e) => setPlName(e.target.value)}
                placeholder={translate(lang, 'newPlaylist')}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">{translate(lang, 'sheetDesc')}</label>
              <input
                value={plDesc}
                onChange={(e) => setPlDesc(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!plName.trim()) return;
                onCreatePlaylist(plName.trim(), plDesc.trim());
                setPlName('');
                setPlDesc('');
                onClose();
              }}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950"
              style={{ backgroundColor: accentColor }}
            >
              {translate(lang, 'save')}
            </button>
          </div>
        </div>
      )}

      {activeSheet === 'playlistDetail' && selectedPlaylist && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              {selectedPlaylist.desc && <p className="text-xs text-zinc-400">{selectedPlaylist.desc}</p>}
              <p className="text-xs text-zinc-400 font-mono-tabular mt-0.5">
                {selectedPlaylist.tracks.length} {translate(lang, 'tracks')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedPlaylist.tracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onPlayQueue(selectedPlaylist.tracks, 0);
                    onClose();
                  }}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
                  style={{ backgroundColor: accentColor }}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{translate(lang, 'playAll')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onDeletePlaylist(selectedPlaylist.id);
                  onClose();
                }}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center"
                aria-label="Delete playlist"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {selectedPlaylist.tracks.length === 0 ? (
            <p className="py-10 text-center text-sm text-zinc-500">{translate(lang, 'emptyPlaylist')}</p>
          ) : (
            <div className="space-y-3">
              <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/60 border border-white/5 overflow-hidden">
                {selectedPlaylist.tracks.slice(0, visiblePlaylistCount).map((tr, idx) => (
                  <div
                    key={`${tr.id}_${idx}`}
                    onClick={() => {
                      onPlayQueue(selectedPlaylist.tracks, idx);
                      onClose();
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-white/[0.04]"
                  >
                    <CoverArt track={tr} alt={tr.title} className="w-10 h-10" rounded="rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{tr.title}</p>
                      <p className="text-xs text-zinc-400 truncate">{tr.artist}</p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onContextTaste(tr);
                        onClose();
                      }}
                      className="min-w-[36px] min-h-[36px] rounded-lg text-zinc-400 hover:text-white flex items-center justify-center"
                      aria-label={translate(lang, 'startRadio')}
                      title={translate(lang, 'startRadio')}
                    >
                      <Radio className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveTrackFromPlaylist(selectedPlaylist.id, tr.id);
                      }}
                      className="min-w-[36px] min-h-[36px] rounded-lg text-zinc-500 hover:text-rose-400 flex items-center justify-center"
                      aria-label={translate(lang, 'remove')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              {selectedPlaylist.tracks.length > visiblePlaylistCount && (
                <button
                  type="button"
                  onClick={() => setVisiblePlaylistCount((c) => c + 150)}
                  className="w-full h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200"
                >
                  {es
                    ? `Mostrar más (${selectedPlaylist.tracks.length - visiblePlaylistCount} restantes)`
                    : `Show more (${selectedPlaylist.tracks.length - visiblePlaylistCount} remaining)`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {activeSheet === 'importLink' && (
        <div className="space-y-4">
          <p className="text-xs text-zinc-400">{translate(lang, 'importLinkHint')}</p>
          <input
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://youtube.com/playlist?list=... / open.spotify.com/playlist/..."
            className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              placeholder={`${translate(lang, 'title')} (${es ? 'opcional' : 'optional'})`}
              className="h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
            />
            <input
              value={linkArtist}
              onChange={(e) => setLinkArtist(e.target.value)}
              placeholder={`${translate(lang, 'artist')} (${es ? 'opcional' : 'optional'})`}
              className="h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
            />
          </div>
          {importLinkError && (
            <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 p-3 text-xs text-rose-200">
              {importLinkError}
            </div>
          )}
          <button
            type="button"
            disabled={importingLink}
            onClick={async () => {
              setImportingLink(true);
              try {
                await onImportLink(linkUrl, linkTitle, linkArtist);
              } finally {
                setImportingLink(false);
              }
            }}
            className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-60"
            style={{ backgroundColor: accentColor }}
          >
            {importingLink ? translate(lang, 'searching') : translate(lang, 'importLinkGo')}
          </button>
        </div>
      )}

      {activeSheet === 'queue' && (
        <div className="space-y-2">
          {queue.length === 0 ? (
            <p className="py-10 text-center text-sm text-zinc-500">{translate(lang, 'queue')}</p>
          ) : (
            <>
              {queue.slice(0, visibleQueueCount).map((tr, i) => {
                const active = i === currentIndex;
                return (
                  <button
                    key={`${tr.id}_${i}`}
                    type="button"
                    onClick={() => {
                      onJumpToQueueIndex(i);
                      onClose();
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                      active ? 'bg-white/10' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="w-5 text-xs font-mono-tabular text-zinc-500 text-center">{i + 1}</span>
                    <CoverArt track={tr} alt={tr.title} className="w-10 h-10" rounded="rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold truncate" style={active ? { color: accentColor } : undefined}>
                        {tr.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate">{tr.artist}</p>
                    </div>
                    <span className="text-xs font-mono-tabular text-zinc-500">
                      {tr.duration > 0 ? formatTime(tr.duration) : 'LIVE'}
                    </span>
                  </button>
                );
              })}
              {queue.length > visibleQueueCount && (
                <button
                  type="button"
                  onClick={() => setVisibleQueueCount((c) => c + 150)}
                  className="w-full h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200"
                >
                  {es
                    ? `Mostrar más (${queue.length - visibleQueueCount} restantes)`
                    : `Show more (${queue.length - visibleQueueCount} remaining)`}
                </button>
              )}
            </>
          )}
        </div>
      )}

      {activeSheet === 'timer' && (
        <div className="space-y-3">
          {sleepLabel && (
            <div className="px-4 py-3 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-between">
              <span className="text-xs text-zinc-400">{translate(lang, 'timer')}</span>
              <span className="text-sm font-mono-tabular font-semibold" style={{ color: accentColor }}>
                {sleepLabel}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            {[15, 30, 45, 60].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  onSelectTimer(m);
                  onClose();
                }}
                className="h-12 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-sm font-semibold text-white font-mono-tabular"
              >
                {m} {translate(lang, 'minutes')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectTimer('end');
              onClose();
            }}
            className="w-full h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-sm font-semibold text-white"
          >
            {translate(lang, 'endOfTrack')}
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectTimer('off');
              onClose();
            }}
            className="w-full h-11 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-sm font-semibold text-rose-300"
          >
            {translate(lang, 'off')}
          </button>
        </div>
      )}

      {activeSheet === 'eq' && (
        <div className="space-y-5">
          <div className="flex items-center justify-between">
            <span className="text-sm font-semibold text-white">5-Band Equalizer</span>
            <button
              type="button"
              onClick={() => onToggleEqEnabled(!eqEnabled)}
              className={`px-4 h-9 rounded-full text-xs font-bold transition-colors ${
                eqEnabled ? 'text-zinc-950' : 'bg-zinc-800 text-zinc-400'
              }`}
              style={eqEnabled ? { backgroundColor: accentColor } : undefined}
            >
              {eqEnabled ? 'ON' : 'OFF'}
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(EQ_PRESETS) as EqPresetId[]).map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => onSelectEqPreset(p)}
                className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold capitalize ${
                  eqPreset === p ? 'text-zinc-950' : 'bg-zinc-900 text-zinc-300 border border-white/10'
                }`}
                style={eqPreset === p ? { backgroundColor: accentColor } : undefined}
              >
                {p}
              </button>
            ))}
          </div>

          <div className="space-y-2 rounded-xl bg-zinc-900/70 border border-white/10 p-4">
            <div className="flex justify-between text-xs">
              <span className="text-zinc-400">Preamp</span>
              <span className="font-mono-tabular text-white">{eqPreamp > 0 ? `+${eqPreamp}` : eqPreamp} dB</span>
            </div>
            <input
              type="range"
              min={-12}
              max={12}
              step={0.5}
              value={eqPreamp}
              onChange={(e) => onChangeEqPreamp(parseFloat(e.target.value))}
              className="melodic-range w-full"
            />
          </div>

          <div className="grid grid-cols-5 gap-2 rounded-xl bg-zinc-900/70 border border-white/10 p-4">
            {EQ_FREQUENCIES.map((freq, idx) => {
              const label = freq >= 1000 ? `${freq / 1000}k` : `${freq}`;
              const val = eqGains[idx] || 0;
              return (
                <div key={freq} className="flex flex-col items-center gap-2">
                  <span className="text-[11px] font-mono-tabular text-zinc-300">
                    {val > 0 ? `+${val}` : val}
                  </span>
                  <div className="h-36 flex items-center justify-center">
                    <input
                      type="range"
                      min={-12}
                      max={12}
                      step={0.5}
                      value={val}
                      onChange={(e) => onChangeEqBand(idx, parseFloat(e.target.value))}
                      className="melodic-range w-32 -rotate-90"
                      aria-label={`${label} Hz band`}
                    />
                  </div>
                  <span className="text-[11px] font-mono-tabular text-zinc-400">{label}</span>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {activeSheet === 'platform' && (
        <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/70 border border-white/10 overflow-hidden">
          {(
            [
              ['youtube', 'YouTube', es ? 'Catálogo y búsqueda en vivo' : 'Live catalog & search'],
              ['soundcloud', 'SoundCloud', es ? 'Búsqueda y mezclas' : 'Search & mixes'],
              ['spotify', 'Spotify', es ? 'Búsqueda y enlaces' : 'Search & links'],
              ['deezer', 'Deezer', es ? 'Catálogo global' : 'Global catalog'],
              ['yandex', 'Yandex', es ? 'Cintas nocturnas' : 'Night tapes'],
              ['vk', 'VK', es ? 'Sesiones analógicas' : 'Analog sessions'],
              ['radio', 'Radio FM', es ? 'Streams en vivo 24/7' : '24/7 Live streams'],
              ['all', translate(lang, 'all'), es ? 'Combinar todas las fuentes' : 'Combine all sources'],
            ] as const
          ).map(([id, title, sub]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectPlatform(id);
                onClose();
              }}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{title}</p>
                <p className="text-xs text-zinc-400">{sub}</p>
              </div>
              {platform === id && <span style={{ color: accentColor }}>✓</span>}
            </button>
          ))}
        </div>
      )}

      {activeSheet === 'language' && (
        <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/70 border border-white/10 overflow-hidden">
          {[
            ['es', '🇪🇸 Español'],
            ['en', '🇺🇸 English'],
          ].map(([code, label]) => (
            <button
              key={code}
              type="button"
              onClick={() => {
                onSelectLanguage(code as Language);
                onClose();
              }}
              className="w-full flex items-center justify-between px-4 py-4 text-left hover:bg-white/[0.04]"
            >
              <span className="text-sm font-semibold text-white">{label}</span>
              {lang === code && <span style={{ color: accentColor }}>✓</span>}
            </button>
          ))}
        </div>
      )}

      {activeSheet === 'services' && (
        <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/70 border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => onOpenSheet('youtubeLogin')}
            className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
          >
            <div>
              <p className="text-sm font-semibold text-white">YouTube</p>
              <p className="text-xs text-zinc-400">
                {youtubeAccount?.email || (youtubeApiKey ? 'API Key' : translate(lang, 'disconnected'))}
              </p>
            </div>
            <span className="text-sm font-bold" style={{ color: accentColor }}>
              {youtubeAccount || youtubeApiKey ? '✓' : '+'}
            </span>
          </button>

          {['Spotify', 'VK Music', 'Yandex Music', 'SoundCloud'].map((srv) => {
            const key = srv.toLowerCase();
            const conn = connectedServices.includes(key);
            return (
              <button
                key={srv}
                type="button"
                onClick={() => onToggleService(key)}
                className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
              >
                <div>
                  <p className="text-sm font-semibold text-white">{srv}</p>
                  <p className="text-xs text-zinc-400">
                    {conn ? translate(lang, 'connected') : translate(lang, 'disconnected')}
                  </p>
                </div>
                <span className="text-sm font-bold" style={conn ? { color: accentColor } : undefined}>
                  {conn ? '✓' : '+'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {activeSheet === 'youtubeLogin' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-3.5">
            {youtubeAccount && (
              <div className="flex items-center gap-3">
                {youtubeAccount.photoUrl ? (
                  <img
                    src={youtubeAccount.photoUrl}
                    alt={youtubeAccount.name || 'YouTube'}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-white/15 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                    <User className="w-5 h-5 text-white" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">
                    {youtubeAccount.name || youtubeAccount.email || 'YouTube'}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">
                    {youtubeAccount.email || translate(lang, 'connected')}
                  </p>
                </div>
              </div>
            )}

            {!youtubeSignedIn ? (
              <div className="space-y-2.5">
                <p className="text-xs text-zinc-400">
                  {es
                    ? 'Inicia sesión con tu cuenta de Google para importar tus playlists y vídeos con Me gusta de YouTube.'
                    : 'Sign in with your Google account to sync your YouTube playlists and liked music.'}
                </p>
                <button
                  type="button"
                  disabled={signingInYt}
                  onClick={async () => {
                    setSigningInYt(true);
                    try {
                      await onGoogleSignInYouTube();
                    } finally {
                      setSigningInYt(false);
                    }
                  }}
                  className="w-full h-11 px-4 rounded-full bg-white hover:bg-zinc-100 text-zinc-900 font-semibold text-sm flex items-center justify-center gap-3 shadow transition-transform active:scale-[0.99] disabled:opacity-60"
                >
                  <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>
                    {signingInYt
                      ? es
                        ? 'Conectando...'
                        : 'Signing in...'
                      : es
                      ? 'Iniciar sesión con Google'
                      : 'Sign in with Google'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={youtubeSyncing}
                  onClick={() => onSyncYouTubeLibrary()}
                  className="flex-1 h-10 px-4 rounded-xl font-semibold text-xs text-zinc-950 inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  style={{ backgroundColor: accentColor }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${youtubeSyncing ? 'animate-spin' : ''}`} />
                  <span>
                    {youtubeSyncing
                      ? es
                        ? 'Sincronizando...'
                        : 'Syncing...'
                      : es
                      ? 'Sincronizar biblioteca de YouTube'
                      : 'Sync YouTube Library'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onSignOutYoutube}
                  className="px-4 h-10 rounded-xl bg-zinc-800 text-xs font-semibold text-rose-300"
                >
                  {es ? 'Cerrar sesión' : 'Sign out'}
                </button>
              </div>
            )}

            {youtubeSyncError && (
              <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 p-3 text-xs text-rose-200 space-y-2">
                <p>{youtubeSyncError}</p>
                <button
                  type="button"
                  onClick={() => onOpenSheet('importLink')}
                  className="underline font-semibold text-white hover:text-zinc-200"
                >
                  {es ? 'Importar playlist de YouTube por enlace →' : 'Import YouTube playlist by URL →'}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-3">
            <p className="text-xs text-zinc-400">YouTube Data API v3 Key ({es ? 'opcional' : 'optional'})</p>
            <input
              value={ytKeyInput}
              onChange={(e) => setYtKeyInput(e.target.value)}
              placeholder="AIza..."
              className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
            />
            <button
              type="button"
              onClick={() => onSaveYoutubeApiKey(ytKeyInput.trim())}
              className="w-full h-10 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white"
            >
              {translate(lang, 'save')}
            </button>
          </div>
        </div>
      )}

      {activeSheet === 'trackContext' && contextTrack && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 pb-3 mb-2 border-b border-white/10">
            <CoverArt track={contextTrack} alt={contextTrack.title} className="w-12 h-12" rounded="rounded-lg" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{contextTrack.title}</p>
              <p className="text-xs text-zinc-400 truncate">{contextTrack.artist}</p>
            </div>
          </div>
          <ActionButton
            icon={ListPlus}
            label={translate(lang, 'playNext')}
            onClick={() => {
              onContextPlayNext(contextTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={ListEnd}
            label={translate(lang, 'toQueue')}
            onClick={() => {
              onContextToQueue(contextTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Heart}
            label={likedTrackIds.has(contextTrack.id) ? translate(lang, 'favorites') + ' ✓' : translate(lang, 'favorites')}
            onClick={() => {
              onContextLike(contextTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Radio}
            label={translate(lang, 'startRadio')}
            sub={es ? 'Crear emisora con canciones similares' : 'Build station from similar songs'}
            onClick={() => {
              onContextTaste(contextTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Plus}
            label={translate(lang, 'addPlaylist')}
            onClick={() => onContextAddToPlaylist(contextTrack)}
          />
          <ActionButton
            icon={Download}
            label={translate(lang, 'download')}
            onClick={() => {
              onContextDownload(contextTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={User}
            label={`${translate(lang, 'goArtist')} · ${contextTrack.artist}`}
            onClick={() => {
              onContextGoArtist(contextTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Share2}
            label={translate(lang, 'share')}
            onClick={() => {
              onContextShare(contextTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Ban}
            label={translate(lang, 'notInterested')}
            danger
            onClick={() => {
              onContextNotInterested(contextTrack);
              onClose();
            }}
          />
        </div>
      )}

      {activeSheet === 'playerMenu' && currentTrack && (
        <div className="space-y-1">
          <ActionButton
            icon={Share2}
            label={translate(lang, 'share')}
            onClick={() => {
              onContextShare(currentTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Download}
            label={translate(lang, 'download')}
            onClick={() => {
              onContextDownload(currentTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Pencil}
            label={translate(lang, 'editTrack')}
            onClick={() => onOpenSheet('editTrack')}
          />
          <ActionButton
            icon={Plus}
            label={translate(lang, 'addPlaylist')}
            onClick={() => onContextAddToPlaylist(currentTrack)}
          />
          <ActionButton
            icon={User}
            label={translate(lang, 'goArtist')}
            onClick={() => {
              onContextGoArtist(currentTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Clock}
            label={translate(lang, 'sleep')}
            onClick={() => onOpenSheet('timer')}
          />
        </div>
      )}

      {activeSheet === 'editTrack' && currentTrack && (
        <div className="space-y-3">
          {[
            [translate(lang, 'title'), editTitle, setEditTitle],
            [translate(lang, 'artist'), editArtist, setEditArtist],
            [translate(lang, 'album'), editAlbum, setEditAlbum],
            [translate(lang, 'year'), editYear, setEditYear],
            [translate(lang, 'genre'), editGenre, setEditGenre],
            [translate(lang, 'coverUrl'), editCover, setEditCover],
          ].map(([lbl, val, setter]) => (
            <div key={String(lbl)}>
              <label className="block text-xs text-zinc-400 mb-1">{String(lbl)}</label>
              <input
                value={String(val)}
                onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
              />
            </div>
          ))}

          <label className="flex items-center justify-center gap-2 w-full h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer">
            <ImagePlus className="w-4 h-4" />
            <span>{es ? 'Elegir imagen del dispositivo' : 'Pick cover image from device'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const dataUrl = await fileToCoverDataUrl(file);
                  setEditCover(dataUrl);
                } catch {
                  // Ignore invalid image
                }
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              onSaveTrackEdits(currentTrack.id, {
                title: editTitle.trim() || currentTrack.title,
                artist: editArtist.trim() || currentTrack.artist,
                album: editAlbum.trim(),
                year: editYear.trim(),
                genre: editGenre.trim(),
                cover: editCover.trim() || currentTrack.cover,
              });
              onClose();
            }}
            className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 mt-2"
            style={{ backgroundColor: accentColor }}
          >
            {translate(lang, 'save')}
          </button>
        </div>
      )}
    </SheetShell>
  );
};
