import React, { useMemo, useState } from 'react';
import { ChevronRight, Download, MoreVertical, Pause, Play, Radio, Shuffle } from 'lucide-react';
import { CoverArt } from './CoverArt';
import { DotMatrixCover } from './DotMatrixCover';
import { DotMatrixWave } from './DotMatrixWave';
import { COVER_ARTWORKS } from '../data/catalog';
import { formatTime, upgradeCoverUrl } from '../lib/importers';
import { translate } from '../i18n';
import type { Language, Track } from '../types';

interface HomeViewProps {
  lang: Language;
  allTracks: Track[];
  recentHistory: Track[];
  currentTrackId?: string;
  isPlaying: boolean;
  accentColor: string;
  tasteGenres: string[];
  onPlayQueue: (tracks: Track[], index: number) => void;
  onTogglePlay: () => void;
  onStartRadio: (track: Track) => void;
  onShuffleAllArtists?: () => void;
  onOpenContext: (track: Track) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  lang,
  allTracks,
  recentHistory,
  currentTrackId,
  isPlaying,
  accentColor,
  tasteGenres,
  onPlayQueue,
  onTogglePlay,
  onStartRadio,
  onShuffleAllArtists,
  onOpenContext,
}) => {
  const [recentPage, setRecentPage] = useState(0);

  const mixes = useMemo(() => {
    const preferredTracks = allTracks.filter((track) =>
      tasteGenres.some((genre) => (track.genre || '').toLowerCase().includes(genre.toLowerCase()))
    );
    const recommendationPool = preferredTracks.length ? preferredTracks : allTracks;
    const t0 = recommendationPool[0];
    const t1 = recommendationPool[1] || t0;
    const t2 = recommendationPool[2] || t0;
    const t3 = recommendationPool[3] || t0;

    return [
      {
        key: 'foryou',
        title: translate(lang, 'forYou'),
        leadArtist: t0?.artist || 'Nocturnal',
        secondArtist: t1?.artist || 'Synthwave',
        avatar1: t0?.cover || COVER_ARTWORKS.neonSynth,
        avatar2: t1?.cover || COVER_ARTWORKS.velvetEcho,
        extraCount: Math.max(0, recommendationPool.length - 2),
        cover: t0?.cover || COVER_ARTWORKS.neonSynth,
        tracks: recommendationPool,
      },
      {
        key: 'taste',
        title: translate(lang, 'tasteByTrack'),
        subtitle: t1 ? `${t1.artist} - ${t1.title}` : 'Radio Mix',
        cover: t1?.cover || COVER_ARTWORKS.velvetEcho,
        tracks: [...recommendationPool].reverse(),
      },
      {
        key: 'releases',
        title: translate(lang, 'releases'),
        subtitle: t2 ? `${t2.artist} - ${t2.title}` : 'New Rotation',
        cover: t2?.cover || COVER_ARTWORKS.lofiRain,
        tracks: [...recommendationPool].slice(0, 12),
      },
      {
        key: 'similar',
        title: translate(lang, 'similarTo'),
        subtitle: t3 ? `${t3.artist} - ${t3.title}` : 'Late Night',
        cover: t3?.cover || COVER_ARTWORKS.grooveRadio,
        tracks: [...recommendationPool].sort((a, b) => a.title.localeCompare(b.title)),
      },
    ];
  }, [allTracks, lang, tasteGenres]);

  const recentPool = useMemo(
    () => (recentHistory.length ? recentHistory : allTracks).slice(0, 20),
    [recentHistory, allTracks]
  );

  const pageSize = 4;
  const totalPages = Math.max(1, Math.min(6, Math.ceil(recentPool.length / pageSize)));
  const safePage = recentPage % totalPages;
  const visibleRecent = recentPool.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const handleHeroPlay = () => {
    if (currentTrackId) {
      onTogglePlay();
    } else if (allTracks.length) {
      onPlayQueue(allTracks, 0);
    }
  };

  return (
    <div className="space-y-8 pb-6">
      {/* Top-Left App Title (Mobile) */}
      <div className="lg:hidden flex items-center justify-between pt-2 pl-0.5">
        <span className="font-display text-2xl font-extrabold tracking-tight text-white">Melodic</span>
      </div>

      {/* Hero Dot-Matrix Wave + My Vibe CTA */}
      <section className="pt-1 sm:pt-4">
        <div className="relative flex items-center justify-center">
          <DotMatrixWave
            isPlaying={isPlaying}
            accentColor={accentColor}
            className="w-full max-w-[380px] sm:max-w-[460px] h-52 sm:h-64"
          />
        </div>

        <div className="mt-4 flex items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-[28px] sm:text-4xl font-extrabold leading-[1.08] tracking-tight text-white [text-wrap:balance] max-w-md">
              {translate(lang, 'homeGreeting')}
            </h1>
            <p className="text-sm sm:text-base text-zinc-400 font-medium mt-1.5">
              {translate(lang, 'homeGreetingSub')}
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            {onShuffleAllArtists && (
              <button
                type="button"
                onClick={onShuffleAllArtists}
                className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-transform active:scale-95"
                aria-label={lang === 'es' ? 'Aleatorio todos los artistas' : 'Shuffle all artists'}
                title={lang === 'es' ? 'Aleatorio · Todos mis artistas' : 'Shuffle · All my artists'}
              >
                <Shuffle className="w-5 h-5" />
              </button>
            )}

            <button
              type="button"
              onClick={handleHeroPlay}
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-white text-black flex items-center justify-center shrink-0 shadow-[0_8px_28px_rgba(255,255,255,0.18)] transition-transform active:scale-95 hover:scale-[1.03]"
              aria-label={isPlaying ? 'Pause' : translate(lang, 'playAll')}
            >
              {isPlaying ? (
                <Pause className="w-6 h-6 fill-current" />
              ) : (
                <Play className="w-6 h-6 fill-current ml-0.5" />
              )}
            </button>
          </div>
        </div>
      </section>

      {/* Dot-Matrix Halftone Mix Cards */}
      <section>
        <div className="flex gap-3.5 overflow-x-auto pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-4">
          {mixes.map((mix) => (
            <button
              key={mix.key}
              type="button"
              onClick={() => mix.tracks.length && onPlayQueue(mix.tracks, 0)}
              className="group text-left w-[56%] sm:w-[44%] lg:w-auto shrink-0 snap-start focus:outline-none"
            >
              <div className="relative h-36 sm:h-40 rounded-2xl overflow-hidden bg-[#0a0a0c] border border-white/[0.06] mb-2.5">
                <DotMatrixCover
                  src={mix.cover}
                  alt={mix.title}
                  className="w-full h-full transition-transform duration-300 group-hover:scale-[1.03]"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/35 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-end p-2.5">
                  <span className="w-9 h-9 rounded-full bg-white text-black flex items-center justify-center shadow-lg">
                    <Play className="w-4 h-4 fill-current ml-0.5" />
                  </span>
                </div>
              </div>

              <h2 className="font-display text-[17px] font-bold text-white truncate">
                {mix.title}
              </h2>

              {'leadArtist' in mix ? (
                <div className="mt-1 space-y-0.5">
                  <div className="flex items-center gap-1.5 text-xs text-zinc-400 truncate">
                    <img
                      src={upgradeCoverUrl(mix.avatar1)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 rounded-full object-cover shrink-0"
                    />
                    <span className="truncate">{mix.leadArtist},</span>
                    <img
                      src={upgradeCoverUrl(mix.avatar2)}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 rounded-full object-cover shrink-0"
                    />
                  </div>
                  <p className="text-xs text-zinc-400 truncate">
                    {mix.secondArtist}
                    {(mix.extraCount ?? 0) > 0
                      ? lang === 'es'
                        ? ` y ${mix.extraCount} más`
                        : ` and ${mix.extraCount} more`
                      : ''}
                  </p>
                </div>
              ) : (
                <p className="text-xs text-zinc-400 truncate mt-1">{mix.subtitle}</p>
              )}
            </button>
          ))}
        </div>
      </section>

      {/* Recent Section Header + Pager Dots + Clean Rows */}
      <section>
        <div className="flex items-center justify-between mb-3.5">
          <button
            type="button"
            onClick={() => setRecentPage((p) => (p + 1) % totalPages)}
            className="inline-flex items-center gap-1 font-display text-2xl font-bold text-white tracking-tight hover:opacity-85 transition-opacity"
          >
            <span>{translate(lang, 'recent')}</span>
            <ChevronRight className="w-5 h-5 text-zinc-400" />
          </button>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5" aria-label="Recent pages">
              {Array.from({ length: totalPages }).map((_, idx) => {
                const active = idx === safePage;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setRecentPage(idx)}
                    aria-label={`Page ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      active ? 'w-4 bg-white' : 'w-1.5 bg-white/30 hover:bg-white/50'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1">
          {visibleRecent.map((track, idx) => {
            const active = track.id === currentTrackId;
            return (
              <div
                key={`rec_${track.id}`}
                onClick={() => onPlayQueue(visibleRecent, idx)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onPlayQueue(visibleRecent, idx);
                  }
                }}
                className={`flex items-center gap-3.5 py-2 px-1.5 -mx-1.5 rounded-2xl cursor-pointer transition-colors hover:bg-white/[0.04] ${
                  active ? 'bg-white/[0.06]' : ''
                }`}
              >
                <CoverArt track={track} alt={track.title} className="w-12 h-12 shrink-0" rounded="rounded-xl" />

                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 min-w-0">
                    {track.platform === 'local' || track.youtubeId ? (
                      <Download className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                    ) : null}
                    <p
                      className="text-[15px] font-semibold text-white truncate"
                      style={active ? { color: accentColor } : undefined}
                    >
                      {track.title}
                    </p>
                  </div>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">{track.artist}</p>
                </div>

                <span className="text-xs font-mono-tabular text-zinc-400 shrink-0 hidden sm:inline">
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
      </section>
    </div>
  );
};
