import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Heart,
  ImagePlus,
  ListPlus,
  MoreVertical,
  Pause,
  Play,
  Radio,
  RefreshCw,
  RotateCcw,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { COVER_ARTWORKS } from '../data/catalog';
import { formatTime, isGenericAlbumLabel, resolveTrackCover, upgradeCoverUrl } from '../lib/importers';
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
  onSeeAllLibrary: (subtab?: 'songs' | 'favorites' | 'albums') => void;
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
  onLoadMoreMultimedia?: () => void;
  isLoadingMultimedia?: boolean;
  onToast?: (msg: string) => void;
  onAddTracksToQueue?: (tracks: Track[]) => void;
  refreshTick?: number;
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
  onLoadMoreMultimedia,
  isLoadingMultimedia = false,
  onToast,
  onAddTracksToQueue,
  refreshTick = 0,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [recentPage, setRecentPage] = useState(0);
  const [selectedGenre, setSelectedGenre] = useState<string>('all');
  const [headerMenuOpen, setHeaderMenuOpen] = useState(false);
  const [collectionMenu, setCollectionMenu] = useState<{
    kind: 'mix' | 'sub';
    title: string;
    subtitle?: string;
    cover?: string;
    tracks?: Track[];
    sub?: RemoteCollection;
  } | null>(null);
  const headerMenuRef = useRef<HTMLDivElement | null>(null);
  const quickPicksSwipeRef = useRef<{ x: number; y: number } | null>(null);
  const homeBottomSwipeRef = useRef<{ x: number; y: number; time: number } | null>(null);
  const railRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const scrollRailBy = (key: string, dir: -1 | 1) => {
    const el = railRefs.current[key];
    if (!el) return;
    el.scrollBy({ left: dir * 280, behavior: 'smooth' });
  };

  const handleExportCollectionTxt = async (title: string, tracks: Track[]) => {
    if (!tracks.length) {
      onToast?.(es ? 'No hay canciones para exportar' : 'No songs to export');
      return;
    }
    const header = `${title}\n${'='.repeat(Math.min(48, title.length || 12))}`;
    const lines = tracks.map((t, idx) => {
      const dur = t.duration > 0 ? formatTime(t.duration) : 'LIVE';
      const albumPart = t.album ? ` · ${t.album}` : '';
      const link = t.youtubeId
        ? ` | https://youtu.be/${t.youtubeId}`
        : /^https?:\/\//i.test(t.src || '')
        ? ` | ${t.src}`
        : '';
      return `${String(idx + 1).padStart(2, '0')}. ${t.artist || (es ? 'Artista' : 'Artist')} - ${t.title}${albumPart} (${dur})${link}`;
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
    onToast?.(
      downloaded
        ? es
          ? `Exportadas ${tracks.length} canciones (.txt)`
          : `Exported ${tracks.length} songs (.txt)`
        : es
        ? 'Lista copiada al portapapeles'
        : 'Song list copied to clipboard'
    );
  };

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
    () => ['Dark', 'Techno', 'Progressive', 'Deep', 'House', 'Indie', 'Remember'],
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
      deep: ['deep', 'deep house', 'melodic', 'chill', 'ambient', 'downtempo', 'groove'],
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

  const recentReleaseAlbums = useMemo(() => {
    const source = genreFilteredPool.length ? genreFilteredPool : effectivePool;
    const groups = new Map<
      string,
      {
        key: string;
        title: string;
        artist: string;
        year?: string;
        yearNum: number;
        latestAddedAt: number;
        tracks: Track[];
      }
    >();

    for (const tr of source) {
      if (!tr) continue;
      const rawAlbum = String(tr.album || '').trim();
      const hasDistinctAlbum = rawAlbum.length > 0 && !isGenericAlbumLabel(rawAlbum);
      const albumTitle = hasDistinctAlbum ? rawAlbum : tr.title;
      const artistName = String(tr.artist || 'Melodic').trim() || 'Melodic';
      const groupKey = hasDistinctAlbum
        ? `alb:${albumTitle.toLowerCase()}`
        : `rel:${artistName.toLowerCase()}::${albumTitle.toLowerCase()}`;

      const parsedYear = parseInt(String(tr.year || ''), 10);
      const yearNum = Number.isFinite(parsedYear) && parsedYear > 1900 ? parsedYear : 0;
      const addedAt = Number(tr.addedAt || 0);

      const existing = groups.get(groupKey);
      if (existing) {
        existing.tracks.push(tr);
        if (addedAt > existing.latestAddedAt) existing.latestAddedAt = addedAt;
        if (yearNum > existing.yearNum) {
          existing.yearNum = yearNum;
          existing.year = String(yearNum);
        }
      } else {
        groups.set(groupKey, {
          key: groupKey,
          title: albumTitle,
          artist: artistName,
          year: yearNum ? String(yearNum) : undefined,
          yearNum,
          latestAddedAt: addedAt,
          tracks: [tr],
        });
      }
    }

    const sorted = [...groups.values()].sort((a, b) => {
      if (b.yearNum !== a.yearNum) return b.yearNum - a.yearNum;
      if (b.latestAddedAt !== a.latestAddedAt) return b.latestAddedAt - a.latestAddedAt;
      return b.tracks.length - a.tracks.length;
    });

    if (!sorted.length) return [];
    const shift = refreshTick > 0 ? (refreshTick * 4) % sorted.length : 0;
    const rotated = shift ? [...sorted.slice(shift), ...sorted.slice(0, shift)] : sorted;
    return rotated.slice(0, 40).map((item) => ({
      ...item,
      cover: resolveTrackCover(item.tracks[0]) || COVER_ARTWORKS.neonSynth,
    }));
  }, [genreFilteredPool, effectivePool, refreshTick]);

  const mixes = useMemo(() => {
    const preferredTracks = genreFilteredPool.filter((track) =>
      tasteGenres.some((genre) => (track.genre || '').toLowerCase().includes(genre.toLowerCase()))
    );
    const recommendationPool = preferredTracks.length ? preferredTracks : genreFilteredPool;
    const pool = recommendationPool.length ? recommendationPool : effectivePool;
    const rotate = (offset: number, size = 25): Track[] => {
      if (!pool.length) return [];
      const len = pool.length;
      const shift = refreshTick * 5;
      const out: Track[] = [];
      for (let i = 0; i < Math.min(len, size); i++) {
        out.push(pool[(offset + shift + i) % len]);
      }
      return out;
    };

    const t0 = pool[0];
    const t1 = pool[1] || t0;
    const t2 = pool[2] || t0;
    const t3 = pool[3] || t0;

    const baseMixes: Array<
      | {
          key: string;
          title: string;
          leadArtist: string;
          secondArtist: string;
          avatar1: string;
          avatar2: string;
          extraCount: number;
          cover: string;
          tracks: Track[];
        }
      | {
          key: string;
          title: string;
          subtitle: string;
          cover: string;
          tracks: Track[];
        }
    > = [
      {
        key: 'foryou',
        title: translate(lang, 'forYou'),
        leadArtist: t0?.artist || 'Nocturnal',
        secondArtist: t1?.artist || 'Synthwave',
        avatar1: t0?.cover || COVER_ARTWORKS.neonSynth,
        avatar2: t1?.cover || COVER_ARTWORKS.velvetEcho,
        extraCount: Math.max(0, pool.length - 2),
        cover: t0?.cover || COVER_ARTWORKS.neonSynth,
        tracks: pool.slice(0, 50),
      },
      {
        key: 'taste',
        title: translate(lang, 'tasteByTrack'),
        subtitle: t1 ? `${t1.artist} · ${t1.title}` : 'Radio Mix',
        cover: t1?.cover || COVER_ARTWORKS.velvetEcho,
        tracks: [...pool].reverse().slice(0, 50),
      },
      {
        key: 'releases',
        title: translate(lang, 'releases'),
        subtitle: t2 ? `${t2.artist} · ${t2.title}` : es ? 'Novedades y estrenos' : 'New Releases',
        cover: t2?.cover || COVER_ARTWORKS.lofiRain,
        tracks: [...pool].sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0)).slice(0, 40),
      },
      {
        key: 'similar',
        title: translate(lang, 'similarTo'),
        subtitle: t3 ? `${t3.artist} · ${t3.title}` : 'Late Night',
        cover: t3?.cover || COVER_ARTWORKS.grooveRadio,
        tracks: [...pool].sort((a, b) => a.title.localeCompare(b.title)).slice(0, 50),
      },
    ];

    const themedConfigs: Array<{ key: string; titleEs: string; titleEn: string; terms: string[]; fallbackOffset: number }> = [
      { key: 'synth', titleEs: 'Synthwave Nocturno', titleEn: 'Night Synthwave', terms: ['synth', 'retro', 'wave', 'neon'], fallbackOffset: 2 },
      { key: 'elec', titleEs: 'Pulso Electrónico', titleEn: 'Electronic Pulse', terms: ['electronic', 'electro', 'club', 'edm'], fallbackOffset: 4 },
      { key: 'house', titleEs: 'Deep House & Groove', titleEn: 'Deep House & Groove', terms: ['house', 'disco', 'dance', 'groove'], fallbackOffset: 6 },
      { key: 'techno', titleEs: 'Sesión Techno', titleEn: 'Techno Session', terms: ['techno', 'trance', 'rave', 'melodic'], fallbackOffset: 8 },
      { key: 'lofi', titleEs: 'Lo-Fi & Chill', titleEn: 'Lo-Fi & Chill', terms: ['lo-fi', 'lofi', 'chill', 'ambient'], fallbackOffset: 10 },
      { key: 'indie', titleEs: 'Indie & Alternativo', titleEn: 'Indie & Alternative', terms: ['indie', 'rock', 'alt', 'pop'], fallbackOffset: 12 },
      { key: 'remember', titleEs: 'Clásicos Remember', titleEn: 'Remember Classics', terms: ['198', '199', '200', 'classic', 'retro'], fallbackOffset: 14 },
      { key: 'late', titleEs: 'Madrugada & Afterhours', titleEn: 'Late Night Afterhours', terms: ['night', 'dark', 'midnight', 'velvet'], fallbackOffset: 16 },
      { key: 'energy', titleEs: 'Energía & Ritmo', titleEn: 'Energy & Drive', terms: ['pop', 'dance', 'hits', 'bass'], fallbackOffset: 18 },
      { key: 'discovery', titleEs: 'Descubrimiento Multimedia', titleEn: 'Multimedia Discovery', terms: ['music', 'mix', 'live'], fallbackOffset: 20 },
    ];

    for (const cfg of themedConfigs) {
      const matched = pool.filter((tr) => {
        const hay = `${tr.genre || ''} ${tr.title || ''} ${tr.album || ''} ${tr.year || ''}`.toLowerCase();
        return cfg.terms.some((term) => hay.includes(term));
      });
      const list = matched.length >= 4 ? matched.slice(0, 35) : rotate(cfg.fallbackOffset, 25);
      if (list.length) {
        const lead = list[0];
        baseMixes.push({
          key: `mix_${cfg.key}`,
          title: es ? cfg.titleEs : cfg.titleEn,
          subtitle: `${lead.artist} · ${list.length} ${es ? 'pistas' : 'tracks'}`,
          cover: lead.cover || COVER_ARTWORKS.neonSynth,
          tracks: list,
        });
      }
    }

    // Add artist-focused mix cards to multiply cards x10 (~40 total)
    const artistGroups = new Map<string, Track[]>();
    for (const tr of pool) {
      const artist = (tr.artist || '').trim();
      if (!artist || artist.toLowerCase() === 'unknown') continue;
      if (!artistGroups.has(artist)) artistGroups.set(artist, []);
      artistGroups.get(artist)!.push(tr);
    }
    let idx = 0;
    for (const [artistName, artistTracks] of artistGroups.entries()) {
      if (baseMixes.length >= 40) break;
      const related = pool.filter((t) => t.artist !== artistName).slice(idx * 2, idx * 2 + 10);
      const list = [...artistTracks, ...related].slice(0, 24);
      baseMixes.push({
        key: `artist_mix_${idx}_${artistName}`,
        title: `${es ? 'Mix' : 'Mix'} · ${artistName}`,
        subtitle: `${artistTracks[0]?.genre || (es ? 'Selección especial' : 'Curated mix')} · ${list.length} ${es ? 'pistas' : 'tracks'}`,
        cover: artistTracks[0]?.cover || COVER_ARTWORKS.velvetEcho,
        tracks: list,
      });
      idx++;
    }

    // Pad remaining up to 40 multimedia mixes if catalog is large enough
    let sliceStep = 0;
    while (baseMixes.length < 40 && pool.length > 0 && sliceStep < 30) {
      const slice = rotate((sliceStep * 3) % pool.length, 20);
      const lead = slice[0];
      if (!lead) break;
      baseMixes.push({
        key: `radio_mix_${sliceStep}`,
        title: `${es ? 'Emisora' : 'Station'} #${sliceStep + 1} · ${lead.genre || lead.artist}`,
        subtitle: `${lead.artist} · ${lead.title}`,
        cover: lead.cover || COVER_ARTWORKS.grooveRadio,
        tracks: slice,
      });
      sliceStep++;
    }

    return baseMixes.slice(0, 40);
  }, [genreFilteredPool, effectivePool, lang, tasteGenres, es, refreshTick]);

  const quickPicksPool = useMemo(() => {
    const seen = new Set<string>();
    const list: Track[] = [];
    const add = (items: Track[]) => {
      for (const t of items) {
        if (seen.has(t.id)) continue;
        seen.add(t.id);
        list.push(t);
        if (list.length >= 100) break;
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
    if (list.length < 100) add(effectivePool);
    return list.slice(0, 100);
  }, [recentHistory, genreFilteredPool, effectivePool, sourceFilter, selectedGenre]);

  const recentlyAddedPool = useMemo(() => {
    return [...genreFilteredPool]
      .sort((a, b) => (b.addedAt || 0) - (a.addedAt || 0))
      .slice(0, 100);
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
    const combined = filtered.length ? [...filtered, ...genreFilteredPool] : genreFilteredPool;
    const seen = new Set<string>();
    const unique: Track[] = [];
    for (const tr of combined) {
      if (seen.has(tr.id)) continue;
      seen.add(tr.id);
      unique.push(tr);
      if (unique.length >= 100) break;
    }
    return unique;
  }, [recentHistory, genreFilteredPool, sourceFilter, selectedGenre]);

  const mostPlayedPool = useMemo(() => {
    return [...genreFilteredPool]
      .sort((a, b) => (playCounts[b.id] || 0) - (playCounts[a.id] || 0))
      .slice(0, 100);
  }, [genreFilteredPool, playCounts]);

  const pageSize = 4;
  const totalPages = Math.max(1, Math.ceil(quickPicksPool.length / pageSize));
  const safePage = recentPage % totalPages;
  const visibleQuickPicks = quickPicksPool.slice(safePage * pageSize, safePage * pageSize + pageSize);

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

  const renderAccesoRapidoTrackCard = (
    tr: Track,
    idx: number,
    pool: Track[],
    keyPrefix: string
  ) => {
    const active = tr.id === currentTrackId;
    return (
      <div
        key={`${keyPrefix}_${tr.id}_${idx}`}
        role="button"
        tabIndex={0}
        {...createCalmTapHandler(() => onPlayQueue(pool, idx))}
        className={`group relative w-36 sm:w-44 aspect-square shrink-0 snap-start rounded-2xl overflow-hidden bg-zinc-900 border transition-all cursor-pointer select-none ${
          active ? 'ring-2 border-transparent' : 'border-white/[0.08] hover:border-white/20'
        }`}
        style={
          {
            touchAction: 'pan-x pan-y',
            ...(active ? { '--tw-ring-color': accentColor } : {}),
          } as React.CSSProperties
        }
      >
        <CoverArt track={tr} alt={tr.title} className="w-full h-full" rounded="rounded-none" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/35 to-transparent pointer-events-none" />

        {active && (
          <span
            className="absolute top-2 left-2 w-7 h-7 rounded-full flex items-center justify-center text-black shadow-md pointer-events-none"
            style={{ backgroundColor: accentColor }}
            aria-hidden="true"
          >
            {isPlaying ? (
              <Pause className="w-3.5 h-3.5 fill-current" />
            ) : (
              <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
            )}
          </span>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenContext(tr);
          }}
          className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
          aria-label={es ? `Opciones de ${tr.title}` : `Options for ${tr.title}`}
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
  };

  const renderRailArrows = (railKey: string) => (
    <div className="inline-flex items-center gap-0.5 shrink-0">
      <button
        type="button"
        onClick={() => scrollRailBy(railKey, -1)}
        className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
        aria-label={es ? 'Desplazar a la izquierda' : 'Scroll left'}
      >
        <ChevronLeft className="w-4 h-4" />
      </button>
      <button
        type="button"
        onClick={() => scrollRailBy(railKey, 1)}
        className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/[0.14] text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
        aria-label={es ? 'Desplazar a la derecha' : 'Scroll right'}
      >
        <ChevronRight className="w-4 h-4" />
      </button>
    </div>
  );

  const HorizontalCardRail = ({
    railKey,
    title,
    tracks,
    onSeeAll,
  }: {
    railKey: string;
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
          <div className="flex items-center gap-1.5 shrink-0">
            {renderRailArrows(railKey)}
            <button
              type="button"
              onClick={onSeeAll}
              className="min-h-[34px] px-2.5 rounded-full text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
            >
              {translate(lang, 'seeAll')}
            </button>
          </div>
        </div>
        <div
          ref={(el) => {
            railRefs.current[railKey] = el;
          }}
          className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0"
          style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
        >
          {tracks.map((tr, idx) => renderAccesoRapidoTrackCard(tr, idx, tracks, railKey))}
        </div>
      </section>
    );
  };

  return (
    <div className="space-y-6 sm:space-y-7 pb-6 min-w-0 max-w-full">
      {/* Unified Top Header + Featured "Iniciar emisora" Full-Bleed Backdrop Zone */}
      <div className={`relative -mx-4 sm:-mx-8 px-4 sm:px-8 pt-safe-top ${!usePreviousUi ? 'pb-5 sm:pb-6 space-y-5' : 'pb-4'}`}>
        {homeHeaderImage && (
          <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
            <img
              src={homeHeaderImage}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-black/30 to-[#070708]" />
          </div>
        )}

        <header className="relative z-20">
          <div className="space-y-3">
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
            <div
              className="flex items-center gap-2 overflow-x-auto no-scrollbar -mx-4 px-4 sm:mx-0 sm:px-0"
              style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
            >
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
          <div className="relative z-10 rounded-2xl bg-zinc-900/70 border border-white/10 px-4 py-3 text-xs text-zinc-400">
            {es
              ? 'Aún no hay archivos locales importados — mostrando todo tu catálogo.'
              : 'No local files imported yet — showing full catalog.'}
          </div>
        )}

        {/* OpenTune Featured Cover Art Stage ("Carátula" + Iniciar emisora Hero) */}
        {!usePreviousUi && (
          <section className="relative z-10">
            {youtubeActive ? (
              <div className="relative flex items-center justify-center w-full rounded-3xl overflow-hidden border border-white/10 bg-black shadow-2xl">
                <div
                  id="melodic-yt-home-target"
                  className="w-full max-w-[560px] min-h-[210px] aspect-video bg-black"
                  aria-label={es ? 'Vídeo en reproducción' : 'Video playback'}
                />
              </div>
            ) : (
              <div
                className={`relative rounded-3xl overflow-hidden border shadow-2xl ${
                  homeHeaderImage
                    ? `border-white/15 ${reduceEffects ? 'bg-black/55' : 'bg-black/35 backdrop-blur-md'}`
                    : 'border-white/10 bg-zinc-950'
                }`}
              >
                {/* Blurred Cover Art Backdrop (hidden when extended header image is active so header image shows through) */}
                {!homeHeaderImage && !reduceEffects && (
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
                    background: homeHeaderImage
                      ? `radial-gradient(circle at 18% 25%, ${accentColor}26, transparent 55%), linear-gradient(135deg, rgba(10,10,13,0.32) 0%, rgba(7,7,8,0.68) 100%)`
                      : `radial-gradient(circle at 18% 25%, ${accentColor}33, transparent 55%), linear-gradient(135deg, rgba(12,12,15,0.68) 0%, rgba(9,9,11,0.92) 100%)`,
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
                    {activeOrFeaturedTrack && (
                      <button
                        type="button"
                        onClick={() => onStartRadio(activeOrFeaturedTrack)}
                        className="min-h-[44px] px-4 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap"
                      >
                        <Radio className="w-4 h-4" />
                        <span>{translate(lang, 'startRadio')}</span>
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
      </div>

      {/* Recent Albums & New Releases Carousel (replaces Acceso rápido) */}
      {recentReleaseAlbums.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Álbumes recientes · Lanzamientos' : 'Recent albums & releases'}
            </h2>
            <div className="flex items-center gap-1.5 shrink-0">
              {renderRailArrows('recentReleases')}
              <button
                type="button"
                onClick={onOpenFavorites}
                className="w-8 h-8 rounded-full text-zinc-400 hover:text-white hover:bg-white/5 flex items-center justify-center transition-colors shrink-0"
                aria-label={translate(lang, 'favorites')}
                title={translate(lang, 'favorites')}
              >
                <Heart className="w-3.5 h-3.5" style={{ color: accentColor }} />
              </button>
              <button
                type="button"
                onClick={() => onSeeAllLibrary('albums')}
                className="min-h-[34px] px-2.5 rounded-full text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                {translate(lang, 'seeAll')}
              </button>
            </div>
          </div>

          <div
            ref={(el) => {
              railRefs.current.recentReleases = el;
            }}
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {recentReleaseAlbums.map((alb) => {
              const subtitleText = alb.year
                ? `${alb.artist} · ${alb.year}`
                : `${alb.artist} · ${alb.tracks.length} ${es ? 'pistas' : 'tracks'}`;
              const openAlbum = () => {
                if (!alb.tracks.length) return;
                if (onOpenMix) {
                  onOpenMix({
                    title: alb.title,
                    subtitle: subtitleText,
                    cover: alb.cover,
                    tracks: alb.tracks,
                  });
                } else {
                  onPlayQueue(alb.tracks, 0);
                }
              };
              return (
                <div
                  key={alb.key}
                  role="button"
                  tabIndex={0}
                  {...createCalmTapHandler(openAlbum)}
                  className="group relative w-36 sm:w-44 aspect-square shrink-0 snap-start rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all focus:outline-none select-none cursor-pointer shadow-lg"
                  style={{ touchAction: 'pan-x pan-y' }}
                >
                  <MixCoverCollage
                    tracks={alb.tracks}
                    fallbackCover={alb.cover}
                    title={alb.title}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/40 to-transparent pointer-events-none" />

                  <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded-md bg-black/70 backdrop-blur-sm border border-white/10 text-[10px] font-mono-tabular font-semibold text-zinc-200 pointer-events-none">
                    {alb.year || (es ? 'Lanzamiento' : 'Release')}
                  </span>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCollectionMenu({
                        kind: 'mix',
                        title: alb.title,
                        subtitle: subtitleText,
                        cover: alb.cover,
                        tracks: alb.tracks,
                      });
                    }}
                    className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                    aria-label={es ? `Opciones de ${alb.title}` : `Options for ${alb.title}`}
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>

                  <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pr-11 pointer-events-none">
                    <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                      {alb.title}
                    </p>
                    <p className="text-[11px] text-zinc-300 truncate mt-0.5">{subtitleText}</p>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (alb.tracks.length) onPlayQueue(alb.tracks, 0);
                    }}
                    className="absolute right-2 bottom-2 w-8 h-8 rounded-full bg-white text-black flex items-center justify-center shadow-lg transition-transform hover:scale-105 active:scale-95 z-10"
                    aria-label={`${translate(lang, 'playAll')} · ${alb.title}`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* OpenTune Quick Picks ("Selección rápida" — up to 100 songs with horizontal touch swipe) */}
      {quickPicksPool.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0 flex items-center gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                {translate(lang, 'quickPicks')}
              </h2>
              <span className="px-2 py-0.5 rounded-full bg-white/[0.08] text-[11px] font-mono-tabular text-zinc-300 shrink-0">
                {quickPicksPool.length}
              </span>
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
                  <span className="text-[11px] font-mono-tabular text-zinc-400 px-1">
                    {safePage + 1}/{totalPages}
                  </span>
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

          <div
            onTouchStart={(e) => {
              if (e.touches.length !== 1) return;
              quickPicksSwipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
            }}
            onTouchEnd={(e) => {
              const st = quickPicksSwipeRef.current;
              quickPicksSwipeRef.current = null;
              if (!st || e.changedTouches.length !== 1 || totalPages <= 1) return;
              const t = e.changedTouches[0];
              const dx = t.clientX - st.x;
              const dy = t.clientY - st.y;
              if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.2) {
                if (dx < 0) setRecentPage((p) => (p + 1) % totalPages);
                else setRecentPage((p) => (p - 1 + totalPages) % totalPages);
              }
            }}
            className="grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-1 touch-pan-y"
          >
            {visibleQuickPicks.map((track, idx) => {
              const active = track.id === currentTrackId;
              return (
                <div
                  key={`qp_${track.id}_${idx}`}
                  {...createCalmTapHandler(() => onPlayQueue(quickPicksPool, safePage * pageSize + idx))}
                  role="button"
                  tabIndex={0}
                  className={`flex items-center gap-3 py-1.5 px-2 -mx-2 rounded-2xl cursor-pointer transition-colors hover:bg-white/[0.05] select-none touch-pan-y ${
                    active ? 'bg-white/[0.08]' : ''
                  }`}
                >
                  <div className="relative w-14 h-14 shrink-0 rounded-xl overflow-hidden">
                    <CoverArt track={track} alt={track.title} className="w-14 h-14" rounded="rounded-xl" zoom />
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
            <div className="flex items-center justify-center gap-1 pt-1 overflow-x-auto no-scrollbar max-w-full" aria-label="Quick picks pages">
              {Array.from({ length: Math.min(totalPages, 12) }).map((_, idx) => {
                const pageTarget =
                  totalPages <= 12 ? idx : Math.round((idx / 11) * (totalPages - 1));
                const active =
                  totalPages <= 12
                    ? idx === safePage
                    : Math.abs(pageTarget - safePage) <= Math.ceil(totalPages / 24);
                return (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setRecentPage(pageTarget)}
                    aria-label={`Page ${pageTarget + 1}`}
                    className={`h-1.5 rounded-full transition-all shrink-0 ${
                      active ? 'w-5 bg-white' : 'w-1.5 bg-white/25 hover:bg-white/50'
                    }`}
                  />
                );
              })}
            </div>
          )}
        </section>
      )}

      {/* Full-Color Mix & Multimedia Cards (Acceso rápido style + 3-dots options + horizontal touch swipe) */}
      {!usePreviousUi && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                {translate(lang, 'mixesForYou')}
              </h2>
              <span className="text-[11px] font-mono-tabular text-zinc-400 shrink-0">
                {mixes.length}
              </span>
            </div>
            {renderRailArrows('mixes')}
          </div>
          <div
            ref={(el) => {
              railRefs.current.mixes = el;
            }}
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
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
                  className="group relative w-36 sm:w-44 aspect-square shrink-0 snap-start rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all focus:outline-none select-none cursor-pointer shadow-lg"
                  style={{ touchAction: 'pan-x pan-y' }}
                >
                  <MixCoverCollage
                    tracks={mix.tracks}
                    fallbackCover={mix.cover}
                    title={mix.title}
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/40 to-transparent pointer-events-none" />

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setCollectionMenu({
                        kind: 'mix',
                        title: mix.title,
                        subtitle: subtitleText,
                        cover: mix.cover,
                        tracks: mix.tracks,
                      });
                    }}
                    className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                    aria-label={es ? `Opciones de ${mix.title}` : `Options for ${mix.title}`}
                  >
                    <MoreVertical className="w-3.5 h-3.5" />
                  </button>

                  <div className="absolute inset-x-0 bottom-0 p-2 sm:p-2.5 pr-11 pointer-events-none">
                    <p className="text-xs sm:text-[13px] font-bold text-white truncate leading-tight">
                      {mix.title}
                    </p>
                    <p className="text-[11px] text-zinc-300 truncate mt-0.5">{subtitleText}</p>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (mix.tracks.length) onPlayQueue(mix.tracks, 0);
                    }}
                    className="absolute right-2 bottom-2 w-8 h-8 rounded-full bg-white text-black flex items-center justify-center shadow-lg transition-transform hover:scale-105 active:scale-95 z-10"
                    aria-label={`${translate(lang, 'playAll')} · ${mix.title}`}
                  >
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" />
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {subscriptions.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Suscripciones' : 'Subscriptions'}
            </h2>
            {renderRailArrows('subscriptions')}
          </div>
          <div
            ref={(el) => {
              railRefs.current.subscriptions = el;
            }}
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {subscriptions.map((sub) => (
              <div
                key={`${sub.kind}_${sub.id}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onOpenSubscription?.(sub))}
                className="group relative w-36 sm:w-44 aspect-square shrink-0 snap-start rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/20 transition-all cursor-pointer select-none shadow-lg"
                style={{ touchAction: 'pan-x pan-y' }}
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
                    setCollectionMenu({
                      kind: 'sub',
                      title: sub.title,
                      subtitle: sub.subtitle || (sub.kind === 'artist' ? (es ? 'Artista' : 'Artist') : 'Playlist'),
                      cover: sub.cover,
                      sub,
                    });
                  }}
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/10 text-white hover:bg-black/90 flex items-center justify-center opacity-95 sm:opacity-0 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
                  aria-label={es ? `Opciones de ${sub.title}` : `Options for ${sub.title}`}
                >
                  <MoreVertical className="w-3.5 h-3.5" />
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
        </section>
      )}

      {/* Tendencias — Acceso rápido Cover Art Showcase */}
      {mostPlayedPool.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {translate(lang, 'trending')}
            </h2>
            <div className="flex items-center gap-1.5 shrink-0">
              {renderRailArrows('trending')}
              <button
                type="button"
                onClick={() => onSeeAllLibrary('songs')}
                className="min-h-[34px] px-2.5 rounded-full text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
              >
                {translate(lang, 'seeAll')}
              </button>
            </div>
          </div>
          <div
            ref={(el) => {
              railRefs.current.trending = el;
            }}
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 snap-x -mx-4 px-4 sm:mx-0 sm:px-0"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {mostPlayedPool.map((tr, idx) =>
              renderAccesoRapidoTrackCard(tr, idx, mostPlayedPool, 'trend')
            )}
          </div>
        </section>
      )}

      {/* Horizontal Cover Art Carousels (Acceso rápido style) */}
      <HorizontalCardRail
        railKey="recentlyPlayed"
        title={translate(lang, 'recentlyPlayed')}
        tracks={recentlyPlayedPool}
        onSeeAll={() => onSeeAllLibrary('songs')}
      />

      <HorizontalCardRail
        railKey="recentlyAdded"
        title={translate(lang, 'recentlyAdded')}
        tracks={recentlyAddedPool}
        onSeeAll={() => onSeeAllLibrary('songs')}
      />

      {onLoadMoreMultimedia && (
        <div
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            homeBottomSwipeRef.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
              time: Date.now(),
            };
          }}
          onTouchEnd={(e) => {
            const st = homeBottomSwipeRef.current;
            homeBottomSwipeRef.current = null;
            if (!st || e.changedTouches.length !== 1) return;
            const t = e.changedTouches[0];
            const dy = t.clientY - st.y;
            const dx = t.clientX - st.x;
            if (dy < -36 && Math.abs(dy) > Math.abs(dx) && Date.now() - st.time < 900) {
              onLoadMoreMultimedia();
            }
          }}
          className="pt-1 touch-pan-y"
        >
          <button
            type="button"
            onClick={onLoadMoreMultimedia}
            disabled={isLoadingMultimedia}
            className="w-full min-h-[46px] px-4 rounded-2xl bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
          >
            {isLoadingMultimedia ? (
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <ArrowUp className="w-3.5 h-3.5" style={{ color: accentColor }} />
            )}
            <span>
              {isLoadingMultimedia
                ? es
                  ? 'Cargando 100 canciones multimedia…'
                  : 'Loading 100 multimedia songs…'
                : es
                ? `Desliza arriba con un dedo o pulsa para cargar más música (${allTracks.length} canciones)`
                : `Swipe up with one finger or tap to load more music (${allTracks.length} songs)`}
            </span>
          </button>
        </div>
      )}

      {/* Three-dots Quick Options Sheet for Mix & Subscription Cards */}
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
                  track={collectionMenu.tracks?.[0]}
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

            {collectionMenu.kind === 'mix' && collectionMenu.tracks && collectionMenu.tracks.length > 0 && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const list = collectionMenu.tracks!;
                    setCollectionMenu(null);
                    onPlayQueue(list, 0);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <Play className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                  <span>{translate(lang, 'playAll')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    const list = [...collectionMenu.tracks!].sort(() => Math.random() - 0.5);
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
                      const list = collectionMenu.tracks!;
                      setCollectionMenu(null);
                      onAddTracksToQueue(list);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <ListPlus className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{translate(lang, 'toQueue')}</span>
                  </button>
                )}

                {onOpenMix && (
                  <button
                    type="button"
                    onClick={() => {
                      const item = collectionMenu;
                      setCollectionMenu(null);
                      onOpenMix({
                        title: item.title,
                        subtitle: item.subtitle,
                        cover: item.cover,
                        tracks: item.tracks!,
                      });
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <ExternalLink className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{es ? 'Ver canciones y carátulas' : 'View songs & covers'}</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    const item = collectionMenu;
                    setCollectionMenu(null);
                    void handleExportCollectionTxt(item.title, item.tracks!);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <FileText className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Exportar canciones (.txt)' : 'Export songs (.txt)'}</span>
                </button>
              </>
            )}

            {collectionMenu.kind === 'sub' && collectionMenu.sub && (
              <>
                <button
                  type="button"
                  onClick={() => {
                    const sub = collectionMenu.sub!;
                    setCollectionMenu(null);
                    onOpenSubscription?.(sub);
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <ExternalLink className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                  <span>{es ? 'Abrir colección' : 'Open collection'}</span>
                </button>

                <button
                  type="button"
                  onClick={async () => {
                    const title = collectionMenu.title;
                    setCollectionMenu(null);
                    try {
                      if (navigator.clipboard?.writeText) {
                        await navigator.clipboard.writeText(title);
                        onToast?.(es ? 'Nombre copiado' : 'Name copied');
                      }
                    } catch {
                      // Ignore
                    }
                  }}
                  className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                >
                  <Copy className="w-4 h-4 shrink-0 text-zinc-300" />
                  <span>{es ? 'Copiar nombre' : 'Copy name'}</span>
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
