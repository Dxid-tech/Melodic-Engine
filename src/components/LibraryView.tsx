import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Bell,
  BellRing,
  Cast,
  Check,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Disc3,
  Download,
  ExternalLink,
  FileAudio,
  FileText,
  Filter,
  Folder,
  FolderOpen,
  FolderSync,
  HardDrive,
  Heart,
  LayoutGrid,
  Library,
  ListEnd,
  ListMusic,
  ListPlus,
  Martini,
  MoreVertical,
  Music2,
  Play,
  PlayCircle,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Search,
  Shuffle,
  SlidersHorizontal,
  Square,
  Tag,
  Trash2,
  User,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { FolderTree } from './FolderTree';
import type { CollectionDetailTarget } from './CollectionDetailView';
import { PlaylistSongAdderModal } from './PlaylistSongAdderModal';
import { formatTime } from '../lib/importers';
import { isAndroidApkRuntime } from '../lib/androidBridge';
import { createCalmTapHandler } from '../lib/touchGuard';
import { resolveLanguage, translate } from '../i18n';
import type {
  ImportedArtist,
  Language,
  LibrarySubtab,
  Playlist,
  RegisteredFolder,
  RemoteCollection,
  SortMode,
  Track,
} from '../types';

interface LibraryViewProps {
  lang: Language;
  subtab: LibrarySubtab;
  sortMode: SortMode;
  sortAsc: boolean;
  allTracks: Track[];
  likedTrackIds: Set<string>;
  offlineDownloads: Track[];
  playlists: Playlist[];
  importedArtists: ImportedArtist[];
  registeredFolders: RegisteredFolder[];
  brokenLocalCount?: number;
  localTracksCount?: number;
  currentTrackId?: string;
  accentColor: string;
  onSubtabChange: (subtab: LibrarySubtab) => void;
  onCycleSort: () => void;
  onToggleAsc: () => void;
  onGoSearch: () => void;
  onCreatePlaylist: () => void;
  onOpenPlusSheet: () => void;
  onTriggerArtistsImport: () => void;
  onTriggerAudioFolderImport: () => void;
  onTriggerAudioFilesImport?: () => void;
  onRescanLocalFolders?: () => void;
  onRecoverLocalTracks?: () => void;
  onReauthorizeFolder?: (folderId: string) => void;
  onRemoveRegisteredFolder: (folderId: string) => void;
  onRemoveLocalTracks: (tracks: Track[]) => void;
  onShuffleAllArtists: () => void;
  onOpenServices: () => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onOpenCollection: (target: CollectionDetailTarget) => void;
  onRemoveImportedArtist: (artistId: string) => void;
  onOpenContext: (track: Track) => void;
  onToast: (msg: string) => void;
  onAddTracksToQueue?: (tracks: Track[]) => void;
  onAddTrackToPlaylist?: (playlistId: string, track: Track) => void;
  onRemoveTrackFromPlaylist?: (playlistId: string, trackId: string) => void;
  onCreatePlaylistWithReturn?: (name: string) => Playlist | void;
  subscriptions?: RemoteCollection[];
  onOpenSubscription?: (item: RemoteCollection) => void;
  onToggleSubscribe?: (item: RemoteCollection) => void;
  onClearSubscriptions?: () => void;
  onOpenStreaming?: () => void;
  onPlayNextTracks?: (tracks: Track[]) => void;
  onToggleLike?: (track: Track) => void;
}

interface ArtistEntry {
  name: string;
  tracks: Track[];
  imported?: ImportedArtist;
}

function getTrackCodecBadge(track: Track): string {
  if (track.codec) {
    const first = track.codec.split('·')[0].trim().toUpperCase();
    if (first) return first.slice(0, 6);
  }
  const m = String(track.mime || '').toLowerCase();
  const s = String(track.src || '').toLowerCase();
  if (m.includes('flac') || /\.flac(\?|$)/i.test(s)) return 'FLAC';
  if (m.includes('mpeg') || m.includes('mp3') || /\.mp3(\?|$)/i.test(s)) return 'MP3';
  if (m.includes('opus') || /\.opus(\?|$)/i.test(s)) return 'OPUS';
  if (m.includes('aac') || m.includes('mp4') || /\.(m4a|aac)(\?|$)/i.test(s)) return 'AAC';
  if (m.includes('ogg') || /\.ogg(\?|$)/i.test(s)) return 'OGG';
  if (m.includes('wav') || /\.wav(\?|$)/i.test(s)) return 'WAV';
  if (track.youtubeId || track.platform === 'youtube') return 'YT';
  if (track.platform === 'radio') return 'LIVE';
  return String(track.platform || 'LOCAL').toUpperCase().slice(0, 6);
}

export const LibraryView: React.FC<LibraryViewProps> = ({
  lang,
  subtab,
  sortMode,
  sortAsc,
  allTracks,
  likedTrackIds,
  offlineDownloads,
  playlists,
  importedArtists,
  registeredFolders,
  brokenLocalCount = 0,
  localTracksCount = 0,
  currentTrackId,
  accentColor,
  onSubtabChange,
  onCycleSort,
  onToggleAsc,
  onGoSearch,
  onCreatePlaylist,
  onOpenPlusSheet,
  onTriggerArtistsImport,
  onTriggerAudioFolderImport,
  onTriggerAudioFilesImport,
  onRescanLocalFolders,
  onRecoverLocalTracks,
  onReauthorizeFolder,
  onRemoveRegisteredFolder,
  onRemoveLocalTracks,
  onShuffleAllArtists,
  onOpenServices,
  onPlayQueue,
  onOpenCollection,
  onRemoveImportedArtist,
  onOpenContext,
  onToast,
  onAddTracksToQueue,
  onAddTrackToPlaylist,
  onRemoveTrackFromPlaylist,
  onCreatePlaylistWithReturn,
  subscriptions = [],
  onOpenSubscription,
  onToggleSubscribe,
  onClearSubscriptions,
  onOpenStreaming,
  onPlayNextTracks,
  onToggleLike,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [visibleSongsCount, setVisibleSongsCount] = useState(80);
  const [cardFlowMode, setCardFlowMode] = useState<'horizontal' | 'grid'>('grid');
  const [playlistQuery, setPlaylistQuery] = useState('');
  const [adderModalOpen, setAdderModalOpen] = useState(false);
  const [adderPlaylistId, setAdderPlaylistId] = useState<string | null>(null);
  const [songSelectMode, setSongSelectMode] = useState(false);
  const [selectedSongIds, setSelectedSongIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteSongs, setConfirmDeleteSongs] = useState(false);
  const [confirmDeleteFolderId, setConfirmDeleteFolderId] = useState<string | null>(null);
  const [confirmClearSubs, setConfirmClearSubs] = useState(false);
  const [collectionSelectMode, setCollectionSelectMode] = useState(false);
  const [selectedCollectionKeys, setSelectedCollectionKeys] = useState<Set<string>>(() => new Set());
  const [subsHeaderMenuOpen, setSubsHeaderMenuOpen] = useState(false);
  const [subMenu, setSubMenu] = useState<RemoteCollection | null>(null);
  const [collectionMenu, setCollectionMenu] = useState<{
    title: string;
    subtitle?: string;
    tracks: Track[];
    cover?: string;
    target: CollectionDetailTarget;
    importedArtistId?: string;
  } | null>(null);
  const songsLoadSentinelRef = useRef<HTMLDivElement | null>(null);
  const songsSwipeStartRef = useRef<{ x: number; y: number; time: number } | null>(null);

  const handleExportLibraryCollectionTxt = async (title: string, tracks: Track[]) => {
    if (!tracks.length) {
      onToast(es ? 'No hay canciones para exportar' : 'No songs to export');
      return;
    }
    const header = `${title}\n${'='.repeat(Math.min(48, title.length || 12))}`;
    const lines = tracks.map((t, idx) => {
      const dur = t.duration > 0 ? formatTime(t.duration) : 'LIVE';
      const albumPart = t.album ? ` · ${t.album}` : '';
      return `${String(idx + 1).padStart(2, '0')}. ${t.artist || (es ? 'Artista' : 'Artist')} - ${t.title}${albumPart} (${dur})`;
    });
    const text = `${header}\n\n${lines.join('\n')}\n`;
    const safeName =
      (title || 'melodic').replace(/[^\p{L}\p{N}_-]+/gu, '_').replace(/^_+|_+$/g, '') || 'melodic';
    let downloaded = false;
    try {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${safeName}_canciones.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      downloaded = true;
    } catch {
      downloaded = false;
    }
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
    } catch {
      // Ignore clipboard fallback
    }
    onToast(
      downloaded
        ? es
          ? `Exportadas ${tracks.length} canciones (.txt)`
          : `Exported ${tracks.length} songs (.txt)`
        : es
        ? 'Lista copiada al portapapeles'
        : 'Song list copied to clipboard'
    );
  };
  const subtabs: Array<{ id: LibrarySubtab; label: string }> = [
    { id: 'artists', label: translate(lang, 'artists') },
    { id: 'subscriptions', label: es ? 'Suscripciones' : 'Subscriptions' },
    { id: 'songs', label: translate(lang, 'allSongs') },
    { id: 'playlists', label: translate(lang, 'playlists') },
    { id: 'folders', label: translate(lang, 'folders') },
    { id: 'albums', label: translate(lang, 'albums') },
    { id: 'genres', label: translate(lang, 'genres') },
    { id: 'favorites', label: translate(lang, 'favorites') },
    { id: 'explorer', label: translate(lang, 'explorer') },
    { id: 'all', label: translate(lang, 'all') },
  ];

  const sortItems = <T,>(arr: T[], getName: (x: T) => string, getCount: (x: T) => number): T[] => {
    const copy = arr.slice();
    if (sortMode === 'alpha') {
      copy.sort((a, b) => String(getName(a) || '').localeCompare(String(getName(b) || '')));
    } else if (sortMode === 'count') {
      copy.sort((a, b) => getCount(b) - getCount(a));
    }
    if (!sortAsc) copy.reverse();
    return copy;
  };

  const albumsMap = new Map<string, Track[]>();
  allTracks.forEach((t) => {
    const alb = String(t.album || t.platform || 'Singles').trim() || 'Singles';
    if (!albumsMap.has(alb)) albumsMap.set(alb, []);
    albumsMap.get(alb)!.push(t);
  });
  const sortedAlbums = sortItems([...albumsMap.entries()], (x) => x[0], (x) => x[1].length);

  const foldersMap = new Map<string, Track[]>();
  allTracks.forEach((t) => {
    const fld = String(t.folder || (t.platform === 'local' ? t.album || 'Local' : String(t.platform || 'LOCAL').toUpperCase())).trim() || 'Music';
    if (!foldersMap.has(fld)) foldersMap.set(fld, []);
    foldersMap.get(fld)!.push(t);
  });
  const sortedFolders = sortItems([...foldersMap.entries()], (x) => x[0], (x) => x[1].length);

  const genresMap = new Map<string, Track[]>();
  allTracks.forEach((t) => {
    const g = String(t.genre || (t.platform === 'radio' ? 'Radio' : 'Electronic')).trim() || 'Electronic';
    if (!genresMap.has(g)) genresMap.set(g, []);
    genresMap.get(g)!.push(t);
  });
  const sortedGenres = sortItems([...genresMap.entries()], (x) => x[0], (x) => x[1].length);

  const artistsMap = new Map<string, ArtistEntry>();
  importedArtists.forEach((imp) => {
    const key = String(imp.name || '').trim().toLowerCase();
    if (!key) return;
    if (!artistsMap.has(key)) {
      artistsMap.set(key, { name: String(imp.name || '').trim(), tracks: [], imported: imp });
    }
  });
  allTracks.forEach((t) => {
    const rawName = String(t.artist || 'Unknown').trim() || 'Unknown';
    const key = rawName.toLowerCase();
    if (!artistsMap.has(key)) {
      artistsMap.set(key, { name: rawName, tracks: [] });
    }
    artistsMap.get(key)!.tracks.push(t);
  });
  const sortedArtists = sortItems(
    [...artistsMap.values()],
    (x) => x.name,
    (x) => x.tracks.length
  );

  const sortedPlaylists = sortItems(playlists, (p) => String(p.name || ''), (p) => (p.tracks || []).length);
  const visibleLibraryPlaylists = playlistQuery.trim()
    ? sortedPlaylists.filter((p) => {
        const q = playlistQuery.trim().toLowerCase();
        return (
          String(p.name || '').toLowerCase().includes(q) ||
          String(p.desc || '').toLowerCase().includes(q)
        );
      })
    : sortedPlaylists;

  const sortedSongs = sortItems(allTracks, (t) => String(t.title || ''), (t) => t.duration || 0);
  const favoriteTracks = sortedSongs.filter((t) => likedTrackIds.has(t.id));

  const sortLabel =
    sortMode === 'recent'
      ? es
        ? 'Añadido recientemente'
        : 'Recently added'
      : sortMode === 'alpha'
      ? 'A-Z'
      : es
      ? 'Cantidad'
      : 'Count';

  useEffect(() => {
    setVisibleSongsCount(80);
    setSongSelectMode(false);
    setSelectedSongIds(new Set());
    setConfirmDeleteSongs(false);
    setConfirmDeleteFolderId(null);
    setConfirmClearSubs(false);
    setCollectionSelectMode(false);
    setSelectedCollectionKeys(new Set());
  }, [subtab, sortMode, sortAsc]);

  useEffect(() => {
    const el = songsLoadSentinelRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setVisibleSongsCount((c) => c + 80);
        }
      },
      { rootMargin: '220px' }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [subtab]);

  const TrackListRows = ({ tracks }: { tracks: Track[] }) => {
    const visibleTracks = tracks.slice(0, visibleSongsCount);
    const remaining = Math.max(0, tracks.length - visibleSongsCount);
    const localInList = tracks.filter((t) => t.platform === 'local');
    const allMarked = tracks.length > 0 && tracks.every((t) => selectedSongIds.has(t.id));

    return (
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1 pb-1 text-xs text-zinc-400">
          <span className="font-mono-tabular">
            {tracks.length} {translate(lang, 'tracks').toLowerCase()}
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {songSelectMode ? (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDeleteSongs(false);
                    if (allMarked) {
                      setSelectedSongIds(new Set());
                    } else {
                      setSelectedSongIds(new Set(tracks.map((t) => t.id)));
                    }
                  }}
                  className="min-h-[30px] px-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-semibold text-white inline-flex items-center gap-1.5"
                >
                  {allMarked ? <CheckSquare className="w-3.5 h-3.5" /> : <Square className="w-3.5 h-3.5" />}
                  <span>
                    {allMarked
                      ? es
                        ? 'Desmarcar todas'
                        : 'Clear all'
                      : es
                      ? `Marcar todas (${tracks.length})`
                      : `Select all (${tracks.length})`}
                  </span>
                </button>
                {localInList.length > 0 && localInList.length < tracks.length && (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmDeleteSongs(false);
                      setSelectedSongIds(new Set(localInList.map((t) => t.id)));
                    }}
                    className="min-h-[30px] px-2.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-[11px] font-semibold text-zinc-200"
                  >
                    {es ? `Locales (${localInList.length})` : `Local (${localInList.length})`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setSongSelectMode(false);
                    setSelectedSongIds(new Set());
                    setConfirmDeleteSongs(false);
                  }}
                  className="min-w-[30px] min-h-[30px] rounded-full bg-white/5 hover:bg-white/10 text-zinc-300 flex items-center justify-center"
                  aria-label={es ? 'Cancelar selección' : 'Cancel selection'}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </>
            ) : (
              <>
                {tracks.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setSongSelectMode(true);
                      setSelectedSongIds(new Set());
                      setConfirmDeleteSongs(false);
                    }}
                    className="min-h-[30px] px-2.5 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-[11px] font-semibold text-zinc-200 inline-flex items-center gap-1"
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                    <span>{es ? 'Seleccionar' : 'Select'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onCycleSort}
                  className="inline-flex items-center gap-1.5 text-zinc-200 font-medium hover:text-white pl-1"
                >
                  <ArrowUpDown className="w-3.5 h-3.5" />
                  <span>{sortLabel}</span>
                </button>
              </>
            )}
          </div>
        </div>

        {songSelectMode && selectedSongIds.size > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-rose-500/12 border border-rose-500/30 px-3.5 py-2.5">
            <span className="text-xs font-semibold text-rose-200">
              {es
                ? `${selectedSongIds.size} de ${tracks.length} marcadas`
                : `${selectedSongIds.size} of ${tracks.length} selected`}
            </span>
            {confirmDeleteSongs ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    const toRemove = tracks.filter((t) => selectedSongIds.has(t.id));
                    onRemoveLocalTracks(toRemove);
                    setSongSelectMode(false);
                    setSelectedSongIds(new Set());
                    setConfirmDeleteSongs(false);
                  }}
                  className="min-h-[32px] px-3 rounded-full bg-rose-500 hover:bg-rose-400 text-xs font-bold text-white"
                >
                  {es ? 'Sí, eliminar' : 'Yes, delete'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSongs(false)}
                  className="min-h-[32px] px-3 rounded-full bg-white/10 text-xs font-semibold text-zinc-200"
                >
                  {es ? 'Cancelar' : 'Cancel'}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteSongs(true)}
                className="min-h-[32px] px-3 rounded-full bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/40 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{es ? `Eliminar (${selectedSongIds.size})` : `Delete (${selectedSongIds.size})`}</span>
              </button>
            )}
          </div>
        )}

        <div className="divide-y divide-white/[0.04]">
          {visibleTracks.map((track, idx) => {
            const active = track.id === currentTrackId;
            const checked = selectedSongIds.has(track.id);
            const badge = getTrackCodecBadge(track);
            const onRowTap = () => {
              if (songSelectMode) {
                setConfirmDeleteSongs(false);
                setSelectedSongIds((prev) => {
                  const next = new Set(prev);
                  if (next.has(track.id)) next.delete(track.id);
                  else next.add(track.id);
                  return next;
                });
              } else {
                onPlayQueue(tracks, idx);
              }
            };
            return (
              <div
                key={`${track.id}_${idx}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(onRowTap)}
                className={`flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-2xl cursor-pointer transition-colors hover:bg-white/[0.04] select-none touch-pan-y ${
                  songSelectMode && checked ? 'bg-rose-500/10' : active ? 'bg-white/[0.06]' : ''
                }`}
              >
                {songSelectMode && (
                  <span className="shrink-0 text-rose-400">
                    {checked ? (
                      <CheckSquare className="w-5 h-5" />
                    ) : (
                      <Square className="w-5 h-5 text-zinc-500" />
                    )}
                  </span>
                )}

                <CoverArt track={track} alt={track.title} className="w-12 h-12 shrink-0" rounded="rounded-xl" zoom />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 min-w-0">
                    <p
                      className="text-sm font-semibold text-white truncate"
                      style={active && !songSelectMode ? { color: accentColor } : undefined}
                    >
                      {track.title}
                    </p>
                    <span className="px-1.5 py-0.5 rounded bg-sky-500/15 text-sky-400 text-[10px] font-mono-tabular font-bold tracking-wide shrink-0">
                      {badge}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    {track.artist}
                    {track.album ? ` · ${track.album}` : ''}
                  </p>
                </div>

                <span className="text-xs font-mono-tabular text-zinc-400 shrink-0">
                  {track.duration > 0 ? formatTime(track.duration) : 'LIVE'}
                </span>

                {!songSelectMode && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenContext(track);
                    }}
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 shrink-0"
                    aria-label="Track options"
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div
          ref={songsLoadSentinelRef}
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            songsSwipeStartRef.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
              time: Date.now(),
            };
          }}
          onTouchEnd={(e) => {
            const st = songsSwipeStartRef.current;
            songsSwipeStartRef.current = null;
            if (!st || e.changedTouches.length !== 1) return;
            const t = e.changedTouches[0];
            const dy = t.clientY - st.y;
            const dx = t.clientX - st.x;
            if (dy < -36 && Math.abs(dy) > Math.abs(dx) && Date.now() - st.time < 900) {
              setVisibleSongsCount((c) => c + 80);
            }
          }}
          className="touch-pan-y"
        >
          {remaining > 0 && (
            <button
              type="button"
              onClick={() => setVisibleSongsCount((c) => c + 80)}
              className="w-full min-h-[44px] px-4 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2"
            >
              <ArrowUp className="w-3.5 h-3.5" style={{ color: accentColor }} />
              <span>
                {es
                  ? `Desliza arriba con un dedo o pulsa para cargar más (${remaining} restantes)`
                  : `Swipe up with one finger or tap to load more (${remaining} remaining)`}
              </span>
            </button>
          )}
        </div>
      </div>
    );
  };

  if (subtab === 'all') {
    const hubItems: Array<{
      id: string;
      label: string;
      icon: React.ReactNode;
      onClick: () => void;
    }> = [
      {
        id: 'albums',
        label: es ? 'Álbumes' : 'Albums',
        icon: <Disc3 className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('albums'),
      },
      {
        id: 'album_artists',
        label: es ? 'Artistas del álbum' : 'Album artists',
        icon: <Users className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('artists'),
      },
      {
        id: 'genres',
        label: es ? 'Géneros' : 'Genres',
        icon: <Tag className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('genres'),
      },
      {
        id: 'songs',
        label: es ? 'Pistas' : 'Tracks',
        icon: <Music2 className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('songs'),
      },
      {
        id: 'playlists',
        label: es ? 'Listas de reproducción' : 'Playlists',
        icon: <ListMusic className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('playlists'),
      },
      {
        id: 'explorer',
        label: es ? 'Archivos' : 'Files',
        icon: <Folder className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('explorer'),
      },
      {
        id: 'radios',
        label: es ? 'Radios de internet' : 'Internet radio',
        icon: <Radio className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => {
          if (onOpenStreaming) {
            onOpenStreaming();
          } else {
            onSubtabChange('genres');
          }
        },
      },
      {
        id: 'subscriptions',
        label: es ? 'Suscripciones' : 'Subscriptions',
        icon: <Bell className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('subscriptions'),
      },
      {
        id: 'all_artists',
        label: es ? 'Todos los artistas' : 'All artists',
        icon: <Users className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('artists'),
      },
      {
        id: 'favorites',
        label: es ? 'Favoritos' : 'Favorites',
        icon: <Heart className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('favorites'),
      },
      {
        id: 'folders',
        label: es ? 'Carpetas' : 'Folders',
        icon: <FolderOpen className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: () => onSubtabChange('folders'),
      },
      {
        id: 'import',
        label: es ? 'Importar' : 'Import',
        icon: <Plus className="w-6 h-6 shrink-0" style={{ color: accentColor }} strokeWidth={1.9} />,
        onClick: onOpenPlusSheet,
      },
    ];

    return (
      <div className="space-y-4 sm:space-y-5 pb-6 min-w-0 max-w-full overflow-x-clip">
        {/* Hub Header matching reference */}
        <div className="flex items-center justify-between gap-3 min-w-0">
          <div className="flex items-center gap-3 min-w-0">
            <Library className="w-6 h-6 text-zinc-200 shrink-0" strokeWidth={1.9} />
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate">
              {translate(lang, 'library')}
            </h1>
          </div>

          <div className="inline-flex items-center rounded-full bg-zinc-900/90 border border-white/[0.08] p-0.5 shrink-0">
            <button
              type="button"
              onClick={onCycleSort}
              className="min-w-[44px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
              aria-label={sortLabel}
              title={sortLabel}
            >
              <Filter className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                if (onOpenStreaming) {
                  onOpenStreaming();
                } else {
                  onGoSearch();
                }
              }}
              className="min-w-[44px] min-h-[40px] rounded-full flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
              aria-label={es ? 'Radios y streaming' : 'Radio & streaming'}
              title={es ? 'Radios y streaming' : 'Radio & streaming'}
            >
              <Cast className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 2-column dark category grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-3">
          {hubItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="min-h-[64px] px-4 py-3.5 rounded-xl bg-[#0d0e11] hover:bg-[#15171c] border border-white/[0.04] flex items-center gap-3.5 text-left transition-all active:scale-[0.98]"
            >
              {item.icon}
              <span className="text-[14px] font-medium text-white leading-snug line-clamp-2 min-w-0">
                {item.label}
              </span>
            </button>
          ))}
        </div>

        {/* Local Audio Recovery Alert Banner */}
        {brokenLocalCount > 0 && onRecoverLocalTracks && (
          <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4 text-amber-300" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {es
                    ? `${brokenLocalCount} audios locales desconectados`
                    : `${brokenLocalCount} disconnected local tracks`}
                </p>
                <p className="text-xs text-zinc-300 truncate">
                  {es
                    ? 'Re-vincula tus MP3 o carpeta para recuperar la reproducción'
                    : 'Re-link your MP3s or folder to restore playback'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onRecoverLocalTracks}
              className="min-h-[38px] px-4 rounded-full font-semibold text-xs text-zinc-950 inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
              style={{ backgroundColor: accentColor }}
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{es ? 'Recuperar' : 'Recover'}</span>
            </button>
          </div>
        )}

        {/* Android APK Device Music Scan Banner */}
        {isAndroidApkRuntime() && localTracksCount === 0 && (
          <div className="rounded-2xl bg-zinc-900/90 border border-white/10 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                <HardDrive className="w-4 h-4" style={{ color: accentColor }} />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">
                  {es ? 'Cargar canciones del dispositivo' : 'Load songs from device'}
                </p>
                <p className="text-xs text-zinc-400 truncate">
                  {es
                    ? 'Escanea tu música local (MP3, FLAC, M4A, OGG)'
                    : 'Scan local music (MP3, FLAC, M4A, OGG)'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onTriggerAudioFolderImport}
              className="min-h-[38px] px-4 rounded-full font-semibold text-xs text-zinc-950 inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
              style={{ backgroundColor: accentColor }}
            >
              <FolderSync className="w-3.5 h-3.5" />
              <span>{es ? 'Cargar música' : 'Scan audio'}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 pb-6 min-w-0 max-w-full overflow-x-clip">
      {/* Compact Adaptive Header & Controls */}
      <div className="space-y-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={() => onSubtabChange('all')}
              className="min-w-[38px] min-h-[38px] -ml-1.5 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-200 hover:text-white shrink-0 transition-colors"
              aria-label={es ? 'Volver a Biblioteca' : 'Back to Library'}
              title={es ? 'Biblioteca' : 'Library'}
            >
              <ChevronLeft className="w-5 h-5" />
            </button>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate min-w-0">
              {translate(lang, 'library')}
            </h1>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onSubtabChange('subscriptions')}
              className={`relative min-w-[36px] min-h-[36px] px-2.5 rounded-full border text-xs font-semibold inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap ${
                subtab === 'subscriptions'
                  ? 'bg-white text-black border-white'
                  : 'bg-white/10 border-white/10 text-white hover:bg-white/15'
              }`}
              aria-label={es ? 'Suscripciones' : 'Subscriptions'}
              title={es ? 'Suscripciones' : 'Subscriptions'}
            >
              {subscriptions.length > 0 ? (
                <BellRing
                  className="w-3.5 h-3.5 shrink-0"
                  style={subtab === 'subscriptions' ? undefined : { color: accentColor }}
                />
              ) : (
                <Bell className="w-3.5 h-3.5 shrink-0" />
              )}
              {subscriptions.length > 0 && (
                <span className="text-[10px] font-mono-tabular">{subscriptions.length}</span>
              )}
            </button>

            <button
              type="button"
              onClick={onCreatePlaylist}
              className="min-h-[36px] px-3 rounded-full bg-white/10 border border-white/10 text-white font-semibold text-xs inline-flex items-center gap-1 transition-transform active:scale-95 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">{es ? 'Nueva' : 'New'}</span>
              <span className="hidden sm:inline">{translate(lang, 'newPlaylist')}</span>
            </button>

            <button
              type="button"
              onClick={onOpenPlusSheet}
              className="min-h-[36px] px-3 rounded-full bg-white text-black font-semibold text-xs inline-flex items-center gap-1 transition-transform active:scale-95 whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>{translate(lang, 'import')}</span>
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            <button
              type="button"
              onClick={onCycleSort}
              className="min-h-[34px] px-2.5 rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 truncate max-w-[200px]"
            >
              <ArrowUpDown className="w-3.5 h-3.5 shrink-0" />
              <span className="truncate">{sortLabel}</span>
            </button>

            <button
              type="button"
              onClick={onToggleAsc}
              className="min-w-[34px] min-h-[34px] rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-200 shrink-0"
              aria-label="Toggle sort direction"
            >
              {sortAsc ? <ArrowUp className="w-3.5 h-3.5" /> : <ArrowDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() =>
                setCardFlowMode((m) => (m === 'horizontal' ? 'grid' : 'horizontal'))
              }
              className="min-h-[34px] px-2.5 rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap"
              aria-label={es ? 'Cambiar vista de tarjetas' : 'Toggle card layout'}
              title={es ? 'Desplazamiento lateral / Cuadrícula' : 'Horizontal swipe / Grid'}
            >
              {cardFlowMode === 'horizontal' ? (
                <SlidersHorizontal className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
              ) : (
                <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
              )}
              <span className="hidden sm:inline">
                {cardFlowMode === 'horizontal'
                  ? es
                    ? 'Lateral'
                    : 'Swipe'
                  : es
                  ? 'Cuadrícula'
                  : 'Grid'}
              </span>
            </button>

            <button
              type="button"
              onClick={onGoSearch}
              className="min-w-[34px] min-h-[34px] rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-200"
              aria-label={translate(lang, 'search')}
            >
              <Search className="w-3.5 h-3.5" />
            </button>

            {sortedArtists.length > 0 && (
              <button
                type="button"
                onClick={onShuffleAllArtists}
                className="min-w-[34px] min-h-[34px] px-2.5 rounded-xl bg-zinc-900/90 border border-white/10 hover:border-white/20 text-xs font-medium text-zinc-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform active:scale-95"
                aria-label={es ? 'Aleatorio · Todos mis artistas' : 'Shuffle all my artists'}
                title={es ? 'Aleatorio · Todos mis artistas' : 'Shuffle all my artists'}
              >
                <Shuffle className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                <span className="hidden sm:inline">{es ? 'Aleatorio' : 'Shuffle'}</span>
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Unified action bar for Albums, Artists & Playlists matching reference */}
      {(subtab === 'albums' || subtab === 'artists' || subtab === 'playlists') && (() => {
        const currentCollections: Array<{ key: string; label: string; tracks: Track[] }> =
          subtab === 'albums'
            ? sortedAlbums.map(([name, list]) => ({ key: `alb_${name}`, label: name, tracks: list }))
            : subtab === 'artists'
            ? sortedArtists.map((e) => ({ key: `art_${e.name.toLowerCase()}`, label: e.name, tracks: e.tracks }))
            : [
                {
                  key: 'pl_favorites',
                  label: translate(lang, 'favorites'),
                  tracks: allTracks.filter((t) => likedTrackIds.has(t.id)),
                },
                {
                  key: 'pl_downloads',
                  label: translate(lang, 'downloads'),
                  tracks: offlineDownloads,
                },
                ...visibleLibraryPlaylists.map((pl) => ({
                  key: `pl_${pl.id}`,
                  label: pl.name,
                  tracks: pl.tracks,
                })),
              ];
        const allFlatTracks = currentCollections.flatMap((c) => c.tracks);
        const headerTitle =
          subtab === 'albums'
            ? sortMode === 'recent'
              ? es
                ? 'Álbumes añadidos recientemente'
                : 'Recently added albums'
              : translate(lang, 'albums')
            : subtab === 'artists'
            ? es
              ? 'Artistas aleatorios'
              : 'Random artists'
            : translate(lang, 'playlists');
        const HeaderIcon = subtab === 'albums' ? Disc3 : subtab === 'artists' ? User : ListMusic;

        return (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2.5 min-w-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <HeaderIcon className="w-6 h-6 text-zinc-200 shrink-0" strokeWidth={1.9} />
                <h2 className="font-display text-xl sm:text-2xl font-semibold text-white truncate">
                  {headerTitle}
                </h2>
              </div>
              <div className="inline-flex items-center rounded-full bg-zinc-900/90 border border-white/[0.08] p-0.5 shrink-0">
                <button
                  type="button"
                  onClick={onCycleSort}
                  className="min-w-[40px] min-h-[36px] rounded-full flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
                  aria-label={sortLabel}
                >
                  <Filter className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => (onOpenStreaming ? onOpenStreaming() : onGoSearch())}
                  className="min-w-[40px] min-h-[36px] rounded-full flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
                  aria-label={es ? 'Radios y streaming' : 'Radio & streaming'}
                >
                  <Cast className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* 5-icon evenly spaced toolbar */}
            <div className="grid grid-cols-5 items-center justify-items-center py-1">
              <button
                type="button"
                onClick={() => {
                  if (allFlatTracks.length) onPlayQueue(allFlatTracks, 0);
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={translate(lang, 'playAll')}
                title={translate(lang, 'playAll')}
              >
                <PlayCircle className="w-5 h-5" style={{ color: accentColor }} />
              </button>
              <button
                type="button"
                onClick={() => {
                  const flat = allFlatTracks.slice();
                  for (let i = flat.length - 1; i > 0; i--) {
                    const j = Math.floor(Math.random() * (i + 1));
                    [flat[i], flat[j]] = [flat[j], flat[i]];
                  }
                  if (flat.length) onPlayQueue(flat, 0);
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={es ? 'Aleatorio' : 'Shuffle'}
                title={es ? 'Aleatorio' : 'Shuffle'}
              >
                <Shuffle className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (allFlatTracks.length) onPlayQueue(allFlatTracks, 0);
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={es ? 'Reproducir todo' : 'Replay all'}
                title={es ? 'Reproducir todo' : 'Replay all'}
              >
                <Repeat className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!allFlatTracks.length) return;
                  if (onPlayNextTracks) {
                    onPlayNextTracks(allFlatTracks);
                  } else {
                    onAddTracksToQueue?.(allFlatTracks);
                  }
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={es ? 'Reproducir siguiente' : 'Play next'}
                title={es ? 'Reproducir siguiente' : 'Play next'}
              >
                <ListEnd className="w-5 h-5" />
              </button>
              <button
                type="button"
                onClick={() => {
                  const nonEmpty = currentCollections.filter((c) => c.tracks.length > 0);
                  if (!nonEmpty.length) return;
                  const picked = nonEmpty[Math.floor(Math.random() * nonEmpty.length)];
                  onPlayQueue(picked.tracks, 0);
                  onToast(es ? `Mix: ${picked.label}` : `Mix: ${picked.label}`);
                }}
                className="min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-zinc-200 hover:text-white hover:bg-white/[0.06] active:scale-95 transition-all"
                aria-label={es ? 'Mix aleatorio' : 'Random mix'}
                title={es ? 'Mix aleatorio' : 'Random mix'}
              >
                <Martini className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center justify-end gap-1">
              <button
                type="button"
                onClick={() => {
                  setCollectionSelectMode((prev) => {
                    if (prev) setSelectedCollectionKeys(new Set());
                    return !prev;
                  });
                }}
                className={`min-w-[38px] min-h-[38px] rounded-xl flex items-center justify-center transition-colors ${
                  collectionSelectMode
                    ? 'bg-white/15 text-white'
                    : 'text-zinc-300 hover:text-white hover:bg-white/10'
                }`}
                aria-label={es ? 'Selección múltiple' : 'Multi-select'}
                title={es ? 'Seleccionar varios' : 'Select multiple'}
              >
                <CheckSquare className="w-4.5 h-4.5" style={collectionSelectMode ? { color: accentColor } : undefined} />
              </button>
              <button
                type="button"
                onClick={() => setCardFlowMode((m) => (m === 'grid' ? 'horizontal' : 'grid'))}
                className="min-w-[38px] min-h-[38px] rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                aria-label={es ? 'Cambiar vista' : 'Toggle layout'}
              >
                <LayoutGrid className="w-4.5 h-4.5" />
              </button>
              <button
                type="button"
                onClick={onCycleSort}
                className="min-w-[38px] min-h-[38px] rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                aria-label={sortLabel}
              >
                <SlidersHorizontal className="w-4.5 h-4.5" />
              </button>
              <button
                type="button"
                onClick={onGoSearch}
                className="min-w-[38px] min-h-[38px] rounded-xl text-zinc-300 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors"
                aria-label={translate(lang, 'search')}
              >
                <Search className="w-4.5 h-4.5" />
              </button>
            </div>
          </div>
        );
      })()}

      {/* Segmented Subtabs (edge-to-edge swipeable without scrollbar) */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-4 px-4 sm:mx-0 sm:px-0"
        style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
      >
        {subtabs.map((st) => {
          const active = subtab === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => onSubtabChange(st.id)}
              className={`min-h-[34px] px-3.5 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active ? 'bg-white text-black' : 'bg-[#121215] text-zinc-300 hover:text-white border border-white/[0.06]'
              }`}
            >
              {st.label}
            </button>
          );
        })}
      </div>

      {/* Local Audio Recovery Alert Banner */}
      {brokenLocalCount > 0 && onRecoverLocalTracks && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/25 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-amber-500/20 flex items-center justify-center shrink-0">
              <AlertTriangle className="w-4 h-4 text-amber-300" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es
                  ? `${brokenLocalCount} audios locales desconectados`
                  : `${brokenLocalCount} disconnected local tracks`}
              </p>
              <p className="text-xs text-zinc-300 truncate">
                {es
                  ? 'Re-vincula tus MP3 o carpeta para recuperar la reproducción sin perder playlists'
                  : 'Re-link your MP3s or folder to restore playback without losing playlists'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRecoverLocalTracks}
            className="min-h-[38px] px-4 rounded-full font-semibold text-xs text-zinc-950 inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
            style={{ backgroundColor: accentColor }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{es ? 'Recuperar reproducción' : 'Recover playback'}</span>
          </button>
        </div>
      )}

      {/* Android APK Device Music Scan Banner */}
      {isAndroidApkRuntime() && localTracksCount === 0 && (
        <div className="rounded-2xl bg-zinc-900/90 border border-white/10 px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <HardDrive className="w-4 h-4" style={{ color: accentColor }} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es ? 'Cargar canciones del dispositivo' : 'Load songs from device'}
              </p>
              <p className="text-xs text-zinc-400 truncate">
                {es
                  ? 'Escanea tu música local (MP3, FLAC, M4A, OGG) con permiso de audio'
                  : 'Scan local music (MP3, FLAC, M4A, OGG) with audio permission'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onTriggerAudioFolderImport}
            className="min-h-[38px] px-4 rounded-full font-semibold text-xs text-zinc-950 inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
            style={{ backgroundColor: accentColor }}
          >
            <FolderSync className="w-3.5 h-3.5" />
            <span>{es ? 'Cargar música' : 'Scan audio'}</span>
          </button>
        </div>
      )}

      {/* Connect Services Banner */}
      {subtab !== 'explorer' && subtab !== 'folders' && (
        <button
          type="button"
          onClick={onOpenServices}
          className="w-full text-left px-3.5 py-3 rounded-2xl bg-[#121215] hover:bg-[#18181c] border border-white/[0.08] flex items-center justify-between gap-3 transition-colors min-w-0"
        >
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Plus className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white truncate">{translate(lang, 'signInHint')}</p>
              <p className="text-xs text-zinc-400 truncate">{translate(lang, 'signInServices')}</p>
            </div>
          </div>
          <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
        </button>
      )}

      {/* Poweramp-style Local Storage Bar on Folders Tab */}
      {subtab === 'folders' && (
        <div className="rounded-2xl bg-[#121215] border border-white/[0.08] p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5" style={{ color: accentColor }} />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es ? 'Almacenamiento interno y carpetas' : 'Internal storage & folders'}
              </p>
              <p className="text-xs text-zinc-400 truncate">
                {es
                  ? `${localTracksCount} pistas locales · MP3, FLAC, M4A, AAC, OGG, WAV`
                  : `${localTracksCount} local tracks · MP3, FLAC, M4A, AAC, OGG, WAV`}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onTriggerAudioFolderImport}
              className="min-h-[38px] px-3.5 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5 transition-transform active:scale-95"
              style={{ backgroundColor: accentColor }}
            >
              <Folder className="w-3.5 h-3.5" />
              <span>{es ? 'Añadir carpeta' : 'Add folder'}</span>
            </button>
            {onTriggerAudioFilesImport && (
              <button
                type="button"
                onClick={onTriggerAudioFilesImport}
                className="min-h-[38px] px-3.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5"
              >
                <FileAudio className="w-3.5 h-3.5" />
                <span>{es ? 'Elegir MP3s' : 'Pick MP3s'}</span>
              </button>
            )}
            {onRescanLocalFolders && (
              <button
                type="button"
                onClick={onRescanLocalFolders}
                className="min-h-[38px] px-3.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5"
              >
                <FolderSync className="w-3.5 h-3.5" />
                <span>{es ? 'Re-escanear' : 'Rescan'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* All Songs List View (Screenshot 9) */}
      {subtab === 'songs' && <TrackListRows tracks={sortedSongs} />}

      {/* Favorites List View */}
      {subtab === 'favorites' &&
        (favoriteTracks.length ? (
          <TrackListRows tracks={favoriteTracks} />
        ) : (
          <div className="rounded-2xl bg-zinc-900/60 border border-white/5 py-12 text-center">
            <Heart className="w-9 h-9 text-zinc-600 mx-auto mb-2" />
            <p className="text-sm text-zinc-400">{translate(lang, 'noFavorites')}</p>
          </div>
        ))}

      {/* Explorer View: Poweramp-style Registered Folders (Screenshot 10) */}
      {subtab === 'explorer' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg font-bold text-white">
              {es ? 'Carpetas de música' : 'Music Folders'}
            </h2>
            <div className="flex flex-wrap items-center gap-2">
              {onRescanLocalFolders && (
                <button
                  type="button"
                  onClick={onRescanLocalFolders}
                  className="min-h-[38px] px-3.5 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5"
                >
                  <FolderSync className="w-3.5 h-3.5" />
                  <span>{es ? 'Re-escanear' : 'Rescan'}</span>
                </button>
              )}
              {onTriggerAudioFilesImport && (
                <button
                  type="button"
                  onClick={onTriggerAudioFilesImport}
                  className="min-h-[38px] px-3.5 rounded-full bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                >
                  <FileAudio className="w-3.5 h-3.5" />
                  <span>{es ? 'Elegir MP3s' : 'Pick Audio'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onTriggerAudioFolderImport}
                className="min-h-[38px] px-4 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
                style={{ backgroundColor: accentColor }}
              >
                <Plus className="w-4 h-4" />
                <span>{es ? 'Añadir carpeta' : 'Add Folder'}</span>
              </button>
            </div>
          </div>

          {registeredFolders.length === 0 && sortedFolders.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/60 border border-white/10 py-10 px-4 flex flex-col items-center justify-center gap-3 text-center">
              <Folder className="w-9 h-9 text-zinc-500" />
              <div>
                <p className="text-sm font-semibold text-white">
                  {es ? 'Sin carpetas registradas' : 'No folders registered'}
                </p>
                <p className="text-xs text-zinc-400 mt-1">
                  {es
                    ? 'Selecciona una carpeta de tu dispositivo o elige tus archivos MP3 directamente'
                    : 'Select a music folder or pick your local MP3 files directly'}
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={onTriggerAudioFolderImport}
                  className="min-h-[40px] px-4 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
                  style={{ backgroundColor: accentColor }}
                >
                  <Folder className="w-4 h-4" />
                  <span>{es ? 'Escanear carpeta' : 'Scan Folder'}</span>
                </button>
                {onTriggerAudioFilesImport && (
                  <button
                    type="button"
                    onClick={onTriggerAudioFilesImport}
                    className="min-h-[40px] px-4 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5"
                  >
                    <FileAudio className="w-4 h-4" />
                    <span>{es ? 'Seleccionar MP3s' : 'Pick MP3 Files'}</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              {registeredFolders.map((rf) => {
                const matchedTracks = allTracks.filter((t) =>
                  rf.id === 'msfld_all'
                    ? String(t.storageUri || '').startsWith('mediastore://')
                    :
                    (t.folder || t.album || '').toLowerCase() === rf.name.toLowerCase() ||
                    (t.relativePath || '').toLowerCase().startsWith(`${rf.name.toLowerCase()}/`)
                );
                const countDisplay = matchedTracks.length || rf.trackCount || 0;
                return (
                  <div
                    key={rf.id}
                    role="button"
                    tabIndex={0}
                    {...createCalmTapHandler(() => {
                      if (rf.needsPermission && onReauthorizeFolder) {
                        onReauthorizeFolder(rf.id);
                      } else if (matchedTracks.length) {
                        onOpenCollection({
                          kind: 'folder',
                          title: rf.name,
                          subtitle: rf.source,
                          tracks: matchedTracks,
                        });
                      } else if (onRecoverLocalTracks) {
                        onRecoverLocalTracks();
                      } else {
                        onToast(es ? 'Carpeta sin pistas cargadas en esta sesión' : 'No loaded tracks in this folder');
                      }
                    })}
                    className="rounded-2xl bg-zinc-900/75 hover:bg-zinc-900 border border-white/10 px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors select-none touch-pan-y"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                        <Folder className="w-5 h-5 text-white fill-white/80" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{rf.name}</p>
                          <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-medium text-zinc-300 shrink-0">
                            {rf.mode === 'handle'
                              ? es
                                ? 'Carpeta'
                                : 'Folder'
                              : es
                              ? 'Local'
                              : 'Local'}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 truncate">
                          {rf.source} · {countDisplay} {translate(lang, 'tracks')}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {rf.needsPermission && onReauthorizeFolder && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onReauthorizeFolder(rf.id);
                          }}
                          className="min-h-[32px] px-3 rounded-full bg-amber-500/20 border border-amber-400/30 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/30"
                        >
                          {es ? 'Re-autorizar' : 'Re-grant'}
                        </button>
                      )}
                      {confirmDeleteFolderId === rf.id ? (
                        <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => {
                              if (matchedTracks.length) onRemoveLocalTracks(matchedTracks);
                              onRemoveRegisteredFolder(rf.id);
                              setConfirmDeleteFolderId(null);
                            }}
                            className="min-h-[30px] px-2.5 rounded-full bg-rose-500 text-[11px] font-bold text-white"
                          >
                            {es ? `Eliminar (${matchedTracks.length})` : `Delete (${matchedTracks.length})`}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFolderId(null)}
                            className="min-w-[30px] min-h-[30px] rounded-full bg-white/10 text-zinc-300 flex items-center justify-center"
                            aria-label="Cancel"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmDeleteFolderId(rf.id);
                          }}
                          className="w-9 h-9 rounded-full bg-rose-500/15 hover:bg-rose-500/25 flex items-center justify-center text-rose-400"
                          aria-label={es ? `Eliminar carpeta ${rf.name}` : `Delete folder ${rf.name}`}
                          title={es ? 'Eliminar carpeta y sus canciones' : 'Delete folder and its songs'}
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                      <ChevronRight className="w-4 h-4 text-zinc-500" />
                    </div>
                  </div>
                );
              })}

              {registeredFolders.length === 0 &&
                sortedFolders.map(([folderName, list]) => {
                  const key = `exp_${folderName}`;
                  return (
                    <div
                      key={key}
                      role="button"
                      tabIndex={0}
                      {...createCalmTapHandler(() =>
                        onOpenCollection({ kind: 'folder', title: folderName, tracks: list })
                      )}
                      className="rounded-2xl bg-zinc-900/75 hover:bg-zinc-900 border border-white/10 px-4 py-3.5 flex items-center justify-between gap-3 cursor-pointer transition-colors select-none touch-pan-y"
                    >
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                          <Folder className="w-5 h-5 text-white fill-white/80" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-white truncate">{folderName}</p>
                          <p className="text-xs text-zinc-400 truncate">
                            {list.length} {translate(lang, 'tracks')}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {confirmDeleteFolderId === key ? (
                          <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                            <button
                              type="button"
                              onClick={() => {
                                onRemoveLocalTracks(list);
                                setConfirmDeleteFolderId(null);
                              }}
                              className="min-h-[30px] px-2.5 rounded-full bg-rose-500 text-[11px] font-bold text-white"
                            >
                              {es ? `Eliminar (${list.length})` : `Delete (${list.length})`}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteFolderId(null)}
                              className="min-w-[30px] min-h-[30px] rounded-full bg-white/10 text-zinc-300 flex items-center justify-center"
                              aria-label="Cancel"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setConfirmDeleteFolderId(key);
                            }}
                            className="w-9 h-9 rounded-full bg-rose-500/15 hover:bg-rose-500/25 flex items-center justify-center text-rose-400"
                            aria-label={es ? `Eliminar carpeta ${folderName}` : `Delete folder ${folderName}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                        <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
          <FolderTree tracks={allTracks} es={es} accentColor={accentColor} onOpenCollection={onOpenCollection} onRemoveTracks={onRemoveLocalTracks} />
        </div>
      )}

      {/* Artist import & shuffle actions (visible in Artists tab) */}
      {subtab === 'artists' && (
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-[#121215] border border-white/[0.08]">
          <div className="min-w-0 flex items-center gap-3">
            <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center shrink-0">
              <Users className="w-4 h-4 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es ? 'Todos mis artistas' : 'All my artists'}{' '}
                <span className="text-zinc-400 font-normal font-mono-tabular">· {sortedArtists.length}</span>
              </p>
              <p className="text-xs text-zinc-400 truncate">
                {es
                  ? 'Importa artistas desde CSV, JSON o M3U/M3U8'
                  : 'Import artists from CSV, JSON, or M3U/M3U8'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {sortedArtists.length > 0 && (
              <button
                type="button"
                onClick={onShuffleAllArtists}
                className="min-h-[40px] px-4 rounded-full text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5 transition-transform active:scale-95 shrink-0"
                style={{ backgroundColor: accentColor }}
              >
                <Shuffle className="w-3.5 h-3.5" />
                <span>{es ? 'Aleatorio todos' : 'Shuffle all'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={onTriggerArtistsImport}
              className="min-h-[40px] px-4 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-transform active:scale-95 shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>{es ? 'Importar artistas' : 'Import artists'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Playlist Search & Quick Song Adder (visible in Playlists tab) */}
      {subtab === 'playlists' && (
        <div className="flex flex-wrap items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-[#121215] border border-white/[0.08]">
          <div className="relative flex-1 min-w-[180px]">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              value={playlistQuery}
              onChange={(e) => setPlaylistQuery(e.target.value)}
              placeholder={es ? 'Buscar playlist…' : 'Search playlist…'}
              className="w-full h-10 pl-9 pr-8 rounded-xl bg-zinc-900 border border-white/10 focus:border-white/30 focus:outline-none text-xs sm:text-sm text-white placeholder:text-zinc-500"
            />
            {playlistQuery && (
              <button
                type="button"
                onClick={() => setPlaylistQuery('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-zinc-400 hover:text-white flex items-center justify-center"
                aria-label="Clear playlist search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {onAddTrackToPlaylist && (
            <button
              type="button"
              onClick={() => {
                setAdderPlaylistId(null);
                setAdderModalOpen(true);
              }}
              className="min-h-[40px] px-3.5 rounded-full text-xs font-semibold text-black inline-flex items-center gap-1.5 shrink-0 transition-transform active:scale-95"
              style={{ backgroundColor: accentColor }}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{es ? 'Añadir a playlist' : 'Add to playlist'}</span>
            </button>
          )}
        </div>
      )}

      {/* Subscriptions View */}
      {subtab === 'subscriptions' && (
        <div className="space-y-3">
          {subscriptions.length === 0 ? (
            <div className="rounded-2xl bg-zinc-900/60 border border-white/10 py-14 px-4 flex flex-col items-center justify-center gap-2.5 text-center">
              <Bell className="w-9 h-9 text-zinc-500" />
              <p className="text-sm font-semibold text-white">
                {es ? 'Sin suscripciones todavía' : 'No subscriptions yet'}
              </p>
              <p className="text-xs text-zinc-400 max-w-xs">
                {es
                  ? 'Entra en cualquier artista o cuenta y pulsa Suscribirse para tener acceso rápido aquí y en Inicio.'
                  : 'Open any artist or account and tap Subscribe for quick access here and on Home.'}
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <span className="text-xs font-mono-tabular text-zinc-400">
                  {subscriptions.length} {es ? 'suscripciones' : 'subscriptions'}
                </span>
                {(onClearSubscriptions || onToggleSubscribe) && (
                  confirmClearSubs ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (onClearSubscriptions) {
                            onClearSubscriptions();
                          } else if (onToggleSubscribe) {
                            subscriptions.forEach((s) => onToggleSubscribe(s));
                          }
                          setConfirmClearSubs(false);
                          setSubsHeaderMenuOpen(false);
                        }}
                        className="min-h-[30px] px-3 rounded-full bg-rose-500 hover:bg-rose-400 text-[11px] font-bold text-white"
                      >
                        {es ? 'Sí, eliminar todas' : 'Yes, delete all'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmClearSubs(false);
                          setSubsHeaderMenuOpen(false);
                        }}
                        className="min-h-[30px] px-3 rounded-full bg-white/10 text-[11px] font-semibold text-zinc-200"
                      >
                        {es ? 'Cancelar' : 'Cancel'}
                      </button>
                    </div>
                  ) : (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setSubsHeaderMenuOpen((v) => !v)}
                        className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/[0.12] border border-white/10 text-zinc-200 hover:text-white flex items-center justify-center transition-colors"
                        aria-label={es ? 'Opciones de suscripciones' : 'Subscription options'}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                      {subsHeaderMenuOpen && (
                        <div className="absolute right-0 mt-1.5 w-48 rounded-2xl bg-[#141715]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-1.5 z-30">
                          <button
                            type="button"
                            onClick={() => {
                              setSubsHeaderMenuOpen(false);
                              setConfirmClearSubs(true);
                            }}
                            className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2.5 text-left transition-colors"
                          >
                            <Bell className="w-4 h-4 shrink-0" />
                            <span>{es ? 'Eliminar todas' : 'Delete all'}</span>
                          </button>
                        </div>
                      )}
                    </div>
                  )
                )}
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 min-w-0">
                {subscriptions.map((sub) => (
                  <div
                    key={`${sub.kind}_${sub.id}`}
                    role="button"
                    tabIndex={0}
                    {...createCalmTapHandler(() => onOpenSubscription?.(sub))}
                    className="group relative aspect-square rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer select-none shadow-lg touch-pan-y"
                  >
                    <CoverArt
                      src={sub.cover}
                      alt={sub.title}
                      className="w-full h-full"
                      rounded="rounded-none"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSubMenu(sub);
                      }}
                      className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/15 text-white hover:bg-black/90 flex items-center justify-center z-10 transition-colors"
                      aria-label={es ? `Opciones de ${sub.title}` : `Options for ${sub.title}`}
                      title={es ? 'Opciones' : 'Options'}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>
                    <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
                      <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                        {sub.title}
                      </p>
                      <p className="text-[11px] text-zinc-300 truncate mt-0.5">
                        {sub.kind === 'artist' ? (es ? 'Artista' : 'Artist') : 'Playlist'}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* Acceso rápido Cards for Playlists / Folders / Albums / Genres / Artists / All */}
      {subtab !== 'songs' && subtab !== 'favorites' && subtab !== 'explorer' && subtab !== 'subscriptions' && (
        <div
          className={
            cardFlowMode === 'horizontal'
              ? 'grid grid-flow-col grid-rows-2 auto-cols-[9.5rem] sm:auto-cols-[11rem] gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0'
              : subtab === 'albums' || subtab === 'artists' || subtab === 'playlists'
              ? 'grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3 min-w-0'
              : 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 min-w-0'
          }
          style={
            cardFlowMode === 'horizontal'
              ? { touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }
              : undefined
          }
        >
          {subtab === 'playlists' && (
            <>
              {/* Favorites Card */}
              {(() => {
                const key = 'pl_favorites';
                const selected = selectedCollectionKeys.has(key);
                const toggleSelect = () => {
                  setSelectedCollectionKeys((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                };
                return (
                  <div
                    role="button"
                    tabIndex={0}
                    {...createCalmTapHandler(() =>
                      collectionSelectMode ? toggleSelect() : onOpenCollection({ kind: 'favorites' })
                    )}
                    className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                      selected
                        ? 'border-white/20'
                        : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                    }`}
                    style={{
                      ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                      ...(selected ? { backgroundColor: `${accentColor}30` } : undefined),
                    }}
                  >
                    <div className="w-full aspect-square rounded-full overflow-hidden bg-gradient-to-br from-rose-950/85 via-zinc-900 to-zinc-950 flex items-center justify-center shadow-md ring-1 ring-white/[0.06]">
                      <Heart className="w-10 h-10 text-rose-400" />
                    </div>
                    {collectionSelectMode ? (
                      <span
                        className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                        style={
                          selected
                            ? { backgroundColor: accentColor, borderColor: accentColor }
                            : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                        }
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCollectionMenu({
                            title: translate(lang, 'favorites'),
                            subtitle: `${likedTrackIds.size} ${translate(lang, 'tracks')}`,
                            tracks: allTracks.filter((t) => likedTrackIds.has(t.id)),
                            target: { kind: 'favorites' },
                          });
                        }}
                        className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                        aria-label={es ? 'Opciones de favoritos' : 'Favorites options'}
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                      {translate(lang, 'favorites')}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate max-w-full mt-0.5 text-center leading-tight font-mono-tabular">
                      {likedTrackIds.size} {translate(lang, 'tracks')}
                    </p>
                  </div>
                );
              })()}

              {/* Downloads Card */}
              {(() => {
                const key = 'pl_downloads';
                const selected = selectedCollectionKeys.has(key);
                const toggleSelect = () => {
                  setSelectedCollectionKeys((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                };
                return (
                  <div
                    role="button"
                    tabIndex={0}
                    {...createCalmTapHandler(() =>
                      collectionSelectMode ? toggleSelect() : onOpenCollection({ kind: 'downloads' })
                    )}
                    className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                      selected
                        ? 'border-white/20'
                        : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                    }`}
                    style={{
                      ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                      ...(selected ? { backgroundColor: `${accentColor}30` } : undefined),
                    }}
                  >
                    <div className="w-full aspect-square rounded-full overflow-hidden bg-gradient-to-br from-amber-950/70 via-zinc-900 to-zinc-950 flex items-center justify-center shadow-md ring-1 ring-white/[0.06]">
                      <Download className="w-10 h-10 text-amber-400" />
                    </div>
                    {collectionSelectMode ? (
                      <span
                        className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                        style={
                          selected
                            ? { backgroundColor: accentColor, borderColor: accentColor }
                            : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                        }
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCollectionMenu({
                            title: translate(lang, 'downloads'),
                            subtitle: `${offlineDownloads.length} ${translate(lang, 'tracks')}`,
                            tracks: offlineDownloads,
                            target: { kind: 'downloads' },
                          });
                        }}
                        className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                        aria-label={es ? 'Opciones de descargas' : 'Downloads options'}
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                      {translate(lang, 'downloads')}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate max-w-full mt-0.5 text-center leading-tight font-mono-tabular">
                      {offlineDownloads.length} {translate(lang, 'tracks')}
                    </p>
                  </div>
                );
              })()}

              {/* User Playlists */}
              {visibleLibraryPlaylists.map((pl) => {
                const key = `pl_${pl.id}`;
                const selected = selectedCollectionKeys.has(key);
                const toggleSelect = () => {
                  setSelectedCollectionKeys((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  });
                };
                return (
                  <div
                    key={pl.id}
                    role="button"
                    tabIndex={0}
                    {...createCalmTapHandler(() =>
                      collectionSelectMode
                        ? toggleSelect()
                        : onOpenCollection({ kind: 'playlist', playlistId: pl.id })
                    )}
                    className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                      selected
                        ? 'border-white/20'
                        : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                    }`}
                    style={{
                      ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                      ...(selected ? { backgroundColor: `${accentColor}30` } : undefined),
                    }}
                  >
                    <div className="w-full aspect-square rounded-full overflow-hidden bg-zinc-900 shadow-md ring-1 ring-white/[0.06] flex items-center justify-center">
                      {pl.tracks[0] ? (
                        <CoverArt
                          track={pl.tracks[0]}
                          alt={pl.name}
                          className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                          rounded="rounded-full"
                        />
                      ) : (
                        <Music2 className="w-10 h-10 text-zinc-500" />
                      )}
                    </div>
                    {collectionSelectMode ? (
                      <span
                        className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                        style={
                          selected
                            ? { backgroundColor: accentColor, borderColor: accentColor }
                            : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                        }
                      >
                        {selected && <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />}
                      </span>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setCollectionMenu({
                            title: pl.name,
                            subtitle: `${pl.tracks.length} ${translate(lang, 'tracks')}`,
                            tracks: pl.tracks,
                            cover: pl.tracks[0]?.cover,
                            target: { kind: 'playlist', playlistId: pl.id },
                          });
                        }}
                        className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                        aria-label={es ? `Opciones de ${pl.name}` : `Options for ${pl.name}`}
                      >
                        <MoreVertical className="w-3.5 h-3.5" />
                      </button>
                    )}
                    <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                      {pl.name}
                    </p>
                    <p className="text-[11px] text-zinc-400 truncate max-w-full mt-0.5 text-center leading-tight font-mono-tabular">
                      {pl.tracks.length} {translate(lang, 'tracks')}
                    </p>
                  </div>
                );
              })}
            </>
          )}

          {subtab === 'folders' &&
            sortedFolders.map(([name, list]) => (
              <div
                key={`fld_${name}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() =>
                  onOpenCollection({ kind: 'folder', title: name, tracks: list })
                )}
                className="group relative aspect-square snap-start rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer select-none shadow-lg touch-pan-y"
                style={cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined}
              >
                <CoverArt track={list[0]} alt={name} className="w-full h-full" rounded="rounded-none" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-[10px] font-semibold text-zinc-200 pointer-events-none">
                  <Folder className="w-3 h-3 inline mr-1" />
                  {list.length}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCollectionMenu({
                      title: name,
                      subtitle: `${list.length} ${translate(lang, 'tracks')}`,
                      tracks: list,
                      cover: list[0]?.cover,
                      target: { kind: 'folder', title: name, tracks: list },
                    });
                  }}
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                  aria-label={es ? `Opciones de ${name}` : `Options for ${name}`}
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
                <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
                  <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                    {name}
                  </p>
                  <p className="text-[11px] text-zinc-300 mt-0.5 font-mono-tabular truncate">
                    {list.length} {translate(lang, 'tracks')}
                  </p>
                </div>
              </div>
            ))}

          {subtab === 'genres' &&
            sortedGenres.map(([name, list]) => (
              <div
                key={`gen_${name}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() =>
                  onOpenCollection({ kind: 'genre', title: name, tracks: list })
                )}
                className="group relative aspect-square snap-start rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer select-none shadow-lg touch-pan-y"
                style={cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined}
              >
                <CoverArt track={list[0]} alt={name} className="w-full h-full" rounded="rounded-none" />
                <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setCollectionMenu({
                      title: name,
                      subtitle: `${list.length} ${translate(lang, 'tracks')}`,
                      tracks: list,
                      cover: list[0]?.cover,
                      target: { kind: 'genre', title: name, tracks: list },
                    });
                  }}
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                  aria-label={es ? `Opciones de ${name}` : `Options for ${name}`}
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
                <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
                  <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                    {name}
                  </p>
                  <p className="text-[11px] text-zinc-300 mt-0.5 font-mono-tabular truncate">
                    {list.length} {translate(lang, 'tracks')}
                  </p>
                </div>
              </div>
            ))}

          {subtab === 'albums' &&
            sortedAlbums.map(([name, list]) => {
              const target: CollectionDetailTarget = {
                kind: 'album',
                title: name,
                artist: list[0]?.artist,
                cover: list[0]?.cover,
                year: list[0]?.year,
                genre: list[0]?.genre,
                tracks: list,
              };
              return (
                <div
                  key={`alb_${name}`}
                  role="button"
                  tabIndex={0}
                  {...createCalmTapHandler(() => {
                    if (collectionSelectMode) {
                      setSelectedCollectionKeys((prev) => {
                        const next = new Set(prev);
                        const k = `alb_${name}`;
                        if (next.has(k)) next.delete(k);
                        else next.add(k);
                        return next;
                      });
                    } else {
                      onOpenCollection(target);
                    }
                  })}
                  className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                    selectedCollectionKeys.has(`alb_${name}`)
                      ? 'border-white/20'
                      : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                  }`}
                  style={{
                    ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                    ...(selectedCollectionKeys.has(`alb_${name}`)
                      ? { backgroundColor: `${accentColor}30` }
                      : undefined),
                  }}
                >
                  <div className="w-full aspect-square rounded-full overflow-hidden bg-zinc-900 shadow-md ring-1 ring-white/[0.06]">
                    <CoverArt track={list[0]} alt={name} className="w-full h-full group-hover:scale-105 transition-transform duration-300" rounded="rounded-full" />
                  </div>
                  {collectionSelectMode ? (
                    <span
                      className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                      style={
                        selectedCollectionKeys.has(`alb_${name}`)
                          ? { backgroundColor: accentColor, borderColor: accentColor }
                          : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                      }
                    >
                      {selectedCollectionKeys.has(`alb_${name}`) && (
                        <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />
                      )}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollectionMenu({
                          title: name,
                          subtitle: `${list[0]?.artist || ''} · ${list.length} ${translate(lang, 'tracks')}`,
                          tracks: list,
                          cover: list[0]?.cover,
                          target,
                        });
                      }}
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                      aria-label={es ? `Opciones de ${name}` : `Options for ${name}`}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                    {name}
                  </p>
                  <p className="text-[11px] text-zinc-400 truncate max-w-full mt-0.5 text-center leading-tight">
                    {list[0]?.artist || `${list.length} ${translate(lang, 'tracks')}`}
                  </p>
                </div>
              );
            })}

          {subtab === 'artists' &&
            sortedArtists.map((entry) => {
              const { name, tracks: list, imported } = entry;
              const previewCover = imported?.cover || list[0]?.cover;
              const artKey = `art_${name.toLowerCase()}`;
              const selected = selectedCollectionKeys.has(artKey);
              const target: CollectionDetailTarget = {
                kind: 'artist',
                title: name,
                cover: previewCover,
                genre: imported?.genre,
                tracks: list,
              };
              return (
                <div
                  key={artKey}
                  role="button"
                  tabIndex={0}
                  {...createCalmTapHandler(() => {
                    if (collectionSelectMode) {
                      setSelectedCollectionKeys((prev) => {
                        const next = new Set(prev);
                        if (next.has(artKey)) next.delete(artKey);
                        else next.add(artKey);
                        return next;
                      });
                    } else {
                      onOpenCollection(target);
                    }
                  })}
                  className={`group relative snap-start rounded-xl border p-2.5 flex flex-col items-center cursor-pointer select-none transition-all active:scale-[0.98] touch-pan-y ${
                    selected
                      ? 'border-white/20'
                      : 'bg-[#0d0e11] hover:bg-[#15171c] border-white/[0.04]'
                  }`}
                  style={{
                    ...(cardFlowMode === 'horizontal' ? { touchAction: 'pan-x pan-y' } : undefined),
                    ...(selected ? { backgroundColor: `${accentColor}30` } : undefined),
                  }}
                >
                  <div className="w-full aspect-square rounded-full overflow-hidden bg-zinc-900 shadow-md ring-1 ring-white/[0.06] flex items-center justify-center">
                    {list[0] ? (
                      <CoverArt track={list[0]} alt={name} className="w-full h-full group-hover:scale-105 transition-transform duration-300" rounded="rounded-full" />
                    ) : previewCover ? (
                      <img
                        src={previewCover}
                        alt={name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <User className="w-10 h-10 text-zinc-400" strokeWidth={1.6} />
                    )}
                  </div>

                  {collectionSelectMode ? (
                    <span
                      className="absolute top-2 left-2 w-6 h-6 rounded-full flex items-center justify-center border-2 z-10"
                      style={
                        selected
                          ? { backgroundColor: accentColor, borderColor: accentColor }
                          : { borderColor: accentColor, backgroundColor: 'rgba(0,0,0,0.45)' }
                      }
                    >
                      {selected && <Check className="w-3.5 h-3.5 text-black" strokeWidth={3} />}
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setCollectionMenu({
                          title: name,
                          subtitle:
                            list.length > 0
                              ? `${list.length} ${translate(lang, 'tracks')}`
                              : imported?.genre || (es ? 'Ver perfil' : 'View profile'),
                          tracks: list,
                          cover: previewCover,
                          target,
                          importedArtistId: imported?.id,
                        });
                      }}
                      className="absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 backdrop-blur-sm text-zinc-200 hover:text-white hover:bg-black/85 flex items-center justify-center opacity-80 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                      aria-label={es ? `Opciones de ${name}` : `Options for ${name}`}
                    >
                      <MoreVertical className="w-3.5 h-3.5" />
                    </button>
                  )}

                  <p className="text-[12px] sm:text-[13px] font-medium text-white truncate max-w-full mt-2 text-center leading-tight">
                    {name}
                  </p>
                </div>
              );
            })}
        </div>
      )}

      {/* Three-dots Quick Options Sheet for Library Collection Cards */}
      {collectionMenu && (
        <div
          className="fixed inset-0 z-[95] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-6"
          onClick={() => setCollectionMenu(null)}
        >
          <div
            className="w-full max-w-md rounded-3xl bg-[#141417] border border-white/15 p-4 space-y-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 pb-2 border-b border-white/10">
              <div className="w-12 h-12 rounded-xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                <CoverArt
                  track={collectionMenu.tracks[0]}
                  src={collectionMenu.cover}
                  alt={collectionMenu.title}
                  className="w-full h-full"
                  rounded="rounded-xl"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{collectionMenu.title}</p>
                {collectionMenu.subtitle && (
                  <p className="text-xs text-zinc-400 truncate mt-0.5">{collectionMenu.subtitle}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCollectionMenu(null)}
                className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-400 hover:text-white flex items-center justify-center shrink-0"
                aria-label={es ? 'Cerrar' : 'Close'}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                const target = collectionMenu.target;
                setCollectionMenu(null);
                onOpenCollection(target);
              }}
              className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <span>{es ? 'Ver canciones y carátulas' : 'View songs & covers'}</span>
            </button>

            {collectionMenu.tracks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const list = collectionMenu.tracks;
                    setCollectionMenu(null);
                    onPlayQueue(list, 0);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <Play className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{translate(lang, 'playAll')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const list = [...collectionMenu.tracks].sort(() => Math.random() - 0.5);
                    setCollectionMenu(null);
                    onPlayQueue(list, 0);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <Shuffle className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Reproducir en aleatorio' : 'Shuffle play'}</span>
                </button>

                {onAddTracksToQueue && (
                  <button
                    type="button"
                    onClick={() => {
                      const list = collectionMenu.tracks;
                      setCollectionMenu(null);
                      onAddTracksToQueue(list);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <ListPlus className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{translate(lang, 'toQueue')}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const item = collectionMenu;
                    setCollectionMenu(null);
                    void handleExportLibraryCollectionTxt(item.title, item.tracks);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <FileText className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Exportar canciones (.txt)' : 'Export songs (.txt)'}</span>
                </button>
              </>
            )}

            {onAddTrackToPlaylist && collectionMenu.target.kind === 'playlist' && (
              <button
                type="button"
                onClick={() => {
                  const target = collectionMenu.target;
                  setCollectionMenu(null);
                  if (target.kind === 'playlist') {
                    setAdderPlaylistId(target.playlistId);
                    setAdderModalOpen(true);
                  }
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
              >
                <Plus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                <span>{es ? 'Buscar y añadir canciones' : 'Search & add songs'}</span>
              </button>
            )}

            {collectionMenu.importedArtistId && (
              <button
                type="button"
                onClick={() => {
                  const id = collectionMenu.importedArtistId!;
                  setCollectionMenu(null);
                  onRemoveImportedArtist(id);
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
              >
                <X className="w-4 h-4 shrink-0" />
                <span>{translate(lang, 'remove')}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {subMenu && (
        <div
          className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center bg-black/60 backdrop-blur-[3px] p-3 sm:p-4"
          onClick={() => setSubMenu(null)}
        >
          <div
            className="w-full max-w-sm rounded-[28px] bg-[#141715]/92 backdrop-blur-2xl border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.8)] p-3 space-y-1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 px-2 pb-2.5 mb-1 border-b border-white/10">
              <div className="w-11 h-11 rounded-xl overflow-hidden bg-zinc-900 shrink-0 border border-white/10">
                <CoverArt
                  src={subMenu.cover}
                  alt={subMenu.title}
                  className="w-full h-full"
                  rounded="rounded-xl"
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold text-white truncate">{subMenu.title}</p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">
                  {subMenu.kind === 'artist' ? (es ? 'Artista' : 'Artist') : 'Playlist'}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                const sub = subMenu;
                setSubMenu(null);
                onOpenSubscription?.(sub);
              }}
              className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
            >
              <ExternalLink className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
              <span>{es ? 'Abrir colección' : 'Open collection'}</span>
            </button>

            {onToggleSubscribe && (
              <button
                type="button"
                onClick={() => {
                  const sub = subMenu;
                  setSubMenu(null);
                  onToggleSubscribe(sub);
                }}
                className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
              >
                <Bell className="w-4 h-4 shrink-0" />
                <span>{es ? 'Quitar suscripción' : 'Unsubscribe'}</span>
              </button>
            )}
          </div>
        </div>
      )}

      {onAddTrackToPlaylist && (
        <PlaylistSongAdderModal
          isOpen={adderModalOpen}
          lang={lang}
          accentColor={accentColor}
          playlists={sortedPlaylists}
          allTracks={allTracks}
          initialPlaylistId={adderPlaylistId}
          onClose={() => setAdderModalOpen(false)}
          onAddTrackToPlaylist={onAddTrackToPlaylist}
          onRemoveTrackFromPlaylist={onRemoveTrackFromPlaylist}
          onCreatePlaylist={onCreatePlaylistWithReturn}
        />
      )}
      {/* Floating Multi-Select Accent Pill Action Bar matching reference */}
      {collectionSelectMode && (subtab === 'albums' || subtab === 'artists' || subtab === 'playlists') && (() => {
        const allItems: Array<{ key: string; tracks: Track[] }> =
          subtab === 'albums'
            ? sortedAlbums.map(([name, list]) => ({ key: `alb_${name}`, tracks: list }))
            : subtab === 'artists'
            ? sortedArtists.map((e) => ({ key: `art_${e.name.toLowerCase()}`, tracks: e.tracks }))
            : [
                { key: 'pl_favorites', tracks: allTracks.filter((t) => likedTrackIds.has(t.id)) },
                { key: 'pl_downloads', tracks: offlineDownloads },
                ...visibleLibraryPlaylists.map((pl) => ({ key: `pl_${pl.id}`, tracks: pl.tracks })),
              ];
        const selectedTracks = allItems
          .filter((i) => selectedCollectionKeys.has(i.key))
          .flatMap((i) => i.tracks);
        const totalItems = allItems.length;
        const selectedCount = selectedCollectionKeys.size;

        return (
          <div className="fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom,0px)+132px)] lg:bottom-24 z-[65] flex justify-center px-3 pointer-events-none">
            <div
              className="pointer-events-auto flex items-center gap-1 px-2 py-1.5 rounded-full shadow-2xl border border-black/15 max-w-full"
              style={{ backgroundColor: accentColor }}
            >
              <button
                type="button"
                onClick={() => {
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                }}
                className="w-9 h-9 rounded-full bg-black/85 text-white flex items-center justify-center shrink-0 active:scale-95 transition-transform"
                aria-label={es ? 'Salir de selección' : 'Exit selection'}
              >
                <X className="w-4 h-4" />
              </button>

              <span className="px-2 text-xs font-bold text-[#070708] font-mono-tabular whitespace-nowrap border-r border-black/20">
                {selectedCount}/{totalItems}
              </span>

              <button
                type="button"
                disabled={selectedTracks.length === 0}
                onClick={() => {
                  if (!selectedTracks.length) return;
                  onPlayQueue(selectedTracks, 0);
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                aria-label={translate(lang, 'playAll')}
              >
                <Play className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={selectedTracks.length === 0}
                onClick={() => {
                  if (!selectedTracks.length) return;
                  if (onPlayNextTracks) {
                    onPlayNextTracks(selectedTracks);
                  } else {
                    onAddTracksToQueue?.(selectedTracks);
                  }
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                aria-label={es ? 'Reproducir siguiente' : 'Play next'}
              >
                <ListEnd className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={selectedTracks.length === 0}
                onClick={() => {
                  if (!selectedTracks.length) return;
                  onAddTracksToQueue?.(selectedTracks);
                  setCollectionSelectMode(false);
                  setSelectedCollectionKeys(new Set());
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                aria-label={es ? 'Añadir a la cola' : 'Add to queue'}
              >
                <ListPlus className="w-4 h-4" />
              </button>

              <button
                type="button"
                disabled={selectedTracks.length === 0}
                onClick={() => {
                  if (!selectedTracks.length) return;
                  if (onToggleLike) {
                    let added = 0;
                    for (const t of selectedTracks) {
                      if (!likedTrackIds.has(t.id)) {
                        onToggleLike(t);
                        added++;
                      }
                    }
                    onToast(
                      added > 0
                        ? es
                          ? `${added} añadidas a favoritos`
                          : `${added} added to favorites`
                        : es
                        ? 'Ya están en favoritos'
                        : 'Already in favorites'
                    );
                  }
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 disabled:opacity-40 flex items-center justify-center shrink-0"
                aria-label={translate(lang, 'favorites')}
              >
                <Heart className="w-4 h-4 fill-current" />
              </button>

              <button
                type="button"
                onClick={() => {
                  if (selectedCount === totalItems) {
                    setSelectedCollectionKeys(new Set());
                  } else {
                    setSelectedCollectionKeys(new Set(allItems.map((i) => i.key)));
                  }
                }}
                className="w-9 h-9 rounded-full text-[#070708] hover:bg-black/10 flex items-center justify-center shrink-0"
                aria-label={selectedCount === totalItems ? (es ? 'Desmarcar todo' : 'Clear all') : (es ? 'Marcar todo' : 'Select all')}
                title={selectedCount === totalItems ? (es ? 'Desmarcar todo' : 'Clear all') : (es ? 'Marcar todo' : 'Select all')}
              >
                <MoreVertical className="w-4 h-4" />
              </button>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
