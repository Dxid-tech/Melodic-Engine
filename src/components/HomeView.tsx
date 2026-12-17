import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Disc3,
  Download,
  Heart,
  ImagePlus,
  MoreVertical,
  Pause,
  Play,
  Radio,
  RotateCcw,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { COVER_ARTWORKS } from '../data/catalog';
import { formatTime, resolveTrackCover, upgradeCoverUrl } from '../lib/importers';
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
  currentTrack?: Track | null;
  currentTrackId?: string;
  isPlaying: boolean;
  accentColor: string;
  tasteGenres: string[];
  onChangeSourceFilter: (f: HomeSourceFilter) => void;
  onPlayQueue: (tracks: Track[], index: number) => void;
  onTogglePlay: () => void;
  onToggleLike?: (track: Track) => void;
  onOpenPlayer?: () => void;
  onOpenSettings?: () => void;
  eqEnabled?: boolean;
  onOpenEq?: () => void;
  onStartRadio: (track: Track) => void;
  onShuffleAllArtists?: () => void;
  onOpenFavorites: () => void;
  onOpenMix?: (mix: { title: string; subtitle?: string; cover?: string; tracks: Track[] }) => void;
  onSeeAllLibrary: (subtab?: 'songs' | 'favorites') => void;
  onOpenContext: (track: Track) => void;
  subscriptions?: RemoteCollection[];
  onOpenSubscription?: (item: RemoteCollection) => void;
  homeHeroImage?: string;
  homeHeaderImage?: string;
  youtubeActive?: boolean;
  customBgActive?: boolean;
  onUploadHomeHero?: (file: File) => void;
  onResetHomeHero?: () => void;
  onUploadHomeHeader?: (file: File) => void;
  onClearHomeHeader?: () => void;
  onUploadCustomBg?: (file: File) => void;
  onClearCustomBg?: () => void;
}

const MixCoverCollage: React.FC<{
  tracks: Track[];
  fallbackCover: string;
  title: string;
}> = ({ tracks, fallbackCover, title }) => {
  const uniqueCovers = useMemo(() => {
    const seen = new Set<string>();
    const out: { track?: Track; cover: string }[] = [];
    for (const tr of tracks) {
      const c = resolveTrackCover(tr);
      if (c && !seen.has(c)) {
        seen.add(c);
        out.push({ track: tr, cover: c });
      }
      if (out.length >= 4) break;
    }
    return out;
  }, [tracks]);

  if (uniqueCovers.length >= 4) {
    return (
      <div className="grid grid-cols-2 grid-rows-2 w-full h-full">
        {uniqueCovers.slice(0, 4).map((item, idx) => (
          <CoverArt
            key={`${title}_collage_${idx}`}
            track={item.track}
            src={item.cover}
            alt={title}
            className="w-full h-full"
            rounded="rounded-none"
          />
        ))}
      </div>
    );
  }

  return (
    <CoverArt
      track={tracks[0]}
      src={uniqueCovers[0]?.cover || fallbackCover}
      alt={title}
      className="w-full h-full"
      rounded="rounded-none"
    />
  );
};

export const HomeView: React.FC<HomeViewProps> = ({
  lang,
  allTracks,
  recentHistory,
  likedTrackIds,
  playCounts,
  sourceFilter,
  usePreviousUi = false,
  reduceEffects = false,
  currentTrack = null,
  currentTrackId,
  isPlaying,
  accentColor,
  tasteGenres,
  onChangeSourceFilter,
  onPlayQueue,
  onTogglePlay,
  onToggleLike,
  onOpenPlayer,
  onOpenSettings,
  eqEnabled = false,
  onOpenEq,
  onStartRadio,
  onShuffleAllArtists,
  onOpenFavorites,
  onOpenMix,
  onSeeAllLibrary,
  onOpenContext,
  homeHeroImage,
  homeHeaderImage,
  subscriptions = [],
  onOpenSubscription,
  youtubeActive = false,
  customBgActive = false,
  onUploadHomeHero,
  onResetHomeHero,
  onUploadHomeHeader,
  onClearHomeHeader,
  onUploadCustomBg,
  onClearCustomBg,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [recentPage, setRecentPage] = useState(0);
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!headerMenuOpen) return;
    const onOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node;
      if (headerMenuRef.current && !headerMenuRef.current.contains(target)) {
        setHeaderMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('touchstart', onOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('touchstart', onOutside);
    };
  }, [headerMenuOpen]);

  const isLocalTrack = (t: Track) =>
    t.platform === 'local' || t.src.startsWith('offline://') || t.src.startsWith('blob:');

  const filteredPool = useMemo(() => {
    if (sourceFilter === 'local') {
      return allTracks.filter(isLocalTrack);
    }
    if (sourceFilter === 'network') {
      return allTracks.filter((t) => !isLocalTrack(t));
    }
    return allTracks;
  }, [allTracks, sourceFilter]);

  const effectivePool = filteredPool.length ? filteredPool : allTracks;

  const availableGenres = useMemo(
    () => ['Dark', 'Techno', 'Progressive', 'House', 'Indie', 'Remember'],
    []
  );

  const matchesHomeChip = (t: Track, chip: string): boolean => {
    if (chip === 'all') return true;
    const hay = `${t.genre || ''} ${t.title || ''} ${t.album || ''} ${t.artist || ''}`.toLowerCase();
    const key = chip.toLowerCase();
    if (hay.includes(key)) return true;
    const aliases: Record<string, string[]> = {
      dark: ['dark', 'synthwave', 'nocturne', 'night', 'midnight', 'ambient', 'velvet'],
      techno: ['techno', 'electronic', 'pulse', 'oscillator', 'rave'],
      progressive: ['progressive', 'synth', 'downtempo', 'trance', 'melodic'],
      house: ['house', 'deep house', 'nu-disco', 'disco', 'groove'],
      indie: ['indie', 'lo-fi', 'lofi', 'chill', 'pop', 'r&b'],
      remember: ['remember', '198', '199', '200', 'retro', 'classic', 'scarface'],
    };
    return (aliases[key] || [key]).some((term) => hay.includes(term));
  };

  useEffect(() => {
    if (selectedGenre !== 'all' && !availableGenres.includes(selectedGenre)) {
      setSelectedGenre('all');
    }
  }, [availableGenres, selectedGenre]);

  const genreFilteredPool = useMemo(() => {
    if (selectedGenre === 'all') return effectivePool;
    const matched = effectivePool.filter((t) => matchesHomeChip(t, selectedGenre));
    return matched.length ? matched : effectivePool;
  }, [effectivePool, selectedGenre]);

  const activeOrFeaturedTrack = useMemo(() => {
    if (currentTrack) return currentTrack;
    if (currentTrackId) {
      const found =
        allTracks.find((t) => t.id === currentTrackId) ||
        recentHistory.find((t) => t.id === currentTrackId);
      if (found) return found;
    }
    return genreFilteredPool[0] || recentHistory[0] || allTracks[0] || null;
  }, [currentTrack, currentTrackId, allTracks, recentHistory, genreFilteredPool]);

  const heroBackdropUrl = useMemo(() => {
    if (homeHeroImage) return homeHeroImage;
    if (activeOrFeaturedTrack) {
      const resolved = resolveTrackCover(activeOrFeaturedTrack);
      if (resolved) return upgradeCoverUrl(resolved);
    }
    return COVER_ARTWORKS.neonSynth;
  }, [homeHeroImage, activeOrFeaturedTrack]);

  const speedDialTracks = useMemo(() => {
    const merged: Track[] = [];
    const seen = new Set<string>();
    const pushIfNew = (list: Track[]) => {
      for (const tr of list) {
        if (!tr || seen.has(tr.id)) continue;
        if (sourceFilter === 'local' && !isLocalTrack(tr)) continue;
        if (sourceFilter === 'network' && isLocalTrack(tr)) continue;
        if (selectedGenre !== 'all' && !matchesHomeChip(tr, selectedGenre)) {
          continue;
        }
        seen.add(tr.id);
        merged.push(tr);
        if (merged.length >= 6) return;
      }
    };
    const likedTracks = allTracks.filter((t) => likedTrackIds.has(t.id));
    pushIfNew(recentHistory);
    pushIfNew(likedTracks);
    pushIfNew(genreFilteredPool);
    if (merged.length < 6) {
      for (const tr of effectivePool) {
        if (!seen.has(tr.id)) {
          seen.add(tr.id);
          merged.push(tr);
          if (merged.length >= 6) break;
        }
      }
    }
    return merged.slice(0, 6);
  }, [allTracks, recentHistory, likedTrackIds, genreFilteredPool, effectivePool, sourceFilter, selectedGenre]);

  const mixes = useMemo(() => {
    const preferredTracks = genreFilteredPool.filter((track) =>
      tasteGenres.some((genre) => (track.genre || '').toLowerCase().includes(genre.toLowerCase()))
    );
    const recommendationPool = preferredTracks.length ? preferredTracks : genreFilteredPool;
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
        subtitle: t1 ? `${t1.artist} · ${t1.title}` : 'Radio Mix',
        cover: t1?.cover || COVER_ARTWORKS.velvetEcho,
        tracks: [...recommendationPool].reverse(),
      },
      {
        key: 'releases',
        title: translate(lang, 'releases'),
        subtitle: t2 ? `${t2.artist} · ${t2.title}` : (es ? 'Novedades y estrenos' : 'New Releases'),
        cover: t2?.cover || COVER_ARTWORKS.lofiRain,
        tracks: [...recommendationPool]
          .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
          .slice(0, 20),
      },
      {
        key: 'similar',
        title: translate(lang, 'similarTo'),
        subtitle: t3 ? `${t3.artist} · ${t3.title}` : 'Late Night',
        cover: t3?.cover || COVER_ARTWORKS.grooveRadio,
        tracks: [...recommendationPool].sort((a, b) => a.title.localeCompare(b.title)),
      },
    ];
  }, [genreFilteredPool, lang, tasteGenres]);

  const quickPicksPool = useMemo(() => {
    const seen = new Set<string>();
    const list: Track[] = [];
    const add = (items: Track[]) => {
      for (const t of items) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        list.push(t);
        if (list.length >= 24) break;
      }
    };
    if (selectedGenre === 'all') {
      const filteredRecent = recentHistory.filter((t) => {
        if (sourceFilter === 'local') return isLocalTrack(t);
        if (sourceFilter === 'network') return !isLocalTrack(t);
        return true;
      });
      add(filteredRecent);
    }
    add(genreFilteredPool);
    return list.slice(0, 24);
  }, [recentHistory, genreFilteredPool, sourceFilter, selectedGenre]);

  const recentlyAddedPool = useMemo(() => {
    return [...genreFilteredPool]
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
      .slice(0, 12);
  }, [genreFilteredPool]);

  const recentlyPlayedPool = useMemo(() => {
    const base = recentHistory.length ? recentHistory : genreFilteredPool;
    const filtered = base.filter((t) => {
      if (sourceFilter === 'local' && !isLocalTrack(t)) return false;
      if (sourceFilter === 'network' && isLocalTrack(t)) return false;
      if (selectedGenre !== 'all' && !matchesHomeChip(t, selectedGenre)) {
        return false;
      }
      return true;
    });
    return (filtered.length ? filtered : genreFilteredPool).slice(0, 12);
  }, [recentHistory, genreFilteredPool, sourceFilter, selectedGenre]);

  const mostPlayedPool = useMemo(() => {
    return [...genreFilteredPool]
      .sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0))
      .slice(0, 12);
  }, [genreFilteredPool, playCounts]);

  const pageSize = 4;
  const totalPages = Math.max(1, Math.min(6, Math.ceil(quickPicksPool.length / pageSize)));
  const safePage = recentPage % totalPages;
  const visibleQuickPicks = quickPicksPool.slice(safePage * pageSize, safePage * pageSize + pageSize);

  const releasesMix = useMemo(
    () => mixes.find((m) => m.key === 'releases') || null,
    [mixes]
  );

  const handleOpenReleases = () => {
    const tracks = releasesMix?.tracks?.length ? releasesMix.tracks : recentlyAddedPool;
    if (!tracks.length) return;
    if (onOpenMix) {
      onOpenMix({
        title: translate(lang, 'releases'),
        subtitle:
          releasesMix && 'subtitle' in releasesMix
            ? releasesMix.subtitle
            : es
              ? 'Novedades y estrenos'
              : 'New Releases',
        cover: releasesMix?.cover || resolveTrackCover(tracks[0]),
        tracks,
      });
    } else {
      onPlayQueue(tracks, 0);
    }
  };

  const handleHeroPlay = () => {
    if (currentTrackId) {
      onTogglePlay();
    } else if (activeOrFeaturedTrack) {
      const idx = genreFilteredPool.findIndex((t) => t.id === activeOrFeaturedTrack.id);
      if (idx >= 0) {
        onPlayQueue(genreFilteredPool, idx);
      } else {
        onPlayQueue([activeOrFeaturedTrack, ...genreFilteredPool], 0);
      }
    } else if (genreFilteredPool.length) {
      onPlayQueue(genreFilteredPool, 0);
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
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
            {title}
          </h2>
          <button
            type="button"
            onClick={onSeeAll}
            className="min-h-[36px] px-2.5 rounded-full text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
          >
            {translate(lang, 'seeAll')}
          </button>
        </div>
        <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0 touch-pan-x touch-pan-y">
          {tracks.map((tr, idx) => {
            const active = tr.id === currentTrackId;
            return (
              <div
                key={`${title}_${tr.id}_${idx}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onPlayQueue(tracks, idx))}
                className="w-44 sm:w-52 shrink-0 snap-start cursor-pointer group select-none touch-pan-x touch-pan-y"
              >
                <div className="aspect-square rounded-2xl overflow-hidden mb-2 relative bg-zinc-900 border border-white/[0.07] shadow-md">
                  <CoverArt track={tr} alt={tr.title} className="w-full h-full" rounded="rounded-2xl" />
                  <div
                    className={`absolute inset-0 bg-black/25 transition-opacity ${
                      active ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  />
                  <span
                    className={`absolute right-2 bottom-2 w-9 h-9 rounded-full flex items-center justify-center shadow-lg transition-all ${
                      active
                        ? 'opacity-100 scale-100 text-black'
                        : 'bg-black/80 text-white opacity-0 group-hover:opacity-100 scale-95 group-hover:scale-100'
                    }`}
                    style={active ? { backgroundColor: accentColor } : undefined}
                  >
                    {active && isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </span>
                </div>
                <p
                  className="text-sm font-semibold text-white truncate"
                  style={active ? { color: accentColor } : undefined}
                >
                  {tr.title}
                </p>
                <p className="text-xs text-zinc-400 truncate mt-0.5">{tr.artist}</p>
              </div>
            );
          })}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6 sm:space-y-7 pb-6 min-w-0 max-w-full">
      {/* OpenTune-style Top Header Bar (full-bleed up to top screen edge) */}
      <header className="relative -mx-4 sm:-mx-8 px-4 sm:px-8 pt-safe-top pb-4">
        {homeHeaderImage && (
          <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
            <img
              src={homeHeaderImage}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/35 to-[#070708]" />
          </div>
        )}

        <div className="relative z-20 space-y-3">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0 flex items-center gap-2">
              <span
                className={`font-display text-[22px] sm:text-[26px] font-extrabold tracking-tight text-white whitespace-nowrap shrink-0 ${
                  homeHeaderImage ? 'drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)]' : ''
                }`}
              >
                Melodic
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div
                className={`inline-flex items-center p-1 rounded-full border shrink-0 ${
                  homeHeaderImage
                    ? 'bg-black/65 backdrop-blur-md border-white/15'
                    : 'bg-zinc-900/90 border-white/10'
                }`}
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
                      className={`min-h-[32px] sm:min-h-[34px] px-2 sm:px-3 rounded-full text-[11px] sm:text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                        active ? 'bg-white text-black' : 'text-zinc-300 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              {onOpenEq && (
                <button
                  type="button"
                  onClick={onOpenEq}
                  className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-full border flex items-center justify-center transition-colors ${
                    homeHeaderImage
                      ? 'bg-black/65 hover:bg-black/80 backdrop-blur-md border-white/20 text-white'
                      : 'bg-zinc-900/80 hover:bg-zinc-800 border-white/10 text-zinc-200'
                  }`}
                  style={eqEnabled ? { borderColor: `${accentColor}88`, color: accentColor } : undefined}
                  aria-label={translate(lang, 'equalizer')}
                  title={translate(lang, 'equalizer')}
                >
                  <SlidersHorizontal className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                </button>
              )}

              {(onOpenSettings || onUploadHomeHeader || onUploadHomeHero || onUploadCustomBg) && (
                <div ref={headerMenuRef} className="relative">
                  <button
                    type="button"
                    onClick={() => setHeaderMenuOpen((v) => !v)}
                    className={`min-w-[40px] min-h-[40px] sm:min-w-[44px] sm:min-h-[44px] rounded-full border flex items-center justify-center transition-colors ${
                      homeHeaderImage
                        ? 'bg-black/65 hover:bg-black/80 backdrop-blur-md border-white/20 text-white'
                        : 'bg-zinc-900/80 hover:bg-zinc-800 border-white/10 text-zinc-200'
                    }`}
                    aria-label={es ? 'Opciones y ajustes' : 'Options and settings'}
                    aria-expanded={headerMenuOpen}
                  >
                    <MoreVertical className="w-4 h-4 sm:w-4.5 sm:h-4.5" />
                  </button>

                  {headerMenuOpen && (
                    <div className="absolute right-0 mt-2 w-64 rounded-2xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-0.5 z-40">
                      {onOpenSettings && (
                        <div className="pb-1 mb-1 border-b border-white/10">
                          <button
                            type="button"
                            onClick={() => {
                              setHeaderMenuOpen(false);
                              onOpenSettings();
                            }}
                            className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-2.5 text-left transition-colors"
                          >
                            <Settings className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                            <span className="truncate">{translate(lang, 'settings')}</span>
                          </button>
                        </div>
                      )}

                      {onUploadHomeHeader && (
                        <label className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 cursor-pointer transition-colors">
                          <ImagePlus className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                          <span className="truncate">
                            {es ? 'Cambiar imagen / GIF cabecera' : 'Change header image / GIF'}
                          </span>
                          <input
                            type="file"
                            accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = '';
                              setHeaderMenuOpen(false);
                              if (file) onUploadHomeHeader(file);
                            }}
                          />
                        </label>
                      )}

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
                              setHeaderMenuOpen(false);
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
                              setHeaderMenuOpen(false);
                              if (file) onUploadCustomBg(file);
                            }}
                          />
                        </label>
                      )}

                      {homeHeaderImage && onClearHomeHeader && (
                        <button
                          type="button"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            onClearHomeHeader();
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2.5 text-left transition-colors"
                        >
                          <Trash2 className="w-4 h-4 shrink-0" />
                          <span className="truncate">
                            {es ? 'Quitar imagen / GIF cabecera' : 'Remove header image / GIF'}
                          </span>
                        </button>
                      )}

                      {homeHeroImage && onResetHomeHero && (
                        <button
                          type="button"
                          onClick={() => {
                            setHeaderMenuOpen(false);
                            onResetHomeHero();
                          }}
                          className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-zinc-300 flex items-center gap-2.5 text-left transition-colors"
                        >
                          <RotateCcw className="w-4 h-4 shrink-0 text-zinc-400" />
                          <span className="truncate">
                            {es ? 'Restaurar carátula dinámica' : 'Restore dynamic cover'}
                          </span>
                        </button>
                      )}

                      {customBgActive && onClearCustomBg && (
                        <button
                          type="button"
                          onClick={() => {
                            setHeaderMenuOpen(false);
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
          </div>

          {/* OpenTune Interactive Mood / Genre Filter Chips */}
          {availableGenres.length > 0 && (
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0 touch-pan-x">
              <button
                type="button"
                onClick={() => setSelectedGenre('all')}
                className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                  selectedGenre === 'all'
                    ? 'bg-white text-black border-white'
                    : homeHeaderImage
                      ? 'bg-black/60 backdrop-blur-md text-zinc-100 border-white/15 hover:bg-black/80'
                      : 'bg-zinc-900/85 text-zinc-300 border-white/10 hover:bg-zinc-800 hover:text-white'
                }`}
              >
                {translate(lang, 'all')}
              </button>
              {availableGenres.map((genre) => {
                const active = selectedGenre === genre;
                return (
                  <button
                    key={genre}
                    type="button"
                    onClick={() => setSelectedGenre(active ? 'all' : genre)}
                    className={`min-h-[36px] px-3.5 rounded-xl text-xs font-semibold border transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-black border-transparent'
                        : homeHeaderImage
                          ? 'bg-black/60 backdrop-blur-md text-zinc-100 border-white/15 hover:bg-black/80'
                          : 'bg-zinc-900/85 text-zinc-300 border-white/10 hover:bg-zinc-800 hover:text-white'
                    }`}
                    style={active ? { backgroundColor: accentColor } : undefined}
                  >
                    {genre}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </header>

      {sourceFilter === 'local' && filteredPool.length === 0 && (
        <div className="rounded-2xl bg-zinc-900/70 border border-white/10 px-4 py-3 text-xs text-zinc-400">
          {es
            ? 'Aún no hay archivos locales importados — mostrando todo tu catálogo.'
            : 'No local files imported yet — showing full catalog.'}
        </div>
      )}

      {/* OpenTune Featured Cover Art Stage ("Carátula" Hero) */}
      {!usePreviousUi && (
        <section>
          {youtubeActive ? (
            <div className="relative flex items-center justify-center w-full rounded-3xl overflow-hidden border border-white/10 bg-black shadow-2xl">
              <div
                id="melodic-yt-home-target"
                className="w-full max-w-[560px] min-h-[210px] aspect-video bg-black"
                aria-label={es ? 'Vídeo en reproducción' : 'Video playback'}
              />
            </div>
          ) : (
            <div className="relative rounded-3xl overflow-hidden border border-white/10 bg-zinc-950 shadow-2xl">
              {/* Blurred Cover Art Backdrop */}
              {!reduceEffects && (
                <img
                  src={heroBackdropUrl}
                  alt=""
                  aria-hidden="true"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover scale-125 blur-2xl opacity-55 pointer-events-none"
                />
              )}
              <div
                className="absolute inset-0 pointer-events-none"
                style={{
                  background: `radial-gradient(circle at 18% 25%, ${accentColor}33, transparent 55%), linear-gradient(135deg, rgba(12,12,15,0.68) 0%, rgba(9,9,11,0.92) 100%)`,
                }}
                aria-hidden="true"
              />

              <div className="relative z-10 p-4 sm:p-6 flex flex-col sm:flex-row sm:items-center gap-4 sm:gap-6">
                {/* Main Album Cover Art ("Carátula") */}
                <button
                  type="button"
                  onClick={() => {
                    if (currentTrackId && onOpenPlayer) {
                      onOpenPlayer();
                    } else {
                      handleHeroPlay();
                    }
                  }}
                  className="relative group w-32 h-32 sm:w-44 sm:h-44 rounded-2xl overflow-hidden shrink-0 shadow-[0_18px_40px_rgba(0,0,0,0.65)] ring-1 ring-white/15 self-start sm:self-auto text-left transition-transform active:scale-[0.98]"
                  aria-label={activeOrFeaturedTrack?.title || translate(lang, 'playAll')}
                >
                  {homeHeroImage ? (
                    <img
                      src={homeHeroImage}
                      alt={activeOrFeaturedTrack?.title || 'Melodic'}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <CoverArt
                      track={activeOrFeaturedTrack}
                      alt={activeOrFeaturedTrack?.title || 'Melodic'}
                      className="w-full h-full"
                      rounded="rounded-2xl"
                    />
                  )}
                  <div className="absolute inset-0 bg-black/20 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <span className="w-11 h-11 rounded-full bg-white/95 text-black flex items-center justify-center shadow-lg">
                      {currentTrackId && isPlaying ? (
                        <Pause className="w-5 h-5 fill-current" />
                      ) : (
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      )}
                    </span>
                  </div>
                </button>

                {/* Track / Vibe Details + Controls */}
                <div className="min-w-0 flex-1 flex flex-col justify-between gap-3.5 pr-6 sm:pr-8">
                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 text-xs font-medium text-zinc-300 truncate">
                      <span style={{ color: accentColor }}>
                        {currentTrackId
                          ? translate(lang, 'nowPlaying')
                          : translate(lang, 'featured')}
                      </span>
                      {activeOrFeaturedTrack?.genre && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="truncate">{activeOrFeaturedTrack.genre}</span>
                        </>
                      )}
                      {activeOrFeaturedTrack?.duration ? (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono-tabular shrink-0">
                            {formatTime(activeOrFeaturedTrack.duration)}
                          </span>
                        </>
                      ) : null}
                    </div>

                    <h1 className="font-display text-2xl sm:text-3xl font-extrabold leading-tight tracking-tight text-white line-clamp-2 [text-wrap:balance]">
                      {activeOrFeaturedTrack?.title || translate(lang, 'homeGreeting')}
                    </h1>

                    <p className="text-sm sm:text-base text-zinc-300 font-medium truncate">
                      {activeOrFeaturedTrack
                        ? `${activeOrFeaturedTrack.artist}${
                            activeOrFeaturedTrack.album ? ` · ${activeOrFeaturedTrack.album}` : ''
                          }`
                        : translate(lang, 'homeGreetingSub')}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {(recentlyAddedPool.length > 0 || (releasesMix?.tracks?.length ?? 0) > 0) && (
                      <button
                        type="button"
                        onClick={handleOpenReleases}
                        className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Disc3 className="w-4 h-4" />
                        <span>{translate(lang, 'releases')}</span>
                      </button>
                    )}

                    {onShuffleAllArtists && (
                      <button
                        type="button"
                        onClick={onShuffleAllArtists}
                        className="w-11 h-11 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white flex items-center justify-center transition-colors shrink-0"
                        aria-label={es ? 'Aleatorio todos los artistas' : 'Shuffle all artists'}
                        title={es ? 'Aleatorio · Todos mis artistas' : 'Shuffle · All my artists'}
                      >
                        <Shuffle className="w-4.5 h-4.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* OpenTune Speed Dial Cover Art Grid ("Acceso rápido") */}
      {speedDialTracks.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
              {translate(lang, 'speedDial')}
            </h2>
            <button
              type="button"
              onClick={onOpenFavorites}
              className="min-h-[36px] px-2.5 rounded-full text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Heart className="w-3.5 h-3.5" style={{ color: accentColor }} />
              <span>{translate(lang, 'favorites')}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 sm:gap-3.5">
            {speedDialTracks.map((tr, idx) => {
              const active = tr.id === currentTrackId;
              return (
                <div
                  key={`sd_${tr.id}`}
                  role="button"
                  tabIndex={0}
                  {...createCalmTapHandler(() => onPlayQueue(speedDialTracks, idx))}
                  className={`group relative aspect-square rounded-2xl overflow-hidden bg-zinc-900 border transition-all cursor-pointer select-none ${
                    active ? 'ring-2 border-transparent' : 'border-white/[0.08] hover:border-white/20'
                  }`}
                  style={active ? ({ '--tw-ring-color': accentColor } as React.CSSProperties) : undefined}
                >
                  <CoverArt track={tr} alt={tr.title} className="w-full h-full" rounded="rounded-none" />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-transparent pointer-events-none" />

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onOpenContext(tr);
                    }}
                    className="absolute top-1 right-1 w-8 h-8 rounded-full bg-black/50 text-white/90 hover:bg-black/80 flex items-center justify-center opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    aria-label="Track options"
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>

                  <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pointer-events-none">
                    <p
                      className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight"
                      style={active ? { color: accentColor } : undefined}
                    >
                      {tr.title}
                    </p>
                    <p className="text-[11px] text-zinc-300 truncate mt-0.5">{tr.artist}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* OpenTune Quick Picks ("Selección rápida" — 4-row paged track list with CoverArt) */}
      {quickPicksPool.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                {translate(lang, 'quickPicks')}
              </h2>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => quickPicksPool.length && onPlayQueue(quickPicksPool, 0)}
                className="min-h-[34px] px-3 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-white transition-colors whitespace-nowrap"
              >
                {translate(lang, 'playAll')}
              </button>

              {totalPages > 1 && (
                <div className="inline-flex items-center gap-0.5">
                  <button
                    type="button"
                    onClick={() => setRecentPage((p) => (p - 1 + totalPages) % totalPages)}
                    className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-300 flex items-center justify-center transition-colors"
                    aria-label={es ? 'Página anterior' : 'Previous page'}
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setRecentPage((p) => (p + 1) % totalPages)}
                    className="w-9 h-9 rounded-full hover:bg-white/10 text-zinc-300 flex items-center justify-center transition-colors"
                    aria-label={es ? 'Siguiente página' : 'Next page'}
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1">
            {visibleQuickPicks.map((track, idx) => {
              const active = track.id === currentTrackId;
              return (
                <div
                  key={`qp_${track.id}_${idx}`}
                  {...createCalmTapHandler(() => onPlayQueue(visibleQuickPicks, idx))}
                  role="button"
                  tabIndex={0}
                  className={`flex items-center gap-3 py-1.5 px-2 -mx-2 rounded-2xl cursor-pointer transition-colors hover:bg-white/[0.05] select-none touch-pan-y ${
                    active ? 'bg-white/[0.08]' : ''
                  }`}
                >
                  <div className="relative w-14 h-14 shrink-0 rounded-xl overflow-hidden">
                    <CoverArt track={track} alt={track.title} className="w-14 h-14" rounded="rounded-xl" />
                    {active && (
                      <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                        {isPlaying ? (
                          <Pause className="w-4 h-4 text-white fill-current" />
                        ) : (
                          <Play className="w-4 h-4 text-white fill-current ml-0.5" />
                        )}
                      </div>
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 min-w-0">
                      {track.platform === 'local' && (
                        <Download className="w-3.5 h-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                      )}
                      <p
                        className="text-[15px] font-semibold text-white truncate"
                        style={active ? { color: accentColor } : undefined}
                      >
                        {track.title}
                      </p>
                    </div>
                    <p className="text-xs text-zinc-400 truncate mt-0.5">
                      {track.artist}
                      {track.duration > 0 ? ` · ${formatTime(track.duration)}` : ' · LIVE'}
                    </p>
                  </div>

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

          {totalPages > 1 && (
            <div className="flex items-center justify-center gap-1.5 pt-1" aria-label="Quick picks pages">
              {Array.from({ length: totalPages }).map((_, idx) => {
                const active = idx === safePage;
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setRecentPage(idx)}
                    aria-label={`Page ${idx + 1}`}
                    className={`h-1.5 rounded-full transition-all ${
                      active ? 'w-5 bg-white' : 'w-1.5 bg-white/25 hover:bg-white/50'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Full-Color Mix Cards ("Mixes para ti" — OpenTune style) */}
      {!usePreviousUi && (
        <section className="space-y-3">
          <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
            {translate(lang, 'mixesForYou')}
          </h2>
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-4 touch-pan-x touch-pan-y">
            {mixes.map((mix) => {
              const subtitleText =
                'leadArtist' in mix ? `${mix.leadArtist}, ${mix.secondArtist}` : mix.subtitle;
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
                  className="group text-left w-[64%] sm:w-[46%] lg:w-auto shrink-0 snap-start focus:outline-none select-none touch-pan-x touch-pan-y cursor-pointer"
                >
                  <div className="relative aspect-square rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] mb-2.5 shadow-lg">
                    <MixCoverCollage
                      tracks={mix.tracks}
                      fallbackCover={mix.cover}
                      title={mix.title}
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (mix.tracks.length) onPlayQueue(mix.tracks, 0);
                      }}
                      className="absolute right-2.5 bottom-2.5 w-10 h-10 rounded-full bg-white text-black flex items-center justify-center shadow-lg transition-transform hover:scale-105 active:scale-95"
                      aria-label={`${translate(lang, 'playAll')} · ${mix.title}`}
                    >
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    </button>
                  </div>

                  <h3 className="font-display text-base font-bold text-white truncate">{mix.title}</h3>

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
                        <span className="truncate">
                          {mix.secondArtist}
                          {(mix.extraCount ?? 0) > 0
                            ? es
                              ? ` +${mix.extraCount}`
                              : ` +${mix.extraCount}`
                            : ''}
                        </span>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-zinc-400 truncate mt-0.5">{mix.subtitle}</p>
                  )}
                </div>
              );
            })}
          </div>
        </section>
      )}

      {subscriptions.length > 0 && (
        <section className="space-y-3">
          <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight">
            {es ? 'Suscripciones' : 'Subscriptions'}
          </h2>
          <div className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x touch-pan-x">
            {subscriptions.map((sub) => (
              <button
                key={`${sub.kind}_${sub.id}`}
                type="button"
                onClick={() => onOpenSubscription?.(sub)}
                className="shrink-0 w-32 sm:w-36 text-left snap-start group"
              >
                <CoverArt
                  src={sub.cover}
                  alt={sub.title}
                  className="w-32 h-32 sm:w-36 sm:h-36 border border-white/10"
                  rounded={sub.kind === 'artist' ? 'rounded-full' : 'rounded-2xl'}
                />
                <p className="text-sm font-semibold text-white truncate mt-2 text-center group-hover:underline">
                  {sub.title}
                </p>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Tendencias — Large Cover Art Showcase */}
      {mostPlayedPool.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight truncate">
              {translate(lang, 'trending')}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('songs')}
              className="min-h-[36px] px-2.5 rounded-full text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
            >
              {translate(lang, 'seeAll')}
            </button>
          </div>
          <div className="flex gap-4 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0 lg:grid lg:grid-cols-4 touch-pan-x touch-pan-y">
            {mostPlayedPool.slice(0, 8).map((tr, idx) => {
              const active = tr.id === currentTrackId;
              return (
                <div
                  key={`trend_${tr.id}_${idx}`}
                  role="button"
                  tabIndex={0}
                  {...createCalmTapHandler(() => onPlayQueue(mostPlayedPool, idx))}
                  className="w-[66%] sm:w-60 lg:w-auto shrink-0 snap-start cursor-pointer group select-none touch-pan-x touch-pan-y"
                >
                  <div className="relative aspect-square rounded-2xl overflow-hidden mb-2.5 bg-zinc-900 border border-white/[0.08] shadow-xl">
                    <CoverArt track={tr} alt={tr.title} className="w-full h-full" rounded="rounded-2xl" />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-transparent to-transparent pointer-events-none" />
                    <span
                      className={`absolute right-3 bottom-3 w-11 h-11 rounded-full flex items-center justify-center shadow-xl transition-transform ${
                        active ? 'text-black scale-100' : 'bg-white text-black group-hover:scale-105'
                      }`}
                      style={active ? { backgroundColor: accentColor } : undefined}
                    >
                      {active && isPlaying ? (
                        <Pause className="w-5 h-5 fill-current" />
                      ) : (
                        <Play className="w-5 h-5 fill-current ml-0.5" />
                      )}
                    </span>
                  </div>
                  <p
                    className="text-base font-bold text-white truncate"
                    style={active ? { color: accentColor } : undefined}
                  >
                    {tr.title}
                  </p>
                  <p className="text-xs text-zinc-400 truncate mt-0.5">{tr.artist}</p>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Horizontal Cover Art Carousels */}
      <HorizontalCardRail
        title={translate(lang, 'recentlyPlayed')}
        tracks={recentlyPlayedPool}
        onSeeAll={() => onSeeAllLibrary('songs')}
      />

      <HorizontalCardRail
        title={translate(lang, 'recentlyAdded')}
        tracks={recentlyAddedPool}
        onSeeAll={() => onSeeAllLibrary('songs')}
      />
    </div>
  );
};
