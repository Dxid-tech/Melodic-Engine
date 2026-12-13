import React from 'react';
import { Disc3, Globe, MoreVertical, Radio, Search, X } from 'lucide-react';
import { CoverArt } from './CoverArt';
import { formatTime } from '../lib/importers';
import { translate } from '../i18n';
import type { Language, PlatformId, Playlist, SearchChip, Track } from '../types';

interface SearchViewProps {
  lang: Language;
  query: string;
  platform: PlatformId;
  activeChip: SearchChip;
  isSearching: boolean;
  tracks: Track[];
  playlists: Playlist[];
  currentTrackId?: string;
  showPlatformTag: boolean;
  accentColor: string;
  onQueryChange: (q: string) => void;
  onChipChange: (chip: SearchChip) => void;
  onOpenPlatformPicker: () => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onStartRadio: (track: Track) => void;
  onOpenPlaylist: (playlist: Playlist) => void;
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
  currentTrackId,
  showPlatformTag,
  accentColor,
  onQueryChange,
  onChipChange,
  onOpenPlatformPicker,
  onPlayQueue,
  onStartRadio,
  onOpenPlaylist,
  onOpenContext,
}) => {
  const chips: Array<{ id: SearchChip; label: string }> = [
    { id: 'all', label: translate(lang, 'all') },
    { id: 'tracks', label: translate(lang, 'tracks') },
    { id: 'albums', label: translate(lang, 'albums') },
    { id: 'artists', label: translate(lang, 'artists') },
    { id: 'playlists', label: translate(lang, 'playlists') },
  ];

  const qLower = query.trim().toLowerCase();
  const matchedPlaylists = playlists.filter((p) => !qLower || p.name.toLowerCase().includes(qLower));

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
          <span>{translate(lang, 'platform')}: {platform.toUpperCase()}</span>
        </button>
      </div>

      {/* Search Input */}
      <div className="relative flex items-center">
        <Search className="w-5 h-5 text-zinc-400 absolute left-4 pointer-events-none" />
        <input
          type="text"
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder={translate(lang, 'searchPlaceholder')}
          className="w-full h-12 pl-12 pr-12 rounded-2xl bg-[#121215] border border-white/[0.08] focus:border-white/30 focus:outline-none text-sm text-white placeholder:text-zinc-500"
          aria-label={translate(lang, 'search')}
        />
        {query && (
          <button
            type="button"
            onClick={() => onQueryChange('')}
            className="absolute right-2 min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg text-zinc-400 hover:text-white"
            aria-label="Clear search"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Segmented Filter Controls */}
      <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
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
          <div className="py-12 text-center text-sm text-zinc-500">{translate(lang, 'noResults')}</div>
        ) : (
          <div className="divide-y divide-white/[0.05] rounded-2xl bg-[#0e0e10] border border-white/[0.06] overflow-hidden">
            {matchedPlaylists.map((pl) => (
              <div
                key={pl.id}
                onClick={() => onOpenPlaylist(pl)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onOpenPlaylist(pl);
                  }
                }}
                className="flex items-center gap-3.5 px-4 py-3 cursor-pointer hover:bg-white/[0.04] transition-colors"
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
                onClick={() => onPlayQueue(tracks, idx)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPlayQueue(tracks, idx);
                  }
                }}
                className={`flex items-center gap-3.5 px-4 py-2.5 cursor-pointer hover:bg-white/[0.04] transition-colors ${
                  active ? 'bg-white/[0.06]' : ''
                }`}
              >
                <CoverArt track={track} alt={track.title} className="w-12 h-12" rounded="rounded-lg" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold truncate" style={active ? { color: accentColor } : undefined}>
                    {track.title}
                  </p>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">
                    {track.artist}
                    {showPlatformTag ? ` · ${track.platform.toUpperCase()}` : ''}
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
