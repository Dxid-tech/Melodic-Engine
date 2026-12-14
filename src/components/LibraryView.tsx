import React from 'react';
import { ArrowDown, ArrowUp, ArrowUpDown, Download, Heart, Music2, Plus, Search, Shuffle, UserPlus, Users, X } from 'lucide-react';
import { CoverArt } from './CoverArt';
import { translate } from '../i18n';
import type { ImportedArtist, Language, LibrarySubtab, Playlist, SortMode, Track } from '../types';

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
  accentColor: string;
  onSubtabChange: (subtab: LibrarySubtab) => void;
  onCycleSort: () => void;
  onToggleAsc: () => void;
  onGoSearch: () => void;
  onCreatePlaylist: () => void;
  onOpenPlusSheet: () => void;
  onTriggerArtistsImport: () => void;
  onShuffleAllArtists: () => void;
  onOpenServices: () => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onPlayArtist: (artistName: string, tracks: Track[]) => void;
  onRemoveImportedArtist: (artistId: string) => void;
  onOpenPlaylist: (playlist: Playlist) => void;
  onToast: (msg: string) => void;
}

interface ArtistEntry {
  name: string;
  tracks: Track[];
  imported?: ImportedArtist;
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
  accentColor,
  onSubtabChange,
  onCycleSort,
  onToggleAsc,
  onGoSearch,
  onCreatePlaylist,
  onOpenPlusSheet,
  onTriggerArtistsImport,
  onShuffleAllArtists,
  onOpenServices,
  onPlayQueue,
  onPlayArtist,
  onRemoveImportedArtist,
  onOpenPlaylist,
  onToast,
}) => {
  const es = lang === 'es';
  const subtabs: Array<{ id: LibrarySubtab; label: string }> = [
    { id: 'all', label: translate(lang, 'all') },
    { id: 'playlists', label: translate(lang, 'playlists') },
    { id: 'albums', label: translate(lang, 'albums') },
    { id: 'artists', label: translate(lang, 'artists') },
  ];

  const sortItems = <T,>(arr: T[], getName: (x: T) => string, getCount: (x: T) => number): T[] => {
    const copy = arr.slice();
    if (sortMode === 'alpha') {
      copy.sort((a, b) => getName(a).localeCompare(getName(b)));
    } else if (sortMode === 'count') {
      copy.sort((a, b) => getCount(b) - getCount(a));
    }
    if (!sortAsc) copy.reverse();
    return copy;
  };

  const albumsMap = new Map<string, Track[]>();
  allTracks.forEach((t) => {
    const alb = (t.album || t.platform || 'Singles').trim();
    if (!albumsMap.has(alb)) albumsMap.set(alb, []);
    albumsMap.get(alb)!.push(t);
  });
  const sortedAlbums = sortItems([...albumsMap.entries()], (x) => x[0], (x) => x[1].length);

  const artistsMap = new Map<string, ArtistEntry>();
  importedArtists.forEach((imp) => {
    const key = imp.name.trim().toLowerCase();
    if (!key) return;
    if (!artistsMap.has(key)) {
      artistsMap.set(key, { name: imp.name.trim(), tracks: [], imported: imp });
    }
  });
  allTracks.forEach((t) => {
    const rawName = (t.artist || 'Unknown').trim();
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

  const sortedPlaylists = sortItems(playlists, (p) => p.name, (p) => p.tracks.length);

  const sortLabel =
    sortMode === 'recent'
      ? translate(lang, 'recent')
      : sortMode === 'alpha'
      ? 'A-Z'
      : es
      ? 'Cantidad'
      : 'Count';

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          {translate(lang, 'library')}
        </h1>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onCycleSort}
            className="min-h-[40px] px-3 rounded-xl bg-zinc-900 border border-white/10 hover:border-white/20 text-xs font-medium text-zinc-200 inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>{sortLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleAsc}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-zinc-900 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-200"
            aria-label="Toggle sort direction"
          >
            {sortAsc ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={onGoSearch}
            className="min-w-[40px] min-h-[40px] rounded-xl bg-zinc-900 border border-white/10 hover:border-white/20 flex items-center justify-center text-zinc-200"
            aria-label={translate(lang, 'search')}
          >
            <Search className="w-4 h-4" />
          </button>

          {sortedArtists.length > 0 && (
            <button
              type="button"
              onClick={onShuffleAllArtists}
              className="min-w-[40px] min-h-[40px] px-3 rounded-xl bg-zinc-900 border border-white/10 hover:border-white/20 text-xs font-medium text-zinc-100 inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-transform active:scale-95"
              aria-label={es ? 'Aleatorio · Todos mis artistas' : 'Shuffle all my artists'}
              title={es ? 'Aleatorio · Todos mis artistas' : 'Shuffle all my artists'}
            >
              <Shuffle className="w-4 h-4" style={{ color: accentColor }} />
              <span className="hidden sm:inline">{es ? 'Aleatorio' : 'Shuffle'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCreatePlaylist}
            className="min-h-[40px] px-3.5 rounded-full bg-white/10 border border-white/10 text-white font-semibold text-xs inline-flex items-center gap-1.5 transition-transform active:scale-95 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{translate(lang, 'newPlaylist')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenPlusSheet}
            className="min-w-[40px] min-h-[40px] px-3.5 rounded-full bg-white text-black font-semibold text-xs inline-flex items-center gap-1.5 transition-transform active:scale-95 whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{translate(lang, 'import')}</span>
          </button>
        </div>
      </div>

      {/* Segmented Subtabs */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
        {subtabs.map((st) => {
          const active = subtab === st.id;
          return (
            <button
              key={st.id}
              type="button"
              onClick={() => onSubtabChange(st.id)}
              className={`min-h-[38px] px-4 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active ? 'bg-white text-black' : 'bg-[#121215] text-zinc-300 hover:text-white border border-white/[0.06]'
              }`}
            >
              {st.label}
            </button>
          );
        })}
      </div>

      {/* Connect Services Banner */}
      <button
        type="button"
        onClick={onOpenServices}
        className="w-full text-left px-4 py-3.5 rounded-2xl bg-[#121215] hover:bg-[#18181c] border border-white/[0.08] flex items-center justify-between gap-3 transition-colors"
      >
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
            <Plus className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-semibold text-white">{translate(lang, 'signInHint')}</p>
            <p className="text-xs text-zinc-400">{translate(lang, 'signInServices')}</p>
          </div>
        </div>
      </button>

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

      {/* Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
        {(subtab === 'playlists' || subtab === 'all') && (
          <>
            {/* Favorites Card */}
            <button
              type="button"
              onClick={() => {
                const liked = allTracks.filter((t) => likedTrackIds.has(t.id));
                if (liked.length) onPlayQueue(liked, 0);
                else onToast(translate(lang, 'noFavorites'));
              }}
              className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-all"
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
              onClick={() => {
                if (offlineDownloads.length) onPlayQueue(offlineDownloads, 0);
                else onToast(translate(lang, 'noDownloads'));
              }}
              className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-all"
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
                onClick={() => onOpenPlaylist(pl)}
                className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-all"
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

        {(subtab === 'albums' || subtab === 'all') &&
          sortedAlbums.map(([name, list]) => (
            <button
              key={`alb_${name}`}
              type="button"
              onClick={() => onPlayQueue(list, 0)}
              className="group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-all"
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

        {(subtab === 'artists' || subtab === 'all') &&
          sortedArtists.map((entry) => {
            const { name, tracks: list, imported } = entry;
            const previewCover = imported?.cover || list[0]?.cover;
            return (
              <div
                key={`art_${name.toLowerCase()}`}
                role="button"
                tabIndex={0}
                onClick={() => onPlayArtist(name, list)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPlayArtist(name, list);
                  }
                }}
                className="relative group text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-all cursor-pointer"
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
                    : imported?.genre || (es ? 'Toca para escuchar' : 'Tap to listen')}
                </p>
              </div>
            );
          })}
      </div>
    </div>
  );
};

