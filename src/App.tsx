import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Plus, SlidersHorizontal } from 'lucide-react';
import { PLATFORM_CATALOGS } from './data/catalog';
import { audioEngine } from './lib/audioEngine';
import {
  extractYouTubeId,
  formatTime,
  isArtistOnlyCsv,
  parseArtistsCsvContent,
  parseCsvContent,
  parseM3uContent,
  resolveTrackCover,
} from './lib/importers';
import { extractAudioMetadata, fileToCoverDataUrl, parseTrackFromFilename } from './lib/audioMetadata';
import {
  clearOfflineDownloads,
  clearPlaylistsDb,
  getOfflineDownload,
  loadOfflineDownloads,
  loadPlaylistsFromDb,
  saveOfflineDownload,
  savePlaylistsToDb,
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
import { translate } from './i18n';
import type {
  EqPresetId,
  ImportedArtist,
  Language,
  LibrarySubtab,
  MiniPlayerStyle,
  NavTab,
  PlatformId,
  PlayerBackground,
  PlayerLayout,
  Playlist,
  RepeatMode,
  RestoreMode,
  SearchChip,
  SortMode,
  Track,
  UserProfile,
  YouTubeAccount,
} from './types';
import { HomeView } from './components/HomeView';
import { SearchView } from './components/SearchView';
import { LibraryView } from './components/LibraryView';
import { SettingsView } from './components/SettingsView';
import { MiniPlayer } from './components/MiniPlayer';
import { FullPlayerDrawer } from './components/FullPlayerDrawer';
import { ActiveSheet, SheetsAndModals } from './components/SheetsAndModals';
import { VisualizerCanvas } from './components/VisualizerCanvas';
import { HomeNavIcon, LibraryFolderIcon, SearchNavIcon, SettingsHexIcon } from './components/NavIcons';

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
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

  // Sheets & Context
  const [activeSheet, setActiveSheet] = useState<ActiveSheet>(null);
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [pendingTrackForPlaylist, setPendingTrackForPlaylist] = useState<Track | null>(null);
  const [contextTrack, setContextTrack] = useState<Track | null>(null);
  const [importLinkError, setImportLinkError] = useState<string | null>(null);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  const fileImportRef = useRef<HTMLInputElement | null>(null);
  const artistImportRef = useRef<HTMLInputElement | null>(null);
  const audioImportRef = useRef<HTMLInputElement | null>(null);
  const audioFolderImportRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const offlineDownloadPendingRef = useRef<Set<string>>(new Set());
  const failedYtIdsRef = useRef<Set<string>>(new Set());
  const ytRetryCountRef = useRef<Record<string, number>>({});
  const currentTrackRef = useRef<Track | null>(null);
  const prewarmedArtistsRef = useRef<Set<string>>(new Set());
  const shuffleSessionRef = useRef<number>(0);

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
    loadOfflineDownloads()
      .then((downloads) => {
        if (active) {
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
        } else {
          downloads.forEach((track) => {
            if (track.src.startsWith('blob:')) URL.revokeObjectURL(track.src);
          });
        }
      })
      .catch((error: unknown) => {
        console.error('Offline downloads could not be restored', error);
      });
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
          showToast(lang === 'es' ? 'Copiado' : 'Copied');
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
          showToast(lang === 'es' ? 'Copiado' : 'Copied');
          return;
        }
      } catch {
        // Ignore clipboard denial
      }

      showToast(lang === 'es' ? 'No se pudo copiar al portapapeles' : 'Unable to copy to clipboard');
    },
    [lang, showToast]
  );

  // Combined catalog
  const allTracks = useMemo(() => {
    const map = new Map<string, Track>();
    const push = (t: Track) => {
      if (!t || !t.id || hiddenTrackIds.has(t.id)) return;
      if (!map.has(t.id)) map.set(t.id, t);
    };
    offlineDownloads.forEach(push);
    recentHistory.forEach(push);
    importedTracks.forEach(push);
    playlists.forEach((pl) => pl.tracks.forEach(push));
    Object.values(PLATFORM_CATALOGS).forEach((arr) => arr.forEach(push));
    return Array.from(map.values());
  }, [recentHistory, importedTracks, offlineDownloads, playlists, hiddenTrackIds]);

  useEffect(() => {
    audioEngine.setMediaSessionEnabled(prefs.notif_media !== false);
  }, [prefs.notif_media]);

  // Sync CSS accent
  useEffect(() => {
    document.documentElement.style.setProperty('--accent', accentColor);
    localStorage.setItem('melodic_accent_color', accentColor);
  }, [accentColor]);

  // Restore last session on mount (ignore expired blob URLs from previous sessions)
  useEffect(() => {
    if (restoreMode === 'nothing') return;
    const last = readJson<Track | null>('melodic_last_track', null);
    if (last?.src?.startsWith('offline://')) {
      const id = decodeURIComponent(last.src.slice('offline://'.length));
      void getOfflineDownload(id).then((track) => {
        if (track) {
          setCurrentTrack(track);
          setQueue([track]);
          setCurrentIndex(0);
        }
      });
    } else if (last && !(last.src && last.src.startsWith('blob:'))) {
      setCurrentTrack(last);
      setQueue([last]);
      setCurrentIndex(0);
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

  const playTrackFromList = useCallback(
    (list: Track[], index: number, openDrawer = false) => {
      if (!list.length || index < 0 || index >= list.length) return;
      const track = { ...list[index] };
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
        const persistentTrack =
          track.src.startsWith('offline://')
            ? track
            : offlineMatch
            ? { ...track, src: `offline://${encodeURIComponent(track.id)}` }
            : null;
        setRecentHistory((prev) => {
          const historyTrack = persistentTrack || (track.src.startsWith('blob:') ? null : track);
          if (!historyTrack) return prev;
          const next = [historyTrack, ...prev.filter((t) => t.id !== track.id)].slice(0, 30);
          localStorage.setItem('melodic_recent', JSON.stringify(next));
          return next;
        });
        if (persistentTrack) {
          localStorage.setItem('melodic_last_track', JSON.stringify(persistentTrack));
        }
        setTotalPlays((p) => {
          const next = p + 1;
          localStorage.setItem('melodic_stats', JSON.stringify({ plays: next }));
          return next;
        });
      }

      audioEngine.loadAndPlay(track.youtubeId || track.src, {
        title: track.title,
        artist: track.artist,
        cover: resolveTrackCover(track),
        album: track.album || track.platform,
        codec: track.codec,
        mime: track.mime,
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

  const startTrackRadio = useCallback(
    async (seed: Track) => {
      if (!seed) return;
      const seedTrack: Track = { ...seed };
      const recoveredYt = extractYouTubeId(seedTrack.youtubeId || seedTrack.src);
      if (recoveredYt) {
        seedTrack.youtubeId = recoveredYt;
        seedTrack.platform = 'youtube';
      }

      setActiveStationLabel(seedTrack.title);
      setStationLoading(true);
      showToast(
        lang === 'es' ? `Iniciando emisora: ${seedTrack.title}` : `Starting radio: ${seedTrack.title}`
      );

      // Local immediate related tracks so station plays instantly without waiting
      const localRelated = allTracks.filter(
        (t) =>
          t.id !== seedTrack.id &&
          (t.artist === seedTrack.artist ||
            (seedTrack.genre && t.genre === seedTrack.genre) ||
            t.platform === seedTrack.platform)
      );
      const initialQueue = [seedTrack, ...localRelated.slice(0, 12)];

      const alreadyPlayingSeed = currentTrack?.id === seedTrack.id && isPlaying;
      if (alreadyPlayingSeed) {
        setIsShuffle(false);
        setQueue(initialQueue);
        setCurrentIndex(0);
      } else {
        setIsShuffle(false);
        setQueue(initialQueue);
        playTrackFromList(initialQueue, 0, true);
      }

      try {
        const params = new URLSearchParams();
        if (seedTrack.youtubeId) params.set('videoId', seedTrack.youtubeId);
        if (seedTrack.title) params.set('title', seedTrack.title);
        if (seedTrack.artist) params.set('artist', seedTrack.artist);

        const headers: Record<string, string> = {};
        if (youtubeApiKey) headers['x-youtube-key'] = youtubeApiKey;
        if (prefs.use_proxy && proxyHost) headers['x-proxy-host'] = proxyHost;

        const res = await fetch(`/api/radio?${params.toString()}`, { headers });
        if (res.ok) {
          const data = (await res.json()) as { tracks?: Track[] };
          const remoteTracks = data.tracks || [];
          if (remoteTracks.length) {
            const seen = new Set<string>([seedTrack.youtubeId || seedTrack.id]);
            const mergedTail: Track[] = [];
            for (const t of [...remoteTracks, ...localRelated]) {
              const k = t.youtubeId || t.id;
              if (seen.has(k)) continue;
              seen.add(k);
              mergedTail.push(t);
            }
            const nextQueue = [seedTrack, ...mergedTail.slice(0, 25)];
            setQueue(nextQueue);
            setCurrentIndex(0);
          }
        }
      } catch {
        // Keep local related station tracks if remote request fails
      } finally {
        setStationLoading(false);
      }
    },
    [
      allTracks,
      currentTrack?.id,
      isPlaying,
      lang,
      playTrackFromList,
      prefs.use_proxy,
      proxyHost,
      showToast,
      youtubeApiKey,
    ]
  );

  const playNextTrack = useCallback(
    (fromAutoEnd = false) => {
      if (repeatMode === 'one' && fromAutoEnd) {
        playTrackFromList(activeList, currentIndex);
        return;
      }
      if (!activeList.length) return;
      let nextIdx = currentIndex + 1;
      if (nextIdx >= activeList.length) {
        if (repeatMode === 'all' || (fromAutoEnd && continueQueue)) {
          nextIdx = 0;
        } else {
          return;
        }
      }
      playTrackFromList(activeList, nextIdx);
    },
    [repeatMode, activeList, currentIndex, continueQueue, playTrackFromList]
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
    audioEngine.onPlayStateChange = (playing) => setIsPlaying(playing);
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
        showToast(lang === 'es' ? 'Temporizador completado' : 'Sleep timer finished');
        return;
      }
      playNextTrack(true);
    };
    audioEngine.onNextTrackAction = () => playNextTrack(false);
    audioEngine.onPrevTrackAction = () => playPrevTrack();
    audioEngine.onError = (msg) => {
      showToast(msg);
      if (activeList.length > 1) {
        window.setTimeout(() => playNextTrack(true), 1200);
      }
    };
    audioEngine.onYtError = async (failedVideoId) => {
      failedYtIdsRef.current.add(failedVideoId);
      const track = currentTrackRef.current;
      if (!track || (!track.title && !track.artist)) {
        if (activeList.length > 1) playNextTrack(true);
        return;
      }
      const retries = (ytRetryCountRef.current[track.id] || 0) + 1;
      ytRetryCountRef.current[track.id] = retries;

      if (retries <= 4) {
        try {
          const suffix = retries === 1 ? 'audio' : retries === 2 ? 'lyrics' : 'live';
          const q = `${track.title} ${track.artist} ${suffix}`.trim();
          const res = await fetch(`/api/search?q=${encodeURIComponent(q)}&embedFallback=1`);
          if (res.ok) {
            const data = (await res.json()) as { tracks?: Track[] };
            const alt = (data.tracks || []).find(
              (cand) => cand.youtubeId && !failedYtIdsRef.current.has(cand.youtubeId)
            );
            if (alt?.youtubeId && currentTrackRef.current?.id === track.id) {
              audioEngine.loadAndPlay(alt.youtubeId, {
                title: track.title,
                artist: track.artist,
                cover: resolveTrackCover(track),
                album: track.album || track.platform,
                codec: track.codec,
                mime: track.mime,
              });
              return;
            }
          }
        } catch {
          // Ignore search fallback error
        }
      }
      showToast(lang === 'es' ? 'Pista no disponible, saltando...' : 'Track unavailable, skipping...');
      if (activeList.length > 1) {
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
          showToast(lang === 'es' ? 'Temporizador completado' : 'Sleep timer finished');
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

  // Live Remote Search (debounced via server /api/search)
  useEffect(() => {
    const q = searchQuery.trim();
    const searchable =
      platform === 'youtube' ||
      platform === 'all' ||
      platform === 'yandex' ||
      platform === 'spotify' ||
      platform === 'deezer' ||
      platform === 'soundcloud' ||
      platform === 'vk';
    if (!q || !searchable) {
      setRemoteSearchTracks([]);
      setIsSearching(false);
      return;
    }
    setIsSearching(true);
    const timer = window.setTimeout(async () => {
      try {
        const oauthToken = getYouTubeAccessToken();
        if (oauthToken && (platform === 'youtube' || platform === 'all')) {
          const authTracks = await searchYouTubeWithToken(q, oauthToken);
          if (authTracks.length) {
            setRemoteSearchTracks(authTracks);
            return;
          }
        }
        const headers: Record<string, string> = {};
        if (youtubeApiKey) headers['x-youtube-key'] = youtubeApiKey;
        if (prefs.use_proxy && proxyHost) headers['x-proxy-host'] = proxyHost;
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { headers });
        if (res.ok) {
          const data = (await res.json()) as { tracks?: Track[] };
          setRemoteSearchTracks(data.tracks || []);
        }
      } catch {
        // Fallback to local catalog only
      } finally {
        setIsSearching(false);
      }
    }, 380);
    return () => window.clearTimeout(timer);
  }, [searchQuery, platform, youtubeApiKey, youtubeSignedIn, prefs.use_proxy, proxyHost]);

  const searchDisplayTracks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const localFiltered = allTracks.filter((t) => {
      const hit =
        !q ||
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        (t.album || '').toLowerCase().includes(q);
      if (!hit) return false;
      if (searchChip === 'artists' && q) return t.artist.toLowerCase().includes(q);
      if (searchChip === 'albums' && q) return (t.album || '').toLowerCase().includes(q);
      return true;
    });

    const base = !q && platform !== 'all' ? localFiltered.filter((t) => t.platform === platform) : localFiltered;
    const seen = new Set(base.map((t) => t.youtubeId || t.id));
    const merged = [...base];
    remoteSearchTracks.forEach((t) => {
      const k = t.youtubeId || t.id;
      if (!seen.has(k)) {
        seen.add(k);
        merged.push(t);
      }
    });
    return merged;
  }, [allTracks, searchQuery, searchChip, platform, remoteSearchTracks]);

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
            ? lang === 'es'
              ? 'Añadido a favoritos'
              : 'Added to favorites'
            : lang === 'es'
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
    const persistable = tracks.filter((t) => !String(t.src || '').startsWith('blob:'));
    try {
      localStorage.setItem('melodic_imported_tracks', JSON.stringify(persistable));
    } catch {
      // Keep recent subset in localStorage if quota exceeded; playlists remain fully persisted in IndexedDB
      try {
        localStorage.setItem('melodic_imported_tracks', JSON.stringify(persistable.slice(0, 200)));
      } catch {
        // Ignore
      }
    }
  }, []);

  const handleImportLink = async (rawUrl: string, titleOpt?: string, artistOpt?: string) => {
    const url = rawUrl.trim();
    setImportLinkError(null);
    if (!url) {
      const msg = lang === 'es' ? 'Pega un enlace' : 'Paste a link';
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
          const msg = lang === 'es' ? 'No se pudo leer la lista de Spotify' : 'Could not read Spotify playlist';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
        const data = (await res.json()) as { title?: string; tracks?: Track[] };
        const tracks = data.tracks || [];
        if (!tracks.length) {
          const msg =
            lang === 'es'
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
        const msg = lang === 'es' ? 'Error de conexión al importar Spotify' : 'Network error importing Spotify';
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
            lang === 'es'
              ? 'No se pudieron obtener pistas de esta lista (puede ser privada o no listada sin permiso).'
              : 'Could not load tracks from this playlist (it may be private).';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
      } catch {
        if (!ytId) {
          const msg = lang === 'es' ? 'Error de red al importar la playlist' : 'Network error importing playlist';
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
      try {
        const res = await fetch(`/api/oembed?videoId=${encodeURIComponent(ytId)}`);
        if (res.ok) {
          const oe = (await res.json()) as { title?: string; author_name?: string };
          if (!titleOpt && oe.title) title = oe.title;
          if (!artistOpt && oe.author_name) artist = oe.author_name;
        }
      } catch {
        // Ignore oembed error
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
      createPlaylist(lang === 'es' ? 'Enlaces' : 'Links', '', [track]);
      startPlaybackQueue([track], 0);
      setActiveSheet(null);
      showToast(`OK · ${track.title}`);
      return;
    }

    // 4. M3U / M3U8 link
    if (/\.m3u8?(\?|$)/i.test(url) || /m3u/i.test(url)) {
      try {
        const res = await fetch('/api/fetch-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        if (!res.ok) {
          const msg = lang === 'es' ? 'No se pudo cargar el M3U' : 'Could not load M3U';
          setImportLinkError(msg);
          showToast(msg);
          return;
        }
        const { text } = (await res.json()) as { text: string };
        const tracks = parseM3uContent(text);
        if (tracks.length) {
          createPlaylist('M3U Import', '', tracks);
          startPlaybackQueue(tracks, 0);
          setActiveSheet(null);
          showToast(`M3U: ${tracks.length}`);
          return;
        }
        setImportLinkError(lang === 'es' ? 'El archivo M3U no contiene pistas válidas' : 'No valid tracks in M3U');
        return;
      } catch {
        setImportLinkError(lang === 'es' ? 'Error al descargar M3U' : 'Failed to fetch M3U');
        return;
      }
    }

    // 5. CSV link
    if (/\.csv(\?|$)/i.test(url)) {
      try {
        const res = await fetch('/api/fetch-text', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url }),
        });
        if (!res.ok) {
          setImportLinkError('CSV error');
          showToast('CSV error');
          return;
        }
        const { text } = (await res.json()) as { text: string };
        if (isArtistOnlyCsv(text)) {
          const count = importArtistsFromCsvText(text);
          if (count > 0) {
            setActiveSheet(null);
            return;
          }
        }
        const tracks = parseCsvContent(text);
        if (tracks.length) {
          createPlaylist('CSV Import', '', tracks);
          startPlaybackQueue(tracks, 0);
          setActiveSheet(null);
          showToast(`CSV: ${tracks.length}`);
          return;
        }
        setImportLinkError(lang === 'es' ? 'CSV sin pistas ni artistas válidos' : 'No valid tracks or artists in CSV');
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
    createPlaylist(lang === 'es' ? 'Enlaces' : 'Links', '', [track]);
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
              const res = await fetch(`/api/search?q=${encodeURIComponent(artistName)}`, { headers });
              if (!res.ok) return;
              const data = (await res.json()) as { tracks?: Track[] };
              const found = (data.tracks || []).slice(0, 6).map((t) => ({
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
        lang === 'es'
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
        const content = String(e.target?.result || '');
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
          showToast(lang === 'es' ? 'El archivo no contiene artistas válidos' : 'File has no valid artists');
        }
      } catch {
        showToast(lang === 'es' ? 'Error al importar artistas' : 'Error importing artists');
      }
    };
    reader.readAsText(file);
  };

  const handlePlayLibraryArtist = useCallback(
    async (artistName: string, existingTracks: Track[]) => {
      if (existingTracks.length > 0) {
        startPlaybackQueue(existingTracks, 0);
        return;
      }
      setStationLoading(true);
      setFullPlayerOpen(true);
      showToast(lang === 'es' ? `Cargando ${artistName}...` : `Loading ${artistName}...`);
      try {
        const headers: Record<string, string> = {};
        if (youtubeApiKey) headers['x-youtube-key'] = youtubeApiKey;
        if (prefs.use_proxy && proxyHost) headers['x-proxy-host'] = proxyHost;
        const res = await fetch(`/api/search?q=${encodeURIComponent(artistName)}`, { headers });
        if (res.ok) {
          const data = (await res.json()) as { tracks?: Track[] };
          const tracks = (data.tracks || []).slice(0, 20).map((t) => ({
            ...t,
            artist: t.artist && t.artist !== 'YouTube' ? t.artist : artistName,
          }));
          if (tracks.length) {
            setImportedTracks((prev) => {
              const seen = new Set(prev.map((x) => x.id));
              const fresh = tracks.filter((x) => !seen.has(x.id));
              const next = [...fresh, ...prev].slice(0, 600);
              persistImportedCatalog(next);
              return next;
            });
            if (tracks[0].cover) {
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
            startPlaybackQueue(tracks, 0);
            return;
          }
        }
      } catch {
        // Handled by toast below
      } finally {
        setStationLoading(false);
      }
      showToast(lang === 'es' ? `No se encontraron pistas para ${artistName}` : `No tracks found for ${artistName}`);
    },
    [lang, persistImportedCatalog, prefs.use_proxy, proxyHost, showToast, startPlaybackQueue, youtubeApiKey]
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
      showToast(lang === 'es' ? 'No hay artistas en tu biblioteca' : 'No artists in your library');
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
    const label = lang === 'es' ? 'Aleatorio · Todos mis artistas' : 'Shuffle · All my artists';

    setIsShuffle(true);
    setActiveStationLabel(label);

    let started = false;
    if (interleaved.length > 0) {
      setQueue(interleaved);
      setShuffledQueue(interleaved);
      playTrackFromList(interleaved, 0, true);
      started = true;
      showToast(
        lang === 'es'
          ? `Aleatorio · ${shuffledEntries.length} artistas`
          : `Shuffling · ${shuffledEntries.length} artists`
      );
    } else {
      setFullPlayerOpen(true);
      setStationLoading(true);
      showToast(
        lang === 'es'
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
              const res = await fetch(`/api/search?q=${encodeURIComponent(artistName)}`, { headers });
              if (!res.ok) return;
              const data = (await res.json()) as { tracks?: Track[] };
              const tracks = (data.tracks || []).slice(0, 4).map((t) => ({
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
        const content = String(e.target?.result || '');
        const name = file.name.toLowerCase();
        if (name.endsWith('.m3u') || name.endsWith('.m3u8') || content.trim().startsWith('#EXTM3U')) {
          const tracks = parseM3uContent(content);
          if (tracks.length) {
            createPlaylist('M3U Import', '', tracks);
            startPlaybackQueue(tracks, 0);
          }
          return;
        }
        if (
          name.endsWith('.csv') ||
          ((content.includes(',') || content.includes(';')) &&
            /^(title|artist|artista|url|nombre)/i.test(content.split('\n')[0] || ''))
        ) {
          if (isArtistOnlyCsv(content)) {
            const count = importArtistsFromCsvText(content);
            if (count > 0) return;
          }
          const tracks = parseCsvContent(content);
          if (tracks.length) {
            createPlaylist('CSV Import', '', tracks);
            startPlaybackQueue(tracks, 0);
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
              name: p.name || 'Imported Playlist',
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
          createPlaylist('JSON Import', `${tracks.length} tracks`, tracks);
        }
        showToast(translate(lang, 'import'));
      } catch {
        showToast(lang === 'es' ? 'Error al importar' : 'Import error');
      }
    };
    reader.readAsText(file);
  };

  const describeYtSyncError = useCallback(
    (err: unknown): string => {
      if (err instanceof YouTubeApiError) {
        if (err.status === 401) {
          setYoutubeSignedIn(false);
          return lang === 'es'
            ? 'Tu sesión de Google expiró. Inicia sesión de nuevo para sincronizar.'
            : 'Your Google session expired. Please sign in again.';
        }
        if (
          err.reason === 'accessNotConfigured' ||
          /has not been used in project|is disabled/i.test(err.message)
        ) {
          return lang === 'es'
            ? 'La API de YouTube Data v3 aún está desactivada en este proyecto de Google Cloud. Puedes importar cualquier playlist pública pegando su enlace o activarla en Google Cloud.'
            : 'YouTube Data API v3 is not enabled yet on this Google Cloud project. You can still import any public playlist by URL.';
        }
        if (err.reason === 'channelNotFound' || err.reason === 'youtubeSignupRequired') {
          return lang === 'es'
            ? 'Esta cuenta de Google aún no tiene un canal de YouTube creado.'
            : 'This Google account does not have a YouTube channel yet.';
        }
        if (err.reason === 'insufficientPermissions' || err.status === 403) {
          return lang === 'es'
            ? `Permiso denegado por YouTube (${err.reason || err.status}): ${err.message}`
            : `YouTube permission error (${err.reason || err.status}): ${err.message}`;
        }
        return err.message;
      }
      if (err instanceof Error && err.message) return err.message;
      return lang === 'es' ? 'No se pudo sincronizar con YouTube.' : 'Could not sync with YouTube.';
    },
    [lang]
  );

  const handleSyncYouTubeLibrary = useCallback(
    async (explicitToken?: string) => {
      const token = explicitToken || getYouTubeAccessToken();
      if (!token) {
        const msg =
          lang === 'es'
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
          showToast(lang === 'es' ? 'Error al sincronizar YouTube' : 'YouTube sync error');
          return;
        }

        const nextPlaylists = [...ytPlaylists];
        if (ytLiked.length) {
          nextPlaylists.unshift({
            id: 'yt_my_liked_videos',
            name: lang === 'es' ? 'Me gusta de YouTube' : 'YouTube Liked',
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
          lang === 'es'
            ? `YouTube: ${ytPlaylists.length} playlists · ${ytLiked.length} gustos`
            : `YouTube: ${ytPlaylists.length} playlists · ${ytLiked.length} likes`
        );
      } catch (err) {
        const msg = describeYtSyncError(err);
        setYoutubeSyncError(msg);
        showToast(lang === 'es' ? 'Error al sincronizar YouTube' : 'YouTube sync error');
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
      showToast(`YouTube: ${user.displayName || user.email || 'OK'}`);
      await handleSyncYouTubeLibrary(accessToken);
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code || '';
      const rawMsg = err instanceof Error ? err.message : '';
      let msg =
        lang === 'es' ? 'No se pudo completar el inicio de sesión.' : 'Could not complete Google sign-in.';
      if (code === 'auth/unauthorized-domain') {
        msg =
          lang === 'es'
            ? `Este dominio (${window.location.hostname}) no está autorizado en Firebase Authentication.`
            : `Domain (${window.location.hostname}) is not authorized in Firebase Authentication.`;
      } else if (code === 'auth/popup-blocked') {
        msg =
          lang === 'es'
            ? 'El navegador bloqueó la ventana de Google. Permite las ventanas emergentes.'
            : 'Browser blocked the Google sign-in popup.';
      } else if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
        msg = lang === 'es' ? 'Inicio de sesión cancelado.' : 'Sign-in cancelled.';
      } else if (rawMsg) {
        msg = rawMsg;
      }
      setYoutubeSyncError(msg);
      showToast(msg);
    }
  }, [handleSyncYouTubeLibrary, lang, showToast]);

  const patchTrackEverywhere = useCallback(
    (trackId: string, patch: Partial<Track>) => {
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
    },
    [persistImportedCatalog]
  );

  const handleLocalAudioFiles = async (files: FileList | File[]) => {
    const fileArr = Array.from(files);
    const audioFiles = fileArr.filter(
      (f) => f.type.startsWith('audio/') || /\.(mp3|m4a|aac|flac|ogg|oga|opus|wav|weba|wma)$/i.test(f.name)
    );
    const imageFiles = fileArr.filter(
      (f) => f.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|gif|bmp)$/i.test(f.name)
    );

    const getDirKey = (f: File) => {
      const rel = (f as File & { webkitRelativePath?: string }).webkitRelativePath || '';
      const idx = rel.lastIndexOf('/');
      return idx > 0 ? rel.slice(0, idx).toLowerCase() : '';
    };
    const normKey = (s: string) =>
      String(s || '')
        .toLowerCase()
        .replace(/^(?:\[?\d{1,3}\]?\s*[-._)]\s*|\d{1,3}\s+-\s+)/, '')
        .replace(/[_-]+/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    const isCoverNameRx = /^(cover|folder|front|album|albumart|albumartsmall|artwork|portada|caratula|carátula|thumb|disc)$/i;
    const globalImageMap = new Map<string, string>();
    const dirImagesMap = new Map<string, Map<string, string>>();
    const dirCoverMap = new Map<string, string>();
    const dirImageCount = new Map<string, number>();
    let globalFolderCover: string | undefined;

    for (const imgFile of imageFiles) {
      const dir = getDirKey(imgFile);
      dirImageCount.set(dir, (dirImageCount.get(dir) || 0) + 1);
    }

    for (const imgFile of imageFiles) {
      try {
        const dataUrl = await fileToCoverDataUrl(imgFile);
        const dir = getDirKey(imgFile);
        const rawBase = imgFile.name.replace(/\.[^.]+$/, '').toLowerCase().trim();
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
        if (isCoverNameRx.test(rawBase) || imageFiles.length === 1) {
          globalFolderCover = dataUrl;
        }
      } catch {
        // Skip invalid image
      }
    }

    // Applying selected cover image(s) directly to existing local tracks / current track
    if (!audioFiles.length && imageFiles.length) {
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
          ? lang === 'es'
            ? `Portadas aplicadas: ${appliedCount}`
            : `Covers applied: ${appliedCount}`
          : lang === 'es'
          ? 'Selecciona canciones MP3 junto con sus portadas'
          : 'Select audio files alongside cover images'
      );
      return;
    }

    const singleDirImport = dirImagesMap.size <= 1;
    let recoveredCount = 0;
    const needsArtworkLookup: Track[] = [];
    const added: Track[] = [];
    const CHUNK = 6;

    for (let i = 0; i < audioFiles.length; i += CHUNK) {
      const slice = audioFiles.slice(i, i + CHUNK);
      const parsedChunk = await Promise.all(
        slice.map(async (file, offset) => {
          const idx = i + offset;
          const url = URL.createObjectURL(file);
          const baseName = file.name.replace(/\.[^.]+$/, '');
          const baseLower = baseName.toLowerCase().trim();
          const baseNorm = normKey(baseName);
          const dir = getDirKey(file);
          const dirImgs = dirImagesMap.get(dir);

          const meta = await extractAudioMetadata(file);
          const parsedFromFile = parseTrackFromFilename(baseName);
          const resolvedTitle = meta.title || parsedFromFile.title || baseName || `Audio ${idx + 1}`;
          const resolvedArtist =
            meta.artist || parsedFromFile.artist || (lang === 'es' ? 'Archivo local' : 'Local file');
          const folderAlbum = dir ? dir.split('/').pop() || '' : '';
          const resolvedAlbum = meta.album || folderAlbum || (lang === 'es' ? 'Archivos locales' : 'Local files');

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
          if (recoveredCover) recoveredCount++;

          const t: Track = {
            id: `local_${Date.now()}_${idx}`,
            title: resolvedTitle,
            artist: resolvedArtist,
            album: resolvedAlbum,
            year: meta.year,
            genre: meta.genre,
            platform: 'local',
            src: url,
            mime: file.type || 'audio/*',
            codec: meta.codec,
            cover: recoveredCover,
            duration: 0,
          };
          if (!recoveredCover) {
            needsArtworkLookup.push(t);
          }
          t.cover = resolveTrackCover(t);
          return t;
        })
      );
      added.push(...parsedChunk);
    }

    if (!added.length) return;
    setImportedTracks((prev) => [...added, ...prev]);
    showToast(
      lang === 'es'
        ? `Importados: ${added.length}${recoveredCount ? ` · ${recoveredCount} portadas` : ''}`
        : `Imported: ${added.length}${recoveredCount ? ` · ${recoveredCount} covers` : ''}`
    );
    startPlaybackQueue(added, 0);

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
                const res = await fetch(`/api/artwork?${params.toString()}`);
                if (!res.ok) return;
                const data = (await res.json()) as { cover?: string | null };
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
      likedTrackIds: [...likedTrackIds],
      playlists,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `Melodic_Backup_${Date.now()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 0);
    showToast(translate(lang, 'export'));
  };

  const handleSaveOfflineTrack = useCallback(
    async (track: Track) => {
      if (offlineDownloads.some((download) => download.id === track.id)) {
        showToast(lang === 'es' ? 'Ya está guardada sin conexión' : 'Already saved offline');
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
          lang === 'es'
            ? 'Solo se pueden guardar archivos propios o enlaces directos autorizados'
            : 'Only your own files or authorized direct audio links can be saved'
        );
        return;
      }

      offlineDownloadPendingRef.current.add(track.id);
      showToast(lang === 'es' ? 'Guardando para escuchar sin conexión…' : 'Saving for offline listening…');

      try {
        const source = new URL(track.src, window.location.href);
        const requestUrl =
          /^https?:$/i.test(source.protocol) && source.origin !== window.location.origin
            ? `/api/audio-proxy?url=${encodeURIComponent(source.href)}`
            : track.src;
        const response = await fetch(requestUrl);
        if (!response.ok) throw new Error(`HTTP ${response.status}`);

        const declaredSize = Number(response.headers.get('content-length') || 0);
        const maxDownloadSize = 512 * 1024 * 1024;
        if (declaredSize > maxDownloadSize) {
          throw new Error(lang === 'es' ? 'El archivo supera el límite de 512 MB' : 'File exceeds the 512 MB limit');
        }

        const blob = await response.blob();
        if (!blob.size) throw new Error(lang === 'es' ? 'El archivo está vacío' : 'The audio file is empty');
        if (blob.size > maxDownloadSize) {
          throw new Error(lang === 'es' ? 'El archivo supera el límite de 512 MB' : 'File exceeds the 512 MB limit');
        }

        const mime = response.headers.get('content-type')?.split(';')[0].trim() || blob.type || track.mime || '';
        const hasAudioExtension = /\.(mp3|m4a|aac|flac|ogg|opus|wav|webm)(?:$|[?#])/i.test(source.href);
        if (!mime.startsWith('audio/') && !track.mime?.startsWith('audio/') && !hasAudioExtension) {
          throw new Error(lang === 'es' ? 'El enlace no parece ser un archivo de audio' : 'The link is not an audio file');
        }

        const savedTrack = await saveOfflineDownload({ ...track, mime }, blob);
        setOfflineDownloads((prev) => [savedTrack, ...prev.filter((item) => item.id !== savedTrack.id)]);
        showToast(lang === 'es' ? 'Guardada para escuchar sin conexión' : 'Saved for offline listening');
      } catch (error) {
        console.error('Offline download failed', error);
        const reason = error instanceof Error ? error.message : String(error);
        showToast(
          lang === 'es'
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
    { id: 'settings', label: translate(lang, 'settings'), icon: SettingsHexIcon },
  ];

  return (
    <div
      className="melodic-app-shell h-screen w-full overflow-hidden flex flex-col lg:flex-row bg-black text-zinc-100 relative"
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
      style={
        customBg
          ? {
              backgroundImage: `linear-gradient(rgba(0,0,0,0.82), rgba(0,0,0,0.92)), url('${customBg}')`,
              backgroundSize: 'cover',
              backgroundPosition: 'center',
            }
          : undefined
      }
    >
      {/* Subtle Background Visualizer */}
      {visualizerEnabled && isPlaying && (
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
        accept="audio/*,image/*"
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
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files?.length) void handleLocalAudioFiles(e.target.files);
          e.target.value = '';
        }}
      />

      {/* Desktop Left Rail Navigation */}
      <aside className="hidden lg:flex lg:flex-col w-64 shrink-0 border-r border-white/[0.08] bg-[#070708]/90 backdrop-blur-xl p-5 justify-between">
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
                  onClick={() => setActiveTab(item.id)}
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
                    setActiveSheet('playlistDetail');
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

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
        <main className="flex-1 overflow-y-auto px-4 sm:px-8 pt-safe-top pb-40 lg:pb-28 max-w-7xl w-full mx-auto">
          {activeTab === 'home' && (
            <HomeView
              lang={lang}
              allTracks={allTracks}
              recentHistory={recentHistory}
              currentTrackId={currentTrack?.id}
              isPlaying={isPlaying}
              accentColor={accentColor}
              tasteGenres={tasteGenres}
              onPlayQueue={startPlaybackQueue}
              onTogglePlay={handleTogglePlay}
              onStartRadio={(t) => void startTrackRadio(t)}
              onShuffleAllArtists={() => void handleShuffleAllArtists()}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
            />
          )}

          {activeTab === 'search' && (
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
              onOpenPlaylist={(pl) => {
                setSelectedPlaylistId(pl.id);
                setActiveSheet('playlistDetail');
              }}
              onOpenContext={(t) => {
                setContextTrack(t);
                setActiveSheet('trackContext');
              }}
            />
          )}

          {activeTab === 'library' && (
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
              onGoSearch={() => setActiveTab('search')}
              onCreatePlaylist={() => setActiveSheet('playlistModal')}
              onOpenPlusSheet={() => setActiveSheet('libPlus')}
              onTriggerArtistsImport={() => artistImportRef.current?.click()}
              onShuffleAllArtists={() => void handleShuffleAllArtists()}
              onOpenServices={() => setActiveSheet('services')}
              onPlayQueue={startPlaybackQueue}
              onPlayArtist={(artistName, tracks) => void handlePlayLibraryArtist(artistName, tracks)}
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
              onOpenPlaylist={(pl) => {
                setSelectedPlaylistId(pl.id);
                setActiveSheet('playlistDetail');
              }}
              onToast={showToast}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              lang={lang}
              profile={profile}
              platform={platform}
              accentColor={accentColor}
              customBg={customBg}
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
              }}
              prefs={prefs}
              tasteGenres={tasteGenres}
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
                setCustomBg(url);
                localStorage.setItem('melodic_custom_bg', url);
              }}
              onOpenLanguage={() => setActiveSheet('language')}
              onOpenPlatformPicker={() => setActiveSheet('platform')}
              onOpenServices={() => setActiveSheet('services')}
              onOpenEq={() => setActiveSheet('eq')}
              onClearHistory={() => {
                setRecentHistory([]);
                localStorage.setItem('melodic_recent', '[]');
                showToast('OK');
              }}
              onClearCache={() => {
                setRecentHistory([]);
                setHiddenTrackIds(new Set());
                localStorage.removeItem('melodic_recent');
                localStorage.removeItem('melodic_last_track');
                localStorage.removeItem('melodic_hidden_ids');
                showToast(lang === 'es' ? 'Datos temporales limpiados' : 'Temporary data cleared');
              }}
              onFactoryReset={() => {
                localStorage.clear();
                void clearPlaylistsDb();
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
                showToast(lang === 'es' ? 'Datos restablecidos' : 'Data reset');
              }}
              onSignOutAll={() => {
                signOutYouTubeGoogle().catch(() => {});
                setConnectedServices([]);
                setYoutubeSignedIn(false);
                setYoutubeAccount(null);
                localStorage.setItem('melodic_services', '[]');
                localStorage.removeItem('melodic_yt_account');
                showToast(lang === 'es' ? 'Sesión cerrada' : 'Signed out');
              }}
              onExportData={handleExportData}
              onTriggerFileImport={() => fileImportRef.current?.click()}
              onOpenLinkImport={() => setActiveSheet('importLink')}
              onTriggerAudioImport={() => audioImportRef.current?.click()}
              onTriggerAudioFolderImport={() => audioFolderImportRef.current?.click()}
              onToast={showToast}
            />
          )}
        </main>

        {/* Bottom Docked Floating MiniPlayer + Floating Pill Tab Bar */}
        <div className="fixed lg:static bottom-0 left-0 right-0 z-30 flex flex-col gap-2 pb-2.5 lg:pb-4 pt-4 bg-gradient-to-t from-black via-black/90 to-transparent pointer-events-none">
          <div className="pointer-events-auto">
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

          {/* Mobile Floating Pill Bottom Nav */}
          <nav
            className="lg:hidden pointer-events-auto mx-3.5 h-14 rounded-full grid grid-cols-4 items-center px-2 bg-[#161618]/95 backdrop-blur-2xl border border-white/[0.08] shadow-[0_12px_36px_rgba(0,0,0,0.9)] pb-safe"
            aria-label="Mobile navigation"
          >
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  aria-label={item.label}
                  className={`min-h-[44px] flex items-center justify-center rounded-full transition-colors ${
                    active ? 'text-white' : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                  style={active ? { color: accentColor } : undefined}
                >
                  <Icon active={active} className="w-6 h-6" />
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
        onToggleLike={() => currentTrack && toggleLike(currentTrack)}
        onStartRadio={() => {
          if (currentTrack) void startTrackRadio(currentTrack);
        }}
        onGoArtist={() => {
          if (!currentTrack) return;
          setFullPlayerOpen(false);
          setActiveTab('search');
          setSearchQuery(currentTrack.artist || '');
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
        onTriggerFileImport={() => fileImportRef.current?.click()}
        onTriggerArtistsImport={() => artistImportRef.current?.click()}
        onTriggerAudioImport={() => audioImportRef.current?.click()}
        onTriggerAudioFolderImport={() => audioFolderImportRef.current?.click()}
        onComposeQuickMix={() => {
          const mixTracks = [...allTracks].sort(() => Math.random() - 0.5).slice(0, 10);
          createPlaylist(lang === 'es' ? 'Mix rápido' : 'Quick mix', '', mixTracks);
          if (mixTracks.length) startPlaybackQueue(mixTracks, 0);
        }}
        importLinkError={importLinkError}
        onImportLink={handleImportLink}
        onSelectTimer={(val) => {
          if (val === 'off') {
            setSleepRemaining(0);
            setSleepEndOfTrack(false);
            showToast(lang === 'es' ? 'Temporizador desactivado' : 'Timer off');
          } else if (val === 'end') {
            setSleepRemaining(0);
            setSleepEndOfTrack(true);
            showToast(lang === 'es' ? 'Se detendrá al terminar la pista' : 'Stops at end of track');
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
          showToast(l === 'es' ? 'Idioma: Español' : 'Language: English');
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
          showToast(lang === 'es' ? 'Sesión cerrada' : 'Signed out');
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
          setFullPlayerOpen(false);
          setActiveTab('search');
          setSearchQuery(t.artist || '');
        }}
        onContextTaste={(t) => {
          void startTrackRadio(t);
        }}
        onContextNotInterested={(t) => {
          setHiddenTrackIds((prev) => {
            const next = new Set(prev);
            next.add(t.id);
            localStorage.setItem('melodic_hidden_ids', JSON.stringify([...next]));
            return next;
          });
          showToast(translate(lang, 'notInterested'));
        }}
        onContextShare={(t) => {
          void shareTrackSafely(t);
        }}
        onContextAddToPlaylist={(t) => {
          setPendingTrackForPlaylist(t);
          setActiveSheet('playlistModal');
        }}
        onSaveTrackEdits={(trackId, patch) => {
          patchTrackEverywhere(trackId, patch);
          showToast(lang === 'es' ? 'Pista actualizada' : 'Track updated');
        }}
      />

      {/* Toast Notification */}
      {toastMsg && (
        <div
          role="status"
          className="fixed bottom-28 lg:bottom-24 left-1/2 -translate-x-1/2 z-[70] px-4 py-2.5 rounded-full bg-zinc-900 border border-white/15 text-xs font-semibold text-white shadow-2xl whitespace-nowrap"
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}
