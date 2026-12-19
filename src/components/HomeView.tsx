import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  BellRing,
  Bookmark,
  Calendar,
  Cast,
  ChevronRight,
  Copy,
  Disc3,
  ExternalLink,
  FileText,
  Filter,
  ImagePlus,
  ListEnd,
  ListMusic,
  ListPlus,
  Martini,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Radio,
  RotateCcw,
  Settings,
  Shuffle,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { StationStarsIcon } from './StationStarsIcon';
import { MelodicBrandMark } from './MelodicBrandMark';
import { COVER_ARTWORKS } from '../data/catalog';
import { formatTime, resolveTrackCover, upgradeCoverUrl } from '../lib/importers';
import { createCalmTapHandler } from '../lib/touchGuard';
import { resolveLanguage, translate } from '../i18n';
import type {
  HomeSourceFilter,
  Language,
  Playlist,
  RemoteCollection,
  SpeedDialItem,
  Track,
} from '../types';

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
  onSeeAllLibrary: (subtab?: 'songs' | 'favorites' | 'albums' | 'artists' | 'playlists' | 'subscriptions') => void;
  onOpenContext: (track: Track) => void;
  subscriptions?: RemoteCollection[];
  onOpenSubscription?: (item: RemoteCollection) => void;
  onToggleSubscribe?: (item: RemoteCollection) => void;
  playlists?: Playlist[];
  showSpeedDial?: boolean;
  speedDialLimit?: 6 | 9 | 12;
  speedDialItems?: SpeedDialItem[];
  onOpenSpeedDialSettings?: () => void;
  onOpenPlaylist?: (playlistId: string) => void;
  onOpenArtist?: (artistName: string, tracks: Track[]) => void;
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
  onPlayNextTracks?: (tracks: Track[]) => void;
  onOpenStreaming?: () => void;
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
  onOpenMix,
  onSeeAllLibrary,
  onOpenContext,
  homeHeroImage,
  homeHeaderImage,
  subscriptions = [],
  onOpenSubscription,
  onToggleSubscribe,
  playlists = [],
  showSpeedDial = true,
  speedDialLimit = 9,
  speedDialItems = [],
  onOpenSpeedDialSettings,
  onOpenPlaylist,
  onOpenArtist,
  youtubeActive = false,
  customBgActive = false,
  onUploadHomeHero,
  onResetHomeHero,
  onUploadHomeHeader,
  onClearHomeHeader,
  onUploadCustomBg,
  onClearCustomBg,
  onToast,
  onAddTracksToQueue,
  onPlayNextTracks,
  onOpenStreaming,
  refreshTick = 0,
}) => {
  const es = resolveLanguage(lang) === 'es';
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
  const railRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const [activeReleaseIdx, setActiveReleaseIdx] = useState(0);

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
    () => [
      'Dark',
      'Techno',
      'Tech',
      'Melodic Techno',
      'Progressive',
      'Deep',
      'House',
      'Indie',
      'Pop',
      'Rock',
      'Heavy Metal',
      'Rap',
      'Flamenco',
      'Remember',
    ],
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
      tech: ['tech', 'tech house', 'techno', 'minimal'],
      'melodic techno': ['melodic techno', 'melodic', 'afterlife', 'techno', 'progressive'],
      progressive: ['progressive', 'synth', 'downtempo', 'trance', 'melodic'],
      deep: ['deep', 'deep house', 'melodic', 'chill', 'ambient', 'downtempo', 'groove'],
      house: ['house', 'deep house', 'nu-disco', 'disco', 'groove'],
      indie: ['indie', 'lo-fi', 'lofi', 'chill', 'pop', 'r&b'],
      pop: ['pop', 'synthpop', 'electro pop', 'indie pop'],
      rock: ['rock', 'alt rock', 'alternative', 'guitar', 'punk'],
      'heavy metal': ['heavy metal', 'metal', 'hard rock', 'thrash', 'death metal'],
      rap: ['rap', 'hip hop', 'hip-hop', 'trap', 'urban'],
      flamenco: ['flamenco', 'rumba', 'buleria', 'bulería', 'sevillana', 'guitarra', 'cante'],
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

  const artistNewReleases = useMemo(() => {
    const subArtistNames = new Set(
      subscriptions
        .filter((s) => s.kind === 'artist')
        .map((s) => String(s.title || '').trim().toLowerCase())
        .filter(Boolean)
    );
    const pool = genreFilteredPool.length ? genreFilteredPool : effectivePool;
    const sorted = [...pool].sort((a, b) => {
      const aArtist = String(a.artist || '').trim().toLowerCase();
      const bArtist = String(b.artist || '').trim().toLowerCase();
      const aSub = subArtistNames.has(aArtist) ? 1 : 0;
      const bSub = subArtistNames.has(bArtist) ? 1 : 0;
      if (bSub !== aSub) return bSub - aSub;
      const aYear = parseInt(String(a.year || ''), 10) || 0;
      const bYear = parseInt(String(b.year || ''), 10) || 0;
      if (bYear !== aYear) return bYear - aYear;
      return Number(b.addedAt || 0) - Number(a.addedAt || 0);
    });

    const out: Track[] = [];
    const seenArtists = new Set<string>();
    const seenIds = new Set<string>();

    // First pass: one newest release per distinct artist
    for (const tr of sorted) {
      if (!tr || !tr.id || seenIds.has(tr.id)) continue;
      const artistKey = String(tr.artist || '').trim().toLowerCase();
      if (artistKey && seenArtists.has(artistKey)) continue;
      if (artistKey) seenArtists.add(artistKey);
      seenIds.add(tr.id);
      out.push(tr);
      if (out.length >= 15) return out;
    }

    // Second pass: fill up to 15 releases from remaining newest tracks
    for (const tr of sorted) {
      if (!tr || !tr.id || seenIds.has(tr.id)) continue;
      seenIds.add(tr.id);
      out.push(tr);
      if (out.length >= 15) break;
    }

    if (!out.length) return [];
    const shift = refreshTick > 0 ? (refreshTick * 3) % out.length : 0;
    return shift ? [...out.slice(shift), ...out.slice(0, shift)] : out;
  }, [subscriptions, genreFilteredPool, effectivePool, refreshTick]);

  const featuredStationTrack =
    currentTrack ||
    artistNewReleases[Math.min(activeReleaseIdx, Math.max(0, artistNewReleases.length - 1))] ||
    activeOrFeaturedTrack;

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

  const recentAlbumsList = useMemo(() => {
    const map = new Map<
      string,
      { key: string; title: string; artist: string; cover: string; tracks: Track[]; latestAdded: number }
    >();
    const source = recentlyAddedPool.length ? recentlyAddedPool : effectivePool;
    for (const tr of source) {
      const albTitle = String(tr.album || '').trim() || String(tr.title || '').trim();
      if (!albTitle) continue;
      const k = albTitle.toLowerCase();
      const existing = map.get(k);
      if (existing) {
        existing.tracks.push(tr);
        if ((tr.addedAt || 0) > existing.latestAdded) {
          existing.latestAdded = tr.addedAt || 0;
        }
        if (!existing.cover && resolveTrackCover(tr)) {
          existing.cover = resolveTrackCover(tr);
        }
      } else {
        map.set(k, {
          key: k,
          title: albTitle,
          artist: tr.artist || (es ? 'Artista' : 'Artist'),
          cover: resolveTrackCover(tr) || COVER_ARTWORKS.neonSynth,
          tracks: [tr],
          latestAdded: tr.addedAt || 0,
        });
      }
    }
    return [...map.values()]
      .sort((a, b) => b.latestAdded - a.latestAdded)
      .slice(0, 16);
  }, [recentlyAddedPool, effectivePool, es]);

  const continueListeningCards = useMemo(() => {
    type ContinueCard = {
      key: string;
      progressLabel: string;
      title: string;
      subtitle: string;
      cover: string;
      track: Track;
      tracks: Track[];
      index: number;
    };
    const out: ContinueCard[] = [];
    const seen = new Set<string>();
    const totalPool = Math.max(effectivePool.length, 1);
    const pushCard = (
      key: string,
      tr: Track | null | undefined,
      subtitle: string,
      tracksList: Track[],
      index: number
    ) => {
      if (!tr || seen.has(key) || out.length >= 10) return;
      seen.add(key);
      const count = Math.max(tracksList.length, 1);
      const pos = Math.min(Math.max(index + 1, 1), count);
      out.push({
        key,
        progressLabel: `${pos} / ${count} · ${tr.artist || ''} - ${tr.title || ''}`,
        title: tr.title,
        subtitle,
        cover: resolveTrackCover(tr) || COVER_ARTWORKS.grooveRadio,
        track: tr,
        tracks: tracksList.length ? tracksList : [tr],
        index: Math.max(0, Math.min(index, Math.max(0, tracksList.length - 1))),
      });
    };

    if (activeOrFeaturedTrack) {
      const idx = effectivePool.findIndex((t) => t.id === activeOrFeaturedTrack.id);
      pushCard(
        `active_${activeOrFeaturedTrack.id}`,
        activeOrFeaturedTrack,
        activeOrFeaturedTrack.album || 'Track list',
        effectivePool.length ? effectivePool : [activeOrFeaturedTrack],
        idx >= 0 ? idx : 0
      );
    }

    for (const pl of playlists.slice(0, 3)) {
      if (!pl.tracks?.length) continue;
      pushCard(`pl_${pl.id}`, pl.tracks[0], pl.name, pl.tracks, 0);
    }

    const historySource = recentHistory.length ? recentHistory : recentlyPlayedPool;
    for (let i = 0; i < historySource.length && out.length < 10; i++) {
      const tr = historySource[i];
      if (activeOrFeaturedTrack && tr.id === activeOrFeaturedTrack.id) continue;
      pushCard(
        `hist_${tr.id}`,
        tr,
        tr.album || (es ? 'Escuchado recientemente' : 'Recently played'),
        historySource.slice(0, Math.min(historySource.length, totalPool)),
        i
      );
    }

    return out;
  }, [activeOrFeaturedTrack, playlists, recentHistory, recentlyPlayedPool, effectivePool, es]);

  const rediscoverAlbumsList = useMemo(() => {
    if (!recentAlbumsList.length) return [];
    const shift = (Math.floor(Date.now() / 86400000) + refreshTick * 3) % recentAlbumsList.length;
    const rotated = [...recentAlbumsList.slice(shift), ...recentAlbumsList.slice(0, shift)];
    return rotated.slice(0, 12);
  }, [recentAlbumsList, refreshTick]);

  const recentPlayedAlbumsList = useMemo(() => {
    const map = new Map<
      string,
      { key: string; title: string; artist: string; cover: string; tracks: Track[] }
    >();
    const source = recentlyPlayedPool.length ? recentlyPlayedPool : effectivePool;
    for (const tr of source) {
      const albTitle = String(tr.album || '').trim() || String(tr.title || '').trim();
      if (!albTitle) continue;
      const k = albTitle.toLowerCase();
      if (!map.has(k)) {
        map.set(k, {
          key: k,
          title: albTitle,
          artist: tr.artist || (es ? 'Artista' : 'Artist'),
          cover: resolveTrackCover(tr) || COVER_ARTWORKS.neonSynth,
          tracks: [tr],
        });
      } else {
        map.get(k)!.tracks.push(tr);
      }
      if (map.size >= 16) break;
    }
    return [...map.values()];
  }, [recentlyPlayedPool, effectivePool, es]);

  const randomArtistsList = useMemo(() => {
    const map = new Map<string, { key: string; name: string; cover: string; track: Track; tracks: Track[] }>();
    const source = effectivePool.length ? effectivePool : allTracks;
    for (const tr of source) {
      const raw = String(tr.artist || '').trim();
      if (!raw || raw.toLowerCase() === 'unknown') continue;
      const first = raw.split(/[,&/]/)[0].trim() || raw;
      const k = first.toLowerCase();
      const existing = map.get(k);
      if (existing) {
        existing.tracks.push(tr);
      } else {
        map.set(k, {
          key: k,
          name: first,
          cover: resolveTrackCover(tr) || COVER_ARTWORKS.velvetEcho,
          track: tr,
          tracks: [tr],
        });
      }
    }
    const items = [...map.values()];
    if (!items.length) return [];
    const shift = (refreshTick * 5 + 3) % items.length;
    return [...items.slice(shift), ...items.slice(0, shift)].slice(0, 16);
  }, [effectivePool, allTracks, refreshTick]);

  const randomAlbumsList = useMemo(() => {
    if (!recentAlbumsList.length) return [];
    const reversed = [...recentAlbumsList].reverse();
    const shift = (refreshTick * 4 + 1) % reversed.length;
    return [...reversed.slice(shift), ...reversed.slice(0, shift)].slice(0, 12);
  }, [recentAlbumsList, refreshTick]);

  const topTracksRows = useMemo(() => {
    const list = mostPlayedPool.length ? mostPlayedPool : effectivePool;
    return list.slice(0, 5);
  }, [mostPlayedPool, effectivePool]);

  const handleCycleSourceFilter = () => {
    const order: HomeSourceFilter[] = ['all', 'local', 'network'];
    const next = order[(order.indexOf(sourceFilter) + 1) % order.length];
    onChangeSourceFilter(next);
    const label =
      next === 'all'
        ? es
          ? 'Filtro: Todo'
          : 'Filter: All'
        : next === 'local'
        ? es
          ? 'Filtro: Local'
          : 'Filter: Local'
        : es
        ? 'Filtro: Red / Streaming'
        : 'Filter: Network';
    onToast?.(label);
  };

  const handleLaunchHomeMix = (kind: 'tracks' | 'album' | 'decade') => {
    const pool = effectivePool.length ? effectivePool : allTracks;
    if (!pool.length) {
      onToast?.(es ? 'No hay pistas disponibles' : 'No tracks available');
      return;
    }
    const shuffleCopy = (arr: Track[]) => {
      const copy = arr.slice();
      for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j], copy[i]];
      }
      return copy;
    };
    if (kind === 'tracks') {
      const queue = shuffleCopy(pool).slice(0, 60);
      onPlayQueue(queue, 0);
      onToast?.(es ? 'Mix de pistas iniciado' : 'Tracks mix started');
      return;
    }
    if (kind === 'album') {
      const picked =
        recentAlbumsList.length > 0
          ? recentAlbumsList[Math.floor(Math.random() * Math.min(recentAlbumsList.length, 10))]
          : null;
      if (picked && picked.tracks.length) {
        onPlayQueue(picked.tracks, 0);
        onToast?.(es ? `Mix de álbum: ${picked.title}` : `Album mix: ${picked.title}`);
        return;
      }
      onPlayQueue(shuffleCopy(pool).slice(0, 40), 0);
      return;
    }
    const decadeMatches = pool.filter((t) => {
      const yr = String(t.year || '');
      return /^(198|199|200|201|202)/.test(yr);
    });
    const decadeQueue = shuffleCopy(decadeMatches.length >= 4 ? decadeMatches : pool).slice(0, 50);
    onPlayQueue(decadeQueue, 0);
    onToast?.(es ? 'Mix de la década iniciado' : 'Decade mix started');
  };

  const speedDialCards = useMemo(() => {
    type Card = {
      key: string;
      title: string;
      cover: string;
      tracks: Track[];
      kind: 'playlist' | 'artist' | 'album' | 'track';
      playlistId?: string;
      artistName?: string;
      track?: Track;
    };
    const out: Card[] = [];
    const seen = new Set<string>();
    const maxCards = Math.max(speedDialLimit, 17); // leaves room for the trailing 3-dots tile to form clean pages of 6
    const push = (c: Card) => {
      const k = `${c.kind}:${c.key.toLowerCase()}`;
      if (seen.has(k) || out.length >= maxCards) return;
      seen.add(k);
      out.push(c);
    };

    // 1. User-pinned items from Settings -> Marcador rápido
    for (const item of speedDialItems) {
      if (out.length >= maxCards) break;
      if (item.kind === 'playlist') {
        const pl = playlists.find((p) => p.id === item.id || p.name === item.title);
        if (pl) {
          push({
            key: pl.id,
            title: pl.name,
            cover: pl.tracks[0] ? resolveTrackCover(pl.tracks[0]) : item.cover || COVER_ARTWORKS.neonSynth,
            tracks: pl.tracks,
            kind: 'playlist',
            playlistId: pl.id,
          });
        }
      } else if (item.kind === 'artist') {
        const artistTracks = allTracks.filter(
          (t) => String(t.artist || '').toLowerCase().includes(item.title.toLowerCase())
        );
        push({
          key: item.id || item.title,
          title: item.title,
          cover: item.cover || (artistTracks[0] ? resolveTrackCover(artistTracks[0]) : COVER_ARTWORKS.neonSynth),
          tracks: artistTracks,
          kind: 'artist',
          artistName: item.title,
        });
      } else if (item.kind === 'track') {
        const tr = allTracks.find((t) => t.id === item.id);
        if (tr) {
          push({
            key: tr.id,
            title: tr.title,
            cover: resolveTrackCover(tr) || item.cover || COVER_ARTWORKS.neonSynth,
            tracks: [tr],
            kind: 'track',
            track: tr,
          });
        }
      } else {
        const albumTracks = allTracks.filter(
          (t) => String(t.album || '').toLowerCase() === item.title.toLowerCase()
        );
        push({
          key: item.id || item.title,
          title: item.title,
          cover: item.cover || (albumTracks[0] ? resolveTrackCover(albumTracks[0]) : COVER_ARTWORKS.neonSynth),
          tracks: albumTracks,
          kind: 'album',
        });
      }
    }

    // 2. Auto-fill with playlists (iconic 2x2 collage look)
    for (const pl of playlists) {
      if (out.length >= maxCards) break;
      if (!pl.tracks.length) continue;
      push({
        key: pl.id,
        title: pl.name,
        cover: resolveTrackCover(pl.tracks[0]) || COVER_ARTWORKS.neonSynth,
        tracks: pl.tracks,
        kind: 'playlist',
        playlistId: pl.id,
      });
    }

    // 3. Auto-fill with top tracks from quickPicksPool
    for (const tr of quickPicksPool) {
      if (out.length >= maxCards) break;
      push({
        key: tr.id,
        title: tr.title,
        cover: resolveTrackCover(tr) || COVER_ARTWORKS.neonSynth,
        tracks: [tr],
        kind: 'track',
        track: tr,
      });
    }

    return out;
  }, [allTracks, playlists, quickPicksPool, speedDialItems, speedDialLimit]);

  const handleShuffleSpeedDial = () => {
    const seen = new Set<string>();
    const combined: Track[] = [];
    for (const card of speedDialCards) {
      for (const tr of card.tracks) {
        if (!tr?.id || seen.has(tr.id)) continue;
        seen.add(tr.id);
        combined.push(tr);
      }
    }
    if (!combined.length) {
      onToast?.(es ? 'No hay canciones en Marcador rápido' : 'No songs in Speed dial');
      return;
    }
    const shuffled = combined.slice();
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    onPlayQueue(shuffled, 0);
    onToast?.(
      es
        ? `Aleatorio: ${shuffled.length} canciones marcadas`
        : `Shuffle: ${shuffled.length} pinned songs`
    );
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
        className={`group relative w-[43vw] max-w-[192px] sm:w-[184px] aspect-square shrink-0 snap-start rounded-[20px] overflow-hidden bg-zinc-900 border transition-all cursor-pointer select-none shadow-lg ${
          active ? 'ring-2 border-transparent' : 'border-white/[0.08] hover:border-white/25'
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
      {/* Full-Bleed Single Release Hero reaching top edge; Melodic logo top-left & 3-dots + Equalizer top-right */}
      <div className="relative -mx-4 sm:-mx-8 overflow-x-clip">
        {/* Floating Top-Left Brand Logo & Wordmark */}
        <div className="absolute top-[max(0.9rem,calc(env(safe-area-inset-top,0px)+0.55rem))] left-4 sm:left-8 z-30 pointer-events-none flex items-center gap-2 drop-shadow-[0_2px_14px_rgba(0,0,0,0.85)]">
          <span
            className="flex items-center justify-center w-8 h-8 rounded-xl bg-black/35 backdrop-blur-md border border-white/15 shadow-lg"
            style={{ color: accentColor }}
          >
            <MelodicBrandMark className="w-[19px] h-[19px]" />
          </span>
          <span className="font-display text-[19px] sm:text-xl font-extrabold tracking-tight text-white">
            Melodic
          </span>
        </div>

        {/* Minimal floating top-right pill: Three Dots + Equalizer ONLY */}
        <div
          ref={headerMenuRef}
          className="absolute top-[max(0.85rem,calc(env(safe-area-inset-top,0px)+0.5rem))] right-3.5 sm:right-6 z-30"
        >
          <div className="flex flex-col items-center gap-0.5 p-0.5 rounded-full bg-black/35 backdrop-blur-xl border border-white/20 shadow-[0_8px_28px_rgba(0,0,0,0.45)]">
            <button
              type="button"
              onClick={() => setHeaderMenuOpen((v) => !v)}
              className="w-9 h-9 rounded-full hover:bg-white/15 text-white flex items-center justify-center transition-colors"
              aria-label={es ? 'Opciones y ajustes' : 'Options and settings'}
              aria-expanded={headerMenuOpen}
              title={es ? 'Opciones' : 'Options'}
            >
              <MoreVertical className="w-[17px] h-[17px]" />
            </button>

            {onOpenEq && (
              <button
                type="button"
                onClick={onOpenEq}
                className="w-9 h-9 rounded-full hover:bg-white/15 text-white flex items-center justify-center transition-colors"
                style={eqEnabled ? { color: accentColor } : undefined}
                aria-label={translate(lang, 'equalizer')}
                title={translate(lang, 'equalizer')}
              >
                <SlidersHorizontal className="w-4 h-4" />
              </button>
            )}
          </div>

          {headerMenuOpen && (
            <div className="absolute right-0 mt-2 w-68 max-h-[75vh] overflow-y-auto rounded-2xl bg-zinc-950/95 backdrop-blur-xl border border-white/15 shadow-2xl p-1.5 space-y-0.5 z-40">
              {/* Source filter (Todo / Local / Red) */}
              <div className="px-1.5 pt-1 pb-2 mb-1 border-b border-white/10">
                <div
                  className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white/[0.06] border border-white/10"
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
                        className={`min-h-[30px] px-2 rounded-lg text-[11px] font-semibold transition-colors whitespace-nowrap ${
                          active ? 'bg-white text-black' : 'text-zinc-300 hover:text-white'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Genre chips inside menu */}
              {availableGenres.length > 0 && (
                <div className="px-1.5 pt-1 pb-2 mb-1 border-b border-white/10">
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setSelectedGenre('all')}
                      className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                        selectedGenre === 'all'
                          ? 'bg-white text-black border-white'
                          : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:text-white'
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
                          className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                            active
                              ? 'text-black border-transparent'
                              : 'bg-white/[0.05] text-zinc-300 border-white/10 hover:text-white'
                          }`}
                          style={active ? { backgroundColor: accentColor } : undefined}
                        >
                          {genre}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Primary Navigation Actions */}
              {featuredStationTrack && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      onStartRadio(featuredStationTrack);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <StationStarsIcon className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                    <span className="truncate">{translate(lang, 'startRadio')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setHeaderMenuOpen(false);
                      if (onShuffleAllArtists) {
                        onShuffleAllArtists();
                      } else if (artistNewReleases.length > 0) {
                        const shuffled = [...artistNewReleases].sort(() => Math.random() - 0.5);
                        onPlayQueue(shuffled, 0);
                      }
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <Shuffle className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span className="truncate">{es ? 'Reproducción aleatoria' : 'Shuffle'}</span>
                  </button>

                  {onPlayNextTracks && (
                    <button
                      type="button"
                      onClick={() => {
                        const target = artistNewReleases[activeReleaseIdx] || featuredStationTrack;
                        setHeaderMenuOpen(false);
                        onPlayNextTracks([target]);
                      }}
                      className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                    >
                      <ListEnd className="w-4 h-4 shrink-0 text-zinc-300" />
                      <span className="truncate">{translate(lang, 'playNext')}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const target = artistNewReleases[activeReleaseIdx] || featuredStationTrack;
                      setHeaderMenuOpen(false);
                      onOpenContext(target);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-medium text-white flex items-center gap-2.5 text-left transition-colors"
                  >
                    <ListPlus className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span className="truncate">{es ? 'Opciones del lanzamiento' : 'Release options'}</span>
                  </button>
                </>
              )}

              <button
                type="button"
                onClick={() => {
                  setHeaderMenuOpen(false);
                  onSeeAllLibrary('subscriptions');
                }}
                className="w-full px-3 py-2.5 rounded-xl hover:bg-white/10 text-xs font-semibold text-white flex items-center gap-2.5 text-left transition-colors"
              >
                {subscriptions.length > 0 ? (
                  <BellRing className="w-4 h-4 shrink-0" style={{ color: accentColor }} />
                ) : (
                  <Bell className="w-4 h-4 shrink-0 text-zinc-300" />
                )}
                <span className="truncate">{es ? 'Suscripciones' : 'Subscriptions'}</span>
              </button>

              {onOpenSettings && (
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
              )}

              {(onUploadHomeHeader || onUploadHomeHero || onUploadCustomBg || homeHeaderImage || homeHeroImage || customBgActive) && (
                <div className="pt-1 mt-1 border-t border-white/10 space-y-0.5">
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

        {/* Top Full-Bleed Single Release Stage (horizontal touch-swipe through 15 releases) */}
        {!usePreviousUi ? (
          <section className="relative z-10 w-full">
            {youtubeActive ? (
              <div className="relative flex items-center justify-center w-full pt-safe-top bg-black shadow-2xl">
                <div
                  id="melodic-yt-home-target"
                  className="w-full max-w-[640px] min-h-[220px] aspect-video bg-black"
                  aria-label={es ? 'Vídeo en reproducción' : 'Video playback'}
                />
              </div>
            ) : artistNewReleases.length > 0 ? (
              <div
                className="flex w-full overflow-x-auto no-scrollbar snap-x snap-mandatory"
                style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
                onScroll={(e) => {
                  const el = e.currentTarget;
                  const slideWidth = Math.max(1, el.clientWidth);
                  const nextIdx = Math.round(el.scrollLeft / slideWidth);
                  if (nextIdx !== activeReleaseIdx && nextIdx >= 0 && nextIdx < artistNewReleases.length) {
                    setActiveReleaseIdx(nextIdx);
                  }
                }}
              >
                {artistNewReleases.map((tr, idx) => {
                  const active = currentTrackId === tr.id;
                  const coverRaw = idx === 0 && homeHeroImage ? homeHeroImage : resolveTrackCover(tr);
                  const coverHi = coverRaw ? upgradeCoverUrl(coverRaw) : COVER_ARTWORKS.neonSynth;
                  return (
                    <div
                      key={`rel_hero_${tr.id}_${idx}`}
                      role="button"
                      tabIndex={0}
                      {...createCalmTapHandler(() => {
                        if (active && onOpenPlayer) {
                          onOpenPlayer();
                        } else {
                          onPlayQueue(artistNewReleases, idx);
                        }
                      })}
                      className="relative w-full min-w-full shrink-0 snap-center h-[58svh] min-h-[390px] max-h-[560px] sm:h-[500px] overflow-hidden bg-zinc-950 cursor-pointer select-none"
                      style={{ touchAction: 'pan-x pan-y' }}
                    >
                      <CoverArt
                        track={tr}
                        src={coverHi}
                        alt={tr.title}
                        className="w-full h-full"
                        rounded="rounded-none"
                      />

                      {/* Subtle top scrim for floating logo/icons + seamless bottom fade into #070708 */}
                      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/50 via-black/15 to-transparent pointer-events-none" />
                      <div className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-[#070708] via-[#070708]/45 to-transparent pointer-events-none" />

                      {/* Bottom-Left Iniciar emisora + Typography */}
                      <div className="absolute inset-x-0 bottom-0 px-5 sm:px-8 pb-6 pointer-events-none">
                        <button
                          type="button"
                          onPointerDown={(e) => e.stopPropagation()}
                          onTouchStart={(e) => e.stopPropagation()}
                          onTouchEnd={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            onStartRadio(tr);
                          }}
                          className="pointer-events-auto mb-3 min-h-[34px] px-3.5 rounded-full bg-black/45 hover:bg-black/65 backdrop-blur-md border border-white/20 text-xs font-semibold text-white inline-flex items-center gap-1.5 shadow-lg transition-colors active:scale-95"
                          aria-label={translate(lang, 'startRadio')}
                          title={translate(lang, 'startRadio')}
                        >
                          <StationStarsIcon className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                          <span>{es ? 'Iniciar emisora' : translate(lang, 'startRadio')}</span>
                        </button>
                        <h1 className="font-display text-[28px] sm:text-4xl font-extrabold leading-[1.08] tracking-tight text-white line-clamp-2 drop-shadow-[0_2px_16px_rgba(0,0,0,0.92)]">
                          {tr.title}
                        </h1>
                        <div className="flex items-center gap-2 mt-1.5 min-w-0">
                          {active && (
                            <span
                              className="w-2 h-2 rounded-full shrink-0"
                              style={{ backgroundColor: accentColor }}
                              aria-hidden="true"
                            />
                          )}
                          <p className="text-[15px] sm:text-base text-zinc-200/95 font-medium truncate drop-shadow-[0_1px_10px_rgba(0,0,0,0.9)]">
                            {tr.artist}
                            {tr.year ? ` · ${tr.year}` : ''}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="relative h-[320px] sm:h-[360px] w-full overflow-hidden bg-zinc-950 flex items-end justify-between gap-4 px-5 sm:px-8 pb-6">
                {homeHeaderImage && (
                  <img
                    src={homeHeaderImage}
                    alt=""
                    referrerPolicy="no-referrer"
                    className="absolute inset-0 w-full h-full object-cover"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[#070708] via-black/45 to-black/25 pointer-events-none" />
                <div className="relative z-10 min-w-0">
                  <h1 className="font-display text-3xl font-extrabold text-white">
                    {translate(lang, 'homeGreeting')}
                  </h1>
                  <p className="text-sm text-zinc-300 mt-1">{translate(lang, 'homeGreetingSub')}</p>
                </div>
                {onOpenPlayer && (
                  <button
                    type="button"
                    onClick={handleHeroPlay}
                    className="relative z-10 w-12 h-12 rounded-full text-black flex items-center justify-center shrink-0"
                    style={{ backgroundColor: accentColor }}
                    aria-label={translate(lang, 'playAll')}
                  >
                    <Play className="w-5 h-5 fill-current ml-0.5" />
                  </button>
                )}
              </div>
            )}
          </section>
        ) : (
          <div className="relative h-[max(4.75rem,calc(env(safe-area-inset-top,0px)+3.5rem))] w-full overflow-hidden">
            {homeHeaderImage && (
              <>
                <img
                  src={homeHeaderImage}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black/35 to-[#070708]" />
              </>
            )}
          </div>
        )}

        {sourceFilter === 'local' && filteredPool.length === 0 && (
          <div className="relative z-10 mx-4 sm:mx-8 mt-3 rounded-2xl bg-zinc-900/70 border border-white/10 px-4 py-3 text-xs text-zinc-400">
            {es
              ? 'Aún no hay archivos locales importados — mostrando todo tu catálogo.'
              : 'No local files imported yet — showing full catalog.'}
          </div>
        )}
      </div>

      {/* Quick Accent Action Toolbar + 3 Solid Mix Tiles matching reference proportions */}
      <section className="space-y-2.5">
        {/* 3-icon accent toolbar matching reference */}
        <div className="grid grid-cols-3 items-center justify-items-center pt-0.5">
          <button
            type="button"
            onClick={handleCycleSourceFilter}
            className="min-w-[44px] min-h-[36px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
            aria-label={es ? 'Filtrar origen de música' : 'Filter music source'}
            title={
              sourceFilter === 'all'
                ? es
                  ? 'Filtro: Todo'
                  : 'Filter: All'
                : sourceFilter === 'local'
                ? es
                  ? 'Filtro: Local'
                  : 'Filter: Local'
                : es
                ? 'Filtro: Red'
                : 'Filter: Network'
            }
          >
            <Filter className="w-[18px] h-[18px]" strokeWidth={1.85} style={{ color: accentColor }} />
          </button>

          <button
            type="button"
            onClick={() => handleLaunchHomeMix('tracks')}
            className="min-w-[44px] min-h-[36px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
            aria-label={es ? 'Reproducir cola aleatoria' : 'Play shuffled queue'}
            title={es ? 'Reproducir cola aleatoria' : 'Play shuffled queue'}
          >
            <ListMusic className="w-[18px] h-[18px]" strokeWidth={1.85} style={{ color: accentColor }} />
          </button>

          <button
            type="button"
            onClick={() => {
              if (onOpenStreaming) {
                onOpenStreaming();
              } else if (activeOrFeaturedTrack) {
                onStartRadio(activeOrFeaturedTrack);
              } else {
                onOpenEq?.();
              }
            }}
            className="min-w-[44px] min-h-[36px] rounded-xl flex items-center justify-center hover:bg-white/[0.06] active:scale-95 transition-all"
            aria-label={es ? 'Radios y streaming' : 'Radio & streaming'}
            title={es ? 'Radios y streaming' : 'Radio & streaming'}
          >
            <Cast className="w-[18px] h-[18px]" strokeWidth={1.85} style={{ color: accentColor }} />
          </button>
        </div>

        {/* 3 Solid Accent Mix Tiles */}
        <div className="grid grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => handleLaunchHomeMix('tracks')}
            className="min-h-[68px] px-2 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1.5 text-center shadow-lg active:scale-[0.97] transition-transform"
            style={{ backgroundColor: accentColor }}
          >
            <Martini className="w-[19px] h-[19px] text-[#070708]" strokeWidth={1.9} />
            <span className="text-[11.5px] sm:text-[12px] font-medium text-[#070708] leading-tight truncate max-w-full">
              {es ? 'Mix de pistas' : 'Track mix'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleLaunchHomeMix('album')}
            className="min-h-[68px] px-2 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1.5 text-center shadow-lg active:scale-[0.97] transition-transform"
            style={{ backgroundColor: accentColor }}
          >
            <Disc3 className="w-[19px] h-[19px] text-[#070708]" strokeWidth={1.9} />
            <span className="text-[11.5px] sm:text-[12px] font-medium text-[#070708] leading-tight truncate max-w-full">
              {es ? 'Mix de álbum...' : 'Album mix'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => handleLaunchHomeMix('decade')}
            className="min-h-[68px] px-2 py-2.5 rounded-xl flex flex-col items-center justify-center gap-1.5 text-center shadow-lg active:scale-[0.97] transition-transform"
            style={{ backgroundColor: accentColor }}
          >
            <Calendar className="w-[19px] h-[19px] text-[#070708]" strokeWidth={1.9} />
            <span className="text-[11.5px] sm:text-[12px] font-medium text-[#070708] leading-tight truncate max-w-full">
              {es ? 'Mix de la déc...' : 'Decade mix'}
            </span>
          </button>
        </div>
      </section>

      {/* Continuar escuchando — wide horizontal cards matching reference */}
      {continueListeningCards.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Continuar escuchando' : 'Continue listening'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('songs')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todas las canciones' : 'See all songs'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {continueListeningCards.map((card) => (
              <div
                key={card.key}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onPlayQueue(card.tracks, card.index))}
                className="relative snap-start shrink-0 w-[84vw] max-w-[340px] h-[96px] rounded-xl overflow-hidden bg-zinc-950/90 border border-white/[0.06] cursor-pointer active:scale-[0.985] transition-transform flex items-center gap-3 p-2"
              >
                {/* Dimmed full-width cover backdrop */}
                <img
                  src={upgradeCoverUrl(card.cover)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-35 scale-105 pointer-events-none"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-r from-[#070708]/95 via-[#070708]/70 to-[#070708]/80 pointer-events-none"
                  aria-hidden="true"
                />

                {/* Square thumbnail with circular play badge bottom-left */}
                <div className="relative z-10 w-[80px] h-[80px] rounded-lg overflow-hidden shrink-0 shadow-md ring-1 ring-white/10">
                  <CoverArt track={card.track} alt={card.title} className="w-full h-full" rounded="rounded-lg" />
                  <span
                    className="absolute bottom-1.5 left-1.5 w-7 h-7 rounded-full bg-black/75 border border-white/15 flex items-center justify-center backdrop-blur-sm"
                    aria-hidden="true"
                  >
                    <Play className="w-3.5 h-3.5 fill-current ml-0.5" style={{ color: accentColor }} />
                  </span>
                </div>

                {/* Progress + Artist - Title + Subtitle */}
                <div className="relative z-10 min-w-0 flex-1 self-end pb-1">
                  <p className="text-[13px] font-medium text-white truncate drop-shadow-sm">
                    {card.progressLabel}
                  </p>
                  <p className="text-xs text-zinc-300/90 truncate mt-0.5">
                    {card.subtitle}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Álbumes añadidos recientemente — square cover strip matching reference */}
      {recentAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Álbumes añadidos recientemente' : 'Recently added albums'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {recentAlbumsList.map((alb) => (
              <div
                key={alb.key}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => {
                  if (onOpenMix) {
                    onOpenMix({
                      title: alb.title,
                      subtitle: alb.artist,
                      cover: alb.cover,
                      tracks: alb.tracks,
                    });
                  } else {
                    onPlayQueue(alb.tracks, 0);
                  }
                })}
                className="snap-start shrink-0 w-[132px] sm:w-[152px] cursor-pointer group active:scale-[0.98] transition-transform"
              >
                <div className="w-full aspect-square rounded-xl overflow-hidden bg-zinc-900 border border-white/[0.06] shadow-md">
                  <CoverArt
                    track={alb.tracks[0]}
                    alt={alb.title}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                    rounded="rounded-xl"
                  />
                </div>
                <p className="text-[13px] font-semibold text-white truncate mt-2 leading-tight">
                  {alb.title}
                </p>
                <p className="text-xs text-zinc-400 truncate mt-0.5 leading-tight">
                  {alb.artist}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Redescubrir álbumes — large square cards with overlaid artist & album title */}
      {rediscoverAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Redescubrir álbumes' : 'Rediscover albums'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {rediscoverAlbumsList.map((alb) => (
              <div
                key={`redisc_${alb.key}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => {
                  if (onOpenMix) {
                    onOpenMix({
                      title: alb.title,
                      subtitle: alb.artist,
                      cover: alb.cover,
                      tracks: alb.tracks,
                    });
                  } else {
                    onPlayQueue(alb.tracks, 0);
                  }
                })}
                className="relative snap-start shrink-0 w-[52vw] max-w-[204px] aspect-square rounded-2xl overflow-hidden bg-zinc-900 border border-white/[0.06] shadow-lg cursor-pointer group active:scale-[0.98] transition-transform"
              >
                <CoverArt
                  track={alb.tracks[0]}
                  alt={alb.title}
                  className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                  rounded="rounded-none"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/25 to-transparent pointer-events-none"
                  aria-hidden="true"
                />
                <div className="absolute inset-x-0 bottom-0 p-3 pointer-events-none">
                  <p className="text-[11px] font-medium text-zinc-200 truncate">{alb.artist}</p>
                  <p className="text-sm font-bold text-white truncate leading-tight mt-0.5">{alb.title}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Últimos álbumes reproducidos — 2-row horizontal scrollable grid matching reference */}
      {recentPlayedAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Últimos álbumes reproducidos' : 'Recently played albums'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="grid grid-flow-col grid-rows-2 auto-cols-[68vw] sm:auto-cols-[248px] gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {recentPlayedAlbumsList.map((alb) => (
              <div
                key={`recplay_alb_${alb.key}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => {
                  if (onOpenMix) {
                    onOpenMix({
                      title: alb.title,
                      subtitle: alb.artist,
                      cover: alb.cover,
                      tracks: alb.tracks,
                    });
                  } else {
                    onPlayQueue(alb.tracks, 0);
                  }
                })}
                className="relative snap-start h-[138px] rounded-xl overflow-hidden bg-zinc-900 border border-white/[0.06] cursor-pointer group active:scale-[0.985] transition-transform"
              >
                <CoverArt
                  track={alb.tracks[0]}
                  alt={alb.title}
                  className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                  rounded="rounded-none"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-t from-black/88 via-black/20 to-transparent pointer-events-none"
                  aria-hidden="true"
                />
                <p className="absolute inset-x-3 bottom-2.5 text-center text-[13px] font-semibold text-white truncate drop-shadow pointer-events-none">
                  {alb.title}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Artistas aleatorios — circular avatars matching reference */}
      {randomArtistsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Artistas aleatorios' : 'Random artists'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('artists')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver artistas' : 'See artists'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {randomArtistsList.map((artist) => (
              <div
                key={`rand_art_${artist.key}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => {
                  if (onOpenArtist) {
                    onOpenArtist(artist.name, artist.tracks);
                  } else {
                    onPlayQueue(artist.tracks, 0);
                  }
                })}
                className="snap-start shrink-0 w-[120px] sm:w-[136px] flex flex-col items-center cursor-pointer group active:scale-[0.97] transition-transform"
              >
                <div className="w-[120px] h-[120px] sm:w-[136px] sm:h-[136px] rounded-full overflow-hidden bg-zinc-900 border border-white/[0.08] shadow-md">
                  <CoverArt
                    track={artist.track}
                    alt={artist.name}
                    className="w-full h-full group-hover:scale-105 transition-transform duration-300"
                    rounded="rounded-full"
                  />
                </div>
                <p className="text-[13px] font-medium text-white truncate max-w-full mt-2.5 text-center">
                  {artist.name}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Álbumes aleatorios — wide landscape backdrop cards matching reference */}
      {randomAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Álbumes aleatorios' : 'Random albums'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {randomAlbumsList.map((alb) => (
              <div
                key={`rand_alb_${alb.key}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onPlayQueue(alb.tracks, 0))}
                className="relative snap-start shrink-0 w-[72vw] max-w-[280px] h-[82px] rounded-xl overflow-hidden bg-zinc-950 border border-white/[0.06] cursor-pointer active:scale-[0.985] transition-transform flex items-center gap-3 p-2.5"
              >
                <img
                  src={upgradeCoverUrl(alb.cover)}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover opacity-35 scale-105 pointer-events-none"
                />
                <div
                  className="absolute inset-0 bg-gradient-to-r from-[#070708]/92 via-[#070708]/68 to-[#070708]/82 pointer-events-none"
                  aria-hidden="true"
                />
                <div className="relative z-10 w-[62px] h-[62px] rounded-lg overflow-hidden shrink-0 ring-1 ring-white/10 shadow-md">
                  <CoverArt track={alb.tracks[0]} alt={alb.title} className="w-full h-full" rounded="rounded-lg" />
                  <span
                    className="absolute bottom-1 left-1 w-6 h-6 rounded-full bg-black/75 border border-white/15 flex items-center justify-center backdrop-blur-sm"
                    aria-hidden="true"
                  >
                    <Play className="w-3 h-3 fill-current ml-0.5" style={{ color: accentColor }} />
                  </span>
                </div>
                <div className="relative z-10 min-w-0 flex-1">
                  <p className="text-[13px] font-semibold text-white truncate">{alb.title}</p>
                  <p className="text-xs text-zinc-300/90 truncate mt-0.5">{alb.artist}</p>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Continuar escuchando el álbum — compact square covers with play badge bottom-left */}
      {recentAlbumsList.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Continuar escuchando el álbum' : 'Continue listening to album'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('albums')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todos los álbumes' : 'See all albums'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div
            className="flex gap-2.5 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
            style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
          >
            {recentAlbumsList.slice(0, 12).map((alb) => (
              <div
                key={`cont_alb_${alb.key}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onPlayQueue(alb.tracks, 0))}
                className="relative snap-start shrink-0 w-[100px] h-[100px] rounded-xl overflow-hidden bg-zinc-900 border border-white/[0.06] cursor-pointer active:scale-[0.97] transition-transform"
              >
                <CoverArt track={alb.tracks[0]} alt={alb.title} className="w-full h-full" rounded="rounded-xl" />
                <span
                  className="absolute bottom-1.5 left-1.5 w-7 h-7 rounded-full bg-black/75 border border-white/15 flex items-center justify-center backdrop-blur-sm"
                  aria-hidden="true"
                >
                  <Play className="w-3.5 h-3.5 fill-current ml-0.5" style={{ color: accentColor }} />
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Pistas más reproducidas — clean vertical list matching reference */}
      {topTracksRows.length > 0 && (
        <section className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Pistas más reproducidas' : 'Most played tracks'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('songs')}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0 transition-colors"
              aria-label={es ? 'Ver todas las canciones' : 'See all songs'}
            >
              <ChevronRight className="w-5 h-5" style={{ color: accentColor }} />
            </button>
          </div>

          <div className="space-y-1">
            {topTracksRows.map((tr, idx) => (
              <div
                key={`top_row_${tr.id}`}
                role="button"
                tabIndex={0}
                {...createCalmTapHandler(() => onPlayQueue(mostPlayedPool, idx))}
                className="flex items-center gap-3 px-1.5 py-2 rounded-xl hover:bg-white/[0.06] active:bg-white/[0.1] cursor-pointer transition-colors"
              >
                <div className="w-12 h-12 rounded-lg overflow-hidden bg-zinc-900 shrink-0 border border-white/[0.06]">
                  <CoverArt track={tr} alt={tr.title} className="w-full h-full" rounded="rounded-lg" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-medium text-white truncate leading-tight">{tr.title}</p>
                  <p className="text-xs text-zinc-400 truncate mt-0.5 leading-tight">
                    {[tr.artist, tr.year].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <span className="text-xs font-mono-tabular text-zinc-400 shrink-0">
                  {tr.duration > 0 ? formatTime(tr.duration) : 'LIVE'}
                </span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenContext(tr);
                  }}
                  className="w-9 h-9 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center shrink-0"
                  aria-label={es ? `Opciones de ${tr.title}` : `Options for ${tr.title}`}
                >
                  <MoreVertical className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Marcador rápido — swipeable horizontal columns/pages of 6 large icons */}
      {showSpeedDial && speedDialCards.length > 0 && (() => {
        const tiles: Array<
          | { isConfig: false; card: (typeof speedDialCards)[number] }
          | { isConfig: true }
        > = [
          ...speedDialCards.map((card) => ({ isConfig: false as const, card })),
          { isConfig: true as const },
        ];
        const pages: Array<typeof tiles> = [];
        for (let i = 0; i < tiles.length; i += 6) {
          pages.push(tiles.slice(i, i + 6));
        }
        return (
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                {es ? 'Marcador rápido' : 'Speed dial'}
              </h2>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={handleShuffleSpeedDial}
                  className="min-h-[34px] px-3 rounded-full bg-white/[0.08] hover:bg-white/[0.15] border border-white/10 text-xs font-semibold text-white inline-flex items-center gap-1.5 transition-colors active:scale-95"
                  aria-label={es ? 'Reproducir marcador rápido en aleatorio' : 'Shuffle speed dial'}
                  title={es ? 'Reproducir todo lo marcado en aleatorio' : 'Shuffle all pinned items'}
                >
                  <Shuffle className="w-3.5 h-3.5 shrink-0" style={{ color: accentColor }} />
                  <span>{es ? 'Aleatorio' : 'Shuffle'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => (onOpenSpeedDialSettings ? onOpenSpeedDialSettings() : onOpenSettings?.())}
                  className="w-9 h-9 rounded-full text-zinc-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors shrink-0"
                  aria-label={es ? 'Opciones de marcador rápido' : 'Speed dial options'}
                  title={es ? 'Opciones de marcador rápido' : 'Speed dial options'}
                >
                  <MoreVertical className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div
              className="flex gap-3 overflow-x-auto no-scrollbar pb-1 -mx-4 px-4 sm:mx-0 sm:px-0 snap-x snap-mandatory"
              style={{ touchAction: 'pan-x pan-y', WebkitOverflowScrolling: 'touch' }}
            >
              {pages.map((page, pageIdx) => (
                <div
                  key={`sd_page_${pageIdx}`}
                  className="snap-start shrink-0 w-[88vw] max-w-[420px] sm:w-[404px] rounded-[28px] bg-[#141418]/92 border border-white/[0.08] p-3 shadow-xl"
                >
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {page.map((entry, idx) => {
                      if (entry.isConfig) {
                        return (
                          <button
                            key={`sd_cfg_${pageIdx}_${idx}`}
                            type="button"
                            onClick={() => (onOpenSpeedDialSettings ? onOpenSpeedDialSettings() : onOpenSettings?.())}
                            className="aspect-square rounded-[20px] bg-[#2c2c31] hover:bg-[#38383f] active:scale-95 border border-white/[0.06] flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer"
                            aria-label={es ? 'Configurar marcador rápido' : 'Configure speed dial'}
                            title={es ? 'Configurar marcador rápido' : 'Configure speed dial'}
                          >
                            <MoreVertical className="w-11 h-11 text-white" />
                            <span className="text-[11px] font-medium text-zinc-300">
                              {es ? 'Editar' : 'Edit'}
                            </span>
                          </button>
                        );
                      }
                      const { card } = entry;
                      const handleTap = () => {
                        if (card.kind === 'playlist' && card.playlistId && onOpenPlaylist) {
                          onOpenPlaylist(card.playlistId);
                        } else if (card.kind === 'artist' && card.artistName && onOpenArtist) {
                          onOpenArtist(card.artistName, card.tracks);
                        } else if (card.kind === 'track' && card.track) {
                          const trackIdx = quickPicksPool.findIndex((t) => t.id === card.track!.id);
                          if (trackIdx >= 0) onPlayQueue(quickPicksPool, trackIdx);
                          else onPlayQueue([card.track], 0);
                        } else if (card.tracks.length > 0) {
                          if (onOpenMix) {
                            onOpenMix({
                              title: card.title,
                              cover: card.cover,
                              tracks: card.tracks,
                            });
                          } else {
                            onPlayQueue(card.tracks, 0);
                          }
                        }
                      };
                      return (
                        <div
                          key={`${card.kind}_${card.key}`}
                          role="button"
                          tabIndex={0}
                          {...createCalmTapHandler(handleTap)}
                          className="group relative aspect-square rounded-[20px] overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/25 transition-all cursor-pointer select-none shadow-md"
                          style={{ touchAction: 'pan-x pan-y' }}
                        >
                          {card.tracks.length > 1 ? (
                            <MixCoverCollage
                              tracks={card.tracks}
                              fallbackCover={card.cover}
                              title={card.title}
                            />
                          ) : (
                            <CoverArt
                              track={card.track || card.tracks[0]}
                              src={card.cover}
                              alt={card.title}
                              className="w-full h-full"
                              rounded="rounded-none"
                            />
                          )}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/92 via-black/25 to-transparent pointer-events-none" />

                          {/* Top-right white bookmark badge */}
                          <span
                            className="absolute top-2.5 right-2.5 pointer-events-none drop-shadow-[0_1px_4px_rgba(0,0,0,0.85)]"
                            aria-hidden="true"
                          >
                            <Bookmark className="w-4 h-4 text-white fill-white" />
                          </span>

                          <div className="absolute inset-x-0 bottom-0 p-2.5 flex items-center justify-between gap-1.5 pointer-events-none">
                            <p className="text-[13px] font-bold text-white truncate leading-tight drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                              {card.title}
                            </p>
                            <ChevronRight className="w-4 h-4 text-white/90 shrink-0" />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </section>
        );
      })()}

      {subscriptions.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-lg sm:text-xl font-bold text-white tracking-tight truncate">
              {es ? 'Suscripciones' : 'Subscriptions'}
            </h2>
            <button
              type="button"
              onClick={() => onSeeAllLibrary('subscriptions')}
              className="min-h-[34px] px-2.5 rounded-full text-xs font-semibold text-zinc-400 hover:text-white hover:bg-white/5 transition-colors whitespace-nowrap shrink-0"
            >
              {translate(lang, 'seeAll')}
            </button>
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
                className="group relative w-[43vw] max-w-[192px] sm:w-[184px] aspect-square shrink-0 snap-start rounded-[20px] overflow-hidden bg-zinc-900 border border-white/[0.08] hover:border-white/25 transition-all cursor-pointer select-none shadow-lg"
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
                  className="absolute top-1.5 right-1.5 w-8 h-8 rounded-full bg-black/65 backdrop-blur-sm border border-white/15 text-white hover:bg-black/90 flex items-center justify-center opacity-100 sm:opacity-85 sm:group-hover:opacity-100 focus:opacity-100 transition-opacity z-10"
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

      {/* Right-aligned Personalizar action matching reference */}
      {onOpenSettings && (
        <div className="flex justify-end pt-2 pb-1">
          <button
            type="button"
            onClick={onOpenSettings}
            className="min-h-[40px] px-4 rounded-xl text-sm font-medium text-zinc-200 hover:text-white hover:bg-white/[0.06] inline-flex items-center gap-2 transition-colors active:scale-95"
          >
            <Pencil className="w-4 h-4 text-zinc-300" />
            <span>{es ? 'Personalizar' : 'Customize'}</span>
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

                {onPlayNextTracks && (
                  <button
                    type="button"
                    onClick={() => {
                      const list = collectionMenu.tracks!;
                      setCollectionMenu(null);
                      onPlayNextTracks(list);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-white/10 text-sm font-medium text-white flex items-center gap-3 text-left transition-colors"
                  >
                    <ListEnd className="w-4 h-4 shrink-0 text-zinc-300" />
                    <span>{translate(lang, 'playNext')}</span>
                  </button>
                )}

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

                {onToggleSubscribe && (
                  <button
                    type="button"
                    onClick={() => {
                      const sub = collectionMenu.sub!;
                      setCollectionMenu(null);
                      onToggleSubscribe(sub);
                    }}
                    className="w-full px-3.5 py-3 rounded-2xl hover:bg-rose-500/15 text-sm font-medium text-rose-300 flex items-center gap-3 text-left transition-colors"
                  >
                    <Bell className="w-4 h-4 shrink-0" />
                    <span>{es ? 'Quitar suscripción' : 'Unsubscribe'}</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
