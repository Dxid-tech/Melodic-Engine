import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronRight, Download, Heart, ImagePlus, MoreVertical, Pause, Play, Radio, RotateCcw, Shuffle, Trash2 } from 'lucide-react';
import { CoverArt } from './CoverArt';
import { DotMatrixCover } from './DotMatrixCover';
import { DotMatrixWave } from './DotMatrixWave';
import { COVER_ARTWORKS } from '../data/catalog';
import { formatTime, upgradeCoverUrl } from '../lib/importers';
import { createCalmTapHandler } from '../lib/touchGuard';
import { resolveLanguage, translate } from '../i18n';
import type { HomeSourceFilter, Language, RemoteCollection, Track } from '../types';

interface HomeViewProps {
  lang: Language;
  allTracks: Track[];
  recentHistory: Track[];
  likedTrackIds: Set<string>;
  playCounts: Record<string, number>;
  sourceFilter: HomeSourceFilter;
  usePreviousUi?: boolean;
  reduceEffects?: boolean;
  currentTrackId?: string;
  isPlaying: boolean;
  accentColor: string;
  tasteGenres: string[];
  onChangeSourceFilter: (f: HomeSourceFilter) => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onTogglePlay: () => void;
  onStartRadio: (track: Track) => void;
  onShuffleAllArtists?: () => void;
  onOpenFavorites: () => void;
  onOpenMix?: (mix: { title: string; subtitle?: string; cover?: string; tracks: Track[] }) => void;
  onSeeAllLibrary: (subtab?: 'songs' | 'favorites') => void;
  onOpenContext: (track: Track) => void;
  subscriptions?: RemoteCollection[];
  onOpenSubscription?: (item: RemoteCollection) => void;
  homeHeroImage?: string;
  youtubeActive?: boolean;
  customBgActive?: boolean;
  onUploadHomeHero?: (file: File) => void;
  onResetHomeHero?: () => void;
  onUploadCustomBg?: (file: File) => void;
  onClearCustomBg?: () => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  lang,
  allTracks,
  recentHistory,
  likedTrackIds,
  playCounts,
  sourceFilter,
  usePreviousUi = false,
  reduceEffects = false,
  currentTrackId,
  isPlaying,
  accentColor,
  tasteGenres,
  onChangeSourceFilter,
  onPlayQueue,
  onTogglePlay,
  onStartRadio,
  onShuffleAllArtists,
  onOpenFavorites,
  onOpenMix,
  onSeeAllLibrary,
  onOpenContext,
  homeHeroImage,
  subscriptions = [],
  onOpenSubscription,
  youtubeActive = false,
  customBgActive = false,
  onUploadHomeHero,
  onResetHomeHero,
  onUploadCustomBg,
  onClearCustomBg,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [recentPage, setRecentPage] = useState(0);
  const [heroMenuOpen, setHeroMenuOpen] = useState(false);
  const heroMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!heroMenuOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      if (heroMenuRef.current && !heroMenuRef.current.contains(e.target as Node)) {
        setHeroMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [heroMenuOpen]);

  const isLocalTrack = (t: Track) => t.platform === 'local' || t.src.startsWith('offline://') || t.src.startsWith('blob:');

  const filteredPool = useMemo(() => {
    if (sourceFilter === 'local') {
      const locals = allTracks.filter(isLocalTrack);
      return locals;
    }
    if (sourceFilter === 'network') {
      return allTracks.filter((t) => !isLocalTrack(t));
    }
    return allTracks;
  }, [allTracks, sourceFilter]);

  const effectivePool = filteredPool.length ? filteredPool : allTracks;

  const mixes = useMemo(() => {
    const preferredTracks = effectivePool.filter((track) =>
      tasteGenres.some((genre) => (track.genre || '').toLowerCase().includes(genre.toLowerCase()))
    );
    const recommendationPool = preferredTracks.length ? preferredTracks : effectivePool;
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
  }, [effectivePool, lang, tasteGenres]);

  const recentPool = useMemo(() => {
    const base = recentHistory.length ? recentHistory : effectivePool;
    if (sourceFilter === 'local') {
      const locals = base.filter(isLocalTrack);
      return (locals.length ? locals : effectivePool).slice(0, 20);
    }
    if (sourceFilter === 'network') {
      const net = base.filter((t) => !isLocalTrack(t));
      return (net.length ? net : effectivePool).slice(0, 20);
    }
    return base.slice(0, 20);
  }, [recentHistory, effectivePool, sourceFilter]);

  const recentlyAddedPool = useMemo(() => {
    return [...effectivePool]
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
      .slice(0, 12);
  }, [effectivePool]);

  const mostPlayedPool = useMemo(() => {
    return [...effectivePool]
      .sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0))
      .slice(0, 12);
  }, [effectivePool, playCounts]);

  const pageSize = 4;
  const totalPages = Math.max(1, Math.min(6, Math.ceil(recentPool.length / pageSize)));
  const safePage = recentPage % totalPages;
  const visibleRecent = recentPool.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const handleHeroPlay = () => {
    if (currentTrackId) {
      onTogglePlay();
    } else if (effectivePool.length) {
      onPlayQueue(effectivePool, 0);
    }
  };

  const handleShuffleQuick = () => {
    if (onShuffleAllArtists && sourceFilter !== 'local') {
      onShuffleAllArtists();
      return;
    }
    if (effectivePool.length) {
      const copy = [...effectivePool].sort(() => Math.random() - 0.5);
      onPlayQueue(copy, 0);
    }
  };

  const HorizontalCardRail = ({
    title,
    tracks,
    onSeeAll,
  }: {
    title: string;
    tracks: Track[];
    onSeeAll: () => void;
  }) => {
    if (!tracks.length) return null;
    return (
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">{title}</h2>
          <button
            type="button"
            onClick={onSeeAll}
            className="text-xs font-semibold text-zinc-400 hover:text-white transition-colors"
          >
            {translate(lang, 'seeAll')}
          </button>
        </div>
        <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0 touch-pan-x touch-pan-y">
          {tracks.map((tr, idx) => {
            const active = tr.id === currentTrackId;
            return (
              <div
                key={`${title}_${tr.id}_${idx}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onPlayQueue(tracks, idx))}
                className="w-32 sm:w-36 shrink-0 snap-start rounded-2xl bg-zinc-900/65 hover:bg-zinc-900 border border-white/[0.06] p-2 transition-colors cursor-pointer group select-none touch-pan-x touch-pan-y"
              >
                <div className="aspect-square rounded-xl overflow-hidden mb-2 relative">
                  <CoverArt track={tr} alt={tr.title} className="w-full h-full" rounded="rounded-xl" />
                  <span className="absolute right-1.5 bottom-1.5 w-7 h-7 rounded-full bg-black/75 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </span>
                </div>
                <p
                  className="text-xs font-semibold text-white truncate"
                  style={active ? { color: accentColor } : undefined}
                >
                  {tr.title}
                </p>
                <p className="text-[11px] text-zinc-400 truncate mt-0.5">{tr.artist}</p>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-5 sm:space-y-6 pb-6 min-w-0 max-w-full overflow-x-hidden">
      {/* Top Bar: App Title + Local / Network Source Toggle */}
      <div className="flex items-center justify-between gap-2 pt-1 pl-0.5 min-w-0">
        <div className="min-w-0">
          <span className="font-display text-2xl font-extrabold tracking-tight text-white truncate block">
            Melodic
          </span>
          <p className="text-[11px] text-zinc-400 lg:hidden">{es ? 'Reproductor de audio' : 'Music Player'}</p>
        </div>

        <div
          className="inline-flex items-center p-1 rounded-full bg-zinc-900/90 border border-white/10 shrink-0"
          role="group"
          aria-label="Source filter"
        >
          {(
            [
              ['all', translate(lang, 'all')],
              ['local', translate(lang, 'local')],
              ['network', translate(lang, 'network')],
            ] as const
          ).map(([id, label]) => {
            const active = sourceFilter === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => onChangeSourceFilter(id)}
                className={`px-2.5 sm:px-3 py-1 rounded-full text-xs font-semibold transition-colors whitespace-nowrap ${
                  active ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                }`}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {sourceFilter === 'local' && filteredPool.length === 0 && (
        <div className="rounded-2xl bg-zinc-900/70 border border-white/10 px-4 py-3 text-xs text-zinc-400">
          {es
            ? 'Aún no hay archivos locales importados — mostrando todo tu catálogo.'
            : 'No local files imported yet — showing full catalog.'}
        </div>
      )}

      {/* Quick Shuffle & Favorites Cards */}
      <div className="grid grid-cols-2 gap-3 select-none">
        <button
          type="button"
          {...createCalmTapHandler(handleShuffleQuick)}
          className="h-14 px-4 rounded-2xl bg-zinc-900/80 hover:bg-zinc-900 border border-white/[0.08] flex items-center gap-3 text-left transition-colors touch-pan-y"
        >
          <Shuffle className="w-4 h-4 text-white shrink-0" />
          <span className="text-sm font-semibold text-white truncate">{translate(lang, 'shuffle')}</span>
        </button>

        <button
          type="button"
          {...createCalmTapHandler(onOpenFavorites)}
          className="h-14 px-4 rounded-2xl bg-zinc-900/80 hover:bg-zinc-900 border border-white/[0.08] flex items-center justify-between gap-2 text-left transition-colors touch-pan-y"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Heart className="w-4 h-4 text-white fill-white shrink-0" />
            <span className="text-sm font-semibold text-white truncate">{translate(lang, 'favorites')}</span>
          </div>
          {likedTrackIds.size > 0 && (
            <span className="text-xs font-mono-tabular text-zinc-400 shrink-0">{likedTrackIds.size}</span>
          )}
        </button>
      </div>

      {/* Hero Visual (Wider Custom Image/GIF or Dot-Matrix Wave) + My Vibe CTA */}
      {!usePreviousUi && (
        <section className="pt-1 sm:pt-2">
          {(!reduceEffects || Boolean(homeHeroImage) || youtubeActive) && (
            <div className="relative flex items-center justify-center w-full">
              {youtubeActive ? (
                <div
                  id="melodic-yt-home-target"
                  className="w-full max-w-[520px] min-h-[200px] aspect-video bg-black"
                  aria-label={es ? 'Vídeo en reproducción' : 'Video playback'}
                />
              ) : homeHeroImage ? (
                <div className="relative w-full h-64 sm:h-80 md:h-96 rounded-3xl overflow-hidden border border-white/10 bg-zinc-950 shadow-2xl">
                  <img
                    src={homeHeroImage}
                    alt=""
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div
                    className="absolute inset-0 bg-gradient-to-t from-black/50 via-transparent to-black/20 pointer-events-none"
                    aria-hidden="true"
                  />
                </div>
              ) : (
                <DotMatrixWave
                  isPlaying={isPlaying}
                  accentColor={accentColor}
                  className="w-full max-w-[440px] sm:max-w-[520px] h-52 sm:h-64"
                />
              )}

              {!youtubeActive && (onUploadHomeHero || onUploadCustomBg) && (
                <div ref={heroMenuRef} className="absolute top-3 right-3 z-20">
                  <button
                    type="button"
                    onClick={() => setHeroMenuOpen((v) => !v)}
                    className="w-9 h-9 rounded-full bg-black/50 hover:bg-black/75 backdrop-blur-md border border-white/15 text-zinc-100 flex items-center justify-center transition-colors shadow-lg"
                    aria-label={es ? 'Opciones de imagen y fondo' : 'Image and wallpaper options'}
                    aria-expanded={heroMenuOpen}
                  >
                    <MoreVertical className="w-4 h-4" />
                  </button>

                  {heroMenuOpen && (
                    <div className="absolute right-0 mt-2 w-60 rounded-2xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-0.5 z-30">
                      {onUploadHomeHero && (
                        <label className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 cursor-pointer transition-colors">
                          <ImagePlus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                          <span className="truncate">
                            {es ? 'Cambiar imagen / GIF principal' : 'Change home image / GIF'}
                          </span>
                          <input
                            type="file"
                            accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              setHeroMenuOpen(false);
                              if (file) onUploadHomeHero(file);
                            }}
                          />
                        </label>
                      )}

                      {onUploadCustomBg && (
                        <label className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 cursor-pointer transition-colors">
                          <ImagePlus className="w-4 h-4 shrink-0 text-zinc-300" />
                          <span className="truncate">
                            {es ? 'Subir fondo de pantalla amplio' : 'Upload full screen wallpaper'}
                          </span>
                          <input
                            type="file"
                            accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              setHeroMenuOpen(false);
                              if (file) onUploadCustomBg(file);
                            }}
                          />
                        </label>
                      )}

                      {homeHeroImage && onResetHomeHero && (
                        <button
                          type="button"
                          onClick={() => {
                            setHeroMenuOpen(false);
                            onResetHomeHero();
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-zinc-300 flex items-center gap-2.5 text-left transition-colors"
                        >
                          <RotateCcw className="w-4 h-4 shrink-0 text-zinc-400" />
                          <span className="truncate">
                            {es ? 'Restaurar onda original' : 'Restore default wave'}
                          </span>
                        </button>
                      )}

                      {customBgActive && onClearCustomBg && (
                        <button
                          type="button"
                          onClick={() => {
                            setHeroMenuOpen(false);
                            onClearCustomBg();
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2.5 text-left transition-colors"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            {es ? 'Quitar fondo de pantalla' : 'Remove wallpaper'}
                          </span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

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
                  aria-label={es ? 'Aleatorio todos los artistas' : 'Shuffle all artists'}
                  title={es ? 'Aleatorio · Todos mis artistas' : 'Shuffle · All my artists'}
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
      )}

      {/* Dot-Matrix Halftone Mix Cards */}
      {!usePreviousUi && (
        <section>
          <div className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-4 touch-pan-x touch-pan-y">
            {mixes.map((mix) => {
              const subtitleText =
                'leadArtist' in mix
                  ? `${mix.leadArtist}, ${mix.secondArtist}`
                  : mix.subtitle;
              const handleMixCardTap = () => {
                if (!mix.tracks.length) return;
                if (onOpenMix) {
                  onOpenMix({
                    title: mix.title,
                    subtitle: subtitleText,
                    cover: mix.cover,
                    tracks: mix.tracks,
                  });
                } else {
                  onPlayQueue(mix.tracks, 0);
                }
              };
              return (
                <div
                  key={mix.key}
                  role="button"
                  tabIndex={0}
                  {...createCalmTapHandler(handleMixCardTap)}
                  className="group text-left w-[56%] sm:w-[44%] lg:w-auto shrink-0 snap-start focus:outline-none select-none touch-pan-x touch-pan-y cursor-pointer"
                >
                  <div className="relative h-36 sm:h-40 rounded-2xl overflow-hidden bg-[#0a0a0c] border border-white/[0.06] mb-2.5">
                    <DotMatrixCover
                      src={mix.cover}
                      alt={mix.title}
                      className="w-full h-full"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (mix.tracks.length) onPlayQueue(mix.tracks, 0);
                      }}
                      className="absolute right-2.5 bottom-2.5 w-9 h-9 rounded-full bg-white/95 text-black flex items-center justify-center shadow-lg transition-colors hover:bg-white"
                      aria-label={`${translate(lang, 'playAll')} · ${mix.title}`}
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </button>
                  </div>

                  <h2 className="font-display text-[17px] font-bold text-white truncate">{mix.title}</h2>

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
                          ? es
                            ? ` y ${mix.extraCount} más`
                            : ` and ${mix.extraCount} more`
                          : ''}
                      </p>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-400 truncate mt-1">{mix.subtitle}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {subscriptions.length > 0 && (
        <section>
          <h2 className="font-display text-2xl font-bold text-white mb-3">
            {lang === 'es' ? 'Suscripciones' : 'Subscriptions'}
          </h2>
          <div className="flex gap-3 overflow-x-auto pb-2 -mx-4 px-4 snap-x">
            {subscriptions.map((sub) => (
              <button
                key={`${sub.kind}_${sub.id}`}
                type="button"
                onClick={() => onOpenSubscription?.(sub)}
                className="shrink-0 w-28 text-left snap-start"
              >
                <CoverArt
                  src={sub.cover}
                  alt={sub.title}
                  className="w-28 h-28"
                  rounded={sub.kind === 'artist' ? 'rounded-full' : 'rounded-xl'}
                />
                <p className="text-xs font-semibold text-white truncate mt-2 text-center">{sub.title}</p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Recently Added, Recently Played & Most Played Horizontal Carousels (Screenshot 11) */}
      <HorizontalCardRail
        title={translate(lang, 'recentlyAdded')}
        tracks={recentlyAddedPool}
        onSeeAll={() => onSeeAllLibrary('songs')}
      />

      <HorizontalCardRail
        title={translate(lang, 'recentlyPlayed')}
        tracks={recentPool.slice(0, 12)}
        onSeeAll={() => onSeeAllLibrary('songs')}
      />

      <HorizontalCardRail
        title={translate(lang, 'mostPlayed')}
        tracks={mostPlayedPool}
        onSeeAll={() => onSeeAllLibrary('songs')}
      />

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
                {...createCalmTapHandler(() => onPlayQueue(visibleRecent, idx))}
                role="button"
                tabIndex={0}
                className={`flex items-center gap-3.5 py-2 px-1.5 -mx-1.5 rounded-2xl cursor-pointer transition-colors hover:bg-white/[0.04] select-none touch-pan-y ${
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
