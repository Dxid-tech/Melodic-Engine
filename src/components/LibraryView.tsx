import React from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronRight,
  Download,
  FileAudio,
  Folder,
  FolderSync,
  HardDrive,
  Heart,
  MoreVertical,
  Music2,
  Plus,
  RefreshCw,
  Search,
  Shuffle,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { FolderTree } from './FolderTree';
import type { CollectionDetailTarget } from './CollectionDetailView';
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
}) => {
  const es = resolveLanguage(lang) === 'es';
  const subtabs: Array<{ id: LibrarySubtab; label: string }> = [
    { id: 'songs', label: translate(lang, 'allSongs') },
    { id: 'folders', label: translate(lang, 'folders') },
    { id: 'albums', label: translate(lang, 'albums') },
    { id: 'artists', label: translate(lang, 'artists') },
    { id: 'genres', label: translate(lang, 'genres') },
    { id: 'favorites', label: translate(lang, 'favorites') },
    { id: 'playlists', label: translate(lang, 'playlists') },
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

  const TrackListRows = ({ tracks }: { tracks: Track[] }) => (
    <div className="space-y-1">
      <div className="flex items-center justify-between px-1 pb-2 text-xs text-zinc-400">
        <span className="font-mono-tabular">
          {tracks.length} {translate(lang, 'tracks').toLowerCase()}
        </span>
        <button
          type="button"
          onClick={onCycleSort}
          className="inline-flex items-center gap-1.5 text-zinc-200 font-medium hover:text-white"
        >
          <ArrowUpDown className="w-3.5 h-3.5" />
          <span>{sortLabel}</span>
        </button>
      </div>

      <div className="divide-y divide-white/[0.04]">
        {tracks.map((track, idx) => {
          const active = track.id === currentTrackId;
          const badge = getTrackCodecBadge(track);
          return (
            <div
              key={`${track.id}_${idx}`}
              role="button"
              tabIndex={0}
              {...createCalmTapHandler(() => onPlayQueue(tracks, idx))}
              className={`flex items-center gap-3 py-2.5 px-2 -mx-2 rounded-2xl cursor-pointer transition-colors hover:bg-white/[0.04] select-none touch-pan-y ${
                active ? 'bg-white/[0.06]' : ''
              }`}
            >
              <CoverArt track={track} alt={track.title} className="w-12 h-12 shrink-0" rounded="rounded-xl" />

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <p
                    className="text-sm font-semibold text-white truncate"
                    style={active ? { color: accentColor } : undefined}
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
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <div className="space-y-4 sm:space-y-5 pb-6 min-w-0 max-w-full overflow-x-hidden">
      {/* Compact Adaptive Header & Controls */}
      <div className="space-y-2.5 min-w-0">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white truncate min-w-0">
            {translate(lang, 'library')}
          </h1>

          <div className="flex items-center gap-1.5 shrink-0">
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

      {/* Segmented Subtabs (edge-to-edge swipeable without scrollbar) */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-0.5 -mx-4 px-4 sm:mx-0 sm:px-0">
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
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveRegisteredFolder(rf.id);
                        }}
                        className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
                        aria-label={translate(lang, 'remove')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <ChevronRight className="w-4 h-4 text-zinc-500" />
                    </div>
                  </div>
                );
              })}

              {registeredFolders.length === 0 &&
                sortedFolders.map(([folderName, list]) => (
                  <div
                    key={`exp_${folderName}`}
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
                    <ChevronRight className="w-4 h-4 text-zinc-500 shrink-0" />
                  </div>
                ))}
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

      {/* Grid for Playlists / Folders / Albums / Genres / Artists / All */}
      {subtab !== 'songs' && subtab !== 'favorites' && subtab !== 'explorer' && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4 min-w-0">
          {(subtab === 'playlists' || subtab === 'all') && (
            <>
              {/* Favorites Card */}
              <button
                type="button"
                {...createCalmTapHandler(() => onOpenCollection({ kind: 'favorites' }))}
                className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-colors select-none touch-pan-y"
              >
                <div className="aspect-square rounded-xl bg-gradient-to-br from-rose-950/70 via-zinc-900 to-zinc-950 border border-white/10 flex items-center justify-center mb-3">
                  <Heart className="w-10 h-10 text-rose-400" />
                </div>
                <p className="text-sm font-semibold text-white truncate">{translate(lang, 'favorites')}</p>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular">
                  {likedTrackIds.size} {translate(lang, 'tracks')}
                </p>
              </button>

              {/* Downloads Card */}
              <button
                type="button"
                {...createCalmTapHandler(() => onOpenCollection({ kind: 'downloads' }))}
                className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-colors select-none touch-pan-y"
              >
                <div className="aspect-square rounded-xl bg-gradient-to-br from-amber-950/50 via-zinc-900 to-zinc-950 border border-white/10 flex items-center justify-center mb-3">
                  <Download className="w-10 h-10 text-amber-400" />
                </div>
                <p className="text-sm font-semibold text-white truncate">{translate(lang, 'downloads')}</p>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular">
                  {offlineDownloads.length} {translate(lang, 'tracks')}
                </p>
              </button>

              {/* User Playlists */}
              {sortedPlaylists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  {...createCalmTapHandler(() => onOpenCollection({ kind: 'playlist', playlistId: pl.id }))}
                  className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-colors select-none touch-pan-y"
                >
                  <div className="aspect-square rounded-xl overflow-hidden bg-zinc-950 border border-white/10 flex items-center justify-center mb-3">
                    {pl.tracks[0] ? (
                      <CoverArt track={pl.tracks[0]} alt={pl.name} className="w-full h-full" rounded="rounded-xl" />
                    ) : (
                      <Music2 className="w-10 h-10 text-zinc-600" />
                    )}
                  </div>
                  <p className="text-sm font-semibold text-white truncate">{pl.name}</p>
                  <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular">
                    {pl.tracks.length} {translate(lang, 'tracks')}
                  </p>
                </button>
              ))}
            </>
          )}

          {subtab === 'folders' &&
            sortedFolders.map(([name, list]) => (
              <button
                key={`fld_${name}`}
                type="button"
                {...createCalmTapHandler(() =>
                  onOpenCollection({ kind: 'folder', title: name, tracks: list })
                )}
                className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-colors select-none touch-pan-y"
              >
                <div className="aspect-square rounded-xl overflow-hidden bg-zinc-950 border border-white/10 mb-3 relative">
                  <CoverArt track={list[0]} alt={name} className="w-full h-full" rounded="rounded-xl" />
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-[10px] font-semibold text-zinc-200">
                    <Folder className="w-3 h-3 inline mr-1" />
                    {list.length}
                  </span>
                </div>
                <p className="text-sm font-semibold text-white truncate">{name}</p>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular">
                  {list.length} {translate(lang, 'tracks')}
                </p>
              </button>
            ))}

          {subtab === 'genres' &&
            sortedGenres.map(([name, list]) => (
              <button
                key={`gen_${name}`}
                type="button"
                {...createCalmTapHandler(() =>
                  onOpenCollection({ kind: 'genre', title: name, tracks: list })
                )}
                className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-colors select-none touch-pan-y"
              >
                <div className="aspect-square rounded-xl overflow-hidden border border-white/10 mb-3">
                  <CoverArt track={list[0]} alt={name} className="w-full h-full" rounded="rounded-xl" />
                </div>
                <p className="text-sm font-semibold text-white truncate">{name}</p>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular">
                  {list.length} {translate(lang, 'tracks')}
                </p>
              </button>
            ))}

          {(subtab === 'albums' || subtab === 'all') &&
            sortedAlbums.map(([name, list]) => (
              <button
                key={`alb_${name}`}
                type="button"
                {...createCalmTapHandler(() =>
                  onOpenCollection({
                    kind: 'album',
                    title: name,
                    artist: list[0]?.artist,
                    cover: list[0]?.cover,
                    year: list[0]?.year,
                    genre: list[0]?.genre,
                    tracks: list,
                  })
                )}
                className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-colors select-none touch-pan-y"
              >
                <div className="aspect-square rounded-xl overflow-hidden border border-white/10 mb-3">
                  <CoverArt track={list[0]} alt={name} className="w-full h-full" rounded="rounded-xl" />
                </div>
                <p className="text-sm font-semibold text-white truncate">{name}</p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">{list[0]?.artist || ''}</p>
                <p className="text-[11px] text-zinc-500 mt-0.5 font-mono-tabular">
                  {list.length} {translate(lang, 'tracks')}
                </p>
              </button>
            ))}

          {(subtab === 'artists' || subtab === 'all') &&
            sortedArtists.map((entry) => {
              const { name, tracks: list, imported } = entry;
              const previewCover = imported?.cover || list[0]?.cover;
              return (
                <div
                  key={`art_${name.toLowerCase()}`}
                  role="button"
                  tabIndex={0}
                  {...createCalmTapHandler(() =>
                    onOpenCollection({
                      kind: 'artist',
                      title: name,
                      cover: previewCover,
                      genre: imported?.genre,
                      tracks: list,
                    })
                  )}
                  className="relative group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-colors cursor-pointer select-none touch-pan-y"
                >
                  {imported && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveImportedArtist(imported.id);
                      }}
                      className="absolute top-2 right-2 z-10 w-7 h-7 rounded-full bg-black/70 text-zinc-300 hover:text-white opacity-90 sm:opacity-0 sm:group-hover:opacity-100 flex items-center justify-center transition-opacity"
                      aria-label={`${translate(lang, 'remove')} ${name}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <div className="aspect-square rounded-full overflow-hidden border border-white/10 mb-3 bg-zinc-950 flex items-center justify-center">
                    {list[0] ? (
                      <CoverArt track={list[0]} alt={name} className="w-full h-full" rounded="rounded-full" />
                    ) : previewCover ? (
                      <img
                        src={previewCover}
                        alt={name}
                        loading="lazy"
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="font-display text-2xl font-bold text-zinc-400">
                        {name.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </div>
                  <p className="text-sm font-semibold text-white truncate text-center">{name}</p>
                  <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular text-center truncate">
                    {list.length > 0
                      ? `${list.length} ${translate(lang, 'tracks')}`
                      : imported?.genre || (es ? 'Ver perfil' : 'View profile')}
                  </p>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
};
