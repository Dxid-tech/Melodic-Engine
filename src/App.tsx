import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AlertTriangle, FolderSync, Loader2, Plus, SlidersHorizontal } from 'lucide-react';
import { PLATFORM_CATALOGS } from './data/catalog';
import { audioEngine } from './lib/audioEngine';
import { diversifyRadioTracks, hasCompatibleRadioGenre } from './lib/radio';
import {
  decodePlaylistBuffer,
  derivePlaylistNameFromFile,
  extractM3uPlaylistName,
  extractYouTubeId,
  formatTime,
  isArtistOnlyCsv,
  isGenericAlbumLabel,
  isGenericFallbackCover,
  parseArtistsCsvContent,
  parseCsvContent,
  parseM3uContent,
  resolveTrackCover,
} from './lib/importers';
import { extractAudioMetadata, fileToCoverDataUrl, parseTrackFromFilename } from './lib/audioMetadata';
import {
  checkAndroidAudioPermission,
  ensureLocalProxyOrigin,
  isAndroidApkRuntime,
  openYouTubeVideo,
  scanAndroidDeviceAudio,
} from './lib/androidBridge';
import {
  fetchArtworkClient,
  fetchSimilarTracksClient,
  fetchTextClient,
  fetchYtOEmbedClient,
  isBackendDown,
  resolveTrackAudioClient,
  safeApiFetchJson,
  searchMusicDirectClient,
  supportsDirectBrowserCors,
} from './lib/directResolver';
import {
  clearCustomVisualBlob,
  clearLocalAudioTracks,
  clearOfflineDownloads,
  clearPlaylistsDb,
  findLocalAudioMatchByMeta,
  getOfflineDownload,
  isLiveSessionBlobUrl,
  isPersistentLocalUri,
  loadCustomVisualBlobUrl,
  loadFolderHandleRecords,
  loadLocalAudioTracks,
  loadOfflineDownloads,
  loadPlaylistsFromDb,
  removeFolderHandleRecord,
  resolveLocalAudioBlobUrl,
  saveCustomVisualBlob,
  saveFileHandleRecord,
  saveFolderHandleRecord,
  saveLocalAudioTrack,
  saveOfflineDownload,
  savePlaylistsToDb,
  updateLocalAudioTrackMetadata,
} from './lib/storage';
import {
  fetchMyYouTubeLikedWithToken,
  fetchMyYouTubePlaylistsWithToken,
  getYouTubeAccessToken,
  initYouTubeAuth,
  searchYouTubeWithToken,
  signInWithYouTubeGoogle,
  signOutYouTubeGoogle,
  YouTubeApiError,
} from './lib/youtubeAuth';
import { resolveLanguage, translate } from './i18n';
import type {
  AudioEngineSettings,
  DisplaySettings,
  EqPresetId,
  HomeSourceFilter,
  ImportedArtist,
  Language,
  LibrarySubtab,
  MiniPlayerStyle,
  NavTab,
  PlatformId,
  PlayerBackground,
  PlayerLayout,
  Playlist,
  RegisteredFolder,
  RepeatMode,
  RestoreMode,
  SearchChip,
  SortMode,
  StreamingSettings,
  Track,
  UserProfile,
  YouTubeAccount,
} from './types';
import { HomeView } from './components/HomeView';
import { SearchView } from './components/SearchView';
import { LibraryView } from './components/LibraryView';
import { CollectionDetailTarget, CollectionDetailView } from './components/CollectionDetailView';
import { StreamingView } from './components/StreamingView';
import { SettingsView } from './components/SettingsView';
import { MiniPlayer } from './components/MiniPlayer';
import { FullPlayerDrawer } from './components/FullPlayerDrawer';
import { ActiveSheet, SheetsAndModals } from './components/SheetsAndModals';
import { VisualizerCanvas } from './components/VisualizerCanvas';
import { HomeNavIcon, LibraryFolderIcon, SearchNavIcon, SettingsHexIcon, StreamingCloudIcon } from './components/NavIcons';

const DEFAULT_AUDIO_SETTINGS: AudioEngineSettings = {
  audioDriver: 'webaudio',
  fixed16Bit: false,
  usbDacExclusive: true,
  usbSampleRate: '192 kHz',
  usbBitDepth: '24-bit',
  usbPacketSize: '128 packets/URB',
  dsdMode: 'PCM Conversion',
  btExclusive: false,
  btDeviceName: '',
  btSampleRate: '44100 Hz',
  btBitDepth: '16-bit',
  btCodec: 'SBC',
  soxQuality: 'Very High (slowest)',
  soxPhase: 'Intermediate Phase',
  soxDithering: 'Triangular (High-Pass)',
  soxCutoffRatio: 57,
  monoPlayback: false,
  stereoSwap: false,
  process64Bit: false,
  extendedFlags: false,
  playNextFolder: false,
  audioFocus: 'duck',
  browserCaptureRate: '44.1 kHz',
};

const DEFAULT_DISPLAY_SETTINGS: DisplaySettings = {
  uiScale: 100,
  disableTabletLayout: false,
  usePreviousUi: false,
  reduceEffects: false,
  showNetworkAlbumArt: true,
};

const DEFAULT_STREAMING_SETTINGS: StreamingSettings = {
  cloudStorages: [],
  networkStorages: [],
  dlnaMediaServer: false,
  dlnaUpnpRenderer: false,
  networkIndexingFolders: [],
  autoScanLibrary: true,
  tagEncoding: 'UTF-8',
};

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function isTrackHidden(t: Track | null | undefined, hiddenSet: Set<string>): boolean {
  if (!t) return true;
  if (hiddenSet.has(t.id)) return true;
  if (t.youtubeId && hiddenSet.has(t.youtubeId)) return true;
  return false;
}

function hashStableId(input: string): string {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

function isAudioFileCandidate(file: File): boolean {
  const mime = String(file.type || '').toLowerCase();
  if (mime.startsWith('audio/') || mime === 'application/ogg') return true;
  return /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|weba|wma|alac|aiff|aif|dsf|dff|mka)$/i.test(file.name);
}

function isImageFileCandidate(file: File): boolean {
  const mime = String(file.type || '').toLowerCase();
  if (mime.startsWith('image/')) return true;
  return /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(file.name);
}

function isLocalTrackDisconnected(t: Track | null | undefined): boolean {
  if (!t || t.platform !== 'local') return false;
  const src = String(t.src || '');
  if (!src) return !isPersistentLocalUri(t.storageUri);
  if (src.startsWith('blob:')) {
    if (isLiveSessionBlobUrl(src)) return false;
    return !isPersistentLocalUri(t.storageUri);
  }
  return false;
}

function normalizeAudioMatchText(s?: string): string {
  return String(s || '')
    .toLowerCase()
    .replace(/\.[^.]+$/, '')
    .replace(/^(?:\[?\d{1,3}\]?\s*[-._)]\s*|\d{1,3}\s+-\s+)/, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export default function App() {
  const [lang, setLang] = useState<Language>(() => (localStorage.getItem('melodic_lang') as Language) || 'es');
  const [activeTab, setActiveTab] = useState<NavTab>('home');

  // Playback State
  const [currentTrack, setCurrentTrack] = useState<Track | null>(null);
  const [queue, setQueue] = useState<Track[]>([]);
  const [shuffledQueue, setShuffledQueue] = useState<Track[]>([]);
  const [currentIndex, setCurrentIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isShuffle, setIsShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.9);
  const [fullPlayerOpen, setFullPlayerOpen] = useState(false);
  const [activeStationLabel, setActiveStationLabel] = useState<string | null>(null);
  const [stationLoading, setStationLoading] = useState(false);
  const [infinityQueue, setInfinityQueue] = useState<boolean>(() => localStorage.getItem('melodic_infinity') !== '0');
  const [infinityLoading, setInfinityLoading] = useState(false);
  const [ytBlocked, setYtBlocked] = useState(false);
  const [currentCodec, setCurrentCodec] = useState('');

  // User Library & Catalog
  const [likedTrackIds, setLikedTrackIds] = useState<Set<string>>(
    () => new Set(readJson<string[]>('melodic_liked_ids', []))
  );
  const [playlists, setPlaylists] = useState<Playlist[]>(() => {
    const raw = readJson<Array<Partial<Playlist>>>('melodic_playlists', []);
    return raw.map((p, idx) => ({
      id: p.id || `pl_${p.created || idx}`,
      name: p.name || 'Playlist',
      desc: p.desc || '',
      tracks: p.tracks || [],
      created: p.created || Date.now(),
    }));
  });
  const [offlineDownloads, setOfflineDownloads] = useState<Track[]>([]);
  const [recentHistory, setRecentHistory] = useState<Track[]>(() => readJson<Track[]>('melodic_recent', []));
  const [hiddenTrackIds, setHiddenTrackIds] = useState<Set<string>>(
    () => new Set(readJson<string[]>('melodic_hidden_ids', []))
  );
  const [importedTracks, setImportedTracks] = useState<Track[]>(() =>
    readJson<Track[]>('melodic_imported_tracks', [])
  );
  const [importedArtists, setImportedArtists] = useState<ImportedArtist[]>(() =>
    readJson<ImportedArtist[]>('melodic_imported_artists', [])
  );
  const [totalPlays, setTotalPlays] = useState<number>(() => readJson<{ plays?: number }>('melodic_stats', {}).plays || 0);
  const [playCounts, setPlayCounts] = useState<Record<string, number>>(() =>
    readJson<Record<string, number>>('melodic_play_counts', {})
  );
  const [registeredFolders, setRegisteredFolders] = useState<RegisteredFolder[]>(() =>
    readJson<RegisteredFolder[]>('melodic_registered_folders', [])
  );
  const [homeSourceFilter, setHomeSourceFilter] = useState<HomeSourceFilter>(
    () => (localStorage.getItem('melodic_home_filter') as HomeSourceFilter) || 'all'
  );
  const [audioSettings, setAudioSettings] = useState<AudioEngineSettings>(() => ({
    ...DEFAULT_AUDIO_SETTINGS,
    ...readJson<Partial<AudioEngineSettings>>('melodic_audio_settings', {}),
  }));
  const [displaySettings, setDisplaySettings] = useState<DisplaySettings>(() => ({
    ...DEFAULT_DISPLAY_SETTINGS,
    ...readJson<Partial<DisplaySettings>>('melodic_display_settings', {}),
  }));
  const [streamingSettings, setStreamingSettings] = useState<StreamingSettings>(() => ({
    ...DEFAULT_STREAMING_SETTINGS,
    ...readJson<Partial<StreamingSettings>>('melodic_streaming_settings', {}),
  }));

  // Search State
  const [platform, setPlatform] = useState<PlatformId>(
    () => (localStorage.getItem('melodic_platform') as PlatformId) || 'youtube'
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [searchChip, setSearchChip] = useState<SearchChip>('all');
  const [remoteSearchTracks, setRemoteSearchTracks] = useState<Track[]>([]);
  const [isSearching, setIsSearching] = useState(false);

  // Library UI State
  const [libSubtab, setLibSubtab] = useState<LibrarySubtab>('playlists');
  const [libSortMode, setLibSortMode] = useState<SortMode>(
    () => (localStorage.getItem('melodic_lib_sort') as SortMode) || 'recent'
  );
  const [libSortAsc, setLibSortAsc] = useState<boolean>(() => localStorage.getItem('melodic_lib_asc') !== '0');

  // Interface & Preferences
  const [profile, setProfile] = useState<UserProfile>(() => ({
    name: localStorage.getItem('melodic_profile_name') || 'Melodic Listener',
    handle: localStorage.getItem('melodic_profile_handle') || '@melodic_afterhours',
    tags: localStorage.getItem('melodic_profile_tags') || '#synthwave #lofi #vinyl',
  }));
  const [accentColor, setAccentColor] = useState(() => localStorage.getItem('melodic_accent_color') || '#f59e0b');
  const [customBg, setCustomBg] = useState(() => localStorage.getItem('melodic_custom_bg') || '');
  const [resolvedCustomBg, setResolvedCustomBg] = useState(() => {
    const saved = localStorage.getItem('melodic_custom_bg') || '';
    return saved.startsWith('customvisual://') ? '' : saved;
  });
  const [homeHero, setHomeHero] = useState(() => localStorage.getItem('melodic_home_hero') || '');
  const [resolvedHomeHero, setResolvedHomeHero] = useState(() => {
    const saved = localStorage.getItem('melodic_home_hero') || '';
    return saved.startsWith('customvisual://') ? '' : saved;
  });
  const [miniStyle, setMiniStyle] = useState<MiniPlayerStyle>(
    () => (localStorage.getItem('melodic_mini_style') as MiniPlayerStyle) || 'pill'
  );
  const [playerLayout, setPlayerLayout] = useState<PlayerLayout>(
    () => (localStorage.getItem('melodic_player_layout') as PlayerLayout) || 'standard'
  );
  const [playerBg, setPlayerBg] = useState<PlayerBackground>(
    () => (localStorage.getItem('melodic_player_bg') as PlayerBackground) || 'tint'
  );
  const [visualizerEnabled, setVisualizerEnabled] = useState(
    () => localStorage.getItem('melodic_visualizer') !== '0'
  );
  const [showPlatformTag, setShowPlatformTag] = useState(
    () => localStorage.getItem('melodic_show_plat') !== '0'
  );
  const [restoreMode, setRestoreMode] = useState<RestoreMode>(() =>
    localStorage.getItem('melodic_restore') === 'nothing' ? 'nothing' : 'track'
  );
  const [insertPos, setInsertPos] = useState<'start' | 'end'>(
    () => (localStorage.getItem('melodic_insert_pos') as 'start' | 'end') || 'end'
  );
  const [continueQueue, setContinueQueue] = useState(() => localStorage.getItem('melodic_continue') === '1');
  const [proxyHost, setProxyHost] = useState(() => localStorage.getItem('melodic_proxy_host') || '');
  const [tasteGenres, setTasteGenres] = useState<string[]>(() =>
    readJson<string[]>('melodic_taste_genres', ['Lo-Fi', 'Synthwave', 'Electronic'])
  );
  const [prefs, setPrefs] = useState<Record<string, boolean>>(() => ({
    incognito: localStorage.getItem('melodic_incognito') === '1',
    notif_media: localStorage.getItem('melodic_notif_media') !== '0',
    norm: localStorage.getItem('melodic_norm') === '1',
    use_proxy: localStorage.getItem('melodic_use_proxy') === '1',
  }));

  // Services
  const [connectedServices, setConnectedServices] = useState<string[]>(() =>
    readJson<string[]>('melodic_services', [])
  );
  const [youtubeAccount, setYoutubeAccount] = useState<YouTubeAccount | null>(() =>
    readJson<YouTubeAccount | null>('melodic_yt_account', null)
  );
  const [youtubeSignedIn, setYoutubeSignedIn] = useState<boolean>(() => !!getYouTubeAccessToken());
  const [youtubeSyncing, setYoutubeSyncing] = useState(false);
  const [youtubeSyncError, setYoutubeSyncError] = useState<string | null>(null);
  const [youtubeApiKey, setYoutubeApiKey] = useState(() => localStorage.getItem('melodic_yt_api_key') || '');

  // EQ State
  const [eqEnabled, setEqEnabled] = useState(audioEngine.eqEnabled);
  const [eqPreset, setEqPreset] = useState<EqPresetId>(audioEngine.currentPreset);
  const [eqGains, setEqGains] = useState<number[]>(audioEngine.customGains);
  const [eqPreamp, setEqPreamp] = useState<number>(audioEngine.preampDb);

  // Sleep Timer
  const [sleepRemaining, setSleepRemaining] = useState<number>(0);
  const [sleepEndOfTrack, setSleepEndOfTrack] = useState(false);

  // Sheets, Collection Detail Stack & Context
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [detailStack, setDetailStack] = useState<CollectionDetailTarget[]>([]);
  const [pendingTrackForPlaylist, setPendingTrackForPlaylist] = useState<Track | null>(null);
  const [contextTrack, setContextTrack] = useState<Track | null>(null);
  const [importLinkError, setImportLinkError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const [localScanState, setLocalScanState] = useState<{
    active: boolean;
    scanned: number;
    total: number;
    currentFile: string;
    skipped: number;
    mode: 'import' | 'recover' | 'rescan';
  }>({
    active: false,
    scanned: 0,
    total: 0,
    currentFile: '',
    skipped: 0,
    mode: 'import',
  });

  const fileImportRef = useRef<HTMLInputElement | null>(null);
  const artistImportRef = useRef<HTMLInputElement | null>(null);
  const audioImportRef = useRef<HTMLInputElement | null>(null);
  const audioFolderImportRef = useRef<HTMLInputElement | null>(null);
  const audioRecoverRef = useRef<HTMLInputElement | null>(null);
  const restoreBackupRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const syncAndroidDeviceAudioRef = useRef<
    ((requestPermission: boolean) => Promise<{ granted: boolean; count: number }>) | null
  >(null);
  const offlineDownloadPendingRef = useRef<Set<string>>(new Set());
  const failedYtIdsRef = useRef<Set<string>>(new Set());
  const ytRetryCountRef = useRef<Record<string, number>>({});
  const searchRequestSeqRef = useRef<number>(0);
  const consecutivePlaybackFailuresRef = useRef<number>(0);
  const currentTrackRef = useRef<Track | null>(null);
  const queueRef = useRef<Track[]>([]);
  const shuffledQueueRef = useRef<Track[]>([]);
  const activeListRef = useRef<Track[]>([]);
  const currentIndexRef = useRef<number>(-1);
  const isShuffleRef = useRef<boolean>(false);
  const stationSeedRef = useRef<Track | null>(null);
  const stationRoundRef = useRef<number>(0);
  const infinityInFlightRef = useRef<boolean>(false);
  const lastAutoExtendKeyRef = useRef<string>('');
  const prewarmedArtistsRef = useRef<Set<string>>(new Set());
  const artworkInFlightRef = useRef<Set<string>>(new Set());
  const artworkAttemptedRef = useRef<Set<string>>(new Set());
  const [resolvedArtworkMap, setResolvedArtworkMap] = useState<
    Record<string, { cover: string; album?: string }>
  >(() => readJson<Record<string, { cover: string; album?: string }>>('melodic_cover_cache_v1', {}));
  const resolvedArtworkMapRef = useRef(resolvedArtworkMap);
  const shuffleSessionRef = useRef<number>(0);
  const pendingCloudDriveRef = useRef<boolean>(false);

  useEffect(() => {
    resolvedArtworkMapRef.current = resolvedArtworkMap;
  }, [resolvedArtworkMap]);

  useEffect(() => {
    const el = audioFolderImportRef.current;
    if (el) {
      el.setAttribute('webkitdirectory', '');
      el.setAttribute('directory', '');
    }
  }, []);

  useEffect(() => {
    currentTrackRef.current = currentTrack;
  }, [currentTrack]);

  useEffect(() => {
    queueRef.current = queue;
  }, [queue]);

  useEffect(() => {
    shuffledQueueRef.current = shuffledQueue;
  }, [shuffledQueue]);

  useEffect(() => {
    currentIndexRef.current = currentIndex;
  }, [currentIndex]);

  useEffect(() => {
    isShuffleRef.current = isShuffle;
  }, [isShuffle]);

  // Hydrate unlimited playlists from IndexedDB on mount
  useEffect(() => {
    let active = true;
    loadPlaylistsFromDb().then((stored) => {
      if (!active || !stored || !stored.length) return;
      setPlaylists((prev) => (stored.length >= prev.length ? stored : prev));
    });
    return () => {
      active = false;
    };
  }, []);

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 2600);
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadOfflineDownloads().catch(() => [] as Track[]),
      loadLocalAudioTracks().catch(() => [] as Track[]),
      loadFolderHandleRecords().catch(() => []),
    ])
      .then(async ([downloads, localAudio, folderRecords]) => {
        if (!active) return;

        setOfflineDownloads(downloads);
        const legacy = readJson<Track[]>('melodic_downloads', []);
        if (legacy.length) {
          const playableLegacy = legacy.filter(
            (track) => track?.id && track?.src && !String(track.src).startsWith('blob:')
          );
          if (playableLegacy.length) {
            setRecentHistory((prev) => {
              const next = [
                ...playableLegacy,
                ...prev.filter((track) => !playableLegacy.some((legacyTrack) => legacyTrack.id === track.id)),
              ].slice(0, 30);
              localStorage.setItem('melodic_recent', JSON.stringify(next));
              return next;
            });
          }
          localStorage.removeItem('melodic_downloads');
        }

        // Hydrate & heal local tracks persisted in IndexedDB
        const byId = new Map<string, Track>();
        const byFile = new Map<string, Track>();
        const byTitle = new Map<string, Track>();
        [...localAudio, ...downloads].forEach((tr) => {
          if (!tr) return;
          byId.set(tr.id, tr);
          if (tr.fileName) byFile.set(tr.fileName.toLowerCase(), tr);
          if (tr.title) byTitle.set(normalizeAudioMatchText(tr.title), tr);
        });

        const healTrack = (tr: Track): Track => {
          if (tr.platform !== 'local') return tr;
          const match =
            byId.get(tr.id) ||
            (tr.fileName ? byFile.get(tr.fileName.toLowerCase()) : undefined) ||
            (tr.title ? byTitle.get(normalizeAudioMatchText(tr.title)) : undefined);
          if (match) {
            return {
              ...tr,
              src: match.src,
              storageUri: match.storageUri || tr.storageUri,
              cover: tr.cover && !tr.cover.startsWith('data:image/svg') ? tr.cover : match.cover || tr.cover,
              duration: tr.duration || match.duration || 0,
              codec: tr.codec || match.codec,
              fileName: tr.fileName || match.fileName,
              fileSize: tr.fileSize || match.fileSize,
            };
          }
          return tr;
        };

        if (localAudio.length) {
          setImportedTracks((prev) => {
            const seen = new Set<string>();
            const merged: Track[] = [];
            localAudio.forEach((tr) => {
              seen.add(tr.id);
              merged.push(tr);
            });
            prev.forEach((tr) => {
              if (seen.has(tr.id)) return;
              seen.add(tr.id);
              merged.push(healTrack(tr));
            });
            return merged;
          });
        }

        if (byId.size > 0) {
          setRecentHistory((prev) => {
            let changed = false;
            const next = prev.map((tr) => {
              const healed = healTrack(tr);
              if (healed !== tr) changed = true;
              return healed;
            });
            if (changed) {
              try {
                localStorage.setItem('melodic_recent', JSON.stringify(next));
              } catch {
                // Ignore
              }
            }
            return changed ? next : prev;
          });

          setPlaylists((prev) => {
            let changed = false;
            const next = prev.map((pl) => ({
              ...pl,
              tracks: pl.tracks.map((tr) => {
                const healed = healTrack(tr);
                if (healed !== tr) changed = true;
                return healed;
              }),
            }));
            if (changed) void savePlaylistsToDb(next);
            return changed ? next : prev;
          });
        }

        // Sync saved FileSystemDirectoryHandle records + permission status
        if (folderRecords.length) {
          const handleFolders = await Promise.all(
            folderRecords.map(async (rec) => {
              let needsPermission = false;
              try {
                const h = rec.handle as FileSystemDirectoryHandle & {
                  queryPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
                };
                if (h?.queryPermission) {
                  const perm = await h.queryPermission({ mode: 'read' });
                  needsPermission = perm !== 'granted';
                }
              } catch {
                needsPermission = true;
              }
              return {
                id: rec.id,
                name: rec.name,
                source: rec.source,
                addedAt: rec.addedAt,
                lastScannedAt: rec.lastScannedAt,
                trackCount: rec.trackCount,
                mode: 'handle' as const,
                needsPermission,
              } satisfies RegisteredFolder;
            })
          );
          if (!active) return;
          setRegisteredFolders((prev) => {
            const nextMap = new Map<string, RegisteredFolder>();
            handleFolders.forEach((f) => nextMap.set(f.id, f));
            prev.forEach((f) => {
              if (!nextMap.has(f.id)) nextMap.set(f.id, f);
            });
            const next = [...nextMap.values()];
            try {
              localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
            } catch {
              // Ignore
            }
            return next;
          });
        }
      })
      .catch((error: unknown) => {
        console.error('Local audio & offline downloads could not be restored', error);
      });

    if (isAndroidApkRuntime()) {
      void ensureLocalProxyOrigin().then((origin) => {
        if (!active || !origin) return;
        const patchLoopback = (tr: Track): Track => {
          if (tr.platform !== 'local') return tr;
          let nextSrc = tr.src;
          let nextCover = tr.cover;
          if (tr.storageUri?.startsWith('mediastore://')) {
            const mediaId = decodeURIComponent(tr.storageUri.slice('mediastore://'.length)).trim();
            if (mediaId) nextSrc = `${origin}/local-media?id=${encodeURIComponent(mediaId)}`;
          } else if (/^http:\/\/127\.0\.0\.1:\d+\//.test(String(tr.src || ''))) {
            nextSrc = String(tr.src).replace(/^http:\/\/127\.0\.0\.1:\d+/, origin);
          }
          if (nextCover && /^http:\/\/127\.0\.0\.1:\d+\//.test(nextCover)) {
            nextCover = nextCover.replace(/^http:\/\/127\.0\.0\.1:\d+/, origin);
          }
          if (nextSrc !== tr.src || nextCover !== tr.cover) {
            return { ...tr, src: nextSrc, cover: nextCover };
          }
          return tr;
        };
        setImportedTracks((prev) => prev.map(patchLoopback));
        setRecentHistory((prev) => prev.map(patchLoopback));
        setPlaylists((prev) => prev.map((pl) => ({ ...pl, tracks: pl.tracks.map(patchLoopback) })));
        setCurrentTrack((prev) => (prev ? patchLoopback(prev) : prev));

        if (streamingSettings.autoScanLibrary) {
          void checkAndroidAudioPermission().then((granted) => {
            if (!active) return;
            if (granted) {
              void syncAndroidDeviceAudioRef.current?.(false);
            } else if (!localStorage.getItem('melodic_android_audio_prompted')) {
              localStorage.setItem('melodic_android_audio_prompted', '1');
              void syncAndroidDeviceAudioRef.current?.(true);
            }
          });
        }
      });
    }

    return () => {
      active = false;
    };
  }, []);

  const shareTrackSafely = useCallback(
    async (t: Track) => {
      const text = `${t.title} — ${t.artist}`;
      const url = t.youtubeId
        ? `https://youtu.be/${t.youtubeId}`
        : t.src.startsWith('http')
        ? t.src
        : '';
      const full = url ? `${text}\n${url}` : text;

      if (navigator.share) {
        try {
          await navigator.share({ title: t.title, text, url: url || undefined });
          return;
        } catch (err) {
          if (err instanceof DOMException && err.name === 'AbortError') {
            return;
          }
        }
      }

      try {
        if (navigator.clipboard?.writeText) {
          await navigator.clipboard.writeText(full);
          showToast(resolveLanguage(lang) === 'es' ? 'Copiado' : 'Copied');
          return;
        }
      } catch {
        // Fallback when document lacks focus or clipboard permission is denied
      }

      try {
        const ta = document.createElement('textarea');
        ta.value = full;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.left = '-9999px';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        if (ok) {
          showToast(resolveLanguage(lang) === 'es' ? 'Copiado' : 'Copied');
          return;
        }
      } catch {
        // Ignore clipboard denial
      }

      showToast(resolveLanguage(lang) === 'es' ? 'No se pudo copiar al portapapeles' : 'Unable to copy to clipboard');
    },
    [lang, showToast]
  );

  // Combined catalog
  const allTracks = useMemo(() => {
    const map = new Map<string, Track>();
    const push = (rawTrack: Track) => {
      if (!rawTrack || !rawTrack.id || isTrackHidden(rawTrack, hiddenTrackIds)) return;
      const cachedArt = resolvedArtworkMap[rawTrack.id];
      const t =
        cachedArt?.cover && isGenericFallbackCover(rawTrack.cover)
          ? {
              ...rawTrack,
              cover: cachedArt.cover,
              album: isGenericAlbumLabel(rawTrack.album) && cachedArt.album ? cachedArt.album : rawTrack.album,
            }
          : rawTrack;
      if (!map.has(t.id)) map.set(t.id, t);
    };
    offlineDownloads.forEach(push);
    recentHistory.forEach(push);
    importedTracks.forEach(push);
    playlists.forEach((pl) => pl.tracks.forEach(push));
    Object.values(PLATFORM_CATALOGS).forEach((arr) => arr.forEach(push));
    return Array.from(map.values());
  }, [recentHistory, importedTracks, offlineDownloads, playlists, hiddenTrackIds, resolvedArtworkMap]);

  useEffect(() => {
    audioEngine.setMediaSessionEnabled(prefs.notif_media !== false);
  }, [prefs.notif_media]);

  // Sync CSS accent & display scale
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accentColor);
    localStorage.setItem('melodic_accent_color', accentColor);
  }, [accentColor]);

  useEffect(() => {
    const scale = Math.max(80, Math.min(140, displaySettings.uiScale || 100));
    document.documentElement.style.fontSize = `${(scale / 100) * 16}px`;
    return () => {
      document.documentElement.style.fontSize = '';
    };
  }, [displaySettings.uiScale]);

  // Sync Web Audio DSP options
  useEffect(() => {
    audioEngine.setDspOptions({
      monoPlayback: audioSettings.monoPlayback,
      stereoSwap: audioSettings.stereoSwap,
      soxCutoffRatio: audioSettings.soxCutoffRatio,
      audioDriver: audioSettings.audioDriver,
    });
  }, [
    audioSettings.monoPlayback,
    audioSettings.stereoSwap,
    audioSettings.soxCutoffRatio,
    audioSettings.audioDriver,
  ]);

  useEffect(() => {
    if (!audioSettings.btExclusive) return;
    void audioEngine.detectOutputDevices().then((devices) => {
      const btDev = devices.find((d) => /bluetooth|airpods|buds|headset|wireless|sp-/i.test(d.label));
      const fallbackDev = devices.find((d) => d.label && !/^default$/i.test(d.label));
      const picked = btDev || fallbackDev;
      if (picked && picked.label !== audioSettings.btDeviceName) {
        setAudioSettings((prev) => {
          const next = { ...prev, btDeviceName: picked.label };
          localStorage.setItem('melodic_audio_settings', JSON.stringify(next));
          return next;
        });
      }
    });
  }, [audioSettings.btExclusive, audioSettings.btDeviceName]);

  // Restore last session on mount (resolving persistent localdb://, offline://, fshandle:// URIs cleanly)
  useEffect(() => {
    if (restoreMode === 'nothing') return;
    const last = readJson<Track | null>('melodic_last_track', null);
    if (!last) return;

    const persistentUri = isPersistentLocalUri(last.storageUri)
      ? last.storageUri!
      : isPersistentLocalUri(last.src)
      ? last.src
      : null;

    if (persistentUri) {
      if (persistentUri.startsWith('offline://')) {
        const id = decodeURIComponent(persistentUri.slice('offline://'.length));
        void getOfflineDownload(id).then((track) => {
          if (track) {
            setCurrentTrack(track);
            setQueue([track]);
            setCurrentIndex(0);
          }
        });
      } else {
        void resolveLocalAudioBlobUrl(persistentUri, { requestPermission: false }).then((blobUrl) => {
          if (blobUrl) {
            const restored: Track = { ...last, src: blobUrl, storageUri: persistentUri };
            setCurrentTrack(restored);
            setQueue([restored]);
            setCurrentIndex(0);
          } else {
            const fallback: Track = { ...last, src: persistentUri, storageUri: persistentUri };
            setCurrentTrack(fallback);
            setQueue([fallback]);
            setCurrentIndex(0);
          }
        });
      }
    } else if (last.src && !last.src.startsWith('blob:')) {
      setCurrentTrack(last);
      setQueue([last]);
      setCurrentIndex(0);
    } else if (last.platform === 'local') {
      void findLocalAudioMatchByMeta({
        id: last.id,
        title: last.title,
        artist: last.artist,
        fileName: last.fileName,
      }).then((match) => {
        if (match) {
          const restored: Track = { ...last, src: match.blobUrl, storageUri: match.storageUri };
          setCurrentTrack(restored);
          setQueue([restored]);
          setCurrentIndex(0);
        }
      });
    }
  }, []);

  // Sync Google / YouTube OAuth state
  useEffect(() => {
    return initYouTubeAuth(
      (user) => {
        setYoutubeSignedIn(true);
        const acc: YouTubeAccount = {
          email: user.email || undefined,
          name: user.displayName || undefined,
          photoUrl: user.photoURL || undefined,
          provider: 'google',
          connectedAt: Date.now(),
        };
        setYoutubeAccount(acc);
        localStorage.setItem('melodic_yt_account', JSON.stringify(acc));
      },
      () => {
        setYoutubeSignedIn(false);
      }
    );
  }, []);

  const activeList = useMemo(() => (isShuffle ? shuffledQueue : queue), [isShuffle, shuffledQueue, queue]);

  useEffect(() => {
    activeListRef.current = activeList;
  }, [activeList]);

  const playTrackFromList = useCallback(
    (list: Track[], index: number, openDrawer = false) => {
      if (!list.length || index < 0 || index >= list.length) return;
      const rawTrack = list[index];
      const cachedArt = resolvedArtworkMapRef.current[rawTrack.id];
      const track: Track = {
        ...rawTrack,
        ...(cachedArt?.cover && isGenericFallbackCover(rawTrack.cover)
          ? {
              cover: cachedArt.cover,
              album:
                isGenericAlbumLabel(rawTrack.album) && cachedArt.album ? cachedArt.album : rawTrack.album,
            }
          : {}),
      };
      const recoveredYt = extractYouTubeId(track.youtubeId || track.src);
      if (recoveredYt) {
        track.youtubeId = recoveredYt;
        track.platform = 'youtube';
      }
      setCurrentIndex(index);
      setCurrentTrack(track);
      setCurrentCodec(track.codec || '');
      setCurrentTime(0);
      setDuration(track.duration || 0);

      if (!prefs.incognito) {
        const offlineMatch = offlineDownloads.find((item) => item.id === track.id);
        const persistentUri = isPersistentLocalUri(track.storageUri)
          ? track.storageUri!
          : isPersistentLocalUri(track.src)
          ? track.src
          : offlineMatch
          ? `offline://${encodeURIComponent(track.id)}`
          : null;

        const persistentTrack: Track | null = persistentUri
          ? {
              ...track,
              src: persistentUri,
              storageUri: persistentUri,
              // Trim huge embedded data-URI covers out of localStorage copies; IndexedDB keeps the full cover
              cover: track.cover && track.cover.length > 40000 ? undefined : track.cover,
            }
          : null;

        setRecentHistory((prev) => {
          const historyTrack = persistentTrack || (track.src.startsWith('blob:') ? null : track);
          if (!historyTrack) return prev;
          const next = [historyTrack, ...prev.filter((t) => t.id !== track.id)].slice(0, 30);
          try {
            localStorage.setItem('melodic_recent', JSON.stringify(next));
          } catch {
            // Ignore localStorage quota overflow
          }
          return next;
        });
        if (persistentTrack) {
          try {
            localStorage.setItem('melodic_last_track', JSON.stringify(persistentTrack));
          } catch {
            // Ignore localStorage quota overflow
          }
        }
        setTotalPlays((p) => {
          const next = p + 1;
          localStorage.setItem('melodic_stats', JSON.stringify({ plays: next }));
          return next;
        });
        setPlayCounts((prev) => {
          const next = { ...prev, [track.id]: (prev[track.id] || 0) + 1 };
          try {
            localStorage.setItem('melodic_play_counts', JSON.stringify(next));
          } catch {
            // Ignore storage limit
          }
          return next;
        });
      }

      const playTarget =
        isPersistentLocalUri(track.storageUri) && (!track.src || !isLiveSessionBlobUrl(track.src))
          ? track.storageUri!
          : track.youtubeId || track.src;

      void audioEngine.loadAndPlay(playTarget, {
        title: track.title,
        artist: track.artist,
        cover: resolveTrackCover(track),
        album: track.album || track.platform,
        codec: track.codec,
        mime: track.mime,
        storageUri: track.storageUri,
        duration: track.duration,
      });

      if (openDrawer) setFullPlayerOpen(true);
    },
    [prefs.incognito, offlineDownloads]
  );

  const generateShuffled = useCallback((source: Track[], firstTrack?: Track): Track[] => {
    const copy = source.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    if (firstTrack) {
      const idx = copy.findIndex((t) => t.id === firstTrack.id);
      if (idx > 0) [copy[0], copy[idx]] = [copy[idx], copy[0]];
    }
    return copy;
  }, []);

  const startPlaybackQueue = useCallback(
    (tracks: Track[], startIndex = 0, keepStation = false) => {
      if (!tracks.length) return;
      consecutivePlaybackFailuresRef.current = 0;
      if (!keepStation) setActiveStationLabel(null);
      const clamped = Math.max(0, Math.min(tracks.length - 1, startIndex));
      setQueue(tracks);
      if (isShuffle) {
        const shuf = generateShuffled(tracks, tracks[clamped]);
        setShuffledQueue(shuf);
        playTrackFromList(shuf, 0, true);
      } else {
        playTrackFromList(tracks, clamped, true);
      }
    },
    [isShuffle, generateShuffled, playTrackFromList]
  );

  const getLocalSimilarTracks = useCallback(
    (seed: Track, excludeKeys: Set<string>) => {
      const seedArtist = (seed.artist || '').split(',')[0].trim().toLowerCase();
      const seedGenre = (seed.genre || '').trim().toLowerCase();
      const scored: Array<{ track: Track; score: number }> = [];

      for (const t of allTracks) {
        if (!t || isTrackHidden(t, hiddenTrackIds)) continue;
        if (!hasCompatibleRadioGenre(seed, t)) continue;
        const yt = t.youtubeId || '';
        const meta = `${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`;
        if (excludeKeys.has(t.id) || (yt && excludeKeys.has(yt)) || excludeKeys.has(meta)) continue;

        let score = 0;
        const artistLower = (t.artist || '').toLowerCase();
        if (seedArtist && artistLower === seedArtist) score += 4;
        if (seedGenre && (t.genre || '').trim().toLowerCase() === seedGenre) score += 6;
        if (!score) continue;
        score += Math.random() * 1.25;
        scored.push({ track: t, score });
      }

      scored.sort((a, b) => b.score - a.score);
      return scored.map((item) => item.track);
    },
    [allTracks, hiddenTrackIds]
  );

  const fetchSimilarBatch = useCallback(
    async (seed: Track, excludeSet: Set<string>, round = 0, limit = 36): Promise<Track[]> => {
      const params = new URLSearchParams();
      const yt = seed.youtubeId || extractYouTubeId(seed.src || '');
      if (yt) params.set('videoId', yt);
      if (seed.title) params.set('title', seed.title);
      if (seed.artist) params.set('artist', seed.artist);
      if (seed.genre) params.set('genre', seed.genre);
      params.set('limit', String(limit));
      params.set('round', String(round));

      const excludeList = Array.from(excludeSet)
        .filter((k) => !k.includes('::'))
        .slice(-180);
      if (excludeList.length) params.set('exclude', excludeList.join(','));

      const headers: Record<string, string> = {};
      if (youtubeApiKey) headers['x-youtube-key'] = youtubeApiKey;
      if (prefs.use_proxy && proxyHost) headers['x-proxy-host'] = proxyHost;

      let remoteTracks: Track[] = [];
      const radioData = await safeApiFetchJson<{ tracks?: Track[] }>(
        `/api/radio?${params.toString()}`,
        { headers, timeoutMs: 10000 }
      );
      if (radioData?.tracks?.length) {
        remoteTracks = radioData.tracks.filter((t) => !isTrackHidden(t, hiddenTrackIds));
      } else {
        const directRadio = await fetchSimilarTracksClient(seed, excludeSet, round, limit);
        remoteTracks = directRadio.filter((t) => !isTrackHidden(t, hiddenTrackIds));
      }

      const localCandidates = getLocalSimilarTracks(seed, excludeSet);
      const seen = new Set<string>(excludeSet);
      const merged: Track[] = [];
      for (const t of [...remoteTracks, ...localCandidates]) {
        if (!t || isTrackHidden(t, hiddenTrackIds) || !hasCompatibleRadioGenre(seed, t)) continue;
        const ytKey = t.youtubeId || '';
        const metaKey = `${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`;
        if (seen.has(t.id) || (ytKey && seen.has(ytKey)) || seen.has(metaKey)) continue;
        seen.add(t.id);
        if (ytKey) seen.add(ytKey);
        seen.add(metaKey);
        merged.push(t);
      }
      return diversifyRadioTracks(merged, seed).slice(0, limit);
    },
    [getLocalSimilarTracks, hiddenTrackIds, prefs.use_proxy, proxyHost, youtubeApiKey]
  );

  const extendInfinityQueue = useCallback(
    async (autoPlayAdded = false, explicitSeed?: Track | null): Promise<number> => {
      if (infinityInFlightRef.current) return 0;
      const currentList = activeListRef.current;
      const seed =
        explicitSeed ||
        currentTrackRef.current ||
        stationSeedRef.current ||
        currentList[currentList.length - 1];
      if (!seed) return 0;

      infinityInFlightRef.current = true;
      setInfinityLoading(true);
      try {
        stationRoundRef.current += 1;
        const excludeSet = new Set<string>(hiddenTrackIds);
        const addKey = (t: Track) => {
          excludeSet.add(t.id);
          if (t.youtubeId) excludeSet.add(t.youtubeId);
          excludeSet.add(`${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`);
        };
        addKey(seed);
        queueRef.current.forEach(addKey);
        shuffledQueueRef.current.forEach(addKey);

        const additions = await fetchSimilarBatch(seed, excludeSet, stationRoundRef.current, 24);
        if (!additions.length) return 0;

        // Re-verify against latest queue state in case user modified queue during fetch
        const latestSeen = new Set<string>(hiddenTrackIds);
        const markSeen = (t: Track) => {
          latestSeen.add(t.id);
          if (t.youtubeId) latestSeen.add(t.youtubeId);
          latestSeen.add(`${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`);
        };
        queueRef.current.forEach(markSeen);
        shuffledQueueRef.current.forEach(markSeen);

        const fresh = additions.filter((t) => {
          if (isTrackHidden(t, hiddenTrackIds)) return false;
          const yt = t.youtubeId || '';
          const meta = `${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`;
          return !latestSeen.has(t.id) && !(yt && latestSeen.has(yt)) && !latestSeen.has(meta);
        });
        if (!fresh.length) return 0;

        const nextQueue = [...queueRef.current, ...fresh];
        const shuffledAdditions = isShuffleRef.current ? generateShuffled(fresh) : fresh;
        const nextShuffled = [...shuffledQueueRef.current, ...shuffledAdditions];
        const prevLen = activeListRef.current.length;

        setQueue(nextQueue);
        queueRef.current = nextQueue;
        setShuffledQueue(nextShuffled);
        shuffledQueueRef.current = nextShuffled;

        const nextActive = isShuffleRef.current ? nextShuffled : nextQueue;
        activeListRef.current = nextActive;

        if (autoPlayAdded && nextActive.length > prevLen) {
          playTrackFromList(nextActive, prevLen);
        }
        return fresh.length;
      } finally {
        infinityInFlightRef.current = false;
        setInfinityLoading(false);
      }
    },
    [fetchSimilarBatch, generateShuffled, hiddenTrackIds, playTrackFromList]
  );

  const handleToggleInfinityQueue = useCallback(() => {
    setInfinityQueue((prev) => {
      const next = !prev;
      localStorage.setItem('melodic_infinity', next ? '1' : '0');
      showToast(
        resolveLanguage(lang) === 'es'
          ? next
            ? 'Cola infinita activada'
            : 'Cola infinita desactivada'
          : next
          ? 'Infinity queue enabled'
          : 'Infinity queue disabled'
      );
      return next;
    });
  }, [lang, showToast]);

  const handleLoadMoreSimilar = useCallback(async () => {
    const added = await extendInfinityQueue(false, stationSeedRef.current || currentTrackRef.current);
    if (added > 0) {
      showToast(
        resolveLanguage(lang) === 'es'
          ? `+${added} canciones similares añadidas`
          : `+${added} similar tracks added`
      );
    } else {
      showToast(
        resolveLanguage(lang) === 'es'
          ? 'No se encontraron más canciones similares por ahora'
          : 'No additional similar tracks found right now'
      );
    }
  }, [extendInfinityQueue, lang, showToast]);

  const handleDislikeAndRemoveTrack = useCallback(
    (target: Track) => {
      if (!target) return;
      const es = resolveLanguage(lang) === 'es';
      const targetYt = target.youtubeId || extractYouTubeId(target.src || '');
      const matchesTarget = (t: Track) =>
        t.id === target.id || (!!targetYt && (t.youtubeId === targetYt || t.id === targetYt));

      setHiddenTrackIds((prev) => {
        const next = new Set(prev);
        next.add(target.id);
        if (targetYt) next.add(targetYt);
        localStorage.setItem('melodic_hidden_ids', JSON.stringify([...next]));
        return next;
      });

      setRecentHistory((prev) => {
        const next = prev.filter((t) => !matchesTarget(t));
        localStorage.setItem('melodic_recent', JSON.stringify(next));
        return next;
      });
      setRemoteSearchTracks((prev) => prev.filter((t) => !matchesTarget(t)));

      const oldQueue = queueRef.current;
      const oldShuffled = shuffledQueueRef.current;
      const oldActive = isShuffleRef.current ? oldShuffled : oldQueue;
      const oldIdx = currentIndexRef.current;

      const nextQueue = oldQueue.filter((t) => !matchesTarget(t));
      const nextShuffled = oldShuffled.filter((t) => !matchesTarget(t));
      const nextActive = isShuffleRef.current ? nextShuffled : nextQueue;

      setQueue(nextQueue);
      queueRef.current = nextQueue;
      setShuffledQueue(nextShuffled);
      shuffledQueueRef.current = nextShuffled;
      activeListRef.current = nextActive;

      let removedBefore = 0;
      for (let i = 0; i < oldIdx && i < oldActive.length; i++) {
        if (matchesTarget(oldActive[i])) removedBefore++;
      }
      const adjustedIdx = Math.max(0, oldIdx - removedBefore);
      const removedCurrent =
        (currentTrackRef.current && matchesTarget(currentTrackRef.current)) ||
        (oldIdx >= 0 && oldIdx < oldActive.length && matchesTarget(oldActive[oldIdx]));

      if (removedCurrent) {
        if (nextActive.length > 0) {
          const nextPlayIdx = Math.min(adjustedIdx, nextActive.length - 1);
          playTrackFromList(nextActive, nextPlayIdx);
        } else {
          setCurrentIndex(-1);
          setCurrentTrack(null);
          setIsPlaying(false);
          audioEngine.pause();
          if (infinityQueue) {
            void extendInfinityQueue(true, stationSeedRef.current || target);
          }
        }
      } else if (oldIdx >= 0) {
        setCurrentIndex(nextActive.length ? Math.min(adjustedIdx, nextActive.length - 1) : -1);
      }

      showToast(es ? 'Canción retirada de la cola y recomendaciones' : 'Song removed from queue & recommendations');
    },
    [extendInfinityQueue, infinityQueue, lang, playTrackFromList, showToast]
  );

  const handleRemoveQueueIndex = useCallback(
    (idx: number) => {
      const es = resolveLanguage(lang) === 'es';
      const oldActive = activeListRef.current;
      if (idx < 0 || idx >= oldActive.length) return;
      const target = oldActive[idx];
      const oldIdx = currentIndexRef.current;

      let nextQueue: Track[];
      let nextShuffled: Track[];

      if (isShuffleRef.current) {
        nextShuffled = oldActive.filter((_, i) => i !== idx);
        const qIdx = queueRef.current.findIndex((t) => t.id === target.id);
        nextQueue = qIdx >= 0 ? queueRef.current.filter((_, i) => i !== qIdx) : queueRef.current;
      } else {
        nextQueue = oldActive.filter((_, i) => i !== idx);
        nextShuffled = shuffledQueueRef.current.filter((t, i, arr) =>
          i === arr.findIndex((x) => x.id === target.id) ? false : true
        );
      }

      const nextActive = isShuffleRef.current ? nextShuffled : nextQueue;
      setQueue(nextQueue);
      queueRef.current = nextQueue;
      setShuffledQueue(nextShuffled);
      shuffledQueueRef.current = nextShuffled;
      activeListRef.current = nextActive;

      if (idx === oldIdx) {
        if (nextActive.length > 0) {
          playTrackFromList(nextActive, Math.min(idx, nextActive.length - 1));
        } else {
          setCurrentIndex(-1);
          setCurrentTrack(null);
          setIsPlaying(false);
          audioEngine.pause();
          if (infinityQueue) {
            void extendInfinityQueue(true, stationSeedRef.current || target);
          }
        }
      } else if (idx < oldIdx) {
        setCurrentIndex(Math.max(0, oldIdx - 1));
      }

      showToast(es ? 'Quitada de la cola' : 'Removed from queue');
    },
    [extendInfinityQueue, infinityQueue, lang, playTrackFromList, showToast]
  );

  const startTrackRadio = useCallback(
    async (seed: Track) => {
      if (!seed) return;
      const seedTrack: Track = { ...seed };
      const recoveredYt = extractYouTubeId(seedTrack.youtubeId || seedTrack.src);
      if (recoveredYt) {
        seedTrack.youtubeId = recoveredYt;
        seedTrack.platform = 'youtube';
      }

      stationSeedRef.current = seedTrack;
      stationRoundRef.current = 0;
      lastAutoExtendKeyRef.current = '';
      setActiveStationLabel(seedTrack.title);
      setStationLoading(true);
      showToast(
        resolveLanguage(lang) === 'es' ? `Iniciando emisora: ${seedTrack.title}` : `Starting radio: ${seedTrack.title}`
      );

      // Local immediate related tracks so station plays instantly without waiting
      const seedExcludes = new Set<string>(hiddenTrackIds);
      seedExcludes.add(seedTrack.id);
      if (seedTrack.youtubeId) seedExcludes.add(seedTrack.youtubeId);
      seedExcludes.add(`${String(seedTrack.title || '').toLowerCase()}::${String(seedTrack.artist || '').toLowerCase()}`);

      const localRelated = getLocalSimilarTracks(seedTrack, seedExcludes);
      const initialQueue = [seedTrack, ...diversifyRadioTracks(localRelated, seedTrack).slice(0, 14)];

      const alreadyPlayingSeed = currentTrack?.id === seedTrack.id && isPlaying;
      setIsShuffle(false);
      isShuffleRef.current = false;
      setQueue(initialQueue);
      queueRef.current = initialQueue;
      setShuffledQueue(initialQueue);
      shuffledQueueRef.current = initialQueue;
      activeListRef.current = initialQueue;

      if (alreadyPlayingSeed) {
        setCurrentIndex(0);
        currentIndexRef.current = 0;
      } else {
        playTrackFromList(initialQueue, 0, true);
      }

      try {
        const similarTracks = await fetchSimilarBatch(seedTrack, seedExcludes, 0, 38);
        if (
          similarTracks.length &&
          stationSeedRef.current === seedTrack &&
          queueRef.current === initialQueue &&
          currentTrackRef.current?.id === seedTrack.id
        ) {
          const nextQueue = [seedTrack, ...similarTracks.slice(0, 38)];
          setQueue(nextQueue);
          queueRef.current = nextQueue;
          setShuffledQueue(nextQueue);
          shuffledQueueRef.current = nextQueue;
          activeListRef.current = nextQueue;
          setCurrentIndex(0);
          currentIndexRef.current = 0;
        }
      } catch {
        // Keep local related station tracks if remote request fails
      } finally {
        setStationLoading(false);
      }
    },
    [
      currentTrack?.id,
      fetchSimilarBatch,
      getLocalSimilarTracks,
      hiddenTrackIds,
      isPlaying,
      lang,
      playTrackFromList,
      showToast,
    ]
  );

  // Auto-prefetch fresh similar tracks before reaching the end when Infinity Queue is active
  useEffect(() => {
    if (!infinityQueue) return;
    if (!activeList.length || currentIndex < 0) return;
    const remaining = activeList.length - 1 - currentIndex;
    if (remaining > 2) return;
    const triggerKey = `${currentTrack?.id || ''}_${activeList.length}`;
    if (lastAutoExtendKeyRef.current === triggerKey) return;
    lastAutoExtendKeyRef.current = triggerKey;
    void extendInfinityQueue(false);
  }, [infinityQueue, activeList.length, currentIndex, currentTrack?.id, extendInfinityQueue]);

  const playNextTrack = useCallback(
    (fromAutoEnd = false) => {
      if (repeatMode === 'one' && fromAutoEnd) {
        playTrackFromList(activeList, currentIndex);
        return;
      }
      if (!activeList.length) return;
      let nextIdx = currentIndex + 1;
      if (nextIdx >= activeList.length) {
        if (fromAutoEnd && audioSettings.playNextFolder && currentTrack) {
          const currFolder = currentTrack.folder || currentTrack.album || '';
          const folderGroups = new Map<string, Track[]>();
          allTracks.forEach((tr) => {
            if (isTrackHidden(tr, hiddenTrackIds)) return;
            const key = tr.folder || tr.album || '';
            if (!key) return;
            if (!folderGroups.has(key)) folderGroups.set(key, []);
            folderGroups.get(key)!.push(tr);
          });
          const keys = [...folderGroups.keys()];
          if (keys.length > 1) {
            const idx = keys.indexOf(currFolder);
            const nextKey = keys[(idx + 1) % keys.length];
            const nextFolderTracks = folderGroups.get(nextKey) || [];
            if (nextFolderTracks.length) {
              setQueue(nextFolderTracks);
              if (isShuffle) setShuffledQueue(nextFolderTracks);
              playTrackFromList(nextFolderTracks, 0);
              return;
            }
          }
        }
        if (infinityQueue && (repeatMode === 'off' || fromAutoEnd)) {
          const seed = currentTrack || stationSeedRef.current || activeList[activeList.length - 1];
          if (seed) {
            const excludeSet = new Set<string>(hiddenTrackIds);
            activeList.forEach((t) => {
              excludeSet.add(t.id);
              if (t.youtubeId) excludeSet.add(t.youtubeId);
              excludeSet.add(`${String(t.title || '').toLowerCase()}::${String(t.artist || '').toLowerCase()}`);
            });
            const instantLocal = getLocalSimilarTracks(seed, excludeSet).slice(0, 12);
            if (instantLocal.length) {
              const nextQueue = [...queue, ...instantLocal];
              const nextShuffled = [...shuffledQueue, ...(isShuffle ? generateShuffled(instantLocal) : instantLocal)];
              const nextActive = isShuffle ? nextShuffled : nextQueue;
              const startAt = activeList.length;
              setQueue(nextQueue);
              queueRef.current = nextQueue;
              setShuffledQueue(nextShuffled);
              shuffledQueueRef.current = nextShuffled;
              activeListRef.current = nextActive;
              playTrackFromList(nextActive, startAt);
              void extendInfinityQueue(false, seed);
              return;
            }
            void extendInfinityQueue(true, seed);
            return;
          }
        }
        if (repeatMode === 'all' || (fromAutoEnd && continueQueue)) {
          nextIdx = 0;
        } else {
          return;
        }
      }
      playTrackFromList(activeList, nextIdx);
    },
    [
      repeatMode,
      activeList,
      currentIndex,
      audioSettings.playNextFolder,
      currentTrack,
      allTracks,
      hiddenTrackIds,
      isShuffle,
      infinityQueue,
      getLocalSimilarTracks,
      queue,
      shuffledQueue,
      generateShuffled,
      extendInfinityQueue,
      continueQueue,
      playTrackFromList,
    ]
  );

  const playPrevTrack = useCallback(() => {
    if (audioEngine.getCurrentTime() > 4) {
      audioEngine.seek(0);
      return;
    }
    if (!activeList.length) return;
    const prevIdx = currentIndex - 1 < 0 ? activeList.length - 1 : currentIndex - 1;
    playTrackFromList(activeList, prevIdx);
  }, [activeList, currentIndex, playTrackFromList]);

  // Wire audioEngine callbacks
  useEffect(() => {
    audioEngine.onPlayStateChange = (playing) => {
      setIsPlaying(playing);
      if (playing) {
        consecutivePlaybackFailuresRef.current = 0;
      }
    };
    audioEngine.onYtAutoplayBlocked = (blocked) => setYtBlocked(blocked);
    audioEngine.onCodecChange = (codec) => setCurrentCodec(codec);
    audioEngine.onTimeUpdate = (t, d) => {
      setCurrentTime(t);
      setDuration(d);
    };
    audioEngine.onTrackEnd = () => {
      if (sleepEndOfTrack) {
        setSleepEndOfTrack(false);
        audioEngine.pause();
        showToast(resolveLanguage(lang) === 'es' ? 'Temporizador completado' : 'Sleep timer finished');
        return;
      }
      playNextTrack(true);
    };
    audioEngine.onNextTrackAction = () => {
      consecutivePlaybackFailuresRef.current = 0;
      playNextTrack(false);
    };
    audioEngine.onPrevTrackAction = () => {
      consecutivePlaybackFailuresRef.current = 0;
      playPrevTrack();
    };
    audioEngine.onLocalRecoveryNeeded = async (failedSrc) => {
      if (isPersistentLocalUri(failedSrc)) {
        const directResolved = await resolveLocalAudioBlobUrl(failedSrc, { requestPermission: true });
        if (directResolved) return directResolved;
      }
      const tr = currentTrackRef.current;
      if (!tr) return null;
      if (isPersistentLocalUri(tr.storageUri)) {
        const resolved = await resolveLocalAudioBlobUrl(tr.storageUri!, { requestPermission: true });
        if (resolved) {
          setCurrentTrack((prev) => (prev && prev.id === tr.id ? { ...prev, src: resolved } : prev));
          return resolved;
        }
      }
      const match = await findLocalAudioMatchByMeta({
        id: tr.id,
        title: tr.title,
        artist: tr.artist,
        fileName: tr.fileName,
      });
      if (match) {
        const patch = { src: match.blobUrl, storageUri: match.storageUri };
        setCurrentTrack((prev) => (prev && prev.id === tr.id ? { ...prev, ...patch } : prev));
        setImportedTracks((prev) =>
          prev.map((item) => (item.id === tr.id ? { ...item, ...patch } : item))
        );
        return match.blobUrl;
      }
      return null;
    };
    audioEngine.onError = async (msg) => {
      const curr = currentTrackRef.current;
      if (curr?.platform === 'local' && activeList.length <= 1) {
        showToast(msg);
        return;
      }
      if (curr && curr.platform !== 'local' && (curr.title || curr.artist)) {
        const retries = (ytRetryCountRef.current[curr.id] || 0) + 1;
        if (retries === 1 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          ytRetryCountRef.current[curr.id] = retries;
          try {
            const fbParams = new URLSearchParams();
            if (curr.youtubeId) fbParams.set('videoId', curr.youtubeId);
            if (curr.title) fbParams.set('title', curr.title);
            if (curr.artist) fbParams.set('artist', curr.artist);
            if (curr.duration) fbParams.set('duration', String(Math.round(curr.duration)));
            const apiFb = await safeApiFetchJson<{ url?: string | null }>(
              `/api/fallback-audio?${fbParams.toString()}`,
              { timeoutMs: 2400 }
            );
            let recoveredUrl = apiFb?.url || null;
            let recoveredCodec = curr.codec;
            if (!recoveredUrl) {
              const directFb = await resolveTrackAudioClient({
                videoId: curr.youtubeId || undefined,
                title: curr.title,
                artist: curr.artist,
                durationHint: curr.duration,
                allowPreviewFallback: true,
              });
              recoveredUrl = directFb?.url || null;
              recoveredCodec = directFb?.codec || recoveredCodec;
            }
            if (recoveredUrl && currentTrackRef.current?.id === curr.id) {
              void audioEngine.loadAndPlay(recoveredUrl, {
                title: curr.title,
                artist: curr.artist,
                cover: resolveTrackCover(curr),
                album: curr.album || curr.platform,
                codec: recoveredCodec,
                mime: curr.mime,
                duration: curr.duration,
              });
              return;
            }
          } catch {
            // Fall through to standard error handling
          }
        }
      }
      showToast(msg);
      consecutivePlaybackFailuresRef.current += 1;
      if (activeList.length > 1 && consecutivePlaybackFailuresRef.current < 3) {
        window.setTimeout(() => playNextTrack(true), 1200);
      }
    };
    audioEngine.onYtError = async (failedVideoId) => {
      failedYtIdsRef.current.add(failedVideoId);
      const track = currentTrackRef.current;
      if (!track || (!track.title && !track.artist)) {
        consecutivePlaybackFailuresRef.current += 1;
        if (activeList.length > 1 && consecutivePlaybackFailuresRef.current < 3) {
          playNextTrack(true);
        }
        return;
      }
      const retries = (ytRetryCountRef.current[track.id] || 0) + 1;
      ytRetryCountRef.current[track.id] = retries;

      if (retries === 1 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        try {
          const fbParams = new URLSearchParams();
          fbParams.set('videoId', failedVideoId);
          if (track.title) fbParams.set('title', track.title);
          if (track.artist) fbParams.set('artist', track.artist);
          if (track.duration) fbParams.set('duration', String(Math.round(track.duration)));
          const fbData = await safeApiFetchJson<{ url?: string | null }>(
            `/api/fallback-audio?${fbParams.toString()}`,
            { timeoutMs: 2400 }
          );
          let fallbackUrl = fbData?.url || null;
          let fallbackCodec = track.codec;
          if (!fallbackUrl) {
            const directFb = await resolveTrackAudioClient({
              videoId: failedVideoId,
              title: track.title,
              artist: track.artist,
              durationHint: track.duration,
              allowPreviewFallback: true,
            });
            fallbackUrl = directFb?.url || null;
            fallbackCodec = directFb?.codec || fallbackCodec;
          }
          if (fallbackUrl && currentTrackRef.current?.id === track.id) {
            void audioEngine.loadAndPlay(fallbackUrl, {
              title: track.title,
              artist: track.artist,
              cover: resolveTrackCover(track),
              album: track.album || track.platform,
              codec: fallbackCodec,
              mime: track.mime,
              duration: track.duration,
            });
            return;
          }
        } catch {
          // Continue to alternate search fallback
        }
      }

      if (retries <= 2 && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
        try {
          const suffix = retries === 1 ? 'audio' : 'lyrics';
          const q = `${track.title || ''} ${track.artist || ''} ${suffix}`.trim();
          const data = await safeApiFetchJson<{ tracks?: Track[] }>(
            `/api/search?q=${encodeURIComponent(q)}&embedFallback=1`,
            { timeoutMs: 2500 }
          );
          const alt = (data?.tracks || []).find(
            (cand) => cand?.youtubeId && !failedYtIdsRef.current.has(cand.youtubeId)
          );
          if (alt?.youtubeId && currentTrackRef.current?.id === track.id) {
            void audioEngine.loadAndPlay(alt.youtubeId, {
              title: track.title,
              artist: track.artist,
              cover: resolveTrackCover(track),
              album: track.album || track.platform,
              codec: track.codec,
              mime: track.mime,
              duration: track.duration,
            });
            return;
          }
          const directAlt = (await searchMusicDirectClient(`${track.title || ''} ${track.artist || ''}`.trim(), 5))[0];
          if (directAlt?.src && currentTrackRef.current?.id === track.id) {
            void audioEngine.loadAndPlay(directAlt.src, {
              title: track.title,
              artist: track.artist,
              cover: resolveTrackCover(track),
              album: track.album || track.platform,
              codec: directAlt.codec || track.codec,
              mime: directAlt.mime || track.mime,
              duration: track.duration,
            });
            return;
          }
        } catch {
          // Ignore search fallback error
        }
      }
      consecutivePlaybackFailuresRef.current += 1;
      const hasMoreToTry = activeList.length > 1 && consecutivePlaybackFailuresRef.current < 3;
      showToast(
        resolveLanguage(lang) === 'es'
          ? hasMoreToTry
            ? 'Pista no disponible, saltando...'
            : 'No se pudo cargar la reproducción'
          : hasMoreToTry
          ? 'Track unavailable, skipping...'
          : 'Playback could not be loaded'
      );
      if (hasMoreToTry) {
        window.setTimeout(() => playNextTrack(true), 900);
      }
    };
  }, [sleepEndOfTrack, lang, playNextTrack, playPrevTrack, activeList.length, showToast]);

  const handleTogglePlay = useCallback(() => {
    if (!audioEngine.hasActiveSource()) {
      if (currentTrack) {
        playTrackFromList(activeList.length ? activeList : [currentTrack], Math.max(0, currentIndex), false);
      } else if (allTracks.length) {
        startPlaybackQueue(allTracks, 0);
      }
      return;
    }
    audioEngine.togglePlay();
  }, [activeList, allTracks, currentIndex, currentTrack, playTrackFromList, startPlaybackQueue]);

  useEffect(() => {
    audioEngine.setOverlayHidden(activeSheet !== null);
  }, [activeSheet]);

  // Sleep Timer Countdown
  useEffect(() => {
    if (sleepRemaining <= 0) return;
    const timer = window.setInterval(() => {
      setSleepRemaining((prev) => {
        if (prev <= 1) {
          audioEngine.pause();
          showToast(resolveLanguage(lang) === 'es' ? 'Temporizador completado' : 'Sleep timer finished');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [sleepRemaining, lang, showToast]);

  const sleepLabel = useMemo(() => {
    if (sleepEndOfTrack) return translate(lang, 'endOfTrack');
    if (sleepRemaining > 0) return formatTime(sleepRemaining);
    return null;
  }, [sleepEndOfTrack, sleepRemaining, lang]);

  // Live Remote Search (debounced via server /api/search with AbortController + stale guard)
  useEffect(() => {
    const q = String(searchQuery || '').trim();
    const searchable =
      platform === 'youtube' ||
      platform === 'all' ||
      platform === 'yandex' ||
      platform === 'spotify' ||
      platform === 'deezer' ||
      platform === 'soundcloud' ||
      platform === 'vk';

    const reqSeq = ++searchRequestSeqRef.current;

    if (!q || !searchable) {
      setRemoteSearchTracks([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;

    const sanitizeSearchTracks = (raw: Track[] | undefined): Track[] => {
      if (!Array.isArray(raw)) return [];
      return raw
        .filter((t): t is Track => Boolean(t && (t.id || t.youtubeId || t.src)))
        .map((t, idx) => ({
          ...t,
          id: String(t.id || t.youtubeId || `sr_${reqSeq}_${idx}`),
          title: String(t.title || 'Track'),
          artist: String(t.artist || 'YouTube'),
          album: String(t.album || 'YouTube'),
          platform: t.platform || 'youtube',
          duration: Number(t.duration) || 0,
          src: String(t.src || t.youtubeId || ''),
        }));
    };

    const timer = window.setTimeout(async () => {
      try {
        const oauthToken = getYouTubeAccessToken();
        if (oauthToken && (platform === 'youtube' || platform === 'all')) {
          const authTracks = await searchYouTubeWithToken(q, oauthToken);
          if (reqSeq !== searchRequestSeqRef.current) return;
          if (authTracks.length) {
            setRemoteSearchTracks(sanitizeSearchTracks(authTracks));
            return;
          }
        }
        const headers: Record<string, string> = {};
        if (youtubeApiKey) headers['x-youtube-key'] = youtubeApiKey;
        if (prefs.use_proxy && proxyHost) headers['x-proxy-host'] = proxyHost;
        const apiData = await safeApiFetchJson<{ tracks?: Track[] }>(
          `/api/search?q=${encodeURIComponent(q)}`,
          {
            headers,
            signal: controller?.signal,
            timeoutMs: 2600,
          }
        );
        if (reqSeq !== searchRequestSeqRef.current) return;
        let foundTracks = apiData?.tracks || [];
        if (!foundTracks.length) {
          foundTracks = await searchMusicDirectClient(q, 24, controller?.signal);
          if (reqSeq !== searchRequestSeqRef.current) return;
        }
        setRemoteSearchTracks(sanitizeSearchTracks(foundTracks));
      } catch {
        // Ignore aborted or failed remote search; keep local matches clean
      } finally {
        if (reqSeq === searchRequestSeqRef.current) {
          setIsSearching(false);
        }
      }
    }, 320);

    return () => {
      window.clearTimeout(timer);
      controller?.abort();
    };
  }, [searchQuery, platform, youtubeApiKey, youtubeSignedIn, prefs.use_proxy, proxyHost]);

  const searchDisplayTracks = useMemo(() => {
    const q = String(searchQuery || '').trim().toLowerCase();
    const localFiltered = allTracks.filter((t) => {
      if (!t) return false;
      const titleLower = String(t.title || '').toLowerCase();
      const artistLower = String(t.artist || '').toLowerCase();
      const albumLower = String(t.album || '').toLowerCase();
      const hit = !q || titleLower.includes(q) || artistLower.includes(q) || albumLower.includes(q);
      if (!hit) return false;
      if (searchChip === 'artists' && q) return artistLower.includes(q);
      if (searchChip === 'albums' && q) return albumLower.includes(q);
      return true;
    });

    const base = !q && platform !== 'all' ? localFiltered.filter((t) => t.platform === platform) : localFiltered;
    const seen = new Set(base.map((t) => t.youtubeId || t.id));
    const merged = [...base];
    remoteSearchTracks.forEach((t) => {
      if (!t || isTrackHidden(t, hiddenTrackIds)) return;
      const k = t.youtubeId || t.id;
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push(t);
      }
    });
    return merged;
  }, [allTracks, searchQuery, searchChip, platform, remoteSearchTracks, hiddenTrackIds]);

  const toggleLike = useCallback(
    (track: Track) => {
      setLikedTrackIds((prev) => {
        const next = new Set(prev);
        const liked = !next.has(track.id);
        if (liked) next.add(track.id);
        else next.delete(track.id);
        localStorage.setItem('melodic_liked_ids', JSON.stringify([...next]));
        showToast(
          liked
            ? resolveLanguage(lang) === 'es'
              ? 'Añadido a favoritos'
              : 'Added to favorites'
            : resolveLanguage(lang) === 'es'
            ? 'Quitado de favoritos'
            : 'Removed from favorites'
        );
        return next;
      });
    },
    [lang, showToast]
  );

  const createPlaylist = useCallback(
    (name: string, desc: string, initialTracks: Track[] = []) => {
      const pl: Playlist = {
        id: `pl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name,
        desc,
        tracks: initialTracks,
        created: Date.now(),
      };
      setPlaylists((prev) => {
        const next = insertPos === 'start' ? [pl, ...prev] : [...prev, pl];
        void savePlaylistsToDb(next);
        return next;
      });
      showToast(name);
      return pl;
    },
    [insertPos, showToast]
  );

  const persistImportedCatalog = useCallback((tracks: Track[]) => {
    const persistable = tracks
      .filter((t) => !String(t.src || '').startsWith('blob:') || isPersistentLocalUri(t.storageUri))
      .map((t) =>
        isPersistentLocalUri(t.storageUri)
          ? {
              ...t,
              src: t.storageUri!,
              cover: t.cover && t.cover.length > 40000 ? undefined : t.cover,
            }
          : t
      );
    try {
      localStorage.setItem('melodic_imported_tracks', JSON.stringify(persistable));
    } catch {
      // Keep recent subset in localStorage if quota exceeded; local_audio & playlists remain in IndexedDB
      try {
        localStorage.setItem('melodic_imported_tracks', JSON.stringify(persistable.slice(0, 150)));
      } catch {
        // Ignore
      }
    }
  }, []);

  const handleImportLink = async (rawUrl: string, titleOpt?: string, artistOpt?: string) => {
    const url = rawUrl.trim();
    setImportLinkError(null);
    if (!url) {
      const msg = resolveLanguage(lang) === 'es' ? 'Pega un enlace' : 'Paste a link';
      setImportLinkError(msg);
      showToast(msg);
      return;
    }

    const headers: Record<string, string> = {};
    const oauthToken = getYouTubeAccessToken();
    if (oauthToken) headers.Authorization = `Bearer ${oauthToken}`;
    if (youtubeApiKey) headers['x-youtube-key'] = youtubeApiKey;
    if (prefs.use_proxy && proxyHost) headers['x-proxy-host'] = proxyHost;

    // 1. Public Spotify playlist or album
    const isSpotifyCollection = /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album)\//i.test(url);
    if (isSpotifyCollection) {
      try {
        const res = await fetch(`/api/playlist?url=${encodeURIComponent(url)}`, { headers });
        if (!res.ok) {
          const msg = resolveLanguage(lang) === 'es' ? 'No se pudo leer la lista de Spotify' : 'Could not read Spotify playlist';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
        const data = (await res.json()) as { title?: string; tracks?: Track[] };
        const tracks = data.tracks || [];
        if (!tracks.length) {
          const msg =
            resolveLanguage(lang) === 'es'
              ? 'Playlist de Spotify vacía, privada o bloqueada.'
              : 'Spotify playlist is empty, private, or unavailable.';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
        createPlaylist(data.title || 'Spotify Playlist', `${tracks.length} tracks`, tracks);
        startPlaybackQueue(tracks, 0);
        setActiveSheet(null);
        showToast(`Playlist: ${tracks.length}`);
        return;
      } catch {
        const msg = resolveLanguage(lang) === 'es' ? 'Error de conexión al importar Spotify' : 'Network error importing Spotify';
        setImportLinkError(msg);
        showToast(msg);
        return;
      }
    }

    // 2. YouTube / YouTube Music playlist (handles both /playlist?list=... and watch?v=...&list=...)
    const listMatch = url.match(/[?&]list=([\w-]+)/i);
    const ytId = extractYouTubeId(url);

    if (listMatch) {
      const listId = listMatch[1];
      try {
        const params = new URLSearchParams({ listId });
        if (ytId) params.set('videoId', ytId);
        const res = await fetch(`/api/playlist?${params.toString()}`, { headers });
        if (res.ok) {
          const data = (await res.json()) as { title?: string; tracks?: Track[] };
          const tracks = data.tracks || [];
          if (tracks.length) {
            createPlaylist(data.title || `YT ${listId}`, `${tracks.length} tracks`, tracks);
            startPlaybackQueue(tracks, 0);
            setActiveSheet(null);
            showToast(`Playlist: ${tracks.length}`);
            return;
          }
        }
        if (!ytId) {
          const msg =
            resolveLanguage(lang) === 'es'
              ? 'No se pudieron obtener pistas de esta lista (puede ser privada o no listada sin permiso).'
              : 'Could not load tracks from this playlist (it may be private).';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
      } catch {
        if (!ytId) {
          const msg = resolveLanguage(lang) === 'es' ? 'Error de red al importar la playlist' : 'Network error importing playlist';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
      }
    }

    // 3. Single YouTube video
    if (ytId) {
      let title = titleOpt?.trim() || `YouTube ${ytId}`;
      let artist = artistOpt?.trim() || 'YouTube';
      const oe = await safeApiFetchJson<{ title?: string; author_name?: string }>(
        `/api/oembed?videoId=${encodeURIComponent(ytId)}`,
        { timeoutMs: 2200 }
      );
      if (oe) {
        if (!titleOpt && oe.title) title = oe.title;
        if (!artistOpt && oe.author_name) artist = oe.author_name;
      } else {
        const directOe = await fetchYtOEmbedClient(ytId);
        if (!titleOpt && directOe.title) title = directOe.title;
        if (!artistOpt && directOe.artist) artist = directOe.artist;
      }
      const track: Track = {
        id: `link_yt_${ytId}_${Date.now()}`,
        title,
        artist,
        album: 'YouTube',
        platform: 'youtube',
        youtubeId: ytId,
        src: ytId,
        cover: `https://i.ytimg.com/vi/${ytId}/maxresdefault.jpg`,
        duration: 0,
      };
      setImportedTracks((prev) => {
        const next = [track, ...prev];
        persistImportedCatalog(next);
        return next;
      });
      createPlaylist(resolveLanguage(lang) === 'es' ? 'Enlaces' : 'Links', '', [track]);
      startPlaybackQueue([track], 0);
      setActiveSheet(null);
      showToast(`OK · ${track.title}`);
      return;
    }

    // 4. M3U / M3U8 link
    if (/\.m3u8?(\?|$)/i.test(url) || /m3u/i.test(url)) {
      try {
        const apiJson = await safeApiFetchJson<{ text?: string }>('/api/fetch-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
          timeoutMs: 3200,
        });
        const text = apiJson?.text ?? (await fetchTextClient(url));
        if (!text) {
          const msg = resolveLanguage(lang) === 'es' ? 'No se pudo cargar el M3U' : 'Could not load M3U';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
        const tracks = parseM3uContent(text);
        if (tracks.length) {
          const playlistName = extractM3uPlaylistName(text) || derivePlaylistNameFromFile(url, 'M3U Import');
          createPlaylist(playlistName, '', tracks);
          startPlaybackQueue(tracks, 0);
          setActiveSheet(null);
          showToast(`${playlistName}: ${tracks.length}`);
          return;
        }
        setImportLinkError(resolveLanguage(lang) === 'es' ? 'El archivo M3U no contiene pistas válidas' : 'No valid tracks in M3U');
        return;
      } catch {
        setImportLinkError(resolveLanguage(lang) === 'es' ? 'Error al descargar M3U' : 'Failed to fetch M3U');
        return;
      }
    }

    // 5. CSV link
    if (/\.csv(\?|$)/i.test(url)) {
      try {
        const apiJson = await safeApiFetchJson<{ text?: string }>('/api/fetch-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
          timeoutMs: 3200,
        });
        const text = apiJson?.text ?? (await fetchTextClient(url));
        if (!text) {
          setImportLinkError('CSV error');
          showToast('CSV error');
          return;
        }
        if (isArtistOnlyCsv(text)) {
          const count = importArtistsFromCsvText(text);
          if (count > 0) {
            setActiveSheet(null);
            return;
          }
        }
        const tracks = parseCsvContent(text);
        if (tracks.length) {
          const playlistName = derivePlaylistNameFromFile(url, 'CSV Import');
          createPlaylist(playlistName, '', tracks);
          startPlaybackQueue(tracks, 0);
          setActiveSheet(null);
          showToast(`${playlistName}: ${tracks.length}`);
          return;
        }
        setImportLinkError(resolveLanguage(lang) === 'es' ? 'CSV sin pistas ni artistas válidos' : 'No valid tracks or artists in CSV');
        return;
      } catch {
        setImportLinkError('CSV error');
        return;
      }
    }

    // 6. Direct Audio / Radio stream URL
    const fallbackName = decodeURIComponent(url.split('/').pop()?.split('?')[0] || 'Stream');
    const track: Track = {
      id: `link_${Date.now()}`,
      title: titleOpt?.trim() || fallbackName,
      artist: artistOpt?.trim() || 'Stream',
      album: 'Stream',
      platform: /zeno|soma|radio|stream/i.test(url) ? 'radio' : 'local',
      src: url,
      duration: 0,
    };
    track.cover = resolveTrackCover(track);
    setImportedTracks((prev) => {
      const next = [track, ...prev];
      persistImportedCatalog(next);
      return next;
    });
    createPlaylist(resolveLanguage(lang) === 'es' ? 'Enlaces' : 'Links', '', [track]);
    startPlaybackQueue([track], 0);
    setActiveSheet(null);
    showToast(`OK · ${track.title}`);
  };

  const prewarmArtistsCache = useCallback(
    async (artistNames: string[]) => {
      const pending = artistNames
        .map((n) => n.trim())
        .filter((n) => n && !prewarmedArtistsRef.current.has(n.toLowerCase()))
        .slice(0, 18);
      if (!pending.length) return;
      pending.forEach((n) => prewarmedArtistsRef.current.add(n.toLowerCase()));

      const headers: Record<string, string> = {};
      if (youtubeApiKey) headers['x-youtube-key'] = youtubeApiKey;
      if (prefs.use_proxy && proxyHost) headers['x-proxy-host'] = proxyHost;

      const BATCH_SIZE = 3;
      for (let i = 0; i < pending.length; i += BATCH_SIZE) {
        const batch = pending.slice(i, i + BATCH_SIZE);
        await Promise.allSettled(
          batch.map(async (artistName) => {
            try {
              const data = await safeApiFetchJson<{ tracks?: Track[] }>(
                `/api/search?q=${encodeURIComponent(artistName)}`,
                { headers, timeoutMs: 2800 }
              );
              const rawFound = data?.tracks?.length
                ? data.tracks
                : await searchMusicDirectClient(artistName, 6);
              const found = rawFound.slice(0, 6).map((t) => ({
                ...t,
                artist: t.artist && t.artist !== 'YouTube' ? t.artist : artistName,
              }));
              if (!found.length) return;
              setImportedTracks((prev) => {
                const seen = new Set(prev.map((x) => x.id));
                const fresh = found.filter((x) => !seen.has(x.id));
                if (!fresh.length) return prev;
                const next = [...fresh, ...prev].slice(0, 600);
                persistImportedCatalog(next);
                return next;
              });
              const cover = found[0]?.cover;
              if (cover) {
                setImportedArtists((prev) => {
                  let changed = false;
                  const next = prev.map((a) => {
                    if (a.name.toLowerCase() === artistName.toLowerCase() && !a.cover) {
                      changed = true;
                      return { ...a, cover };
                    }
                    return a;
                  });
                  if (changed) {
                    try {
                      localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
                    } catch {
                      // Ignore storage limit errors
                    }
                  }
                  return changed ? next : prev;
                });
              }
            } catch {
              // Ignore single artist prewarm failure
            }
          })
        );
      }
    },
    [persistImportedCatalog, prefs.use_proxy, proxyHost, youtubeApiKey]
  );

  // Pre-warm uncached CSV-imported artists in the background so tapping or shuffling starts instantaneously
  useEffect(() => {
    if (!importedArtists.length) return;
    const cachedArtists = new Set(
      allTracks.map((t) => (t.artist || '').trim().toLowerCase()).filter(Boolean)
    );
    const uncached = importedArtists
      .filter((a) => !cachedArtists.has(a.name.trim().toLowerCase()))
      .map((a) => a.name);
    if (uncached.length) {
      void prewarmArtistsCache(uncached);
    }
  }, [importedArtists, allTracks, prewarmArtistsCache]);

  const importArtists = useCallback(
    (parsed: Array<{ name: string; genre?: string; cover?: string }>): number => {
      if (!parsed.length) return 0;

      const now = Date.now();
      setImportedArtists((prev) => {
        const existingKeys = new Set(prev.map((a) => a.name.trim().toLowerCase()));
        const addedItems: ImportedArtist[] = parsed
          .filter((a) => !existingKeys.has(a.name.trim().toLowerCase()))
          .map((a, idx) => ({
            id: `art_csv_${now}_${idx}`,
            name: a.name.trim(),
            genre: a.genre,
            cover: a.cover,
            addedAt: now,
          }));
        if (!addedItems.length) return prev;
        const next = [...addedItems, ...prev];
        try {
          localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
        } catch {
          // Ignore storage limit errors
        }
        return next;
      });

      setActiveTab('library');
      setLibSubtab('artists');
      showToast(
        resolveLanguage(lang) === 'es'
          ? `Artistas importados: ${parsed.length}`
          : `Imported artists: ${parsed.length}`
      );

      // Background pre-warm both covers and initial tracks for instant playback & shuffle
      void prewarmArtistsCache(parsed.map((a) => a.name));
      return parsed.length;
    },
    [lang, prewarmArtistsCache, showToast]
  );

  const importArtistsFromCsvText = useCallback(
    (content: string): number => importArtists(parseArtistsCsvContent(content)),
    [importArtists]
  );

  const handleImportArtistsFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const rawResult = e.target?.result;
        const content =
          rawResult instanceof ArrayBuffer ? decodePlaylistBuffer(rawResult) : String(rawResult || '');
        const name = file.name.toLowerCase();
        let parsed: Array<{ name: string; genre?: string; cover?: string }> = [];
        if (name.endsWith('.m3u') || name.endsWith('.m3u8') || content.trimStart().startsWith('#EXTM3U')) {
          const seen = new Set<string>();
          parsed = parseM3uContent(content)
            .filter((track) => track.artist && !['import', 'm3u', 'unknown'].includes(track.artist.toLowerCase()))
            .filter((track) => {
              const key = track.artist.trim().toLowerCase();
              if (!key || seen.has(key)) return false;
              seen.add(key);
              return true;
            })
            .map((track) => ({ name: track.artist, cover: track.cover }));
        } else if (name.endsWith('.json') || content.trimStart().startsWith('{') || content.trimStart().startsWith('[')) {
          const json: unknown = JSON.parse(content);
          const isRecord = (value: unknown): value is Record<string, unknown> =>
            typeof value === 'object' && value !== null && !Array.isArray(value);
          const artistList = Array.isArray(json)
            ? json
            : isRecord(json) && Array.isArray(json.artists)
            ? json.artists
            : isRecord(json) && Array.isArray(json.importedArtists)
            ? json.importedArtists
            : [];
          parsed = artistList.flatMap((artist) => {
            if (typeof artist === 'string' && artist.trim()) return [{ name: artist.trim() }];
            if (!isRecord(artist)) return [];
            const rawName = artist.name ?? artist.artist ?? artist.artistName;
            if (typeof rawName !== 'string' || !rawName.trim()) return [];
            const genre = typeof artist.genre === 'string' ? artist.genre : undefined;
            const coverCandidate = artist.cover ?? artist.image ?? artist.photo;
            const cover =
              typeof coverCandidate === 'string' && /^https?:\/\//i.test(coverCandidate)
                ? coverCandidate
                : undefined;
            return [{ name: rawName.trim(), genre, cover }];
          });
        } else {
          parsed = parseArtistsCsvContent(content);
        }
        const count = importArtists(parsed);
        if (!count) {
          showToast(resolveLanguage(lang) === 'es' ? 'El archivo no contiene artistas válidos' : 'File has no valid artists');
        }
      } catch {
        showToast(resolveLanguage(lang) === 'es' ? 'Error al importar artistas' : 'Error importing artists');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleCacheArtistTracks = useCallback(
    (artistName: string, tracks: Track[]) => {
      if (!tracks.length) return;
      setImportedTracks((prev) => {
        const seen = new Set(prev.map((x) => x.id));
        const fresh = tracks.filter((x) => !seen.has(x.id));
        if (!fresh.length) return prev;
        const next = [...fresh, ...prev].slice(0, 600);
        persistImportedCatalog(next);
        return next;
      });
      if (tracks[0]?.cover) {
        setImportedArtists((prev) => {
          const next = prev.map((a) =>
            a.name.toLowerCase() === artistName.toLowerCase() && !a.cover
              ? { ...a, cover: tracks[0].cover }
              : a
          );
          try {
            localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
      }
    },
    [persistImportedCatalog]
  );

  const openCollectionDetail = useCallback((target: CollectionDetailTarget) => {
    setDetailStack([target]);
    requestAnimationFrame(() => mainScrollRef.current?.scrollTo({ top: 0 }));
  }, []);

  const pushCollectionDetail = useCallback((target: CollectionDetailTarget) => {
    setDetailStack((prev) => [...prev, target]);
    requestAnimationFrame(() => mainScrollRef.current?.scrollTo({ top: 0 }));
  }, []);

  const popCollectionDetail = useCallback(() => {
    setDetailStack((prev) => prev.slice(0, -1));
  }, []);

  const switchMainTab = useCallback((tab: NavTab) => {
    setDetailStack([]);
    setActiveTab(tab);
  }, []);

  const openArtistProfile = useCallback(
    (artistName: string) => {
      const clean = artistName.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      const matched = allTracks.filter((t) => {
        const norm = (t.artist || '').trim().toLowerCase();
        return norm === key || norm.split(/[,&/]/).some((part) => part.trim() === key);
      });
      const imp = importedArtists.find((a) => a.name.trim().toLowerCase() === key);
      setFullPlayerOpen(false);
      openCollectionDetail({
        kind: 'artist',
        title: clean,
        cover: imp?.cover || matched[0]?.cover,
        genre: imp?.genre,
        tracks: matched,
      });
    },
    [allTracks, importedArtists, openCollectionDetail]
  );

  const openAlbumProfile = useCallback(
    (albumTitle: string, fallbackTrack?: Track) => {
      const clean = albumTitle.trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      const matched = allTracks.filter(
        (t) => (t.album || t.platform || '').trim().toLowerCase() === key
      );
      setFullPlayerOpen(false);
      openCollectionDetail({
        kind: 'album',
        title: clean,
        artist: fallbackTrack?.artist || matched[0]?.artist,
        cover: fallbackTrack?.cover || matched[0]?.cover,
        year: fallbackTrack?.year || matched[0]?.year,
        genre: fallbackTrack?.genre || matched[0]?.genre,
        tracks: matched.length ? matched : fallbackTrack ? [fallbackTrack] : [],
      });
    },
    [allTracks, openCollectionDetail]
  );

  const handleShuffleAllArtists = useCallback(async () => {
    const sessionId = ++shuffleSessionRef.current;

    const artistMap = new Map<string, { name: string; tracks: Track[] }>();
    importedArtists.forEach((imp) => {
      const name = imp.name.trim();
      const key = name.toLowerCase();
      if (key && !artistMap.has(key)) {
        artistMap.set(key, { name, tracks: [] });
      }
    });
    allTracks.forEach((t) => {
      const name = (t.artist || '').trim() || 'Unknown';
      const key = name.toLowerCase();
      if (!artistMap.has(key)) {
        artistMap.set(key, { name, tracks: [] });
      }
      artistMap.get(key)!.tracks.push(t);
    });

    const entries = [...artistMap.values()];
    if (!entries.length) {
      showToast(resolveLanguage(lang) === 'es' ? 'No hay artistas en tu biblioteca' : 'No artists in your library');
      return;
    }

    // Shuffle artist order via Fisher-Yates
    const shuffledEntries = entries.slice();
    for (let i = shuffledEntries.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffledEntries[i], shuffledEntries[j]] = [shuffledEntries[j], shuffledEntries[i]];
    }

    // Round-robin interleave shuffled tracks per artist so consecutive tracks vary artists
    const buckets = shuffledEntries
      .filter((e) => e.tracks.length > 0)
      .map((e) => generateShuffled(e.tracks));

    const interleaved: Track[] = [];
    const seenTrackKeys = new Set<string>();
    const maxLen = buckets.reduce((acc, b) => Math.max(acc, b.length), 0);
    for (let round = 0; round < maxLen; round++) {
      for (const bucket of buckets) {
        const candidate = bucket[round];
        if (!candidate) continue;
        const dedupKey = candidate.youtubeId || candidate.id;
        if (seenTrackKeys.has(dedupKey)) continue;
        seenTrackKeys.add(dedupKey);
        interleaved.push(candidate);
      }
    }

    const uncachedArtists = shuffledEntries.filter((e) => e.tracks.length === 0).map((e) => e.name);
    const label = resolveLanguage(lang) === 'es' ? 'Aleatorio · Todos mis artistas' : 'Shuffle · All my artists';

    setIsShuffle(true);
    setActiveStationLabel(label);

    let started = false;
    if (interleaved.length > 0) {
      setQueue(interleaved);
      setShuffledQueue(interleaved);
      playTrackFromList(interleaved, 0, true);
      started = true;
      showToast(
        resolveLanguage(lang) === 'es'
          ? `Aleatorio · ${shuffledEntries.length} artistas`
          : `Shuffling · ${shuffledEntries.length} artists`
      );
    } else {
      setFullPlayerOpen(true);
      setStationLoading(true);
      showToast(
        resolveLanguage(lang) === 'es'
          ? `Cargando aleatorio · ${shuffledEntries.length} artistas...`
          : `Loading shuffle · ${shuffledEntries.length} artists...`
      );
    }

    if (!uncachedArtists.length) return;

    const headers: Record<string, string> = {};
    if (youtubeApiKey) headers['x-youtube-key'] = youtubeApiKey;
    if (prefs.use_proxy && proxyHost) headers['x-proxy-host'] = proxyHost;

    const targets = uncachedArtists.slice(0, 18);
    const BATCH_SIZE = 3;

    try {
      for (let i = 0; i < targets.length; i += BATCH_SIZE) {
        if (shuffleSessionRef.current !== sessionId) return;
        const batch = targets.slice(i, i + BATCH_SIZE);
        const batchBuckets: Track[][] = [];

        await Promise.allSettled(
          batch.map(async (artistName) => {
            prewarmedArtistsRef.current.add(artistName.toLowerCase());
            try {
              const data = await safeApiFetchJson<{ tracks?: Track[] }>(
                `/api/search?q=${encodeURIComponent(artistName)}`,
                { headers, timeoutMs: 2800 }
              );
              const rawTracks = data?.tracks?.length
                ? data.tracks
                : await searchMusicDirectClient(artistName, 4);
              const tracks = rawTracks.slice(0, 4).map((t) => ({
                ...t,
                artist: t.artist && t.artist !== 'YouTube' ? t.artist : artistName,
              }));
              if (!tracks.length) return;

              batchBuckets.push(generateShuffled(tracks));

              setImportedTracks((prev) => {
                const seen = new Set(prev.map((x) => x.id));
                const fresh = tracks.filter((x) => !seen.has(x.id));
                if (!fresh.length) return prev;
                const next = [...fresh, ...prev].slice(0, 600);
                persistImportedCatalog(next);
                return next;
              });

              const cover = tracks[0]?.cover;
              if (cover) {
                setImportedArtists((prev) => {
                  let changed = false;
                  const next = prev.map((a) => {
                    if (a.name.toLowerCase() === artistName.toLowerCase() && !a.cover) {
                      changed = true;
                      return { ...a, cover };
                    }
                    return a;
                  });
                  if (changed) {
                    try {
                      localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
                    } catch {
                      // Ignore
                    }
                  }
                  return changed ? next : prev;
                });
              }
            } catch {
              // Ignore single artist failure
            }
          })
        );

        if (shuffleSessionRef.current !== sessionId || !batchBuckets.length) continue;

        const batchInterleaved: Track[] = [];
        const batchMax = batchBuckets.reduce((acc, b) => Math.max(acc, b.length), 0);
        for (let r = 0; r < batchMax; r++) {
          for (const b of batchBuckets) {
            const c = b[r];
            if (!c) continue;
            const k = c.youtubeId || c.id;
            if (seenTrackKeys.has(k)) continue;
            seenTrackKeys.add(k);
            batchInterleaved.push(c);
          }
        }

        if (!batchInterleaved.length) continue;

        if (!started) {
          started = true;
          setStationLoading(false);
          setQueue(batchInterleaved);
          setShuffledQueue(batchInterleaved);
          playTrackFromList(batchInterleaved, 0, true);
        } else {
          const spliceUpcoming = (prev: Track[]) => {
            const existing = new Set(prev.map((x) => x.youtubeId || x.id));
            const extra = batchInterleaved.filter((x) => !existing.has(x.youtubeId || x.id));
            if (!extra.length) return prev;
            const insertAt = Math.min(prev.length, 2);
            return [...prev.slice(0, insertAt), ...extra, ...prev.slice(insertAt)];
          };
          setQueue(spliceUpcoming);
          setShuffledQueue(spliceUpcoming);
        }
      }
    } finally {
      if (shuffleSessionRef.current === sessionId) {
        setStationLoading(false);
      }
    }
  }, [
    allTracks,
    generateShuffled,
    importedArtists,
    lang,
    persistImportedCatalog,
    playTrackFromList,
    prefs.use_proxy,
    proxyHost,
    showToast,
    youtubeApiKey,
  ]);

  const handleImportFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const rawResult = e.target?.result;
        const content =
          rawResult instanceof ArrayBuffer ? decodePlaylistBuffer(rawResult) : String(rawResult || '');
        const name = file.name.toLowerCase();
        const originalPlaylistName = derivePlaylistNameFromFile(file.name, 'Imported Playlist');
        const firstLineClean = (content.split(/\r?\n/)[0] || '').replace(/^["'\uFEFF]+/, '');

        if (name.endsWith('.m3u') || name.endsWith('.m3u8') || content.trimStart().startsWith('#EXTM3U')) {
          const tracks = parseM3uContent(content);
          if (tracks.length) {
            const m3uTitle = extractM3uPlaylistName(content) || originalPlaylistName;
            createPlaylist(m3uTitle, '', tracks);
            startPlaybackQueue(tracks, 0);
            void enrichTrackListArtwork(tracks, 24);
            showToast(`${m3uTitle} · ${tracks.length}`);
          } else {
            showToast(resolveLanguage(lang) === 'es' ? 'El archivo M3U no contiene pistas válidas' : 'No valid tracks in M3U');
          }
          return;
        }
        if (
          name.endsWith('.csv') ||
          ((content.includes(',') || content.includes(';') || content.includes('\t')) &&
            /^(title|t[ií]tulo|track|song|canci[oó]n|artist|artista|url|src|nombre|name)/i.test(firstLineClean))
        ) {
          if (isArtistOnlyCsv(content)) {
            const count = importArtistsFromCsvText(content);
            if (count > 0) return;
          }
          const tracks = parseCsvContent(content);
          if (tracks.length) {
            createPlaylist(originalPlaylistName, '', tracks);
            startPlaybackQueue(tracks, 0);
            void enrichTrackListArtwork(tracks, 24);
            showToast(`${originalPlaylistName} · ${tracks.length}`);
          } else {
            showToast(resolveLanguage(lang) === 'es' ? 'El CSV no contiene pistas válidas' : 'No valid tracks in CSV');
          }
          return;
        }
        const imported = JSON.parse(content);
        if (imported.likedTrackIds) {
          setLikedTrackIds((prev) => {
            const next = new Set(prev);
            imported.likedTrackIds.forEach((id: string) => next.add(id));
            localStorage.setItem('melodic_liked_ids', JSON.stringify([...next]));
            return next;
          });
        }
        if (Array.isArray(imported.playlists)) {
          setPlaylists((prev) => {
            const added = imported.playlists.map((p: Partial<Playlist>, i: number) => ({
              id: p.id || `imp_pl_${Date.now()}_${i}`,
              name: p.name || originalPlaylistName,
              desc: p.desc || '',
              tracks: p.tracks || [],
              created: p.created || Date.now(),
            }));
            const next = [...prev, ...added];
            void savePlaylistsToDb(next);
            return next;
          });
        }
        if (Array.isArray(imported)) {
          const tracks: Track[] = imported.map((t, i) => ({
            id: t.id || `imp_${Date.now()}_${i}`,
            title: t.title || t.name || 'Track',
            artist: t.artist || 'Unknown',
            platform: t.platform || 'local',
            cover: t.cover,
            src: t.src || t.url || '',
            youtubeId: t.youtubeId || null,
            duration: t.duration || 0,
          }));
          createPlaylist(originalPlaylistName, `${tracks.length} tracks`, tracks);
        }
        showToast(translate(lang, 'import'));
      } catch {
        showToast(resolveLanguage(lang) === 'es' ? 'Error al importar' : 'Import error');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const describeYtSyncError = useCallback(
    (err: unknown): string => {
      if (err instanceof YouTubeApiError) {
        if (err.status === 401) {
          setYoutubeSignedIn(false);
          return resolveLanguage(lang) === 'es'
            ? 'Tu sesión de Google expiró. Inicia sesión de nuevo para sincronizar.'
            : 'Your Google session expired. Please sign in again.';
        }
        if (
          err.reason === 'accessNotConfigured' ||
          /has not been used in project|is disabled/i.test(err.message)
        ) {
          return resolveLanguage(lang) === 'es'
            ? 'La API de YouTube Data v3 aún está desactivada en este proyecto de Google Cloud. Puedes importar cualquier playlist pública pegando su enlace o activarla en Google Cloud.'
            : 'YouTube Data API v3 is not enabled yet on this Google Cloud project. You can still import any public playlist by URL.';
        }
        if (err.reason === 'channelNotFound' || err.reason === 'youtubeSignupRequired') {
          return resolveLanguage(lang) === 'es'
            ? 'Esta cuenta de Google aún no tiene un canal de YouTube creado.'
            : 'This Google account does not have a YouTube channel yet.';
        }
        if (err.reason === 'insufficientPermissions' || err.status === 403) {
          return resolveLanguage(lang) === 'es'
            ? `Permiso denegado por YouTube (${err.reason || err.status}): ${err.message}`
            : `YouTube permission error (${err.reason || err.status}): ${err.message}`;
        }
        return err.message;
      }
      if (err instanceof Error && err.message) return err.message;
      return resolveLanguage(lang) === 'es' ? 'No se pudo sincronizar con YouTube.' : 'Could not sync with YouTube.';
    },
    [lang]
  );

  const handleSyncYouTubeLibrary = useCallback(
    async (explicitToken?: string) => {
      const token = explicitToken || getYouTubeAccessToken();
      if (!token) {
        const msg =
          resolveLanguage(lang) === 'es'
            ? 'Inicia sesión con Google primero para sincronizar.'
            : 'Sign in with Google first to sync.';
        setYoutubeSyncError(msg);
        showToast(msg);
        return;
      }
      setYoutubeSyncing(true);
      setYoutubeSyncError(null);
      try {
        const [plRes, likedRes] = await Promise.allSettled([
          fetchMyYouTubePlaylistsWithToken(token),
          fetchMyYouTubeLikedWithToken(token),
        ]);

        const ytPlaylists = plRes.status === 'fulfilled' ? plRes.value : [];
        const ytLiked = likedRes.status === 'fulfilled' ? likedRes.value : [];

        if (plRes.status === 'rejected' && likedRes.status === 'rejected') {
          const msg = describeYtSyncError(plRes.reason || likedRes.reason);
          setYoutubeSyncError(msg);
          showToast(resolveLanguage(lang) === 'es' ? 'Error al sincronizar YouTube' : 'YouTube sync error');
          return;
        }

        const nextPlaylists = [...ytPlaylists];
        if (ytLiked.length) {
          nextPlaylists.unshift({
            id: 'yt_my_liked_videos',
            name: resolveLanguage(lang) === 'es' ? 'Me gusta de YouTube' : 'YouTube Liked',
            desc: 'YouTube',
            tracks: ytLiked,
            created: Date.now(),
          });
        }

        if (nextPlaylists.length) {
          setPlaylists((prev) => {
            const incomingMap = new Map(nextPlaylists.map((p) => [p.id, p]));
            const updatedPrev = prev.map((p) => incomingMap.get(p.id) || p);
            const existingIds = new Set(prev.map((p) => p.id));
            const brandNew = nextPlaylists.filter((p) => !existingIds.has(p.id));
            const merged = [...brandNew, ...updatedPrev];
            void savePlaylistsToDb(merged);
            return merged;
          });
        }

        const collected = [...ytLiked, ...ytPlaylists.flatMap((p) => p.tracks)];
        if (collected.length) {
          setImportedTracks((prev) => {
            const seen = new Set(prev.map((t) => t.youtubeId || t.id));
            const fresh = collected.filter((t) => !seen.has(t.youtubeId || t.id));
            const next = [...fresh, ...prev];
            persistImportedCatalog(next);
            return next;
          });
        }

        if (plRes.status === 'rejected' || likedRes.status === 'rejected') {
          const partialErr = plRes.status === 'rejected' ? plRes.reason : (likedRes as PromiseRejectedResult).reason;
          setYoutubeSyncError(describeYtSyncError(partialErr));
        }

        showToast(
          resolveLanguage(lang) === 'es'
            ? `YouTube: ${ytPlaylists.length} playlists · ${ytLiked.length} gustos`
            : `YouTube: ${ytPlaylists.length} playlists · ${ytLiked.length} likes`
        );
      } catch (err) {
        const msg = describeYtSyncError(err);
        setYoutubeSyncError(msg);
        showToast(resolveLanguage(lang) === 'es' ? 'Error al sincronizar YouTube' : 'YouTube sync error');
      } finally {
        setYoutubeSyncing(false);
      }
    },
    [describeYtSyncError, lang, persistImportedCatalog, showToast]
  );

  const handleGoogleSignInYouTube = useCallback(async () => {
    setYoutubeSyncError(null);
    try {
      const res = await signInWithYouTubeGoogle();
      if (!res) return; // Redirect flow initiated
      const { user, accessToken } = res;
      setYoutubeSignedIn(true);
      const acc: YouTubeAccount = {
        email: user.email || undefined,
        name: user.displayName || undefined,
        photoUrl: user.photoURL || undefined,
        provider: 'google',
        connectedAt: Date.now(),
      };
      setYoutubeAccount(acc);
      localStorage.setItem('melodic_yt_account', JSON.stringify(acc));
      if (pendingCloudDriveRef.current && user.email) {
        pendingCloudDriveRef.current = false;
        const emailLabel = user.email;
        setStreamingSettings((prev) => {
          const exists = prev.cloudStorages.some(
            (c) => c.provider === 'google_drive' && c.accountLabel === emailLabel
          );
          if (exists) return prev;
          const next: StreamingSettings = {
            ...prev,
            cloudStorages: [
              {
                id: `cloud_gd_${Date.now()}`,
                provider: 'google_drive',
                accountLabel: emailLabel,
                connectedAt: Date.now(),
              },
              ...prev.cloudStorages,
            ],
          };
          localStorage.setItem('melodic_streaming_settings', JSON.stringify(next));
          return next;
        });
      }
      showToast(`YouTube: ${user.displayName || user.email || 'OK'}`);
      await handleSyncYouTubeLibrary(accessToken);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : '';
      let msg =
        resolveLanguage(lang) === 'es' ? 'No se pudo completar el inicio de sesión.' : 'Could not complete Google sign-in.';
      if (code === 'auth/unauthorized-domain') {
        msg =
          resolveLanguage(lang) === 'es'
            ? `Este dominio (${window.location.hostname}) no está autorizado en Firebase Authentication.`
            : `Domain (${window.location.hostname}) is not authorized in Firebase Authentication.`;
      } else if (code === 'auth/popup-blocked') {
        msg =
          resolveLanguage(lang) === 'es'
            ? 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes.'
            : 'Browser blocked the Google sign-in popup.';
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        msg = resolveLanguage(lang) === 'es' ? 'Inicio de sesión cancelado.' : 'Sign-in cancelled.';
      } else if (rawMsg) {
        msg = rawMsg;
      }
      setYoutubeSyncError(msg);
      showToast(msg);
    }
  }, [handleSyncYouTubeLibrary, lang, showToast]);

  const patchTrackEverywhere = useCallback(
    (trackId: string, patch: Partial<Track>) => {
      if (currentTrackRef.current?.id === trackId) {
        audioEngine.updateMediaMetadata({
          title: patch.title,
          artist: patch.artist,
          album: patch.album,
          cover: patch.cover,
        });
      }
      setCurrentTrack((prev) => (prev && prev.id === trackId ? { ...prev, ...patch } : prev));
      setQueue((prev) =>
        prev.some((tr) => tr.id === trackId)
          ? prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr))
          : prev
      );
      setShuffledQueue((prev) =>
        prev.some((tr) => tr.id === trackId)
          ? prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr))
          : prev
      );
      setRecentHistory((prev) => {
        if (!prev.some((tr) => tr.id === trackId)) return prev;
        const next = prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr));
        try {
          localStorage.setItem('melodic_recent', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
      setPlaylists((prev) => {
        if (!prev.some((pl) => pl.tracks.some((tr) => tr.id === trackId))) return prev;
        const next = prev.map((pl) => ({
          ...pl,
          tracks: pl.tracks.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr)),
        }));
        void savePlaylistsToDb(next);
        return next;
      });
      setImportedTracks((prev) => {
        if (!prev.some((tr) => tr.id === trackId)) return prev;
        const next = prev.map((tr) => (tr.id === trackId ? { ...tr, ...patch } : tr));
        persistImportedCatalog(next);
        return next;
      });
      void updateLocalAudioTrackMetadata(trackId, patch);
    },
    [persistImportedCatalog]
  );

  const resolveTrackArtworkNow = useCallback(
    async (track: Track, upgradeVideoThumb = false): Promise<void> => {
      if (!track || !track.id || !displaySettings.showNetworkAlbumArt) return;
      const existingCover = String(track.cover || '').trim();
      // Never overwrite authentic embedded ID3 / user folder bitmap artwork
      if (
        existingCover.startsWith('data:image/jpeg') ||
        existingCover.startsWith('data:image/png') ||
        existingCover.startsWith('data:image/webp')
      ) {
        return;
      }

      const cached = resolvedArtworkMapRef.current[track.id];
      if (cached?.cover) {
        if (existingCover !== cached.cover) {
          patchTrackEverywhere(track.id, {
            cover: cached.cover,
            ...(isGenericAlbumLabel(track.album) && cached.album ? { album: cached.album } : {}),
          });
        }
        return;
      }

      const needsLookup =
        isGenericFallbackCover(existingCover) ||
        (upgradeVideoThumb &&
          (/ytimg\.com/i.test(existingCover) || track.id.startsWith('sp_')) &&
          !!track.title &&
          !!track.artist);

      if (!needsLookup) return;

      const dedupeKey = `${track.id}|${upgradeVideoThumb ? 'up' : 'base'}`;
      if (artworkInFlightRef.current.has(track.id) || artworkAttemptedRef.current.has(dedupeKey)) {
        return;
      }
      artworkInFlightRef.current.add(track.id);
      artworkAttemptedRef.current.add(dedupeKey);

      try {
        const params = new URLSearchParams();
        if (track.artist) params.set('artist', track.artist);
        if (track.title) params.set('title', track.title);
        if (track.album && !isGenericAlbumLabel(track.album)) params.set('album', track.album);
        let data = await safeApiFetchJson<{ cover?: string | null; album?: string }>(
          `/api/artwork?${params.toString()}`,
          { timeoutMs: 2400 }
        );
        if (!data?.cover) {
          data = await fetchArtworkClient(
            track.artist || '',
            track.title || '',
            track.album && !isGenericAlbumLabel(track.album) ? track.album : undefined
          );
        }
        if (!data.cover) return;

        setResolvedArtworkMap((prev) => {
          const entries = Object.entries(prev);
          const trimmed = entries.length >= 400 ? Object.fromEntries(entries.slice(-320)) : { ...prev };
          trimmed[track.id] = { cover: data.cover!, album: data.album };
          try {
            localStorage.setItem('melodic_cover_cache_v1', JSON.stringify(trimmed));
          } catch {
            // Ignore cache storage limit
          }
          return trimmed;
        });

        const patch: Partial<Track> = { cover: data.cover };
        if (isGenericAlbumLabel(track.album) && data.album) {
          patch.album = data.album;
        }
        patchTrackEverywhere(track.id, patch);
      } catch {
        // Keep fallback artwork if lookup fails
      } finally {
        artworkInFlightRef.current.delete(track.id);
      }
    },
    [displaySettings.showNetworkAlbumArt, patchTrackEverywhere]
  );

  const enrichTrackListArtwork = useCallback(
    async (tracks: Track[], maxCount = 20) => {
      if (!displaySettings.showNetworkAlbumArt || !tracks.length) return;
      const targets = tracks
        .filter((tr) => isGenericFallbackCover(tr.cover) && !resolvedArtworkMapRef.current[tr.id]?.cover)
        .slice(0, maxCount);
      const BATCH = 3;
      for (let i = 0; i < targets.length; i += BATCH) {
        await Promise.allSettled(targets.slice(i, i + BATCH).map((tr) => resolveTrackArtworkNow(tr, false)));
      }
    },
    [displaySettings.showNetworkAlbumArt, resolveTrackArtworkNow]
  );

  // Immediately fetch crisp official album cover whenever the active playing song changes
  useEffect(() => {
    if (!currentTrack) return;
    void resolveTrackArtworkNow(currentTrack, true);
  }, [currentTrack?.id, resolveTrackArtworkNow]);

  // Enrich default catalog & visible tracks that still have generic placeholder covers
  useEffect(() => {
    if (!displaySettings.showNetworkAlbumArt) return;
    const genericCatalog = [
      ...PLATFORM_CATALOGS.youtube,
      ...importedTracks,
    ].filter((tr) => isGenericFallbackCover(tr.cover) && !resolvedArtworkMapRef.current[tr.id]?.cover);
    if (genericCatalog.length) {
      void enrichTrackListArtwork(genericCatalog, 16);
    }
  }, [displaySettings.showNetworkAlbumArt, importedTracks.length, enrichTrackListArtwork]);

  const brokenLocalCount = useMemo(() => {
    const seen = new Set<string>();
    let count = 0;
    const inspect = (tr: Track) => {
      if (!tr || seen.has(tr.id)) return;
      seen.add(tr.id);
      if (isLocalTrackDisconnected(tr)) count++;
    };
    importedTracks.forEach(inspect);
    recentHistory.forEach(inspect);
    playlists.forEach((pl) => pl.tracks.forEach(inspect));
    return count;
  }, [importedTracks, recentHistory, playlists]);

  const localTracksCount = useMemo(
    () => allTracks.filter((t) => t.platform === 'local').length,
    [allTracks]
  );

  const ingestLocalFileEntries = async (
    entries: Array<{
      file: File;
      relativePath?: string;
      folderId?: string;
      rootFolderName?: string;
      fileHandle?: FileSystemFileHandle;
    }>,
    options?: {
      recoverOnly?: boolean;
      mode?: 'import' | 'recover' | 'rescan';
      autoPlay?: boolean;
    }
  ): Promise<{ imported: Track[]; healed: number; skipped: number }> => {
    const es = resolveLanguage(lang) === 'es';
    const mode = options?.mode || (options?.recoverOnly ? 'recover' : 'import');
    const audioEntries = entries.filter((e) => isAudioFileCandidate(e.file));
    const imageEntries = entries.filter((e) => isImageFileCandidate(e.file));

    const getDirKey = (e: { file: File; relativePath?: string }) => {
      const rel =
        e.relativePath ||
        (e.file as File & { webkitRelativePath?: string }).webkitRelativePath ||
        '';
      const idx = rel.lastIndexOf('/');
      return idx > 0 ? rel.slice(0, idx).toLowerCase() : '';
    };
    const normKey = normalizeAudioMatchText;
    const isCoverNameRx =
      /^(cover|folder|front|album|albumart|albumartsmall|artwork|portada|caratula|carátula|thumb|disc)$/i;

    const globalImageMap = new Map<string, string>();
    const dirImagesMap = new Map<string, Map<string, string>>();
    const dirCoverMap = new Map<string, string>();
    const dirImageCount = new Map<string, number>();
    let globalFolderCover: string | undefined;

    for (const imgEntry of imageEntries) {
      const dir = getDirKey(imgEntry);
      dirImageCount.set(dir, (dirImageCount.get(dir) || 0) + 1);
    }

    for (const imgEntry of imageEntries) {
      try {
        const dataUrl = await fileToCoverDataUrl(imgEntry.file);
        const dir = getDirKey(imgEntry);
        const rawBase = imgEntry.file.name.replace(/\.[^.]+$/, '').toLowerCase().trim();
        const normalized = normKey(rawBase);

        globalImageMap.set(rawBase, dataUrl);
        if (normalized) globalImageMap.set(normalized, dataUrl);

        if (!dirImagesMap.has(dir)) dirImagesMap.set(dir, new Map<string, string>());
        const dMap = dirImagesMap.get(dir)!;
        dMap.set(rawBase, dataUrl);
        if (normalized) dMap.set(normalized, dataUrl);

        if (isCoverNameRx.test(rawBase) || isCoverNameRx.test(normalized) || dirImageCount.get(dir) === 1) {
          if (!dirCoverMap.has(dir) || isCoverNameRx.test(rawBase)) {
            dirCoverMap.set(dir, dataUrl);
          }
        }
        if (isCoverNameRx.test(rawBase) || imageEntries.length === 1) {
          globalFolderCover = dataUrl;
        }
      } catch {
        // Skip unreadable image file
      }
    }

    // Applying selected cover image(s) directly to existing local tracks / current track
    if (!audioEntries.length && imageEntries.length) {
      let appliedCount = 0;
      const localCandidates = [
        ...(currentTrack ? [currentTrack] : []),
        ...importedTracks.filter((tr) => tr.platform === 'local'),
        ...queue.filter((tr) => tr.platform === 'local'),
      ];
      const seenIds = new Set<string>();
      for (const tr of localCandidates) {
        if (!tr || seenIds.has(tr.id)) continue;
        seenIds.add(tr.id);
        const tTitle = normKey(tr.title);
        const tAlbum = normKey(tr.album || '');
        const tCombo = normKey(`${tr.artist} - ${tr.title}`);
        const matched =
          globalImageMap.get(tTitle) ||
          (tAlbum ? globalImageMap.get(tAlbum) : undefined) ||
          globalImageMap.get(tCombo) ||
          (tr.id === currentTrack?.id ? globalFolderCover || globalImageMap.values().next().value : undefined);
        if (matched) {
          patchTrackEverywhere(tr.id, { cover: matched });
          appliedCount++;
        }
      }
      if (!appliedCount && currentTrack) {
        const fallbackCover = globalFolderCover || globalImageMap.values().next().value;
        if (fallbackCover) {
          patchTrackEverywhere(currentTrack.id, { cover: fallbackCover });
          appliedCount = 1;
        }
      }
      showToast(
        appliedCount > 0
          ? es
            ? `Portadas aplicadas: ${appliedCount}`
            : `Covers applied: ${appliedCount}`
          : es
          ? 'No se encontraron archivos de audio válidos'
          : 'No valid audio files found'
      );
      return { imported: [], healed: 0, skipped: 0 };
    }

    if (!audioEntries.length) {
      showToast(
        es
          ? 'No se encontraron audios compatibles (MP3, FLAC, M4A, AAC, OGG, WAV)'
          : 'No supported audio files found (MP3, FLAC, M4A, AAC, OGG, WAV)'
      );
      return { imported: [], healed: 0, skipped: 0 };
    }

    setLocalScanState({
      active: true,
      scanned: 0,
      total: audioEntries.length,
      currentFile: audioEntries[0]?.file.name || '',
      skipped: 0,
      mode,
    });

    const singleDirImport = dirImagesMap.size <= 1;
    let recoveredCovers = 0;
    let skipped = 0;
    const needsArtworkLookup: Track[] = [];
    const added: Track[] = [];
    const CHUNK = 4;
    const maxIndexedDbBytes = 96 * 1024 * 1024;
    const probeFallback = audioEntries.length <= 35;

    try {
      for (let i = 0; i < audioEntries.length; i += CHUNK) {
        const slice = audioEntries.slice(i, i + CHUNK);
        const parsedChunk = await Promise.all(
          slice.map(async (entry, offset) => {
            const idx = i + offset;
            const file = entry.file;
            try {
              // Validate readability early so a bad Android URI never aborts the batch
              if (typeof file.size === 'number' && file.size === 0) {
                skipped++;
                return null;
              }
              const relPath =
                entry.relativePath ||
                (file as File & { webkitRelativePath?: string }).webkitRelativePath ||
                file.name;
              const baseName = file.name.replace(/\.[^.]+$/, '');
              const baseLower = baseName.toLowerCase().trim();
              const baseNorm = normKey(baseName);
              const dir = getDirKey(entry);
              const dirImgs = dirImagesMap.get(dir);

              const meta = await extractAudioMetadata(file, {
                encoding: streamingSettings.tagEncoding,
                probeDurationFallback: probeFallback,
              });
              const parsedFromFile = parseTrackFromFilename(baseName);
              const resolvedTitle = meta.title || parsedFromFile.title || baseName || `Audio ${idx + 1}`;
              const resolvedArtist =
                meta.artist || parsedFromFile.artist || (es ? 'Archivo local' : 'Local file');
              const folderAlbum = dir ? dir.split('/').pop() || '' : entry.rootFolderName || '';
              const resolvedAlbum = meta.album || folderAlbum || (es ? 'Archivos locales' : 'Local files');

              const albumKey = normKey(meta.album || folderAlbum);
              const titleKey = normKey(resolvedTitle);
              const comboKey = normKey(`${resolvedArtist} - ${resolvedTitle}`);

              const pairedImage =
                dirImgs?.get(baseLower) ||
                dirImgs?.get(baseNorm) ||
                globalImageMap.get(baseLower) ||
                globalImageMap.get(baseNorm) ||
                (albumKey ? dirImgs?.get(albumKey) || globalImageMap.get(albumKey) : undefined) ||
                (titleKey ? dirImgs?.get(titleKey) || globalImageMap.get(titleKey) : undefined) ||
                dirImgs?.get(comboKey) ||
                dirCoverMap.get(dir) ||
                (singleDirImport ? globalFolderCover : undefined);

              const recoveredCover = meta.coverDataUrl || pairedImage;
              if (recoveredCover) recoveredCovers++;

              const deterministicId = entry.folderId
                ? `local_fs_${entry.folderId}_${hashStableId(relPath.toLowerCase())}`
                : `local_db_${hashStableId(`${relPath.toLowerCase()}:${file.size}:${file.name.toLowerCase()}`)}`;

              let finalTrack: Track = {
                id: deterministicId,
                title: resolvedTitle,
                artist: resolvedArtist,
                album: resolvedAlbum,
                folder: folderAlbum || undefined,
                relativePath: relPath,
                fileName: file.name,
                fileSize: file.size,
                addedAt: Date.now(),
                year: meta.year,
                genre: meta.genre,
                platform: 'local',
                src: '',
                mime: file.type || 'audio/*',
                codec: meta.codec,
                cover: recoveredCover,
                duration: meta.duration || 0,
              };
              finalTrack.cover = resolveTrackCover(finalTrack);

              // Persist file handle when mounted from Poweramp folder picker
              if (entry.fileHandle && entry.folderId) {
                await saveFileHandleRecord({
                  id: deterministicId,
                  folderId: entry.folderId,
                  relativePath: relPath,
                  handle: entry.fileHandle,
                });
                const fsUri = `fshandle://${encodeURIComponent(deterministicId)}`;
                finalTrack.storageUri = fsUri;
              }

              // Persist audio bytes in IndexedDB (files <= 96MB) so playback survives reloads & mobile quirks
              if (file.size <= maxIndexedDbBytes) {
                const persisted = await saveLocalAudioTrack(finalTrack, file);
                finalTrack = {
                  ...persisted,
                  storageUri: persisted.storageUri || finalTrack.storageUri,
                };
              } else if (finalTrack.storageUri?.startsWith('fshandle://')) {
                const liveUrl = URL.createObjectURL(file);
                finalTrack.src = liveUrl;
              } else {
                finalTrack.src = URL.createObjectURL(file);
              }

              if (!recoveredCover) {
                needsArtworkLookup.push(finalTrack);
              }
              return finalTrack;
            } catch {
              skipped++;
              return null;
            }
          })
        );

        const valid = parsedChunk.filter((item): item is Track => !!item);
        added.push(...valid);
        setLocalScanState((prev) => ({
          ...prev,
          scanned: Math.min(audioEntries.length, i + slice.length),
          currentFile: slice[slice.length - 1]?.file.name || prev.currentFile,
          skipped,
        }));
      }
    } finally {
      setLocalScanState((prev) => ({ ...prev, active: false }));
    }

    if (!added.length) {
      showToast(
        es
          ? `No se pudo leer ningún archivo (${skipped} con error de acceso)`
          : `Could not read any files (${skipped} access errors)`
      );
      return { imported: [], healed: 0, skipped };
    }

    // Build lookup index of newly persisted local tracks to heal broken/expired local tracks everywhere
    const addedById = new Map<string, Track>();
    const addedByFile = new Map<string, Track>();
    const addedByTitle = new Map<string, Track>();
    added.forEach((tr) => {
      addedById.set(tr.id, tr);
      if (tr.fileName) addedByFile.set(tr.fileName.toLowerCase(), tr);
      if (tr.title) addedByTitle.set(normKey(tr.title), tr);
    });

    const matchBrokenToAdded = (tr: Track): Track | undefined =>
      addedById.get(tr.id) ||
      (tr.fileName ? addedByFile.get(tr.fileName.toLowerCase()) : undefined) ||
      (tr.title ? addedByTitle.get(normKey(tr.title)) : undefined);

    let healedCount = 0;
    const applyHealPatch = (tr: Track): Track => {
      if (tr.platform !== 'local') return tr;
      const replacement = matchBrokenToAdded(tr);
      if (!replacement) return tr;
      if (
        isLocalTrackDisconnected(tr) ||
        tr.src !== replacement.src ||
        tr.storageUri !== replacement.storageUri
      ) {
        healedCount++;
        return {
          ...tr,
          src: replacement.src,
          storageUri: replacement.storageUri,
          cover: tr.cover && !tr.cover.startsWith('data:image/svg') ? tr.cover : replacement.cover,
          duration: tr.duration || replacement.duration || 0,
          codec: tr.codec || replacement.codec,
          fileName: tr.fileName || replacement.fileName,
          fileSize: tr.fileSize || replacement.fileSize,
          relativePath: tr.relativePath || replacement.relativePath,
        };
      }
      return tr;
    };

    // Heal currentTrack, queues, playlists, recentHistory, and merge deduplicated importedTracks
    if (currentTrack && currentTrack.platform === 'local') {
      const healedCurrent = applyHealPatch(currentTrack);
      if (healedCurrent !== currentTrack) setCurrentTrack(healedCurrent);
    }
    setQueue((prev) => (prev.some((t) => t.platform === 'local') ? prev.map(applyHealPatch) : prev));
    setShuffledQueue((prev) => (prev.some((t) => t.platform === 'local') ? prev.map(applyHealPatch) : prev));

    setPlaylists((prev) => {
      if (!prev.some((pl) => pl.tracks.some((t) => t.platform === 'local'))) return prev;
      const next = prev.map((pl) => ({
        ...pl,
        tracks: pl.tracks.map(applyHealPatch),
      }));
      void savePlaylistsToDb(next);
      return next;
    });

    setRecentHistory((prev) => {
      if (!prev.some((t) => t.platform === 'local')) return prev;
      const next = prev.map(applyHealPatch);
      try {
        localStorage.setItem(
          'melodic_recent',
          JSON.stringify(
            next.map((t) =>
              isPersistentLocalUri(t.storageUri) ? { ...t, src: t.storageUri! } : t
            )
          )
        );
      } catch {
        // Ignore
      }
      return next;
    });

    setImportedTracks((prev) => {
      const healedPrev = prev.map(applyHealPatch);
      const addedIds = new Set(added.map((t) => t.id));
      const addedFiles = new Set(added.map((t) => (t.fileName || '').toLowerCase()).filter(Boolean));
      const remaining = healedPrev.filter(
        (tr) => !addedIds.has(tr.id) && !(tr.platform === 'local' && tr.fileName && addedFiles.has(tr.fileName.toLowerCase()))
      );
      const next = options?.recoverOnly ? [...remaining, ...added] : [...added, ...remaining];
      persistImportedCatalog(next);
      return next;
    });

    const folderCounts = new Map<string, number>();
    added.forEach((tr) => {
      const fName = tr.folder || tr.album;
      if (fName) folderCounts.set(fName, (folderCounts.get(fName) || 0) + 1);
    });
    if (folderCounts.size > 0 && !options?.recoverOnly) {
      setRegisteredFolders((prev) => {
        const next = [...prev];
        folderCounts.forEach((count, name) => {
          const existingIdx = next.findIndex((f) => f.name.toLowerCase() === name.toLowerCase());
          if (existingIdx >= 0) {
            next[existingIdx] = {
              ...next[existingIdx],
              addedAt: Date.now(),
              lastScannedAt: Date.now(),
              trackCount: count,
              mode: next[existingIdx].mode || 'indexeddb',
            };
          } else {
            next.unshift({
              id: `fld_${hashStableId(name.toLowerCase())}`,
              name,
              source: `/${name}`,
              addedAt: Date.now(),
              lastScannedAt: Date.now(),
              trackCount: count,
              mode: 'indexeddb',
            });
          }
        });
        try {
          localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
        } catch {
          // Ignore storage error
        }
        return next;
      });
    }

    if (options?.recoverOnly) {
      showToast(
        es
          ? `Recuperación lista · ${added.length} audios vinculados${skipped ? ` (${skipped} omitidos)` : ''}`
          : `Recovery complete · ${added.length} local files linked`
      );
    } else {
      showToast(
        es
          ? `Importados: ${added.length}${recoveredCovers ? ` · ${recoveredCovers} portadas` : ''}${skipped ? ` · ${skipped} omitidos` : ''}`
          : `Imported: ${added.length}${recoveredCovers ? ` · ${recoveredCovers} covers` : ''}${skipped ? ` · ${skipped} skipped` : ''}`
      );
    }

    if (options?.autoPlay !== false && !options?.recoverOnly) {
      startPlaybackQueue(added, 0);
    }

    // Fetch crisp official album art in background for local MP3s that had no embedded or folder cover
    if (needsArtworkLookup.length) {
      const lookupBatch = needsArtworkLookup.slice(0, 30);
      (async () => {
        const BATCH = 3;
        for (let i = 0; i < lookupBatch.length; i += BATCH) {
          const group = lookupBatch.slice(i, i + BATCH);
          await Promise.allSettled(
            group.map(async (tr) => {
              try {
                const params = new URLSearchParams();
                if (tr.artist) params.set('artist', tr.artist);
                if (tr.title) params.set('title', tr.title);
                if (tr.album) params.set('album', tr.album);
                let data = await safeApiFetchJson<{ cover?: string | null }>(
                  `/api/artwork?${params.toString()}`,
                  { timeoutMs: 2400 }
                );
                if (!data?.cover) {
                  data = await fetchArtworkClient(tr.artist || '', tr.title || '', tr.album);
                }
                if (data.cover) {
                  patchTrackEverywhere(tr.id, { cover: data.cover });
                }
              } catch {
                // Keep fallback cover if lookup fails
              }
            })
          );
        }
      })();
    }

    return { imported: added, healed: healedCount, skipped };
  };

  const handleLocalAudioFiles = async (
    files: FileList | File[],
    options?: { recoverOnly?: boolean; autoPlay?: boolean }
  ) => {
    const fileArr = Array.from(files).map((file) => ({
      file,
      relativePath: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
    }));
    await ingestLocalFileEntries(fileArr, {
      recoverOnly: options?.recoverOnly,
      mode: options?.recoverOnly ? 'recover' : 'import',
      autoPlay: options?.autoPlay,
    });
  };

  const scanDirectoryHandle = async (
    dirHandle: FileSystemDirectoryHandle,
    folderId: string,
    mode: 'import' | 'rescan' = 'import'
  ) => {
    const collected: Array<{
      file: File;
      relativePath: string;
      folderId: string;
      rootFolderName: string;
      fileHandle: FileSystemFileHandle;
    }> = [];
    let readErrors = 0;

    const walkDir = async (handle: FileSystemDirectoryHandle, prefix: string) => {
      type IterHandle = FileSystemDirectoryHandle & {
        values?: () => AsyncIterable<FileSystemHandle>;
      };
      const iter = (handle as IterHandle).values?.();
      if (!iter) return;
      for await (const entry of iter) {
        try {
          if (entry.kind === 'directory') {
            await walkDir(entry as FileSystemDirectoryHandle, `${prefix}/${entry.name}`);
          } else if (entry.kind === 'file') {
            const fh = entry as FileSystemFileHandle;
            const file = await fh.getFile();
            if (isAudioFileCandidate(file) || isImageFileCandidate(file)) {
              collected.push({
                file,
                relativePath: `${prefix}/${entry.name}`,
                folderId,
                rootFolderName: dirHandle.name,
                fileHandle: fh,
              });
            }
          }
        } catch {
          readErrors++;
        }
      }
    };

    await walkDir(dirHandle, dirHandle.name);
    const result = await ingestLocalFileEntries(collected, {
      mode,
      autoPlay: mode === 'import',
    });

    const folderRec = {
      id: folderId,
      name: dirHandle.name,
      source: `/${dirHandle.name}`,
      handle: dirHandle,
      addedAt: Date.now(),
      lastScannedAt: Date.now(),
      trackCount: result.imported.length,
    };
    await saveFolderHandleRecord(folderRec);
    setRegisteredFolders((prev) => {
      const nextEntry: RegisteredFolder = {
        id: folderId,
        name: dirHandle.name,
        source: `/${dirHandle.name}`,
        addedAt: folderRec.addedAt,
        lastScannedAt: folderRec.lastScannedAt,
        trackCount: result.imported.length,
        mode: 'handle',
        needsPermission: false,
      };
      const next = [nextEntry, ...prev.filter((f) => f.id !== folderId)];
      try {
        localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
      } catch {
        // Ignore
      }
      return next;
    });

    if (readErrors > 0) {
      showToast(
        resolveLanguage(lang) === 'es'
          ? `Escaneo completo (${readErrors} archivos protegidos omitidos)`
          : `Scan complete (${readErrors} protected files skipped)`
      );
    }
  };

  const syncAndroidDeviceAudio = useCallback(
    async (requestPermission: boolean): Promise<{ granted: boolean; count: number }> => {
      const es = resolveLanguage(lang) === 'es';
      setLocalScanState({
        active: true,
        scanned: 0,
        total: 0,
        currentFile: es ? 'Escaneando almacenamiento...' : 'Scanning device storage...',
        skipped: 0,
        mode: 'rescan',
      });
      try {
        const res = await scanAndroidDeviceAudio({ requestPermission });
        if (!res.granted) {
          if (requestPermission) {
            showToast(
              es
                ? 'Permiso de audio requerido para cargar tus canciones'
                : 'Audio permission required to load your songs'
            );
          }
          return { granted: false, count: 0 };
        }

        const scanned = res.tracks;
        const scannedById = new Map(scanned.map((t) => [t.id, t]));

        setImportedTracks((prev) => {
          const prevById = new Map(prev.map((t) => [t.id, t]));
          const mergedScanned = scanned.map((tr) => {
            const old = prevById.get(tr.id);
            if (!old) return tr;
            const keepOldCover =
              old.cover &&
              !old.cover.startsWith('data:image/svg') &&
              !/^http:\/\/127\.0\.0\.1:\d+\/local-art/.test(old.cover);
            return {
              ...tr,
              cover: keepOldCover ? old.cover : tr.cover,
            };
          });
          const nonMediaStore = prev.filter(
            (t) => !t.storageUri?.startsWith('mediastore://') && !scannedById.has(t.id)
          );
          const next = [...mergedScanned, ...nonMediaStore];
          persistImportedCatalog(next);
          return next;
        });

        const folderCounts = new Map<string, number>();
        scanned.forEach((tr) => {
          const fName = tr.folder || 'Music';
          folderCounts.set(fName, (folderCounts.get(fName) || 0) + 1);
        });
        if (folderCounts.size > 0) {
          setRegisteredFolders((prev) => {
            const nonAndroid = prev.filter((f) => !f.id.startsWith('msfld_'));
            const androidFolders: RegisteredFolder[] = [];
            folderCounts.forEach((count, name) => {
              androidFolders.push({
                id: `msfld_${hashStableId(name.toLowerCase())}`,
                name,
                source: `/${name}`,
                addedAt: Date.now(),
                lastScannedAt: Date.now(),
                trackCount: count,
                mode: 'handle',
                needsPermission: false,
              });
            });
            const next = [...androidFolders, ...nonAndroid];
            try {
              localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
            } catch {
              // Ignore
            }
            return next;
          });
        }

        if (requestPermission) {
          showToast(
            scanned.length
              ? es
                ? `Canciones cargadas: ${scanned.length}`
                : `Device songs loaded: ${scanned.length}`
              : es
              ? 'No se encontraron archivos de audio en el dispositivo'
              : 'No audio files found on device'
          );
        }
        return { granted: true, count: scanned.length };
      } finally {
        setLocalScanState((prev) => ({ ...prev, active: false }));
      }
    },
    [lang, persistImportedCatalog, showToast]
  );

  useEffect(() => {
    syncAndroidDeviceAudioRef.current = syncAndroidDeviceAudio;
  }, [syncAndroidDeviceAudio]);

  const handlePowerampFolderImport = async () => {
    if (isAndroidApkRuntime()) {
      await syncAndroidDeviceAudio(true);
      return;
    }

    const picker = (
      window as unknown as {
        showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<FileSystemDirectoryHandle>;
      }
    ).showDirectoryPicker;

    if (picker) {
      try {
        const dirHandle = await picker({ mode: 'read' });
        const folderId = `fs_${hashStableId(dirHandle.name.toLowerCase())}`;
        await scanDirectoryHandle(dirHandle, folderId, 'import');
        return;
      } catch (err: unknown) {
        const name = (err as { name?: string })?.name || '';
        if (name === 'AbortError') return;
        // SecurityError in iframe or unsupported Android WebView -> seamless fallback below
      }
    }

    if (audioFolderImportRef.current) {
      audioFolderImportRef.current.click();
    } else {
      audioImportRef.current?.click();
    }
  };

  const handleRescanPowerampFolders = async () => {
    if (isAndroidApkRuntime()) {
      await syncAndroidDeviceAudio(true);
      return;
    }

    const es = resolveLanguage(lang) === 'es';
    const records = await loadFolderHandleRecords();
    if (!records.length) {
      if (importedTracks.some((t) => t.platform === 'local')) {
        handleRescanLibrary();
      } else {
        await handlePowerampFolderImport();
      }
      return;
    }

    let rescannedFolders = 0;
    for (const rec of records) {
      try {
        const permHandle = rec.handle as FileSystemDirectoryHandle & {
          queryPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
          requestPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
        };
        let perm: PermissionState = 'granted';
        if (permHandle.queryPermission) {
          perm = await permHandle.queryPermission({ mode: 'read' });
          if (perm !== 'granted' && permHandle.requestPermission) {
            perm = await permHandle.requestPermission({ mode: 'read' });
          }
        }
        if (perm === 'granted') {
          await scanDirectoryHandle(rec.handle, rec.id, 'rescan');
          rescannedFolders++;
        }
      } catch {
        // Continue next folder
      }
    }

    if (!rescannedFolders) {
      showToast(
        es
          ? 'Permiso de carpeta requerido · selecciona tu carpeta para re-escanear'
          : 'Folder permission required · pick your folder to rescan'
      );
      await handlePowerampFolderImport();
    }
  };

  const handleReauthorizeFolder = async (folderId: string) => {
    const records = await loadFolderHandleRecords();
    const rec = records.find((r) => r.id === folderId);
    if (!rec) {
      await handlePowerampFolderImport();
      return;
    }
    try {
      const permHandle = rec.handle as FileSystemDirectoryHandle & {
        requestPermission?: (opts: { mode: 'read' }) => Promise<PermissionState>;
      };
      const perm = permHandle.requestPermission
        ? await permHandle.requestPermission({ mode: 'read' })
        : 'granted';
      if (perm === 'granted') {
        await scanDirectoryHandle(rec.handle, rec.id, 'rescan');
      } else {
        await handlePowerampFolderImport();
      }
    } catch {
      await handlePowerampFolderImport();
    }
  };

  const handleRecoverLocalPlayback = async () => {
    const es = resolveLanguage(lang) === 'es';
    // Step 1: Attempt silent / permission-based recovery from IndexedDB & mounted FileSystemHandles
    const [localDbTracks, dlTracks, folderRecords] = await Promise.all([
      loadLocalAudioTracks(),
      loadOfflineDownloads(),
      loadFolderHandleRecords(),
    ]);

    const pool = [...localDbTracks, ...dlTracks];
    if (pool.length) {
      const byId = new Map(pool.map((t) => [t.id, t]));
      const byFile = new Map(
        pool.filter((t) => t.fileName).map((t) => [t.fileName!.toLowerCase(), t])
      );
      const byTitle = new Map(
        pool.map((t) => [normalizeAudioMatchText(t.title), t])
      );
      let restoredCount = 0;

      const tryRestore = (tr: Track): Track => {
        if (tr.platform !== 'local' || !isLocalTrackDisconnected(tr)) return tr;
        const hit =
          byId.get(tr.id) ||
          (tr.fileName ? byFile.get(tr.fileName.toLowerCase()) : undefined) ||
          byTitle.get(normalizeAudioMatchText(tr.title));
        if (!hit) return tr;
        restoredCount++;
        return {
          ...tr,
          src: hit.src,
          storageUri: hit.storageUri,
          cover: tr.cover && !tr.cover.startsWith('data:image/svg') ? tr.cover : hit.cover,
          duration: tr.duration || hit.duration || 0,
        };
      };

      setImportedTracks((prev) => {
        const next = prev.map(tryRestore);
        persistImportedCatalog(next);
        return next;
      });
      setPlaylists((prev) => {
        const next = prev.map((pl) => ({ ...pl, tracks: pl.tracks.map(tryRestore) }));
        void savePlaylistsToDb(next);
        return next;
      });
      setRecentHistory((prev) => prev.map(tryRestore));

      if (restoredCount > 0) {
        showToast(
          es
            ? `Se restauraron ${restoredCount} pistas locales automáticamente`
            : `Automatically restored ${restoredCount} local tracks`
        );
        return;
      }
    }

    // Step 2: Try mounted Poweramp directory handles or Android MediaStore scan
    if (isAndroidApkRuntime()) {
      const scanRes = await syncAndroidDeviceAudio(true);
      if (scanRes.granted && scanRes.count > 0) {
        return;
      }
    }

    if (folderRecords.length) {
      await handleRescanPowerampFolders();
      return;
    }

    // Step 3: Prompt user to select MP3/audio files from internal storage (works reliably on Android & desktop)
    showToast(
      es
        ? 'Selecciona tus archivos MP3/audio de almacenamiento interno para re-vincularlos'
        : 'Select your local audio files to re-link playback'
    );
    audioRecoverRef.current?.click();
  };

  const collectDroppedFiles = async (dataTransfer: DataTransfer): Promise<File[]> => {
    const items = Array.from(dataTransfer.items || []);
    type EntryLike = {
      isFile: boolean;
      isDirectory: boolean;
      file?: (cb: (f: File) => void) => void;
      createReader?: () => { readEntries: (cb: (entries: EntryLike[]) => void) => void };
      fullPath?: string;
    };
    const entries = items
      .map((it) => (it as unknown as { webkitGetAsEntry?: () => EntryLike | null }).webkitGetAsEntry?.())
      .filter((e): e is EntryLike => !!e);

    if (!entries.length) {
      return Array.from(dataTransfer.files || []);
    }

    const collected: File[] = [];
    const walkEntry = async (entry: EntryLike): Promise<void> => {
      if (entry.isFile && entry.file) {
        const file = await new Promise<File | null>((resolve) => {
          entry.file?.((f) => resolve(f));
        });
        if (file) {
          if (!((file as File & { webkitRelativePath?: string }).webkitRelativePath) && entry.fullPath) {
            try {
              Object.defineProperty(file, 'webkitRelativePath', {
                value: entry.fullPath.replace(/^\/+/, ''),
              });
            } catch {
              // Ignore readonly property
            }
          }
          collected.push(file);
        }
      } else if (entry.isDirectory && entry.createReader) {
        const reader = entry.createReader();
        while (true) {
          const batch = await new Promise<EntryLike[]>((resolve) => {
            reader.readEntries((list) => resolve(list || []));
          });
          if (!batch.length) break;
          for (const child of batch) {
            await walkEntry(child);
          }
        }
      }
    };

    for (const entry of entries) {
      await walkEntry(entry);
    }
    return collected.length ? collected : Array.from(dataTransfer.files || []);
  };

  const handleExportData = () => {
    const data = {
      app: 'Melodic',
      version: '2.0.1',
      exportedAt: Date.now(),
      likedTrackIds: [...likedTrackIds],
      playlists,
      importedArtists,
      registeredFolders,
      settings: {
        lang,
        accentColor,
        miniStyle,
        playerLayout,
        playerBg,
        visualizerEnabled,
        showPlatformTag,
        restoreMode,
        insertPos,
        continueQueue,
        prefs,
        audioSettings,
        displaySettings,
        streamingSettings,
        eq: {
          enabled: eqEnabled,
          preset: eqPreset,
          gains: eqGains,
          preamp: eqPreamp,
        },
      },
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Melodic_Backup_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 0);
    showToast(resolveLanguage(lang) === 'es' ? 'Copia de seguridad guardada' : 'Backup file saved');
  };

  const handleRestoreBackupFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const parsed = JSON.parse(String(e.target?.result || '{}'));
        if (Array.isArray(parsed.likedTrackIds)) {
          const next = new Set<string>(parsed.likedTrackIds);
          setLikedTrackIds(next);
          localStorage.setItem('melodic_liked_ids', JSON.stringify([...next]));
        }
        if (Array.isArray(parsed.playlists)) {
          setPlaylists(parsed.playlists);
          void savePlaylistsToDb(parsed.playlists);
        }
        if (Array.isArray(parsed.importedArtists)) {
          setImportedArtists(parsed.importedArtists);
          localStorage.setItem('melodic_imported_artists', JSON.stringify(parsed.importedArtists));
        }
        if (Array.isArray(parsed.registeredFolders)) {
          setRegisteredFolders(parsed.registeredFolders);
          localStorage.setItem('melodic_registered_folders', JSON.stringify(parsed.registeredFolders));
        }
        const s = parsed.settings;
        if (s && typeof s === 'object') {
          if (s.lang) {
            setLang(s.lang);
            localStorage.setItem('melodic_lang', s.lang);
          }
          if (s.accentColor) setAccentColor(s.accentColor);
          if (s.audioSettings) {
            const nextAudio = { ...DEFAULT_AUDIO_SETTINGS, ...s.audioSettings };
            setAudioSettings(nextAudio);
            localStorage.setItem('melodic_audio_settings', JSON.stringify(nextAudio));
          }
          if (s.displaySettings) {
            const nextDisplay = { ...DEFAULT_DISPLAY_SETTINGS, ...s.displaySettings };
            setDisplaySettings(nextDisplay);
            localStorage.setItem('melodic_display_settings', JSON.stringify(nextDisplay));
          }
          if (s.streamingSettings) {
            const nextStream = { ...DEFAULT_STREAMING_SETTINGS, ...s.streamingSettings };
            setStreamingSettings(nextStream);
            localStorage.setItem('melodic_streaming_settings', JSON.stringify(nextStream));
          }
          if (s.eq) {
            if (typeof s.eq.enabled === 'boolean') {
              setEqEnabled(s.eq.enabled);
              audioEngine.setEqEnabled(s.eq.enabled);
            }
            if (s.eq.preset) {
              setEqPreset(s.eq.preset);
              audioEngine.setPreset(s.eq.preset);
            }
            if (Array.isArray(s.eq.gains)) {
              audioEngine.setAllBandGains(s.eq.gains, s.eq.preset === 'custom');
            }
            setEqGains([...audioEngine.customGains]);
            if (typeof s.eq.preamp === 'number') {
              setEqPreamp(s.eq.preamp);
              audioEngine.setPreampDb(s.eq.preamp);
            }
          }
        }
        showToast(resolveLanguage(lang) === 'es' ? 'Copia restaurada' : 'Backup restored');
      } catch {
        showToast(resolveLanguage(lang) === 'es' ? 'Archivo de copia inválido' : 'Invalid backup file');
      }
    };
    reader.readAsText(file);
  };

  const handleRescanLibrary = useCallback(() => {
    if (isAndroidApkRuntime()) {
      void syncAndroidDeviceAudio(true);
      return;
    }
    setImportedTracks((prev) => {
      const next = prev.map((t) => ({ ...t, cover: resolveTrackCover(t) }));
      persistImportedCatalog(next);
      return next;
    });
    showToast(
      resolveLanguage(lang) === 'es'
        ? `Biblioteca reescaneada · ${allTracks.length} canciones`
        : `Library rescanned · ${allTracks.length} tracks`
    );
  }, [allTracks.length, lang, persistImportedCatalog, showToast, syncAndroidDeviceAudio]);

  const handleCleanupLibrary = useCallback(() => {
    let removed = hiddenTrackIds.size;
    setHiddenTrackIds(new Set());
    localStorage.removeItem('melodic_hidden_ids');
    setRecentHistory((prev) => {
      const filtered = prev.filter(
        (t) => t?.id && (isPersistentLocalUri(t.storageUri) || (t.src && !String(t.src).startsWith('blob:')))
      );
      removed += prev.length - filtered.length;
      localStorage.setItem('melodic_recent', JSON.stringify(filtered));
      return filtered;
    });
    setImportedTracks((prev) => {
      const seen = new Set<string>();
      const deduped = prev.filter((t) => {
        if (!t?.id || seen.has(t.id)) {
          removed++;
          return false;
        }
        seen.add(t.id);
        return true;
      });
      persistImportedCatalog(deduped);
      return deduped;
    });
    showToast(
      resolveLanguage(lang) === 'es'
        ? `Limpieza completada (${removed} entradas)`
        : `Library cleanup complete (${removed} entries)`
    );
  }, [hiddenTrackIds.size, lang, persistImportedCatalog, showToast]);

  const handleResetSelectedDefaults = useCallback(
    (cats: { audio: boolean; display: boolean; playback: boolean; library: boolean }) => {
      if (cats.audio) {
        setAudioSettings((prev) => {
          const next: AudioEngineSettings = {
            ...DEFAULT_AUDIO_SETTINGS,
            monoPlayback: cats.playback ? false : prev.monoPlayback,
            stereoSwap: cats.playback ? false : prev.stereoSwap,
            process64Bit: cats.playback ? false : prev.process64Bit,
            extendedFlags: cats.playback ? false : prev.extendedFlags,
            playNextFolder: cats.playback ? false : prev.playNextFolder,
            audioFocus: cats.playback ? 'duck' : prev.audioFocus,
          };
          localStorage.setItem('melodic_audio_settings', JSON.stringify(next));
          return next;
        });
        setEqEnabled(false);
        audioEngine.setEqEnabled(false);
        setEqPreset('flat');
        audioEngine.setPreset('flat');
        setEqGains([...audioEngine.customGains]);
        setEqPreamp(0);
        audioEngine.setPreampDb(0);
      } else if (cats.playback) {
        setAudioSettings((prev) => {
          const next: AudioEngineSettings = {
            ...prev,
            monoPlayback: false,
            stereoSwap: false,
            process64Bit: false,
            extendedFlags: false,
            playNextFolder: false,
            audioFocus: 'duck',
          };
          localStorage.setItem('melodic_audio_settings', JSON.stringify(next));
          return next;
        });
      }
      if (cats.display) {
        setDisplaySettings(DEFAULT_DISPLAY_SETTINGS);
        localStorage.setItem('melodic_display_settings', JSON.stringify(DEFAULT_DISPLAY_SETTINGS));
        setAccentColor('#f59e0b');
        setCustomBg('');
        setResolvedCustomBg('');
        localStorage.removeItem('melodic_custom_bg');
        void clearCustomVisualBlob('app_bg');
        setHomeHero('');
        setResolvedHomeHero('');
        localStorage.removeItem('melodic_home_hero');
        void clearCustomVisualBlob('home_hero');
        setMiniStyle('pill');
        localStorage.setItem('melodic_mini_style', 'pill');
        setPlayerBg('tint');
        localStorage.setItem('melodic_player_bg', 'tint');
        setVisualizerEnabled(true);
        localStorage.setItem('melodic_visualizer', '1');
      }
      if (cats.library) {
        setStreamingSettings(DEFAULT_STREAMING_SETTINGS);
        localStorage.setItem('melodic_streaming_settings', JSON.stringify(DEFAULT_STREAMING_SETTINGS));
        setRegisteredFolders([]);
        localStorage.removeItem('melodic_registered_folders');
      }
      showToast(resolveLanguage(lang) === 'es' ? 'Ajustes restablecidos' : 'Selected settings reset');
    },
    [lang, showToast]
  );

  useEffect(() => {
    let cancelled = false;
    if (homeHero === 'customvisual://home_hero') {
      void loadCustomVisualBlobUrl('home_hero').then((url) => {
        if (!cancelled && url) setResolvedHomeHero(url);
      });
    } else {
      setResolvedHomeHero(homeHero);
    }
    return () => {
      cancelled = true;
    };
  }, [homeHero]);

  useEffect(() => {
    let cancelled = false;
    if (customBg === 'customvisual://app_bg') {
      void loadCustomVisualBlobUrl('app_bg').then((url) => {
        if (!cancelled && url) setResolvedCustomBg(url);
      });
    } else {
      setResolvedCustomBg(customBg);
    }
    return () => {
      cancelled = true;
    };
  }, [customBg]);

  const handleUploadHomeHero = useCallback(
    async (file: File) => {
      try {
        const url = await saveCustomVisualBlob('home_hero', file);
        setHomeHero('customvisual://home_hero');
        setResolvedHomeHero(url);
        localStorage.setItem('melodic_home_hero', 'customvisual://home_hero');
        showToast(resolveLanguage(lang) === 'es' ? 'Imagen / GIF principal actualizado' : 'Home image / GIF updated');
      } catch {
        showToast(resolveLanguage(lang) === 'es' ? 'No se pudo cargar la imagen' : 'Could not load image');
      }
    },
    [lang, showToast]
  );

  const handleSetHomeHeroUrl = useCallback(
    (url: string) => {
      const clean = url.trim();
      if (!clean) {
        void clearCustomVisualBlob('home_hero');
        setHomeHero('');
        setResolvedHomeHero('');
        localStorage.removeItem('melodic_home_hero');
        return;
      }
      void clearCustomVisualBlob('home_hero');
      setHomeHero(clean);
      setResolvedHomeHero(clean);
      localStorage.setItem('melodic_home_hero', clean);
    },
    []
  );

  const handleResetHomeHero = useCallback(() => {
    void clearCustomVisualBlob('home_hero');
    setHomeHero('');
    setResolvedHomeHero('');
    localStorage.removeItem('melodic_home_hero');
    showToast(resolveLanguage(lang) === 'es' ? 'Onda original restaurada' : 'Default wave restored');
  }, [lang, showToast]);

  const handleUploadCustomBg = useCallback(
    async (file: File) => {
      try {
        const url = await saveCustomVisualBlob('app_bg', file);
        setCustomBg('customvisual://app_bg');
        setResolvedCustomBg(url);
        localStorage.setItem('melodic_custom_bg', 'customvisual://app_bg');
        showToast(resolveLanguage(lang) === 'es' ? 'Fondo actualizado' : 'Background updated');
      } catch {
        showToast(resolveLanguage(lang) === 'es' ? 'No se pudo cargar el fondo' : 'Could not load background');
      }
    },
    [lang, showToast]
  );

  const handleSaveOfflineTrack = useCallback(
    async (track: Track) => {
      if (offlineDownloads.some((download) => download.id === track.id)) {
        showToast(resolveLanguage(lang) === 'es' ? 'Ya está guardada sin conexión' : 'Already saved offline');
        return;
      }
      if (offlineDownloadPendingRef.current.has(track.id)) return;
      if (
        track.platform === 'radio' ||
        extractYouTubeId(track.youtubeId || track.src) ||
        !track.src ||
        track.src.startsWith('resolve://') ||
        track.src.startsWith('offline://')
      ) {
        showToast(
          resolveLanguage(lang) === 'es'
            ? 'Solo se pueden guardar archivos propios o enlaces directos autorizados'
            : 'Only your own files or authorized direct audio links can be saved'
        );
        return;
      }

      offlineDownloadPendingRef.current.add(track.id);
      showToast(resolveLanguage(lang) === 'es' ? 'Guardando para escuchar sin conexión…' : 'Saving for offline listening…');

      try {
        const source = new URL(track.src, window.location.href);
        const isRemote = /^https?:$/i.test(source.protocol) && source.origin !== window.location.origin;
        const preferDirect =
          !isRemote || supportsDirectBrowserCors(source.href) || isBackendDown();
        const primaryUrl = preferDirect
          ? track.src
          : `/api/audio-proxy?url=${encodeURIComponent(source.href)}`;
        let response = await fetch(primaryUrl).catch(() => null);
        if ((!response || !response.ok) && isRemote && !preferDirect) {
          response = await fetch(track.src).catch(() => null);
        }
        if (!response || !response.ok) {
          throw new Error(`HTTP ${response?.status || 'Network'}`);
        }

        const declaredSize = Number(response.headers.get('content-length') || 0);
        const maxDownloadSize = 512 * 1024 * 1024;
        if (declaredSize > maxDownloadSize) {
          throw new Error(resolveLanguage(lang) === 'es' ? 'El archivo supera el límite de 512 MB' : 'File exceeds the 512 MB limit');
        }

        const blob = await response.blob();
        if (!blob.size) throw new Error(resolveLanguage(lang) === 'es' ? 'El archivo está vacío' : 'The audio file is empty');
        if (blob.size > maxDownloadSize) {
          throw new Error(resolveLanguage(lang) === 'es' ? 'El archivo supera el límite de 512 MB' : 'File exceeds the 512 MB limit');
        }

        const mime = response.headers.get('content-type')?.split(';')[0].trim() || blob.type || track.mime || '';
        const hasAudioExtension = /\.(mp3|m4a|aac|flac|ogg|opus|wav|webm)(?:$|[?#])/i.test(source.href);
        if (!mime.startsWith('audio/') && !track.mime?.startsWith('audio/') && !hasAudioExtension) {
          throw new Error(resolveLanguage(lang) === 'es' ? 'El enlace no parece ser un archivo de audio' : 'The link is not an audio file');
        }

        const savedTrack = await saveOfflineDownload({ ...track, mime }, blob);
        setOfflineDownloads((prev) => [savedTrack, ...prev.filter((item) => item.id !== savedTrack.id)]);
        showToast(resolveLanguage(lang) === 'es' ? 'Guardada para escuchar sin conexión' : 'Saved for offline listening');
      } catch (error) {
        console.error('Offline download failed', error);
        const reason = error instanceof Error ? error.message : String(error);
        showToast(
          resolveLanguage(lang) === 'es'
            ? `No se pudo guardar: ${reason}`
            : `Could not save audio: ${reason}`
        );
      } finally {
        offlineDownloadPendingRef.current.delete(track.id);
      }
    },
    [lang, offlineDownloads, showToast]
  );

  const selectedPlaylist = useMemo(
    () => playlists.find((p) => p.id === selectedPlaylistId) || null,
    [playlists, selectedPlaylistId]
  );

  const navItems: Array<{
    id: NavTab;
    label: string;
    icon: React.ComponentType<{ active?: boolean; className?: string }>;
  }> = [
    { id: 'home', label: translate(lang, 'home'), icon: HomeNavIcon },
    { id: 'library', label: translate(lang, 'library'), icon: LibraryFolderIcon },
    { id: 'search', label: translate(lang, 'search'), icon: SearchNavIcon },
    { id: 'streaming', label: translate(lang, 'streaming'), icon: StreamingCloudIcon },
    { id: 'settings', label: translate(lang, 'settings'), icon: SettingsHexIcon },
  ];

  const forcePhone = displaySettings.disableTabletLayout;

  return (
    <div
      className={`melodic-app-shell h-screen w-full overflow-hidden flex ${
        forcePhone ? 'flex-col' : 'flex-col lg:flex-row'
      } ${displaySettings.reduceEffects ? 'melodic-reduce-effects' : ''} bg-black text-zinc-100 relative`}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
        }
      }}
      onDrop={(e) => {
        if (!e.dataTransfer?.files?.length && !e.dataTransfer?.items?.length) return;
        e.preventDefault();
        void collectDroppedFiles(e.dataTransfer).then((files) => {
          if (files.length) void handleLocalAudioFiles(files);
        });
      }}
    >
      {/* Custom Uploaded/Linked Full-App Background (supports animated GIFs) */}
      {resolvedCustomBg && (
        <img
          src={resolvedCustomBg}
          alt=""
          referrerPolicy="no-referrer"
          className="fixed inset-0 w-full h-full object-cover opacity-45 pointer-events-none z-0"
          aria-hidden="true"
        />
      )}

      {/* Subtle Background Visualizer */}
      {visualizerEnabled && !displaySettings.reduceEffects && isPlaying && (
        <div className="fixed inset-0 pointer-events-none opacity-15 z-0">
          <VisualizerCanvas active={isPlaying} accentColor={accentColor} bars={48} className="w-full h-full" />
        </div>
      )}

      {/* Hidden File Inputs */}
      <input
        ref={fileImportRef}
        type="file"
        accept=".json,.m3u,.m3u8,.csv"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) handleImportFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={restoreBackupRef}
        type="file"
        accept=".json,application/json"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) handleRestoreBackupFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={artistImportRef}
        type="file"
        accept=".csv,.json,.m3u,.m3u8,text/csv,application/json,audio/x-mpegurl,application/vnd.apple.mpegurl"
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.[0]) handleImportArtistsFile(e.target.files[0]);
          e.target.value = '';
        }}
      />
      <input
        ref={audioImportRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.wav,.weba,.wma,.alac,.aiff,.aif,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleLocalAudioFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={audioFolderImportRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.wav,.weba,.wma,.alac,.aiff,.aif,image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleLocalAudioFiles(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={audioRecoverRef}
        type="file"
        accept="audio/*,.mp3,.m4a,.aac,.flac,.ogg,.oga,.opus,.wav,.weba,.wma,.alac,.aiff,.aif"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) {
            void handleLocalAudioFiles(e.target.files, { recoverOnly: true, autoPlay: false });
          }
          e.target.value = '';
        }}
      />

      {/* Desktop Left Rail Navigation */}
      <aside
        className={`${
          forcePhone ? 'hidden' : 'hidden lg:flex lg:flex-col'
        } relative z-10 w-64 shrink-0 border-r border-white/[0.08] bg-[#070708]/90 backdrop-blur-xl p-5 justify-between`}
      >
        <div className="space-y-8">
          <div className="flex items-center px-2">
            <span className="font-display text-2xl font-extrabold tracking-tight text-white">Melodic</span>
          </div>

          <nav className="space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchMainTab(item.id)}
                  className={`w-full min-h-[44px] flex items-center gap-3.5 px-3.5 rounded-xl text-sm font-medium transition-colors ${
                    active ? 'melodic-nav-active text-white' : 'text-zinc-400 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon active={active} className="w-5 h-5 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Quick Playlists */}
          <div className="space-y-2 pt-4 border-t border-white/10">
            <div className="flex items-center justify-between px-2">
              <span className="text-xs font-semibold text-zinc-400">{translate(lang, 'playlists')}</span>
              <button
                type="button"
                onClick={() => setActiveSheet('libPlus')}
                className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
                aria-label={translate(lang, 'newPlaylist')}
              >
                <Plus className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1 max-h-48 overflow-y-auto">
              {playlists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    setSelectedPlaylistId(pl.id);
                    openCollectionDetail({ kind: 'playlist', playlistId: pl.id });
                  }}
                  className="w-full text-left px-2.5 py-2 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-white/[0.04] truncate"
                >
                  {pl.name}
                </button>
              ))}
              {playlists.length === 0 && (
                <p className="px-2.5 py-2 text-xs text-zinc-600">{translate(lang, 'emptyPlaylist')}</p>
              )}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => setActiveSheet('eq')}
          className="w-full min-h-[44px] px-3.5 rounded-xl bg-zinc-900 border border-white/10 hover:border-white/20 flex items-center justify-between text-xs font-medium text-zinc-300"
        >
          <span className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4" style={{ color: accentColor }} />
            <span>{translate(lang, 'equalizer')}</span>
          </span>
          <span className="font-mono-tabular text-zinc-500">{eqEnabled ? 'ON' : 'OFF'}</span>
        </button>
      </aside>

      {/* Main Content Area (Stack with translucent bottom overlay dock) */}
      <div className="relative z-10 flex-1 flex flex-col min-w-0 overflow-hidden">
        <main
          ref={mainScrollRef}
          className={`flex-1 overflow-y-auto overflow-x-hidden px-4 sm:px-8 pt-safe-top ${
            forcePhone ? 'pb-40' : 'pb-40 lg:pb-24'
          } max-w-7xl w-full mx-auto`}
        >
          {detailStack.length > 0 ? (
            <CollectionDetailView
              target={detailStack[detailStack.length - 1]}
              canGoBack={detailStack.length > 1}
              lang={lang}
              accentColor={accentColor}
              allTracks={allTracks}
              playlists={playlists}
              likedTrackIds={likedTrackIds}
              offlineDownloads={offlineDownloads}
              importedArtists={importedArtists}
              currentTrackId={currentTrack?.id}
              youtubeApiKey={youtubeApiKey}
              useProxy={prefs.use_proxy}
              proxyHost={proxyHost}
              onBack={popCollectionDetail}
              onOpenTarget={pushCollectionDetail}
              onPlayQueue={startPlaybackQueue}
              onShuffleQueue={(tracks) => {
                if (!tracks.length) return;
                const shuffled = generateShuffled(tracks);
                startPlaybackQueue(shuffled, 0);
              }}
              onStartRadio={(t) => void startTrackRadio(t)}
              onToggleLike={toggleLike}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
              onRemoveTrackFromPlaylist={(plId, trackId) => {
                setPlaylists((prev) => {
                  const next = prev.map((p) =>
                    p.id === plId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : p
                  );
                  void savePlaylistsToDb(next);
                  return next;
                });
              }}
              onDeletePlaylist={(plId) => {
                setPlaylists((prev) => {
                  const next = prev.filter((p) => p.id !== plId);
                  void savePlaylistsToDb(next);
                  return next;
                });
              }}
              onCacheArtistTracks={handleCacheArtistTracks}
              onToast={showToast}
            />
          ) : null}

          {detailStack.length === 0 && activeTab === 'home' && (
            <HomeView
              lang={lang}
              allTracks={allTracks}
              recentHistory={recentHistory}
              likedTrackIds={likedTrackIds}
              playCounts={playCounts}
              sourceFilter={homeSourceFilter}
              usePreviousUi={displaySettings.usePreviousUi}
              reduceEffects={displaySettings.reduceEffects}
              currentTrackId={currentTrack?.id}
              isPlaying={isPlaying}
              accentColor={accentColor}
              tasteGenres={tasteGenres}
              onChangeSourceFilter={(f) => {
                setHomeSourceFilter(f);
                localStorage.setItem('melodic_home_filter', f);
              }}
              onPlayQueue={startPlaybackQueue}
              onTogglePlay={handleTogglePlay}
              onStartRadio={(t) => void startTrackRadio(t)}
              onShuffleAllArtists={() => void handleShuffleAllArtists()}
              onOpenFavorites={() => openCollectionDetail({ kind: 'favorites' })}
              onOpenMix={(mix) =>
                openCollectionDetail({
                  kind: 'mix',
                  title: mix.title,
                  subtitle: mix.subtitle,
                  cover: mix.cover,
                  tracks: mix.tracks,
                })
              }
              onSeeAllLibrary={(sub) => {
                setDetailStack([]);
                setActiveTab('library');
                setLibSubtab(sub || 'songs');
              }}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
              homeHeroImage={resolvedHomeHero}
              customBgActive={Boolean(resolvedCustomBg)}
              onUploadHomeHero={(file) => void handleUploadHomeHero(file)}
              onResetHomeHero={handleResetHomeHero}
              onUploadCustomBg={(file) => void handleUploadCustomBg(file)}
              onClearCustomBg={() => {
                void clearCustomVisualBlob('app_bg');
                setCustomBg('');
                setResolvedCustomBg('');
                localStorage.removeItem('melodic_custom_bg');
                showToast(resolveLanguage(lang) === 'es' ? 'Fondo quitado' : 'Background removed');
              }}
            />
          )}

          {detailStack.length === 0 && activeTab === 'search' && (
            <SearchView
              lang={lang}
              query={searchQuery}
              platform={platform}
              activeChip={searchChip}
              isSearching={isSearching}
              tracks={searchDisplayTracks}
              playlists={playlists}
              currentTrackId={currentTrack?.id}
              showPlatformTag={showPlatformTag}
              accentColor={accentColor}
              onQueryChange={setSearchQuery}
              onChipChange={setSearchChip}
              onOpenPlatformPicker={() => setActiveSheet('platform')}
              onPlayQueue={startPlaybackQueue}
              onStartRadio={(t) => void startTrackRadio(t)}
              onOpenCollection={openCollectionDetail}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
            />
          )}

          {detailStack.length === 0 && activeTab === 'library' && (
            <LibraryView
              lang={lang}
              subtab={libSubtab}
              sortMode={libSortMode}
              sortAsc={libSortAsc}
              allTracks={allTracks}
              likedTrackIds={likedTrackIds}
              offlineDownloads={offlineDownloads}
              playlists={playlists}
              importedArtists={importedArtists}
              registeredFolders={registeredFolders}
              brokenLocalCount={brokenLocalCount}
              localTracksCount={localTracksCount}
              currentTrackId={currentTrack?.id}
              accentColor={accentColor}
              onSubtabChange={setLibSubtab}
              onCycleSort={() => {
                const modes: SortMode[] = ['recent', 'alpha', 'count'];
                const next = modes[(modes.indexOf(libSortMode) + 1) % modes.length];
                setLibSortMode(next);
                localStorage.setItem('melodic_lib_sort', next);
              }}
              onToggleAsc={() => {
                const next = !libSortAsc;
                setLibSortAsc(next);
                localStorage.setItem('melodic_lib_asc', next ? '1' : '0');
              }}
              onGoSearch={() => switchMainTab('search')}
              onCreatePlaylist={() => setActiveSheet('playlistModal')}
              onOpenPlusSheet={() => setActiveSheet('libPlus')}
              onTriggerArtistsImport={() => artistImportRef.current?.click()}
              onTriggerAudioFolderImport={() => void handlePowerampFolderImport()}
              onTriggerAudioFilesImport={() => audioImportRef.current?.click()}
              onRescanLocalFolders={() => void handleRescanPowerampFolders()}
              onRecoverLocalTracks={() => void handleRecoverLocalPlayback()}
              onReauthorizeFolder={(folderId) => void handleReauthorizeFolder(folderId)}
              onRemoveRegisteredFolder={(folderId) => {
                void removeFolderHandleRecord(folderId);
                setRegisteredFolders((prev) => {
                  const next = prev.filter((f) => f.id !== folderId);
                  localStorage.setItem('melodic_registered_folders', JSON.stringify(next));
                  return next;
                });
              }}
              onShuffleAllArtists={() => void handleShuffleAllArtists()}
              onOpenServices={() => setActiveSheet('services')}
              onPlayQueue={startPlaybackQueue}
              onOpenCollection={openCollectionDetail}
              onRemoveImportedArtist={(artistId) => {
                setImportedArtists((prev) => {
                  const next = prev.filter((a) => a.id !== artistId);
                  try {
                    localStorage.setItem('melodic_imported_artists', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
              onToast={showToast}
            />
          )}

          {detailStack.length === 0 && activeTab === 'streaming' && (
            <StreamingView
              lang={lang}
              accentColor={accentColor}
              streaming={streamingSettings}
              youtubeAccount={youtubeAccount}
              onUpdateStreaming={(patch) => {
                setStreamingSettings((prev) => {
                  const next = { ...prev, ...patch };
                  try {
                    localStorage.setItem('melodic_streaming_settings', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onOpenBrowserLinkImport={() => setActiveSheet('importLink')}
              onOpenGoogleLogin={() => {
                pendingCloudDriveRef.current = true;
                setActiveSheet('youtubeLogin');
              }}
              onImportStreamUrl={handleImportLink}
              onToast={showToast}
            />
          )}

          {detailStack.length === 0 && activeTab === 'settings' && (
            <SettingsView
              lang={lang}
              profile={profile}
              platform={platform}
              accentColor={accentColor}
              customBg={resolvedCustomBg}
              homeHeroImage={resolvedHomeHero}
              miniStyle={miniStyle}
              playerLayout={playerLayout}
              playerBg={playerBg}
              visualizerEnabled={visualizerEnabled}
              showPlatformTag={showPlatformTag}
              restoreMode={restoreMode}
              insertPos={insertPos}
              continueQueue={continueQueue}
              proxyHost={proxyHost}
              stats={{
                plays: totalPlays,
                liked: likedTrackIds.size,
                playlists: playlists.length,
                downloads: offlineDownloads.length,
                catalog: allTracks.length,
                recent: recentHistory.length,
                hidden: hiddenTrackIds.size,
              }}
              prefs={prefs}
              tasteGenres={tasteGenres}
              audioSettings={audioSettings}
              displaySettings={displaySettings}
              streamingSettings={streamingSettings}
              onUpdateAudioSettings={(patch) => {
                setAudioSettings((prev) => {
                  const next = { ...prev, ...patch };
                  try {
                    localStorage.setItem('melodic_audio_settings', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onUpdateDisplaySettings={(patch) => {
                setDisplaySettings((prev) => {
                  const next = { ...prev, ...patch };
                  try {
                    localStorage.setItem('melodic_display_settings', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onUpdateStreamingSettings={(patch) => {
                setStreamingSettings((prev) => {
                  const next = { ...prev, ...patch };
                  try {
                    localStorage.setItem('melodic_streaming_settings', JSON.stringify(next));
                  } catch {
                    // Ignore
                  }
                  return next;
                });
              }}
              onTogglePref={(k) => {
                const nextVal = !prefs[k];
                localStorage.setItem(`melodic_${k}`, nextVal ? '1' : '0');
                setPrefs((prev) => ({ ...prev, [k]: nextVal }));
                if (k === 'norm') audioEngine.setVolume(audioEngine.getVolume());
              }}
              onUpdateProfile={(p) => {
                setProfile(p);
                localStorage.setItem('melodic_profile_name', p.name);
                localStorage.setItem('melodic_profile_handle', p.handle);
                localStorage.setItem('melodic_profile_tags', p.tags);
                showToast(translate(lang, 'save'));
              }}
              onToggleTasteGenre={(g) => {
                setTasteGenres((prev) => {
                  const next = prev.includes(g) ? prev.filter((x) => x !== g) : [...prev, g];
                  localStorage.setItem('melodic_taste_genres', JSON.stringify(next));
                  return next;
                });
              }}
              onSetMiniStyle={(s) => {
                setMiniStyle(s);
                localStorage.setItem('melodic_mini_style', s);
              }}
              onSetPlayerLayout={(l) => {
                setPlayerLayout(l);
                localStorage.setItem('melodic_player_layout', l);
              }}
              onSetPlayerBg={(bg) => {
                setPlayerBg(bg);
                localStorage.setItem('melodic_player_bg', bg);
              }}
              onSetVisualizer={(v) => {
                setVisualizerEnabled(v);
                localStorage.setItem('melodic_visualizer', v ? '1' : '0');
              }}
              onSetShowPlatformTag={(v) => {
                setShowPlatformTag(v);
                localStorage.setItem('melodic_show_plat', v ? '1' : '0');
              }}
              onSetRestoreMode={(m) => {
                setRestoreMode(m);
                localStorage.setItem('melodic_restore', m);
              }}
              onToggleInsertPos={() => {
                const next = insertPos === 'end' ? 'start' : 'end';
                setInsertPos(next);
                localStorage.setItem('melodic_insert_pos', next);
              }}
              onSetContinueQueue={(v) => {
                setContinueQueue(v);
                localStorage.setItem('melodic_continue', v ? '1' : '0');
              }}
              onSetProxyHost={(h) => {
                setProxyHost(h);
                localStorage.setItem('melodic_proxy_host', h);
              }}
              onSetAccentColor={setAccentColor}
              onSetCustomBg={(url) => {
                const clean = url.trim();
                if (!clean) {
                  void clearCustomVisualBlob('app_bg');
                  setCustomBg('');
                  setResolvedCustomBg('');
                  localStorage.removeItem('melodic_custom_bg');
                } else {
                  void clearCustomVisualBlob('app_bg');
                  setCustomBg(clean);
                  setResolvedCustomBg(clean);
                  localStorage.setItem('melodic_custom_bg', clean);
                }
              }}
              onUploadCustomBg={(file) => void handleUploadCustomBg(file)}
              onSetHomeHeroUrl={handleSetHomeHeroUrl}
              onUploadHomeHero={(file) => void handleUploadHomeHero(file)}
              onResetHomeHero={handleResetHomeHero}
              onOpenLanguage={() => setActiveSheet('language')}
              onOpenPlatformPicker={() => setActiveSheet('platform')}
              onOpenServices={() => setActiveSheet('services')}
              onOpenEq={() => setActiveSheet('eq')}
              onClearHistory={() => {
                setRecentHistory([]);
                localStorage.setItem('melodic_recent', '[]');
                showToast('OK');
              }}
              onRestoreHidden={() => {
                setHiddenTrackIds(new Set());
                localStorage.removeItem('melodic_hidden_ids');
                showToast(
                  resolveLanguage(lang) === 'es'
                    ? 'Canciones retiradas restauradas'
                    : 'Hidden songs restored'
                );
              }}
              onClearCache={() => {
                setRecentHistory([]);
                setHiddenTrackIds(new Set());
                localStorage.removeItem('melodic_recent');
                localStorage.removeItem('melodic_last_track');
                localStorage.removeItem('melodic_hidden_ids');
                showToast(resolveLanguage(lang) === 'es' ? 'Datos temporales limpiados' : 'Temporary data cleared');
              }}
              onFactoryReset={() => {
                localStorage.clear();
                void clearPlaylistsDb();
                void clearLocalAudioTracks();
                void clearCustomVisualBlob('home_hero');
                void clearCustomVisualBlob('app_bg');
                setCustomBg('');
                setResolvedCustomBg('');
                setHomeHero('');
                setResolvedHomeHero('');
                void clearOfflineDownloads().catch((error: unknown) => {
                  console.error('Offline downloads could not be cleared', error);
                });
                offlineDownloads.forEach((track) => {
                  if (track.src.startsWith('blob:')) URL.revokeObjectURL(track.src);
                });
                setLikedTrackIds(new Set());
                setPlaylists([]);
                setOfflineDownloads([]);
                setRecentHistory([]);
                setHiddenTrackIds(new Set());
                setImportedTracks([]);
                setImportedArtists([]);
                setRegisteredFolders([]);
                setPlayCounts({});
                setAudioSettings(DEFAULT_AUDIO_SETTINGS);
                setDisplaySettings(DEFAULT_DISPLAY_SETTINGS);
                setStreamingSettings(DEFAULT_STREAMING_SETTINGS);
                showToast(resolveLanguage(lang) === 'es' ? 'Datos restablecidos' : 'Data reset');
              }}
              onResetSelectedDefaults={handleResetSelectedDefaults}
              onRescanLibrary={() => void handleRescanPowerampFolders()}
              onCleanupLibrary={handleCleanupLibrary}
              onSignOutAll={() => {
                signOutYouTubeGoogle().catch(() => {});
                setConnectedServices([]);
                setYoutubeSignedIn(false);
                setYoutubeAccount(null);
                localStorage.setItem('melodic_services', '[]');
                localStorage.removeItem('melodic_yt_account');
                showToast(resolveLanguage(lang) === 'es' ? 'Sesión cerrada' : 'Signed out');
              }}
              onExportData={handleExportData}
              onTriggerRestoreBackup={() => restoreBackupRef.current?.click()}
              onTriggerFileImport={() => fileImportRef.current?.click()}
              onOpenLinkImport={() => setActiveSheet('importLink')}
              onTriggerAudioImport={() => audioImportRef.current?.click()}
              onTriggerAudioFolderImport={() => void handlePowerampFolderImport()}
              onToast={showToast}
            />
          )}
        </main>

        {/* Translucent Overlaid MiniPlayer + Docked Glass Bottom Bar (Stack Positioned bottom:0) */}
        <div
          className={`fixed ${
            forcePhone ? '' : 'lg:absolute'
          } bottom-0 left-0 right-0 z-30 flex flex-col gap-2 pt-2 pointer-events-none`}
        >
          <div className={`pointer-events-auto ${forcePhone ? '' : 'lg:pb-4'}`}>
            <MiniPlayer
              track={currentTrack}
              isPlaying={isPlaying}
              isLiked={!!(currentTrack && likedTrackIds.has(currentTrack.id))}
              currentTime={currentTime}
              duration={duration}
              styleMode={miniStyle}
              accentColor={accentColor}
              onExpand={() => setFullPlayerOpen(true)}
              onTogglePlay={handleTogglePlay}
              onNext={() => playNextTrack(false)}
              onToggleLike={() => currentTrack && toggleLike(currentTrack)}
            />
          </div>

          {/* Mobile Translucent Bottom Nav Bar (transparent glass, no active bubble) */}
          <nav
            className={`${
              forcePhone ? '' : 'lg:hidden'
            } pointer-events-auto w-full h-16 grid grid-cols-5 items-center px-2 bg-[#09090d]/22 backdrop-blur-xl border-t border-white/[0.06] shadow-[0_-4px_18px_rgba(0,0,0,0.2)] pb-safe`}
            aria-label="Mobile navigation"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => switchMainTab(item.id)}
                  aria-label={item.label}
                  className={`min-h-[46px] px-1 flex flex-col items-center justify-center gap-0.5 transition-colors ${
                    active ? 'text-white' : 'text-zinc-300/75 hover:text-white'
                  }`}
                  style={active ? { color: accentColor } : undefined}
                >
                  <Icon active={active} className="w-5 h-5 shrink-0" />
                  <span className="text-[10px] font-medium truncate max-w-full leading-none whitespace-nowrap">
                    {item.label}
                  </span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>

      {/* Full Screen Vertical Audio Canvas Player */}
      <FullPlayerDrawer
        open={fullPlayerOpen}
        lang={lang}
        track={currentTrack}
        isPlaying={isPlaying}
        isLiked={!!(currentTrack && likedTrackIds.has(currentTrack.id))}
        isShuffle={isShuffle}
        repeatMode={repeatMode}
        infinityQueue={infinityQueue}
        infinityLoading={infinityLoading}
        currentTime={currentTime}
        duration={duration}
        volume={volume}
        queueCount={activeList.length}
        sleepLabel={sleepLabel}
        activeStationLabel={activeStationLabel}
        stationLoading={stationLoading}
        ytBlocked={ytBlocked}
        overlayOpen={activeSheet !== null}
        codecLabel={currentCodec || currentTrack?.codec}
        backgroundMode={playerBg}
        visualizerEnabled={visualizerEnabled}
        accentColor={accentColor}
        onClose={() => setFullPlayerOpen(false)}
        onTogglePlay={handleTogglePlay}
        onPrev={playPrevTrack}
        onNext={() => playNextTrack(false)}
        onSeek={(secs) => audioEngine.seek(secs)}
        onVolumeChange={(v) => {
          setVolume(v);
          audioEngine.setVolume(v);
        }}
        onToggleShuffle={() => {
          const next = !isShuffle;
          setIsShuffle(next);
          if (next && queue.length) {
            const shuf = generateShuffled(queue, currentTrack || undefined);
            setShuffledQueue(shuf);
            setCurrentIndex(0);
          } else if (!next && currentTrack) {
            const idx = queue.findIndex((t) => t.id === currentTrack.id);
            if (idx >= 0) setCurrentIndex(idx);
          }
        }}
        onToggleRepeat={() => {
          const modes: RepeatMode[] = ['off', 'all', 'one'];
          setRepeatMode(modes[(modes.indexOf(repeatMode) + 1) % modes.length]);
        }}
        onToggleInfinityQueue={handleToggleInfinityQueue}
        onToggleLike={() => currentTrack && toggleLike(currentTrack)}
        onStartRadio={() => {
          if (currentTrack) void startTrackRadio(currentTrack);
        }}
        onLoadMoreSimilar={() => {
          void handleLoadMoreSimilar();
        }}
        onDislikeCurrent={() => {
          if (currentTrack) handleDislikeAndRemoveTrack(currentTrack);
        }}
        onGoArtist={() => {
          if (currentTrack?.artist) openArtistProfile(currentTrack.artist);
        }}
        onOpenEq={() => setActiveSheet('eq')}
        onOpenQueue={() => setActiveSheet('queue')}
        onOpenTimer={() => setActiveSheet('timer')}
        onOpenEdit={() => setActiveSheet('editTrack')}
        onAddToPlaylist={() => {
          if (currentTrack) {
            setPendingTrackForPlaylist(currentTrack);
            setActiveSheet('playlistModal');
          }
        }}
        onDownload={() => {
          if (currentTrack) void handleSaveOfflineTrack(currentTrack);
        }}
        onShare={() => {
          if (currentTrack) void shareTrackSafely(currentTrack);
        }}
      />

      {/* Sheets & Modals */}
      <SheetsAndModals
        activeSheet={activeSheet}
        lang={lang}
        accentColor={accentColor}
        platform={platform}
        playlists={playlists}
        selectedPlaylist={selectedPlaylist}
        pendingTrackForPlaylist={pendingTrackForPlaylist}
        contextTrack={contextTrack}
        currentTrack={currentTrack}
        queue={activeList}
        currentIndex={currentIndex}
        infinityQueue={infinityQueue}
        infinityLoading={infinityLoading}
        likedTrackIds={likedTrackIds}
        connectedServices={connectedServices}
        youtubeAccount={youtubeAccount}
        youtubeSignedIn={youtubeSignedIn}
        youtubeSyncing={youtubeSyncing}
        youtubeSyncError={youtubeSyncError}
        youtubeApiKey={youtubeApiKey}
        sleepLabel={sleepLabel}
        eqEnabled={eqEnabled}
        eqPreset={eqPreset}
        eqGains={eqGains}
        eqPreamp={eqPreamp}
        onClose={() => {
          setActiveSheet(null);
          setPendingTrackForPlaylist(null);
          setImportLinkError(null);
        }}
        onOpenSheet={(s) => {
          setImportLinkError(null);
          setActiveSheet(s);
        }}
        onCreatePlaylist={(name, desc) => {
          createPlaylist(name, desc, pendingTrackForPlaylist ? [pendingTrackForPlaylist] : []);
          setPendingTrackForPlaylist(null);
        }}
        onAddTrackToExistingPlaylist={(plId, track) => {
          setPlaylists((prev) => {
            const next = prev.map((p) =>
              p.id === plId ? { ...p, tracks: [...p.tracks, track] } : p
            );
            void savePlaylistsToDb(next);
            return next;
          });
          showToast(translate(lang, 'addedQueue'));
        }}
        onRemoveTrackFromPlaylist={(plId, trackId) => {
          setPlaylists((prev) => {
            const next = prev.map((p) =>
              p.id === plId ? { ...p, tracks: p.tracks.filter((t) => t.id !== trackId) } : p
            );
            void savePlaylistsToDb(next);
            return next;
          });
        }}
        onDeletePlaylist={(plId) => {
          setPlaylists((prev) => {
            const next = prev.filter((p) => p.id !== plId);
            void savePlaylistsToDb(next);
            return next;
          });
        }}
        onPlayQueue={startPlaybackQueue}
        onJumpToQueueIndex={(idx) => playTrackFromList(activeList, idx)}
        onRemoveFromQueueIndex={handleRemoveQueueIndex}
        onToggleInfinityQueue={handleToggleInfinityQueue}
        onLoadMoreSimilar={() => {
          void handleLoadMoreSimilar();
        }}
        onTriggerFileImport={() => fileImportRef.current?.click()}
        onTriggerArtistsImport={() => artistImportRef.current?.click()}
        onTriggerAudioImport={() => audioImportRef.current?.click()}
        onTriggerAudioFolderImport={() => void handlePowerampFolderImport()}
        onTriggerRecoverLocal={() => void handleRecoverLocalPlayback()}
        brokenLocalCount={brokenLocalCount}
        onComposeQuickMix={() => {
          const mixTracks = [...allTracks].sort(() => Math.random() - 0.5).slice(0, 10);
          createPlaylist(resolveLanguage(lang) === 'es' ? 'Mix rápido' : 'Quick mix', '', mixTracks);
          if (mixTracks.length) startPlaybackQueue(mixTracks, 0);
        }}
        importLinkError={importLinkError}
        onImportLink={handleImportLink}
        onSelectTimer={(val) => {
          if (val === 'off') {
            setSleepRemaining(0);
            setSleepEndOfTrack(false);
            showToast(resolveLanguage(lang) === 'es' ? 'Temporizador desactivado' : 'Timer off');
          } else if (val === 'end') {
            setSleepRemaining(0);
            setSleepEndOfTrack(true);
            showToast(resolveLanguage(lang) === 'es' ? 'Se detendrá al terminar la pista' : 'Stops at end of track');
          } else {
            setSleepEndOfTrack(false);
            setSleepRemaining(val * 60);
            showToast(`${val} min`);
          }
        }}
        onToggleEqEnabled={(on) => {
          setEqEnabled(on);
          audioEngine.setEqEnabled(on);
          showToast(on ? 'EQ ON' : 'EQ OFF');
        }}
        onSelectEqPreset={(p) => {
          setEqPreset(p);
          audioEngine.setPreset(p);
          setEqGains([...audioEngine.customGains]);
        }}
        onChangeEqBand={(idx, val) => {
          audioEngine.setBandGain(idx, val);
          setEqPreset('custom');
          setEqGains([...audioEngine.customGains]);
        }}
        onChangeEqPreamp={(db) => {
          setEqPreamp(db);
          audioEngine.setPreampDb(db);
        }}
        onSelectPlatform={(p) => {
          setPlatform(p);
          localStorage.setItem('melodic_platform', p);
        }}
        onSelectLanguage={(l) => {
          setLang(l);
          localStorage.setItem('melodic_lang', l);
          showToast(
            l === 'system'
              ? translate(l, 'systemDefault')
              : l === 'es'
              ? 'Idioma: Español'
              : 'Language: English'
          );
        }}
        onToggleService={(s) => {
          setConnectedServices((prev) => {
            const exists = prev.includes(s);
            const next = exists ? prev.filter((x) => x !== s) : [...prev, s];
            localStorage.setItem('melodic_services', JSON.stringify(next));
            showToast(`${s} — ${exists ? translate(lang, 'disconnected') : translate(lang, 'connected')}`);
            return next;
          });
        }}
        onGoogleSignInYouTube={handleGoogleSignInYouTube}
        onSyncYouTubeLibrary={() => handleSyncYouTubeLibrary()}
        onSignOutYoutube={() => {
          signOutYouTubeGoogle().catch(() => {});
          setYoutubeSignedIn(false);
          setYoutubeAccount(null);
          localStorage.removeItem('melodic_yt_account');
          showToast(resolveLanguage(lang) === 'es' ? 'Sesión cerrada' : 'Signed out');
        }}
        onSaveYoutubeApiKey={(k) => {
          setYoutubeApiKey(k);
          localStorage.setItem('melodic_yt_api_key', k);
          showToast(k ? 'API key saved' : 'API key cleared');
        }}
        onContextPlayNext={(t) => {
          setQueue((prev) => {
            const next = [...prev];
            next.splice(Math.max(0, currentIndex + 1), 0, t);
            return next;
          });
          if (isShuffle) {
            setShuffledQueue((prev) => {
              const next = [...prev];
              next.splice(Math.max(0, currentIndex + 1), 0, t);
              return next;
            });
          }
          showToast(translate(lang, 'playNextToast'));
        }}
        onContextToQueue={(t) => {
          setQueue((prev) => [...prev, t]);
          if (isShuffle) setShuffledQueue((prev) => [...prev, t]);
          showToast(translate(lang, 'addedQueue'));
        }}
        onContextLike={toggleLike}
        onContextDownload={(t) => void handleSaveOfflineTrack(t)}
        onContextGoArtist={(t) => {
          if (t.artist) openArtistProfile(t.artist);
        }}
        onContextGoAlbum={(t) => {
          if (t.album) openAlbumProfile(t.album, t);
        }}
        onContextTaste={(t) => {
          void startTrackRadio(t);
        }}
        onContextNotInterested={(t) => {
          handleDislikeAndRemoveTrack(t);
        }}
        onContextShare={(t) => {
          void shareTrackSafely(t);
        }}
        onContextOpenYouTube={(t) => {
          const videoId = extractYouTubeId(t.youtubeId || t.src);
          if (!videoId) return;
          void openYouTubeVideo(videoId).catch(() => {
            showToast(resolveLanguage(lang) === 'es' ? 'No se pudo abrir YouTube' : 'Could not open YouTube');
          });
        }}
        onContextAddToPlaylist={(t) => {
          setPendingTrackForPlaylist(t);
          setActiveSheet('playlistModal');
        }}
        onSaveTrackEdits={(trackId, patch) => {
          patchTrackEverywhere(trackId, patch);
          showToast(resolveLanguage(lang) === 'es' ? 'Pista actualizada' : 'Track updated');
        }}
      />

      {/* Poweramp-Style Local Scan Progress Card */}
      {localScanState.active && (
        <div className="fixed bottom-36 lg:bottom-24 left-1/2 -translate-x-1/2 z-[88] w-[min(92vw,380px)] rounded-2xl bg-zinc-900/95 backdrop-blur-xl border border-white/15 px-4 py-3 shadow-2xl">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Loader2 className="w-4 h-4 animate-spin" style={{ color: accentColor }} />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold text-white">
                <span className="truncate flex items-center gap-1.5">
                  <FolderSync className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                  {localScanState.mode === 'recover'
                    ? resolveLanguage(lang) === 'es'
                      ? 'Recuperando audio local…'
                      : 'Recovering local audio…'
                    : resolveLanguage(lang) === 'es'
                    ? 'Escaneando carpetas…'
                    : 'Scanning folders…'}
                </span>
                <span className="font-mono-tabular text-zinc-300 shrink-0">
                  {localScanState.scanned}/{localScanState.total}
                </span>
              </div>
              <p className="text-[11px] text-zinc-400 truncate mt-0.5">{localScanState.currentFile}</p>
              <div className="w-full h-1.5 rounded-full bg-zinc-800 overflow-hidden mt-2">
                <div
                  className="h-full rounded-full transition-all duration-150"
                  style={{
                    width: `${
                      localScanState.total > 0
                        ? Math.round((localScanState.scanned / localScanState.total) * 100)
                        : 10
                    }%`,
                    backgroundColor: accentColor,
                  }}
                />
              </div>
              {localScanState.skipped > 0 && (
                <p className="text-[10px] text-amber-400 flex items-center gap-1 mt-1">
                  <AlertTriangle className="w-3 h-3 shrink-0" />
                  <span>
                    {localScanState.skipped}{' '}
                    {resolveLanguage(lang) === 'es' ? 'archivos protegidos omitidos' : 'protected files skipped'}
                  </span>
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Toast Notification */}
      {toastMsg &&
        (typeof document !== 'undefined'
          ? createPortal(
              <div
                role="status"
                className="fixed bottom-28 lg:bottom-24 left-1/2 -translate-x-1/2 z-[90] px-4 py-2.5 rounded-full bg-zinc-900 border border-white/15 text-xs font-semibold text-white shadow-2xl whitespace-nowrap"
              >
                {toastMsg}
              </div>,
              document.body
            )
          : (
              <div
                role="status"
                className="fixed bottom-28 lg:bottom-24 left-1/2 -translate-x-1/2 z-[90] px-4 py-2.5 rounded-full bg-zinc-900 border border-white/15 text-xs font-semibold text-white shadow-2xl whitespace-nowrap"
              >
                {toastMsg}
              </div>
            ))}
    </div>
  );
}
