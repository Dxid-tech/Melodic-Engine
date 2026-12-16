import React, { useEffect, useMemo, useState } from 'react';
import { Bell, BellRing, Disc3, Globe, MoreVertical, Radio, Search, User, X } from 'lucide-react';
import { CoverArt } from './CoverArt';
import type { CollectionDetailTarget } from './CollectionDetailView';
import { formatTime } from '../lib/importers';
import { createCalmTapHandler } from '../lib/touchGuard';
import { translate } from '../i18n';
import type { Language, PlatformId, Playlist, RemoteCollection, SearchChip, Track } from '../types';

interface SearchViewProps {
  lang: Language;
  query: string;
  platform: PlatformId;
  activeChip: SearchChip;
  isSearching: boolean;
  tracks: Track[];
  playlists: Playlist[];
  remoteCollections: RemoteCollection[];
  onOpenRemoteCollection: (item: RemoteCollection) => void;
  subscribedIds: Set<string>;
  onToggleSubscribe: (item: RemoteCollection) => void;
  currentTrackId?: string;
  showPlatformTag: boolean;
  accentColor: string;
  onQueryChange: (q: string) => void;
  onChipChange: (chip: SearchChip) => void;
  onOpenPlatformPicker: () => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onStartRadio: (track: Track) => void;
  onOpenCollection: (target: CollectionDetailTarget) => void;
  onOpenContext: (track: Track) => void;
}

export const SearchView: React.FC<SearchViewProps> = ({
  lang,
  query,
  platform,
  activeChip,
  isSearching,
  tracks,
  playlists,
  remoteCollections,
  onOpenRemoteCollection,
  subscribedIds,
  onToggleSubscribe,
  currentTrackId,
  showPlatformTag,
  accentColor,
  onQueryChange,
  onChipChange,
  onOpenPlatformPicker,
  onPlayQueue,
  onStartRadio,
  onOpenCollection,
  onOpenContext,
}) => {
  const [inputQuery, setInputQuery] = useState(query);
  const [isComposing, setIsComposing] = useState(false);

  useEffect(() => {
    setInputQuery(query);
  }, [query]);

  useEffect(() => {
    if (isComposing || inputQuery === query) return;
    const timer = window.setTimeout(() => onQueryChange(inputQuery), 400);
    return () => window.clearTimeout(timer);
  }, [inputQuery, isComposing, onQueryChange, query]);


  const remoteSection = (kind: 'playlist' | 'artist') => {
    const items = (remoteCollections || []).filter((c) => c.kind === kind);
    if (!items.length) return null;
    return (
      <div className="mt-4 divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
        <p className="px-4 py-2 text-[11px] uppercase tracking-wider text-zinc-500">YouTube Music</p>
        {items.map((item) => (
          <div
            key={`${item.kind}_${item.id}`}
            {...createCalmTapHandler(() => onOpenRemoteCollection(item))}
            role="button"
            tabIndex={0}
            className="flex items-center gap-3.5 px-4 py-3 cursor-pointer hover:bg-white/[0.04] transition-colors select-none touch-pan-y"
          >
            <CoverArt
              src={item.cover}
              alt={item.title}
              className="w-12 h-12"
              rounded={kind === 'artist' ? 'rounded-full' : 'rounded-lg'}
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-white truncate">{item.title}</p>
              <p className="text-xs text-zinc-400 mt-0.5 truncate">{item.subtitle}</p>
            </div>
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onToggleSubscribe(item); }}
              onTouchEnd={(e) => e.stopPropagation()}
              aria-label={subscribedIds.has(item.id) ? 'Unsubscribe' : 'Subscribe'}
              className={`shrink-0 h-9 px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 border ${
                subscribedIds.has(item.id)
                  ? 'bg-white/10 border-white/20 text-white'
                  : 'bg-white text-black border-white'
              }`}
            >
              {subscribedIds.has(item.id) ? <BellRing className="w-3.5 h-3.5" /> : <Bell className="w-3.5 h-3.5" />}
              {subscribedIds.has(item.id)
                ? (lang === 'es' ? 'Suscrito' : 'Subscribed')
                : (lang === 'es' ? 'Suscribirse' : 'Subscribe')}
            </button>
          </div>
        ))}
      </div>
    );
  };

  const chips: Array<{ id: SearchChip; label: string }> = [
    { id: 'all', label: translate(lang, 'all') },
    { id: 'tracks', label: translate(lang, 'tracks') },
    { id: 'albums', label: translate(lang, 'albums') },
    { id: 'artists', label: translate(lang, 'artists') },
    { id: 'playlists', label: translate(lang, 'playlists') },
  ];

  const qLower = String(query || '').trim().toLowerCase();
  const safeTracks = Array.isArray(tracks) ? tracks : [];
  const safePlaylists = Array.isArray(playlists) ? playlists : [];
  const matchedPlaylists = safePlaylists.filter(
    (p) => !qLower || String(p?.name || '').toLowerCase().includes(qLower)
  );

  const groupedArtists = useMemo(() => {
    const map = new Map<string, { name: string; tracks: Track[] }>();
    for (const t of safeTracks) {
      if (!t) continue;
      const name = String(t.artist || 'Unknown').trim() || 'Unknown';
      const key = name.toLowerCase();
      if (!map.has(key)) map.set(key, { name, tracks: [] });
      map.get(key)!.tracks.push(t);
    }
    return Array.from(map.values());
  }, [safeTracks]);

  const groupedAlbums = useMemo(() => {
    const map = new Map<string, { name: string; artist: string; tracks: Track[] }>();
    for (const t of safeTracks) {
      if (!t) continue;
      const alb = String(t.album || t.platform || 'Singles').trim() || 'Singles';
      const key = alb.toLowerCase();
      if (!map.has(key)) map.set(key, { name: alb, artist: String(t.artist || ''), tracks: [] });
      map.get(key)!.tracks.push(t);
    }
    return Array.from(map.values());
  }, [safeTracks]);

  return (
    <div className="space-y-6 pb-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
          {translate(lang, 'findMusic')}
        </h1>

        <button
          type="button"
          onClick={onOpenPlatformPicker}
          className="min-h-[40px] px-3.5 rounded-xl bg-zinc-900 border border-white/10 hover:border-white/20 text-xs font-semibold text-zinc-200 inline-flex items-center gap-2 self-start sm:self-auto whitespace-nowrap"
        >
          <Globe className="w-4 h-4" style={{ color: accentColor }} />
          <span>{translate(lang, 'platform')}: {String(platform || 'all').toUpperCase()}</span>
        </button>
      </div>

      {/* Search Input */}
      <div className="relative flex items-center">
        <Search className="w-5 h-5 text-zinc-400 absolute left-4 pointer-events-none" />
        <input
          type="text"
          value={inputQuery}
          onChange={(e) => setInputQuery(e.target.value)}
          onCompositionStart={() => setIsComposing(true)}
          onCompositionEnd={(e) => {
            setInputQuery(e.currentTarget.value);
            setIsComposing(false);
          }}
          placeholder={translate(lang, 'searchPlaceholder')}
          className="w-full h-12 pl-12 pr-12 rounded-2xl bg-[#121215] border border-white/[0.08] focus:border-white/30 focus:outline-none text-sm text-white placeholder:text-zinc-500"
          aria-label={translate(lang, 'search')}
        />
        {inputQuery && (
          <button
            type="button"
            onClick={() => {
              setInputQuery('');
              onQueryChange('');
            }}
            className="absolute right-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white"
            aria-label="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Segmented Filter Controls */}
      <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
        {chips.map((c) => {
          const active = activeChip === c.id;
          return (
            <button
              key={c.id}
              type="button"
              onClick={() => onChipChange(c.id)}
              className={`min-h-[38px] px-4 rounded-full text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                active ? 'bg-white text-black' : 'bg-[#121215] text-zinc-300 hover:text-white border border-white/[0.06]'
              }`}
            >
              {c.label}
            </button>
          );
        })}
      </div>

      {/* Results Area */}
      {isSearching && (
        <div className="py-6 text-center text-sm text-zinc-400">{translate(lang, 'searching')}</div>
      )}

      {activeChip === 'playlists' ? (
        matchedPlaylists.length === 0 ? (
          remoteCollections.some((c) => c.kind === 'playlist') ? (
            remoteSection('playlist')
          ) : (
            <div className="py-12 text-center text-sm text-zinc-500">{translate(lang, 'noResults')}</div>
          )
        ) : (
          <>
          <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
            {matchedPlaylists.map((pl) => (
              <div
                key={pl.id}
                {...createCalmTapHandler(() => onOpenCollection({ kind: 'playlist', playlistId: pl.id }))}
                role="button"
                tabIndex={0}
                className="flex items-center gap-3.5 px-4 py-3 cursor-pointer hover:bg-white/[0.04] transition-colors select-none touch-pan-y"
              >
                <CoverArt track={pl.tracks[0]} alt={pl.name} className="w-12 h-12" rounded="rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">{pl.name}</p>
                  <p className="text-xs text-zinc-400 mt-0.5">
                    {pl.tracks.length} {translate(lang, 'tracks')}
                  </p>
                </div>
              </div>
            ))}
          </div>
          {remoteSection('playlist')}
          </>
        )
      ) : activeChip === 'artists' ? (
        groupedArtists.length === 0 && !isSearching && !remoteCollections.some((c) => c.kind === 'artist') ? (
          <div className="py-16 text-center flex flex-col items-center gap-3 text-zinc-500">
            <User className="w-10 h-10 text-zinc-600" />
            <p className="text-sm">{translate(lang, 'noResults')}</p>
          </div>
        ) : (
          <>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {groupedArtists.map((art) => (
              <button
                key={`sr_art_${art.name}`}
                type="button"
                {...createCalmTapHandler(() =>
                  onOpenCollection({
                    kind: 'artist',
                    title: art.name,
                    cover: art.tracks[0]?.cover,
                    tracks: art.tracks,
                  })
                )}
                className="text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-colors select-none touch-pan-y"
              >
                <div className="aspect-square rounded-full overflow-hidden border border-white/10 mb-3 bg-zinc-950">
                  <CoverArt track={art.tracks[0]} alt={art.name} className="w-full h-full" rounded="rounded-full" />
                </div>
                <p className="text-sm font-semibold text-white truncate text-center">{art.name}</p>
                <p className="text-xs text-zinc-400 mt-0.5 font-mono-tabular text-center">
                  {art.tracks.length} {translate(lang, 'tracks')}
                </p>
              </button>
            ))}
          </div>
          {remoteSection('artist')}
          </>
        )
      ) : activeChip === 'albums' ? (
        groupedAlbums.length === 0 && !isSearching ? (
          <div className="py-16 text-center flex flex-col items-center gap-3 text-zinc-500">
            <Disc3 className="w-10 h-10 text-zinc-600" />
            <p className="text-sm">{translate(lang, 'noResults')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {groupedAlbums.map((alb) => (
              <button
                key={`sr_alb_${alb.name}`}
                type="button"
                {...createCalmTapHandler(() =>
                  onOpenCollection({
                    kind: 'album',
                    title: alb.name,
                    artist: alb.artist,
                    cover: alb.tracks[0]?.cover,
                    tracks: alb.tracks,
                  })
                )}
                className="text-left rounded-2xl bg-zinc-900/60 hover:bg-zinc-900 border border-white/5 hover:border-white/15 p-3 transition-colors select-none touch-pan-y"
              >
                <div className="aspect-square rounded-xl overflow-hidden border border-white/10 mb-3 bg-zinc-950">
                  <CoverArt track={alb.tracks[0]} alt={alb.name} className="w-full h-full" rounded="rounded-xl" />
                </div>
                <p className="text-sm font-semibold text-white truncate">{alb.name}</p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">{alb.artist}</p>
                <p className="text-[11px] text-zinc-500 mt-0.5 font-mono-tabular">
                  {alb.tracks.length} {translate(lang, 'tracks')}
                </p>
              </button>
            ))}
          </div>
        )
      ) : tracks.length === 0 && !isSearching ? (
        <div className="py-16 text-center flex flex-col items-center gap-3 text-zinc-500">
          <Disc3 className="w-10 h-10 text-zinc-600" />
          <p className="text-sm">{translate(lang, 'noResults')}</p>
        </div>
      ) : (
        <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
          {tracks.map((track, idx) => {
            const active = track.id === currentTrackId;
            return (
              <div
                key={`${track.id}_${idx}`}
                {...createCalmTapHandler(() => onPlayQueue(tracks, idx))}
                role="button"
                tabIndex={0}
                className={`flex items-center gap-3.5 px-4 py-2.5 cursor-pointer hover:bg-white/[0.04] transition-colors select-none touch-pan-y ${
                  active ? 'bg-white/[0.06]' : ''
                }`}
              >
                <CoverArt track={track} alt={track.title} className="w-12 h-12" rounded="rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate" style={active ? { color: accentColor } : undefined}>
                    {track.title}
                  </p>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    {track.artist || 'Unknown'}
                    {showPlatformTag ? ` · ${(track.platform === 'youtube' ? 'YT MUSIC' : String(track.platform || 'youtube').toUpperCase())}` : ''}
                    {track.album ? ` · ${track.album}` : ''}
                  </p>
                </div>
                <span className="text-xs font-mono-tabular text-zinc-500 hidden sm:inline shrink-0">
                  {track.duration > 0 ? formatTime(track.duration) : 'LIVE'}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartRadio(track);
                  }}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                  aria-label={`${translate(lang, 'startRadio')} · ${track.title}`}
                  title={translate(lang, 'startRadio')}
                >
                  <Radio className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenContext(track);
                  }}
                  className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                  aria-label="Track options"
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
