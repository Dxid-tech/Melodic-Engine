import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Disc3,
  Download,
  Folder,
  Heart,
  MoreVertical,
  Music2,
  Play,
  Radio,
  RefreshCw,
  Search,
  Shuffle,
  Trash2,
  User,
  X,
  Pencil,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { formatTime, upgradeCoverUrl } from '../lib/importers';
import { safeApiFetchJson, searchMusicDirectClient } from '../lib/directResolver';
import { isUnavailableTrack } from '../lib/unavailableTracks';
import { resolveLanguage, translate } from '../i18n';
import type { ImportedArtist, Language, Playlist, Track } from '../types';

export type CollectionDetailTarget =
  | {
      kind: 'artist';
      title: string;
      subtitle?: string;
      cover?: string;
      genre?: string;
      tracks: Track[];
    }
  | {
      kind: 'album';
      title: string;
      artist?: string;
      year?: string;
      genre?: string;
      cover?: string;
      tracks: Track[];
    }
  | {
      kind: 'playlist';
      playlistId: string;
    }
  | {
      kind: 'mix';
      title: string;
      subtitle?: string;
      cover?: string;
      tracks: Track[];
    }
  | {
      kind: 'folder';
      title: string;
      subtitle?: string;
      tracks: Track[];
    }
  | {
      kind: 'genre';
      title: string;
      tracks: Track[];
    }
  | {
      kind: 'favorites';
    }
  | {
      kind: 'downloads';
    };

interface CollectionDetailViewProps {
  target: CollectionDetailTarget;
  canGoBack: boolean;
  lang: Language;
  accentColor: string;
  allTracks: Track[];
  playlists: Playlist[];
  unavailableVideoIds: Set<string>;
  likedTrackIds: Set<string>;
  offlineDownloads: Track[];
  importedArtists: ImportedArtist[];
  currentTrackId?: string;
  onBack: () => void;
  onOpenTarget: (next: CollectionDetailTarget) => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onShuffleQueue: (tracks: Track[]) => void;
  onStartRadio: (track: Track) => void;
  onToggleLike: (track: Track) => void;
  onOpenContext: (track: Track) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onRenamePlaylist: (playlistId: string, name: string) => void;
  onCacheArtistTracks: (artistName: string, tracks: Track[]) => void;
  onToast: (msg: string) => void;
}

function normalizeText(value?: string): string {
  return (value || '').trim().toLowerCase();
}

function formatTotalDuration(tracks: Track[], es: boolean): string {
  const totalSec = tracks.reduce((acc, t) => acc + (t.duration > 0 ? t.duration : 0), 0);
  if (!totalSec) return '';
  const mins = Math.round(totalSec / 60);
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  return es ? `${hours} h ${rem} min` : `${hours} hr ${rem} min`;
}

export const CollectionDetailView: React.FC<CollectionDetailViewProps> = ({
  target,
  canGoBack,
  lang,
  accentColor,
  allTracks,
  playlists,
  unavailableVideoIds,
  likedTrackIds,
  offlineDownloads,
  importedArtists,
  currentTrackId,
  onBack,
  onOpenTarget,
  onPlayQueue,
  onShuffleQueue,
  onStartRadio,
  onToggleLike,
  onOpenContext,
  onRemoveTrackFromPlaylist,
  onDeletePlaylist,
  onRenamePlaylist,
  onCacheArtistTracks,
  onToast,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [filterText, setFilterText] = useState('');
  const [visibleCount, setVisibleCount] = useState(120);
  const [fetchingArtist, setFetchingArtist] = useState(false);
  const [fetchedArtistTracks, setFetchedArtistTracks] = useState<Track[]>([]);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const targetIdentity = useMemo(() => {
    if (target.kind === 'playlist') return `playlist:${target.playlistId}`;
    if (target.kind === 'favorites' || target.kind === 'downloads') return target.kind;
    return `${target.kind}:${target.title}`;
  }, [target]);

  useEffect(() => {
    setFilterText('');
    setVisibleCount(120);
    setFetchedArtistTracks([]);
    setConfirmDelete(false);
  }, [targetIdentity]);

  const activePlaylist = useMemo(() => {
    if (target.kind !== 'playlist') return null;
    return playlists.find((p) => p.id === target.playlistId) || null;
  }, [playlists, target]);

  // If user deleted the playlist while inside it, go back gracefully
  useEffect(() => {
    if (target.kind === 'playlist' && !activePlaylist) {
      onBack();
    }
  }, [activePlaylist, onBack, target.kind]);

  const rawResolved = useMemo(() => {
    const mergeUnique = (...lists: Track[][]): Track[] => {
      const map = new Map<string, Track>();
      for (const list of lists) {
        for (const t of list) {
          if (!map.has(t.id)) map.set(t.id, t);
        }
      }
      return Array.from(map.values());
    };

    if (target.kind === 'playlist') {
      const list = activePlaylist?.tracks || [];
      return {
        badge: 'Playlist',
        title: activePlaylist?.name || 'Playlist',
        subtitle: activePlaylist?.desc || '',
        coverTrack: list[0],
        coverUrl: list[0]?.cover,
        tracks: list,
        isRound: false,
      };
    }

    if (target.kind === 'favorites') {
      const list = allTracks.filter((t) => likedTrackIds.has(t.id));
      return {
        badge: translate(lang, 'favorites'),
        title: translate(lang, 'favorites'),
        subtitle: es ? 'Tu colección personal de canciones guardadas' : 'Your saved favorite songs',
        coverTrack: list[0],
        coverUrl: list[0]?.cover,
        tracks: list,
        isRound: false,
      };
    }

    if (target.kind === 'downloads') {
      return {
        badge: translate(lang, 'downloads'),
        title: translate(lang, 'downloads'),
        subtitle: es ? 'Canciones disponibles sin conexión' : 'Songs saved for offline playback',
        coverTrack: offlineDownloads[0],
        coverUrl: offlineDownloads[0]?.cover,
        tracks: offlineDownloads,
        isRound: false,
      };
    }

    if (target.kind === 'artist') {
      const key = normalizeText(target.title);
      const fromCatalog = allTracks.filter((t) => {
        const artistNorm = normalizeText(t.artist);
        return artistNorm === key || artistNorm.split(/[,&/]/).some((part) => part.trim() === key);
      });
      const imp = importedArtists.find((a) => normalizeText(a.name) === key);
      const list = mergeUnique(target.tracks, fromCatalog, fetchedArtistTracks);
      return {
        badge: translate(lang, 'artist'),
        title: target.title,
        subtitle: target.genre || imp?.genre || target.subtitle || '',
        coverTrack: list[0],
        coverUrl: target.cover || imp?.cover || list[0]?.cover,
        tracks: list,
        isRound: true,
      };
    }

    if (target.kind === 'album') {
      const albKey = normalizeText(target.title);
      const fromCatalog = allTracks.filter((t) => normalizeText(t.album || t.platform) === albKey);
      const list = mergeUnique(target.tracks, fromCatalog);
      const primaryArtist =
        target.artist || list.find((t) => t.artist)?.artist || (es ? 'Varios artistas' : 'Various artists');
      const year = target.year || list.find((t) => t.year)?.year;
      const genre = target.genre || list.find((t) => t.genre)?.genre;
      return {
        badge: translate(lang, 'album'),
        title: target.title,
        subtitle: [primaryArtist, year, genre].filter(Boolean).join(' · '),
        artistName: primaryArtist,
        coverTrack: list[0],
        coverUrl: target.cover || list[0]?.cover,
        tracks: list,
        isRound: false,
      };
    }

    if (target.kind === 'folder') {
      const fldKey = normalizeText(target.title);
      const fromCatalog = allTracks.filter(
        (t) =>
          normalizeText(t.folder || (t.platform === 'local' ? t.album || 'Local' : t.platform)) === fldKey ||
          normalizeText(t.relativePath).startsWith(`${fldKey}/`)
      );
      const list = mergeUnique(target.tracks, fromCatalog);
      return {
        badge: es ? 'Carpeta' : 'Folder',
        title: target.title,
        subtitle: target.subtitle || '',
        coverTrack: list[0],
        coverUrl: list[0]?.cover,
        tracks: list,
        isRound: false,
      };
    }

    if (target.kind === 'genre') {
      const genKey = normalizeText(target.title);
      const fromCatalog = allTracks.filter(
        (t) => normalizeText(t.genre || (t.platform === 'radio' ? 'Radio' : 'Electronic')) === genKey
      );
      const list = mergeUnique(target.tracks, fromCatalog);
      return {
        badge: translate(lang, 'genre'),
        title: target.title,
        subtitle: '',
        coverTrack: list[0],
        coverUrl: list[0]?.cover,
        tracks: list,
        isRound: false,
      };
    }

    // Mix
    return {
      badge: 'Mix',
      title: target.title,
      subtitle: target.subtitle || '',
      coverTrack: target.tracks[0],
      coverUrl: target.cover || target.tracks[0]?.cover,
      tracks: target.tracks,
      isRound: false,
    };
  }, [activePlaylist, allTracks, es, fetchedArtistTracks, importedArtists, lang, likedTrackIds, offlineDownloads, target]);

  const resolved = useMemo(
    () => ({ ...rawResolved, tracks: rawResolved.tracks.filter((track) => !isUnavailableTrack(track, unavailableVideoIds)) }),
    [rawResolved, unavailableVideoIds]
  );

  const fetchMoreArtistTracks = async (silentIfEmpty = false) => {
    if (target.kind !== 'artist' || fetchingArtist) return;
    setFetchingArtist(true);
    try {
      const apiData = await safeApiFetchJson<{ tracks?: Track[] }>(
        `/api/search?q=${encodeURIComponent(target.title)}`,
        { timeoutMs: 2800 }
      );
      let rawList = apiData?.tracks || [];
      if (!rawList.length) {
        rawList = await searchMusicDirectClient(target.title, 24);
      }
      const found = rawList.slice(0, 24).map((t) => ({
        ...t,
        artist: t.artist && !/^YouTube( Music)?$/.test(t.artist) ? t.artist : target.title,
      }));
      if (found.length > 0) {
        setFetchedArtistTracks((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...found.filter((x) => !seen.has(x.id))];
        });
        onCacheArtistTracks(target.title, found);
      } else if (!silentIfEmpty) {
        onToast(es ? `No se encontraron más canciones de ${target.title}` : `No more songs found for ${target.title}`);
      }
    } catch {
      if (!silentIfEmpty) {
        onToast(es ? 'No se pudo cargar el catálogo del artista' : 'Could not load artist catalog');
      }
    } finally {
      setFetchingArtist(false);
    }
  };

  // Automatically load catalog when opening an artist with 0 cached songs
  useEffect(() => {
    if (target.kind === 'artist' && resolved.tracks.length === 0 && !fetchingArtist && fetchedArtistTracks.length === 0) {
      void fetchMoreArtistTracks(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetIdentity]);

  // Albums grouped inside an Artist profile
  const artistAlbums = useMemo(() => {
    if (target.kind !== 'artist') return [];
    const map = new Map<string, Track[]>();
    for (const t of resolved.tracks) {
      const alb = (t.album || '').trim();
      if (!alb || alb.toLowerCase() === 'singles' || /^youtube( music)?$/.test(alb.toLowerCase())) continue;
      if (!map.has(alb)) map.set(alb, []);
      map.get(alb)!.push(t);
    }
    return Array.from(map.entries()).map(([name, list]) => ({ name, tracks: list }));
  }, [resolved.tracks, target.kind]);

  const filteredTracks = useMemo(() => {
    const q = String(filterText || '').trim().toLowerCase();
    if (!q) return resolved.tracks;
    return resolved.tracks.filter(
      (t) =>
        String(t?.title || '').toLowerCase().includes(q) ||
        String(t?.artist || '').toLowerCase().includes(q) ||
        String(t?.album || '').toLowerCase().includes(q)
    );
  }, [filterText, resolved.tracks]);

  const totalDurationLabel = formatTotalDuration(resolved.tracks, es);
  const heroCover = upgradeCoverUrl(resolved.coverUrl || '');

  return (
    <div className="space-y-5 pb-8 min-w-0 max-w-full overflow-x-hidden animate-[fadeIn_0.18s_ease-out]">
      {/* Sticky Top Back Bar */}
      <div className="sticky top-0 z-20 -mx-4 px-4 sm:-mx-8 sm:px-8 py-2.5 bg-[#09090d]/85 backdrop-blur-xl border-b border-white/[0.06] flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="min-h-[40px] px-3 -ml-2 rounded-full hover:bg-white/10 text-zinc-100 inline-flex items-center gap-2 text-sm font-semibold transition-colors"
        >
          <ArrowLeft className="w-4 h-4 shrink-0" />
          <span>{canGoBack ? (es ? 'Atrás' : 'Back') : es ? 'Volver' : 'Back'}</span>
        </button>

        <span className="text-xs font-semibold text-zinc-400 truncate max-w-[50%]">{resolved.badge}</span>

        <div className="flex items-center gap-1.5 shrink-0">
          {target.kind === 'artist' && (
            <button
              type="button"
              onClick={() => void fetchMoreArtistTracks(false)}
              disabled={fetchingArtist}
              className="min-h-[36px] px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${fetchingArtist ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">{es ? 'Cargar más' : 'Load more'}</span>
            </button>
          )}

          {target.kind === 'playlist' && activePlaylist && (
            <button
              type="button"
              onClick={() => {
                const next = window.prompt(es ? 'Nuevo nombre de la playlist' : 'New playlist name', activePlaylist.name);
                if (next && next.trim() && next.trim() !== activePlaylist.name) {
                  onRenamePlaylist(activePlaylist.id, next);
                  onToast(es ? 'Playlist renombrada' : 'Playlist renamed');
                }
              }}
              className="min-h-[36px] px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5"
              aria-label={es ? 'Renombrar playlist' : 'Rename playlist'}
            >
              <Pencil className="w-3.5 h-3.5" />
              <span>{es ? 'Renombrar' : 'Rename'}</span>
            </button>
          )}

          {target.kind === 'playlist' && activePlaylist && (
            <button
              type="button"
              onClick={() => {
                if (!confirmDelete) {
                  setConfirmDelete(true);
                  onToast(es ? 'Pulsa de nuevo para eliminar la playlist' : 'Tap again to delete playlist');
                  return;
                }
                onDeletePlaylist(activePlaylist.id);
                onBack();
              }}
              className={`min-h-[36px] px-3 rounded-full text-xs font-semibold inline-flex items-center gap-1.5 transition-colors ${
                confirmDelete
                  ? 'bg-rose-500 text-white'
                  : 'bg-rose-500/15 text-rose-300 hover:bg-rose-500/25'
              }`}
              aria-label={es ? 'Eliminar playlist' : 'Delete playlist'}
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{confirmDelete ? (es ? 'Confirmar' : 'Confirm') : es ? 'Eliminar' : 'Delete'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Hero Header */}
      <section className="rounded-3xl bg-gradient-to-b from-white/[0.06] to-zinc-900/50 border border-white/[0.08] p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-end gap-4 sm:gap-6">
          <div
            className={`w-36 h-36 sm:w-44 sm:h-44 mx-auto sm:mx-0 shrink-0 overflow-hidden bg-zinc-950 border border-white/15 shadow-2xl flex items-center justify-center ${
              resolved.isRound ? 'rounded-full' : 'rounded-2xl'
            }`}
          >
            {resolved.coverTrack ? (
              <CoverArt
                track={resolved.coverTrack}
                alt={resolved.title}
                className="w-full h-full"
                rounded={resolved.isRound ? 'rounded-full' : 'rounded-2xl'}
                zoom
              />
            ) : heroCover ? (
              <img
                src={heroCover}
                alt={resolved.title}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : target.kind === 'favorites' ? (
              <Heart className="w-14 h-14 text-rose-400" />
            ) : target.kind === 'downloads' ? (
              <Download className="w-14 h-14 text-amber-400" />
            ) : target.kind === 'folder' ? (
              <Folder className="w-14 h-14 text-zinc-300" />
            ) : target.kind === 'artist' ? (
              <User className="w-14 h-14 text-zinc-400" />
            ) : (
              <Music2 className="w-14 h-14 text-zinc-500" />
            )}
          </div>

          <div className="min-w-0 flex-1 text-center sm:text-left space-y-2">
            <span className="inline-block px-2.5 py-0.5 rounded-full bg-white/10 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
              {resolved.badge}
            </span>

            <h1 className="font-display text-2xl sm:text-4xl font-extrabold text-white tracking-tight break-words">
              {resolved.title}
            </h1>

            {target.kind === 'album' && 'artistName' in resolved && resolved.artistName ? (
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-sm text-zinc-300">
                <button
                  type="button"
                  onClick={() =>
                    onOpenTarget({
                      kind: 'artist',
                      title: resolved.artistName!,
                      tracks: allTracks.filter(
                        (t) => normalizeText(t.artist) === normalizeText(resolved.artistName)
                      ),
                    })
                  }
                  className="font-semibold text-white hover:underline inline-flex items-center gap-1.5"
                >
                  <User className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{resolved.artistName}</span>
                </button>
              </div>
            ) : resolved.subtitle ? (
              <p className="text-sm text-zinc-400 line-clamp-2">{resolved.subtitle}</p>
            ) : null}

            <p className="text-xs font-mono-tabular text-zinc-400">
              {resolved.tracks.length} {translate(lang, 'tracks').toLowerCase()}
              {artistAlbums.length > 0 ? ` · ${artistAlbums.length} ${translate(lang, 'albums').toLowerCase()}` : ''}
              {totalDurationLabel ? ` · ${totalDurationLabel}` : ''}
            </p>

            {/* Action Buttons */}
            {resolved.tracks.length > 0 && (
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => onPlayQueue(resolved.tracks, 0)}
                  className="min-h-[42px] px-5 rounded-full font-semibold text-sm text-zinc-950 inline-flex items-center gap-2 shadow-lg transition-transform active:scale-95"
                  style={{ backgroundColor: accentColor }}
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>{translate(lang, 'playAll')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onShuffleQueue(resolved.tracks)}
                  className="min-h-[42px] px-4 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-sm font-semibold text-white inline-flex items-center gap-2 transition-transform active:scale-95"
                >
                  <Shuffle className="w-4 h-4" />
                  <span>{translate(lang, 'shuffle')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => onStartRadio(resolved.tracks[0])}
                  className="min-h-[42px] px-4 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-sm font-semibold text-zinc-200 inline-flex items-center gap-2 transition-transform active:scale-95"
                >
                  <Radio className="w-4 h-4" />
                  <span>{es ? 'Emisora' : 'Radio'}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* Artist's Albums Section */}
      {target.kind === 'artist' && artistAlbums.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg font-bold text-white flex items-center gap-2">
            <Disc3 className="w-4 h-4 text-zinc-400" />
            <span>{es ? 'Álbumes en este perfil' : 'Albums on this profile'}</span>
          </h2>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0">
            {artistAlbums.map((alb) => (
              <button
                key={alb.name}
                type="button"
                onClick={() =>
                  onOpenTarget({
                    kind: 'album',
                    title: alb.name,
                    artist: resolved.title,
                    cover: alb.tracks[0]?.cover,
                    tracks: alb.tracks,
                  })
                }
                className="w-36 shrink-0 text-left rounded-2xl bg-zinc-900/65 hover:bg-zinc-900 border border-white/[0.07] p-2.5 transition-colors"
              >
                <div className="aspect-square rounded-xl overflow-hidden mb-2 border border-white/10">
                  <CoverArt track={alb.tracks[0]} alt={alb.name} className="w-full h-full" rounded="rounded-xl" />
                </div>
                <p className="text-xs font-semibold text-white truncate">{alb.name}</p>
                <p className="text-[11px] text-zinc-400 mt-0.5 font-mono-tabular">
                  {alb.tracks.length} {translate(lang, 'tracks').toLowerCase()}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Search / Filter within large collections */}
      {resolved.tracks.length >= 12 && (
        <div className="relative flex items-center">
          <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder={es ? 'Filtrar canciones aquí...' : 'Filter songs in this list...'}
            className="w-full h-10 pl-10 pr-10 rounded-xl bg-zinc-900/80 border border-white/10 focus:border-white/25 focus:outline-none text-sm text-white placeholder:text-zinc-500"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="absolute right-1.5 w-8 h-8 rounded-lg flex items-center justify-center text-zinc-400 hover:text-white"
              aria-label="Clear filter"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Tracklist */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-1">
          <h2 className="font-display text-lg font-bold text-white">
            {translate(lang, 'tracks')}
          </h2>
          <span className="text-xs font-mono-tabular text-zinc-400">
            {filteredTracks.length} {translate(lang, 'tracks').toLowerCase()}
          </span>
        </div>

        {fetchingArtist && resolved.tracks.length === 0 ? (
          <div className="rounded-2xl bg-zinc-900/60 border border-white/[0.06] py-12 text-center space-y-2">
            <RefreshCw className="w-7 h-7 text-zinc-400 animate-spin mx-auto" />
            <p className="text-sm text-zinc-300">
              {es ? `Cargando canciones de ${resolved.title}...` : `Loading songs for ${resolved.title}...`}
            </p>
          </div>
        ) : filteredTracks.length === 0 ? (
          <div className="rounded-2xl bg-zinc-900/60 border border-white/[0.06] py-12 text-center space-y-3 px-4">
            <Music2 className="w-9 h-9 text-zinc-600 mx-auto" />
            <p className="text-sm text-zinc-400">
              {filterText
                ? translate(lang, 'noResults')
                : target.kind === 'playlist'
                ? translate(lang, 'emptyPlaylist')
                : target.kind === 'favorites'
                ? translate(lang, 'noFavorites')
                : target.kind === 'downloads'
                ? translate(lang, 'noDownloads')
                : es
                ? 'Aún no hay canciones disponibles aquí'
                : 'No songs available here yet'}
            </p>
            {target.kind === 'artist' && (
              <button
                type="button"
                onClick={() => void fetchMoreArtistTracks(false)}
                className="min-h-[40px] px-4 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold text-white inline-flex items-center gap-2"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{es ? 'Buscar canciones del artista' : 'Find artist songs'}</span>
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-2.5">
            <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e12]/90 border border-white/[0.06] overflow-hidden">
              {filteredTracks.slice(0, visibleCount).map((track, idx) => {
                const active = track.id === currentTrackId;
                const liked = likedTrackIds.has(track.id);
                return (
                  <div
                    key={`${track.id}_${idx}`}
                    role="button"
                    tabIndex={0}
                    onClick={() => onPlayQueue(filteredTracks, idx)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onPlayQueue(filteredTracks, idx);
                      }
                    }}
                    className={`flex items-center gap-3 px-3 py-2.5 cursor-pointer transition-colors hover:bg-white/[0.04] touch-pan-y ${
                      active ? 'bg-white/[0.07]' : ''
                    }`}
                  >
                    <span className="w-5 text-center text-[11px] font-mono-tabular text-zinc-500 shrink-0">
                      {idx + 1}
                    </span>

                    <CoverArt track={track} alt={track.title} className="w-11 h-11 shrink-0" rounded="rounded-lg" />

                    <div className="min-w-0 flex-1">
                      <p
                        className="text-sm font-semibold text-white truncate"
                        style={active ? { color: accentColor } : undefined}
                      >
                        {track.title}
                      </p>
                      <p className="text-xs text-zinc-400 truncate mt-0.5">
                        {track.artist}
                        {track.album && target.kind !== 'album' ? ` · ${track.album}` : ''}
                      </p>
                    </div>

                    <span className="text-xs font-mono-tabular text-zinc-400 hidden sm:inline shrink-0">
                      {track.duration > 0 ? formatTime(track.duration) : 'LIVE'}
                    </span>

                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleLike(track);
                      }}
                      className={`min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center transition-colors shrink-0 ${
                        liked ? 'text-rose-400' : 'text-zinc-500 hover:text-white'
                      }`}
                      aria-label={translate(lang, 'favorites')}
                    >
                      <Heart className={`w-4 h-4 ${liked ? 'fill-current' : ''}`} />
                    </button>

                    {target.kind === 'playlist' && activePlaylist ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveTrackFromPlaylist(activePlaylist.id, track.id);
                        }}
                        className="min-w-[36px] min-h-[36px] rounded-full text-zinc-500 hover:text-rose-400 flex items-center justify-center shrink-0"
                        aria-label={translate(lang, 'remove')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenContext(track);
                        }}
                        className="min-w-[36px] min-h-[36px] rounded-full text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0"
                        aria-label="Track options"
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {filteredTracks.length > visibleCount && (
              <button
                type="button"
                onClick={() => setVisibleCount((c) => c + 150)}
                className="w-full h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200"
              >
                {es
                  ? `Mostrar más (${filteredTracks.length - visibleCount} restantes)`
                  : `Show more (${filteredTracks.length - visibleCount} remaining)`}
              </button>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
