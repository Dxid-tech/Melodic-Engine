import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  Clock,
  Disc3,
  Download,
  FileUp,
  FolderOpen,
  Heart,
  ImagePlus,
  Infinity as InfinityIcon,
  Link2,
  ListEnd,
  ListPlus,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Share2,
  Trash2,
  User,
  UserPlus,
  Wand2,
  X,
  Youtube,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { EQ_FREQUENCIES, EQ_PRESETS, formatEqFreqLabel } from '../lib/audioEngine';
import { fileToCoverDataUrl } from '../lib/audioMetadata';
import { extractYouTubeId, formatTime } from '../lib/importers';
import { resolveLanguage, translate } from '../i18n';
import type {
  EqPresetId,
  Language,
  PlatformId,
  Playlist,
  Track,
  YouTubeAccount,
} from '../types';

export type ActiveSheet =
  | null
  | 'libPlus'
  | 'playlistModal'
  | 'playlistDetail'
  | 'importLink'
  | 'queue'
  | 'timer'
  | 'eq'
  | 'platform'
  | 'language'
  | 'services'
  | 'youtubeLogin'
  | 'trackContext'
  | 'playerMenu'
  | 'editTrack';

interface SheetShellProps {
  open: boolean;
  title: string;
  maxWidthClass?: string;
  onClose: () => void;
  children: React.ReactNode;
}

const SheetShell: React.FC<SheetShellProps> = ({
  open,
  title,
  maxWidthClass = 'sm:max-w-lg',
  onClose,
  children,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const content = (
    <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={onClose} aria-hidden="true" />
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`relative z-10 w-full ${maxWidthClass} max-h-[88vh] flex flex-col rounded-t-3xl sm:rounded-2xl bg-zinc-950 border border-white/15 shadow-2xl overflow-hidden`}
      >
        <div className="sm:hidden w-10 h-1 bg-zinc-700 rounded-full mx-auto mt-3 shrink-0" />
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10 shrink-0">
          <h2 className="font-display text-lg font-bold text-white truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400 hover:text-white"
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
};

interface VerticalEqFaderProps {
  freq: number;
  value: number;
  enabled: boolean;
  accentColor: string;
  active: boolean;
  onFocusBand: () => void;
  onBlurBand: () => void;
  onChange: (db: number) => void;
}

const VerticalEqFader: React.FC<VerticalEqFaderProps> = ({
  freq,
  value,
  enabled,
  accentColor,
  active,
  onFocusBand,
  onBlurBand,
  onChange,
}) => {
  const railRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const updateFromClientY = (clientY: number) => {
    const rail = railRef.current;
    if (!rail) return;
    const rect = rail.getBoundingClientRect();
    if (rect.height <= 0) return;
    const ratio = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
    const rawDb = -12 + ratio * 24;
    const snapped = Math.max(-12, Math.min(12, Math.round(rawDb * 2) / 2));
    onChange(snapped);
  };

  const pct = ((value + 12) / 24) * 100;
  const fillBottom = value >= 0 ? 50 : pct;
  const fillHeight = Math.abs(pct - 50);
  const label = formatEqFreqLabel(freq);

  return (
    <div className="w-9 sm:w-10 shrink-0 flex flex-col items-center gap-1.5 select-none">
      <span
        className={`text-[10px] font-mono-tabular leading-none ${
          active ? 'text-white font-semibold' : value !== 0 && enabled ? 'text-zinc-200' : 'text-zinc-500'
        }`}
      >
        {value > 0 ? `+${value}` : value}
      </span>

      <div
        ref={railRef}
        role="slider"
        tabIndex={0}
        aria-label={`${label} Hz`}
        aria-valuemin={-12}
        aria-valuemax={12}
        aria-valuenow={value}
        onDoubleClick={() => onChange(0)}
        onPointerDown={(e) => {
          e.preventDefault();
          e.stopPropagation();
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          onFocusBand();
          updateFromClientY(e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          updateFromClientY(e.clientY);
        }}
        onPointerUp={(e) => {
          if (draggingRef.current) {
            draggingRef.current = false;
            try {
              e.currentTarget.releasePointerCapture(e.pointerId);
            } catch {
              // Ignore
            }
            onBlurBand();
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
          onBlurBand();
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            onChange(Math.min(12, value + 0.5));
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            onChange(Math.max(-12, value - 0.5));
          } else if (e.key === 'PageUp') {
            e.preventDefault();
            onChange(Math.min(12, value + 2));
          } else if (e.key === 'PageDown') {
            e.preventDefault();
            onChange(Math.max(-12, value - 2));
          } else if (e.key === 'Home') {
            e.preventDefault();
            onChange(0);
          }
        }}
        className="relative h-40 w-8 flex items-center justify-center cursor-ns-resize touch-none focus:outline-none"
      >
        {/* Rail track */}
        <div className="relative w-1.5 h-full rounded-full bg-zinc-800/90 overflow-hidden">
          {/* Center 0 dB line */}
          <div className="absolute inset-x-0 top-1/2 h-px bg-white/30" />
          {/* Bipolar gain fill */}
          <div
            className="absolute inset-x-0 rounded-full transition-[opacity] duration-150"
            style={{
              bottom: `${fillBottom}%`,
              height: `${fillHeight}%`,
              backgroundColor: enabled ? accentColor : '#71717a',
              opacity: enabled ? 0.9 : 0.45,
            }}
          />
        </div>

        {/* Thumb */}
        <div
          className={`absolute left-1/2 -translate-x-1/2 translate-y-1/2 w-4 h-3 rounded-full border shadow-md transition-transform ${
            active ? 'scale-115 border-white' : 'border-white/75'
          }`}
          style={{
            bottom: `${pct}%`,
            backgroundColor: enabled ? (value !== 0 || active ? accentColor : '#f4f4f5') : '#52525b',
          }}
        />
      </div>

      <span className="text-[10px] font-mono-tabular text-zinc-400 leading-none">{label}</span>
    </div>
  );
};

interface Equalizer32PanelProps {
  es: boolean;
  accentColor: string;
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: number[];
  eqPreamp: number;
  onToggleEqEnabled: (on: boolean) => void;
  onSelectEqPreset: (p: EqPresetId) => void;
  onChangeEqBand: (idx: number, val: number) => void;
  onChangeEqPreamp: (db: number) => void;
}

const Equalizer32Panel: React.FC<Equalizer32PanelProps> = ({
  es,
  accentColor,
  eqEnabled,
  eqPreset,
  eqGains,
  eqPreamp,
  onToggleEqEnabled,
  onSelectEqPreset,
  onChangeEqBand,
  onChangeEqPreamp,
}) => {
  const bankRef = useRef<HTMLDivElement | null>(null);
  const [activeBandIdx, setActiveBandIdx] = useState<number | null>(null);

  const normalizedGains = EQ_FREQUENCIES.map((_, i) => {
    const v = Number(eqGains[i]);
    return Number.isFinite(v) ? Math.max(-12, Math.min(12, v)) : 0;
  });

  // Build smooth SVG response path across 32 bands
  const svgW = 640;
  const svgH = 92;
  const padX = 10;
  const padY = 10;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;

  const points = normalizedGains.map((g, idx) => {
    const effectiveGain = eqEnabled ? g : 0;
    const x = padX + (idx / (EQ_FREQUENCIES.length - 1)) * plotW;
    const y = padY + ((12 - effectiveGain) / 24) * plotH;
    return { x, y };
  });

  const linePath = points
    .map((pt, i) => {
      if (i === 0) return `M ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
      const prev = points[i - 1];
      const cx = ((prev.x + pt.x) / 2).toFixed(1);
      return `C ${cx} ${prev.y.toFixed(1)}, ${cx} ${pt.y.toFixed(1)}, ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`;
    })
    .join(' ');

  const midY = padY + plotH / 2;
  const areaPath = `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${midY.toFixed(1)} L ${points[0].x.toFixed(1)} ${midY.toFixed(1)} Z`;

  const scrollToBand = (bandIndex: number) => {
    const bank = bankRef.current;
    if (!bank) return;
    const targetLeft = Math.max(0, bandIndex * 40 - bank.clientWidth * 0.25);
    bank.scrollTo({ left: targetLeft, behavior: 'smooth' });
  };

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">
            {es ? 'Ecualizador DSP de 32 bandas' : '32-Band DSP Equalizer'}
          </p>
          <p className="text-[11px] font-mono-tabular text-zinc-400">
            20 Hz – 20 kHz · 1/3 Octave · Constant-Q
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              onSelectEqPreset('flat');
              onChangeEqPreamp(0);
            }}
            className="h-9 px-3 rounded-full bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-300 inline-flex items-center gap-1.5"
            title={es ? 'Restablecer a plano' : 'Reset to flat'}
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{es ? 'Plano' : 'Reset'}</span>
          </button>
          <button
            type="button"
            onClick={() => onToggleEqEnabled(!eqEnabled)}
            className={`px-4 h-9 rounded-full text-xs font-bold transition-colors ${
              eqEnabled ? 'text-zinc-950' : 'bg-zinc-800 text-zinc-400'
            }`}
            style={eqEnabled ? { backgroundColor: accentColor } : undefined}
          >
            {eqEnabled ? 'ON' : 'OFF'}
          </button>
        </div>
      </div>

      {/* Presets */}
      <div className="flex flex-wrap gap-1.5">
        {(Object.keys(EQ_PRESETS) as EqPresetId[]).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onSelectEqPreset(p)}
            className={`min-h-[32px] px-3 rounded-lg text-xs font-semibold capitalize transition-colors ${
              eqPreset === p ? 'text-zinc-950' : 'bg-zinc-900 text-zinc-300 border border-white/10 hover:bg-zinc-800'
            }`}
            style={eqPreset === p ? { backgroundColor: accentColor } : undefined}
          >
            {p}
          </button>
        ))}
      </div>

      {/* Live 32-Band Frequency Response Curve */}
      <div className="rounded-xl bg-zinc-900/80 border border-white/10 p-3 space-y-1.5">
        <div className="flex items-center justify-between text-[11px] font-mono-tabular text-zinc-400 px-0.5">
          <span>+12 dB / 0 dB / -12 dB</span>
          {activeBandIdx !== null ? (
            <span className="font-semibold text-white">
              {formatEqFreqLabel(EQ_FREQUENCIES[activeBandIdx])} Hz ·{' '}
              {normalizedGains[activeBandIdx] > 0
                ? `+${normalizedGains[activeBandIdx]}`
                : normalizedGains[activeBandIdx]}{' '}
              dB
            </span>
          ) : (
            <span>Preamp {eqPreamp > 0 ? `+${eqPreamp}` : eqPreamp} dB</span>
          )}
        </div>
        <svg
          viewBox={`0 0 ${svgW} ${svgH}`}
          className="w-full h-20 overflow-visible"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="eqCurveGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={eqEnabled ? accentColor : '#71717a'} stopOpacity="0.32" />
              <stop offset="100%" stopColor={eqEnabled ? accentColor : '#71717a'} stopOpacity="0.02" />
            </linearGradient>
          </defs>
          <line x1={padX} y1={padY} x2={svgW - padX} y2={padY} stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
          <line
            x1={padX}
            y1={midY}
            x2={svgW - padX}
            y2={midY}
            stroke="rgba(255,255,255,0.18)"
            strokeDasharray="4 4"
            strokeWidth="1"
          />
          <line
            x1={padX}
            y1={svgH - padY}
            x2={svgW - padX}
            y2={svgH - padY}
            stroke="rgba(255,255,255,0.08)"
            strokeWidth="1"
          />
          <path d={areaPath} fill="url(#eqCurveGrad)" />
          <path
            d={linePath}
            fill="none"
            stroke={eqEnabled ? accentColor : '#71717a'}
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          {activeBandIdx !== null && points[activeBandIdx] && (
            <circle
              cx={points[activeBandIdx].x}
              cy={points[activeBandIdx].y}
              r="4.5"
              fill={accentColor}
              stroke="#ffffff"
              strokeWidth="1.5"
            />
          )}
        </svg>
      </div>

      {/* Preamp */}
      <div className="space-y-1.5 rounded-xl bg-zinc-900/70 border border-white/10 px-4 py-3">
        <div className="flex justify-between text-xs">
          <button
            type="button"
            onDoubleClick={() => onChangeEqPreamp(0)}
            className="text-zinc-400 hover:text-zinc-200"
            title={es ? 'Doble clic para restablecer' : 'Double click to reset'}
          >
            {es ? 'Preamplificador' : 'Preamp'}
          </button>
          <span className="font-mono-tabular text-white">{eqPreamp > 0 ? `+${eqPreamp}` : eqPreamp} dB</span>
        </div>
        <input
          type="range"
          min={-12}
          max={12}
          step={0.5}
          value={eqPreamp}
          onChange={(e) => onChangeEqPreamp(parseFloat(e.target.value))}
          className="melodic-range w-full"
          aria-label="Preamp"
        />
      </div>

      {/* Zone Quick-Jump Pills for easy mobile navigation across 32 bands */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 overflow-x-auto">
          {[
            ['Sub (20–80)', 0],
            ['Bass (100–250)', 7],
            ['Mid (315–1.6k)', 12],
            ['Pres (2k–6.3k)', 20],
            ['Air (8k–20k)', 26],
          ].map(([label, idx]) => (
            <button
              key={String(label)}
              type="button"
              onClick={() => scrollToBand(Number(idx))}
              className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-[10px] font-mono-tabular text-zinc-300 whitespace-nowrap"
            >
              {label}
            </button>
          ))}
        </div>
        <span className="text-[10px] text-zinc-500">
          {es ? 'Doble toque en banda = 0 dB' : 'Double-tap band = 0 dB'}
        </span>
      </div>

      {/* 32-Band Interactive Fader Bank */}
      <div
        ref={bankRef}
        className="rounded-xl bg-zinc-900/70 border border-white/10 px-3 py-3.5 overflow-x-auto"
      >
        <div className="flex items-center gap-1 w-max min-w-full justify-between">
          {EQ_FREQUENCIES.map((freq, idx) => (
            <VerticalEqFader
              key={freq}
              freq={freq}
              value={normalizedGains[idx] ?? 0}
              enabled={eqEnabled}
              accentColor={accentColor}
              active={activeBandIdx === idx}
              onFocusBand={() => setActiveBandIdx(idx)}
              onBlurBand={() => setActiveBandIdx((prev) => (prev === idx ? null : prev))}
              onChange={(db) => onChangeEqBand(idx, db)}
            />
          ))}
        </div>
      </div>
    </div>
  );
};

interface SheetsAndModalsProps {
  activeSheet: ActiveSheet;
  lang: Language;
  accentColor: string;
  platform: PlatformId;
  playlists: Playlist[];
  selectedPlaylist: Playlist | null;
  pendingTrackForPlaylist: Track | null;
  contextTrack: Track | null;
  currentTrack: Track | null;
  queue: Track[];
  currentIndex: number;
  infinityQueue: boolean;
  infinityLoading?: boolean;
  likedTrackIds: Set<string>;
  connectedServices: string[];
  youtubeAccount: YouTubeAccount | null;
  youtubeSignedIn: boolean;
  youtubeSyncing: boolean;
  youtubeSyncError: string | null;
  youtubeApiKey: string;
  sleepLabel: string | null;
  eqEnabled: boolean;
  eqPreset: EqPresetId;
  eqGains: number[];
  eqPreamp: number;
  onClose: () => void;
  onOpenSheet: (s: ActiveSheet) => void;
  onCreatePlaylist: (name: string, desc: string) => void;
  onAddTrackToExistingPlaylist: (playlistId: string, track: Track) => void;
  onRemoveTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  onDeletePlaylist: (playlistId: string) => void;
  onPlayQueue: (tracks: Track[], idx: number) => void;
  onJumpToQueueIndex: (idx: number) => void;
  onRemoveFromQueueIndex: (idx: number) => void;
  onToggleInfinityQueue: () => void;
  onLoadMoreSimilar: () => void;
  onTriggerFileImport: () => void;
  onTriggerArtistsImport: () => void;
  onTriggerAudioImport: () => void;
  onTriggerAudioFolderImport: () => void;
  onTriggerRecoverLocal?: () => void;
  brokenLocalCount?: number;
  onComposeQuickMix: () => void;
  importLinkError: string | null;
  onImportLink: (url: string, title?: string, artist?: string) => Promise<void>;
  onSelectTimer: (minutes: number | 'end' | 'off') => void;
  onToggleEqEnabled: (on: boolean) => void;
  onSelectEqPreset: (p: EqPresetId) => void;
  onChangeEqBand: (idx: number, val: number) => void;
  onChangeEqPreamp: (db: number) => void;
  onSelectPlatform: (p: PlatformId) => void;
  onSelectLanguage: (l: Language) => void;
  onToggleService: (s: string) => void;
  onGoogleSignInYouTube: () => Promise<void>;
  onSyncYouTubeLibrary: () => Promise<void>;
  onSignOutYoutube: () => void;
  onSaveYoutubeApiKey: (key: string) => void;
  onContextPlayNext: (t: Track) => void;
  onContextToQueue: (t: Track) => void;
  onContextLike: (t: Track) => void;
  onContextDownload: (t: Track) => void;
  onContextGoArtist: (t: Track) => void;
  onContextGoAlbum?: (t: Track) => void;
  onContextTaste: (t: Track) => void;
  onContextNotInterested: (t: Track) => void;
  onContextShare: (t: Track) => void;
  onContextOpenYouTube: (t: Track) => void;
  onContextAddToPlaylist: (t: Track) => void;
  onSaveTrackEdits: (trackId: string, patch: Partial<Track>) => void;
}

export const SheetsAndModals: React.FC<SheetsAndModalsProps> = ({
  activeSheet,
  lang,
  accentColor,
  platform,
  playlists,
  selectedPlaylist,
  pendingTrackForPlaylist,
  contextTrack,
  currentTrack,
  queue,
  currentIndex,
  infinityQueue,
  infinityLoading = false,
  likedTrackIds,
  connectedServices,
  youtubeAccount,
  youtubeSignedIn,
  youtubeSyncing,
  youtubeSyncError,
  youtubeApiKey,
  sleepLabel,
  eqEnabled,
  eqPreset,
  eqGains,
  eqPreamp,
  onClose,
  onOpenSheet,
  onCreatePlaylist,
  onAddTrackToExistingPlaylist,
  onRemoveTrackFromPlaylist,
  onDeletePlaylist,
  onPlayQueue,
  onJumpToQueueIndex,
  onRemoveFromQueueIndex,
  onToggleInfinityQueue,
  onLoadMoreSimilar,
  onTriggerFileImport,
  onTriggerArtistsImport,
  onTriggerAudioImport,
  onTriggerAudioFolderImport,
  onTriggerRecoverLocal,
  brokenLocalCount = 0,
  onComposeQuickMix,
  importLinkError,
  onImportLink,
  onSelectTimer,
  onToggleEqEnabled,
  onSelectEqPreset,
  onChangeEqBand,
  onChangeEqPreamp,
  onSelectPlatform,
  onSelectLanguage,
  onToggleService,
  onGoogleSignInYouTube,
  onSyncYouTubeLibrary,
  onSignOutYoutube,
  onSaveYoutubeApiKey,
  onContextPlayNext,
  onContextToQueue,
  onContextLike,
  onContextDownload,
  onContextGoArtist,
  onContextGoAlbum,
  onContextTaste,
  onContextNotInterested,
  onContextShare,
  onContextOpenYouTube,
  onContextAddToPlaylist,
  onSaveTrackEdits,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [plName, setPlName] = useState('');
  const [plDesc, setPlDesc] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkArtist, setLinkArtist] = useState('');
  const [importingLink, setImportingLink] = useState(false);
  const [signingInYt, setSigningInYt] = useState(false);

  const [ytKeyInput, setYtKeyInput] = useState(youtubeApiKey);

  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editCover, setEditCover] = useState('');
  const [visiblePlaylistCount, setVisiblePlaylistCount] = useState(120);
  const [visibleQueueCount, setVisibleQueueCount] = useState(120);
  const [queueMenu, setQueueMenu] = useState<{ track: Track; index: number } | null>(null);

  useEffect(() => {
    if (activeSheet !== 'queue' || (queueMenu && queue[queueMenu.index] !== queueMenu.track)) {
      setQueueMenu(null);
    }
  }, [activeSheet, queue, queueMenu]);

  const menuTrack = activeSheet === 'queue' ? queueMenu?.track : contextTrack;
  const closeTrackMenu = () => {
    if (activeSheet === 'queue') setQueueMenu(null);
    else onClose();
  };

  useEffect(() => {
    setVisiblePlaylistCount(120);
  }, [activeSheet, selectedPlaylist?.id]);

  useEffect(() => {
    setVisibleQueueCount(120);
  }, [activeSheet, queue.length]);

  useEffect(() => {
    if (activeSheet === 'importLink') {
      setLinkUrl('');
      setLinkTitle('');
      setLinkArtist('');
    }
    if (activeSheet === 'youtubeLogin') {
      setYtKeyInput(youtubeApiKey);
    }
    if (activeSheet === 'editTrack' && currentTrack) {
      setEditTitle(currentTrack.title || '');
      setEditArtist(currentTrack.artist || '');
      setEditAlbum(currentTrack.album || '');
      setEditYear(currentTrack.year || '');
      setEditGenre(currentTrack.genre || '');
      setEditCover(currentTrack.cover || '');
    }
  }, [activeSheet, currentTrack, youtubeAccount, youtubeApiKey]);

  const sheetTitle = (() => {
    switch (activeSheet) {
      case 'libPlus':
        return translate(lang, 'import');
      case 'playlistModal':
        return pendingTrackForPlaylist ? translate(lang, 'addPlaylist') : translate(lang, 'newPlaylist');
      case 'playlistDetail':
        return selectedPlaylist?.name || 'Playlist';
      case 'importLink':
        return translate(lang, 'importLink');
      case 'queue':
        return queueMenu?.track.title || translate(lang, 'queue');
      case 'timer':
        return translate(lang, 'timer');
      case 'eq':
        return translate(lang, 'equalizer');
      case 'platform':
        return translate(lang, 'platform');
      case 'language':
        return translate(lang, 'language');
      case 'services':
        return translate(lang, 'yourServices');
      case 'youtubeLogin':
        return 'YouTube';
      case 'trackContext':
        return contextTrack?.title || '';
      case 'playerMenu':
        return currentTrack?.title || '';
      case 'editTrack':
        return translate(lang, 'editTrack');
      default:
        return '';
    }
  })();

  const ActionButton = ({
    icon: Icon,
    label,
    sub,
    onClick,
    danger = false,
  }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    sub?: string;
    onClick: () => void;
    danger?: boolean;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className={`w-full min-h-[50px] flex items-center gap-3.5 px-3.5 py-2.5 rounded-xl text-left hover:bg-white/[0.06] transition-colors ${
        danger ? 'text-rose-400' : 'text-zinc-100'
      }`}
    >
      <Icon className="w-5 h-5 shrink-0 opacity-80" />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{label}</p>
        {sub && <p className="text-xs text-zinc-400 truncate">{sub}</p>}
      </div>
    </button>
  );

  return (
    <SheetShell
      open={!!activeSheet}
      title={sheetTitle}
      maxWidthClass={activeSheet === 'eq' ? 'sm:max-w-3xl' : 'sm:max-w-lg'}
      onClose={queueMenu && activeSheet === 'queue' ? closeTrackMenu : onClose}
    >
      {activeSheet === 'libPlus' && (
        <div className="space-y-1">
          <ActionButton
            icon={Plus}
            label={translate(lang, 'newPlaylist')}
            onClick={() => onOpenSheet('playlistModal')}
          />
          <ActionButton
            icon={FileUp}
            label={translate(lang, 'sheetImport')}
            sub="JSON, M3U, M3U8, CSV"
            onClick={() => {
              onClose();
              onTriggerFileImport();
            }}
          />
          <ActionButton
            icon={UserPlus}
            label={es ? 'Importar artistas' : 'Import artists'}
            sub={es ? 'CSV, JSON o M3U/M3U8' : 'CSV, JSON, or M3U/M3U8'}
            onClick={() => {
              onClose();
              onTriggerArtistsImport();
            }}
          />
          <ActionButton
            icon={Link2}
            label={translate(lang, 'sheetImportLink')}
            sub={translate(lang, 'importLinkHint')}
            onClick={() => onOpenSheet('importLink')}
          />
          <ActionButton
            icon={FolderOpen}
            label={es ? 'Elegir MP3s / audios locales' : 'Pick MP3 / local audio files'}
            sub="MP3, FLAC, M4A, AAC, OGG, WAV + JPG/PNG"
            onClick={() => {
              onClose();
              onTriggerAudioImport();
            }}
          />
          <ActionButton
            icon={FolderOpen}
            label={es ? 'Carpeta estilo Poweramp' : 'Poweramp-style Music Folder'}
            sub={
              es
                ? 'Escaneo recursivo de subcarpetas, tags y portadas'
                : 'Recursive folder scan with tags & album art'
            }
            onClick={() => {
              onClose();
              onTriggerAudioFolderImport();
            }}
          />
          {onTriggerRecoverLocal && (
            <ActionButton
              icon={RefreshCw}
              label={
                brokenLocalCount
                  ? es
                    ? `Recuperar audios locales (${brokenLocalCount})`
                    : `Recover local playback (${brokenLocalCount})`
                  : es
                  ? 'Recuperar / re-vincular audio local'
                  : 'Recover / re-link local audio'
              }
              sub={
                es
                  ? 'Restaura MP3s y playlists del almacenamiento interno'
                  : 'Restore local MP3s & playlist links from internal storage'
              }
              onClick={() => {
                onClose();
                onTriggerRecoverLocal();
              }}
            />
          )}
          <ActionButton
            icon={Wand2}
            label={translate(lang, 'sheetCompose')}
            onClick={() => {
              onClose();
              onComposeQuickMix();
            }}
          />
        </div>
      )}

      {activeSheet === 'playlistModal' && (
        <div className="space-y-5">
          {pendingTrackForPlaylist && playlists.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-zinc-400">
                {es ? 'Añadir a playlist existente' : 'Add to existing playlist'}
              </p>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {playlists.map((pl) => (
                  <button
                    key={pl.id}
                    type="button"
                    onClick={() => {
                      onAddTrackToExistingPlaylist(pl.id, pendingTrackForPlaylist);
                      onClose();
                    }}
                    className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-left"
                  >
                    <span className="text-sm font-medium text-white truncate">{pl.name}</span>
                    <span className="text-xs font-mono-tabular text-zinc-400">{pl.tracks.length}</span>
                  </button>
                ))}
              </div>
              <div className="border-t border-white/10 pt-3" />
            </div>
          )}

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">{translate(lang, 'sheetName')}</label>
              <input
                value={plName}
                onChange={(e) => setPlName(e.target.value)}
                placeholder={translate(lang, 'newPlaylist')}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">{translate(lang, 'sheetDesc')}</label>
              <input
                value={plDesc}
                onChange={(e) => setPlDesc(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                if (!plName.trim()) return;
                onCreatePlaylist(plName.trim(), plDesc.trim());
                setPlName('');
                setPlDesc('');
                onClose();
              }}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950"
              style={{ backgroundColor: accentColor }}
            >
              {translate(lang, 'save')}
            </button>
          </div>
        </div>
      )}

      {activeSheet === 'playlistDetail' && selectedPlaylist && (
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              {selectedPlaylist.desc && <p className="text-xs text-zinc-400">{selectedPlaylist.desc}</p>}
              <p className="text-xs text-zinc-400 font-mono-tabular mt-0.5">
                {selectedPlaylist.tracks.length} {translate(lang, 'tracks')}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {selectedPlaylist.tracks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    onPlayQueue(selectedPlaylist.tracks, 0);
                    onClose();
                  }}
                  className="min-h-[40px] px-4 rounded-xl text-xs font-semibold text-zinc-950 inline-flex items-center gap-1.5"
                  style={{ backgroundColor: accentColor }}
                >
                  <Play className="w-3.5 h-3.5 fill-current" />
                  <span>{translate(lang, 'playAll')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  onDeletePlaylist(selectedPlaylist.id);
                  onClose();
                }}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-rose-500/15 text-rose-400 flex items-center justify-center"
                aria-label="Delete playlist"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {selectedPlaylist.tracks.length === 0 ? (
            <p className="py-10 text-center text-sm text-zinc-500">{translate(lang, 'emptyPlaylist')}</p>
          ) : (
            <div className="space-y-3">
              <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/60 border border-white/5 overflow-hidden">
                {selectedPlaylist.tracks.slice(0, visiblePlaylistCount).map((tr, idx) => (
                  <div
                    key={`${tr.id}_${idx}`}
                    onClick={() => {
                      onPlayQueue(selectedPlaylist.tracks, idx);
                      onClose();
                    }}
                    className="flex items-center gap-3 px-3 py-2.5 cursor-pointer hover:bg-white/[0.04]"
                  >
                    <CoverArt track={tr} alt={tr.title} className="w-10 h-10" rounded="rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-white truncate">{tr.title}</p>
                      <p className="text-xs text-zinc-400 truncate">{tr.artist}</p>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onContextTaste(tr);
                        onClose();
                      }}
                      className="min-w-[36px] min-h-[36px] rounded-lg text-zinc-400 hover:text-white flex items-center justify-center"
                      aria-label={translate(lang, 'startRadio')}
                      title={translate(lang, 'startRadio')}
                    >
                      <Radio className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onRemoveTrackFromPlaylist(selectedPlaylist.id, tr.id);
                      }}
                      className="min-w-[36px] min-h-[36px] rounded-lg text-zinc-500 hover:text-rose-400 flex items-center justify-center"
                      aria-label={translate(lang, 'remove')}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
              {selectedPlaylist.tracks.length > visiblePlaylistCount && (
                <button
                  type="button"
                  onClick={() => setVisiblePlaylistCount((c) => c + 150)}
                  className="w-full h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200"
                >
                  {es
                    ? `Mostrar más (${selectedPlaylist.tracks.length - visiblePlaylistCount} restantes)`
                    : `Show more (${selectedPlaylist.tracks.length - visiblePlaylistCount} remaining)`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {activeSheet === 'importLink' && (
        <div className="space-y-4">
          <p className="text-xs text-zinc-400">{translate(lang, 'importLinkHint')}</p>
          <input
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            placeholder="https://youtube.com/playlist?list=... / open.spotify.com/playlist/..."
            className="w-full h-11 px-3.5 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
          />
          <div className="grid grid-cols-2 gap-3">
            <input
              value={linkTitle}
              onChange={(e) => setLinkTitle(e.target.value)}
              placeholder={`${translate(lang, 'title')} (${es ? 'opcional' : 'optional'})`}
              className="h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
            />
            <input
              value={linkArtist}
              onChange={(e) => setLinkArtist(e.target.value)}
              placeholder={`${translate(lang, 'artist')} (${es ? 'opcional' : 'optional'})`}
              className="h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
            />
          </div>
          {importLinkError && (
            <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 p-3 text-xs text-rose-200">
              {importLinkError}
            </div>
          )}
          <button
            type="button"
            disabled={importingLink}
            onClick={async () => {
              setImportingLink(true);
              try {
                await onImportLink(linkUrl, linkTitle, linkArtist);
              } finally {
                setImportingLink(false);
              }
            }}
            className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-60"
            style={{ backgroundColor: accentColor }}
          >
            {importingLink ? translate(lang, 'searching') : translate(lang, 'importLinkGo')}
          </button>
        </div>
      )}

      {activeSheet === 'queue' && !queueMenu && (
        <div className="space-y-3">
          {/* Infinity Queue + Load More Similar Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-1 border-b border-white/10">
            <button
              type="button"
              onClick={onToggleInfinityQueue}
              className={`h-9 px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-2 transition-colors ${
                infinityQueue
                  ? 'bg-white/15 border-white/25 text-white'
                  : 'bg-zinc-900 border-white/10 text-zinc-400 hover:text-white'
              }`}
              style={infinityQueue ? { borderColor: `${accentColor}88`, color: accentColor } : undefined}
            >
              <InfinityIcon className="w-4 h-4" />
              <span>{es ? 'Cola infinita' : 'Infinity queue'}</span>
            </button>

            <button
              type="button"
              disabled={infinityLoading || !currentTrack}
              onClick={onLoadMoreSimilar}
              className="h-9 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-100 inline-flex items-center gap-1.5 disabled:opacity-45"
            >
              <Plus className={`w-3.5 h-3.5 ${infinityLoading ? 'animate-spin' : ''}`} />
              <span>
                {infinityLoading
                  ? es
                    ? 'Cargando...'
                    : 'Loading...'
                  : es
                  ? 'Más similares'
                  : 'More similar'}
              </span>
            </button>
          </div>

          {queue.length === 0 ? (
            <p className="py-10 text-center text-sm text-zinc-500">{translate(lang, 'queue')}</p>
          ) : (
            <div className="space-y-1">
              {queue.slice(0, visibleQueueCount).map((tr, i) => {
                const active = i === currentIndex;
                return (
                  <div
                    key={`${tr.id}_${i}`}
                    className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-xl transition-colors ${
                      active ? 'bg-white/10' : 'hover:bg-white/[0.04]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        onJumpToQueueIndex(i);
                        onClose();
                      }}
                      className="min-w-0 flex-1 flex items-center gap-3 text-left"
                    >
                      <span className="w-5 text-xs font-mono-tabular text-zinc-500 text-center shrink-0">
                        {i + 1}
                      </span>
                      <CoverArt track={tr} alt={tr.title} className="w-10 h-10 shrink-0" rounded="rounded-lg" />
                      <div className="min-w-0 flex-1">
                        <p
                          className="text-sm font-semibold truncate"
                          style={active ? { color: accentColor } : undefined}
                        >
                          {tr.title}
                        </p>
                        <p className="text-xs text-zinc-400 truncate">{tr.artist}</p>
                      </div>
                      <span className="text-xs font-mono-tabular text-zinc-500 shrink-0">
                        {tr.duration > 0 ? formatTime(tr.duration) : 'LIVE'}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setQueueMenu({ track: tr, index: i })}
                      className="min-w-[44px] min-h-[44px] rounded-lg flex items-center justify-center text-zinc-400 hover:text-white hover:bg-white/10 transition-colors shrink-0"
                      aria-label={`${es ? 'Opciones de' : 'Options for'} ${tr.title}`}
                      title={es ? 'Opciones de canción' : 'Track options'}
                    >
                      <MoreVertical className="w-5 h-5" />
                    </button>
                  </div>
                );
              })}
              {queue.length > visibleQueueCount && (
                <button
                  type="button"
                  onClick={() => setVisibleQueueCount((c) => c + 150)}
                  className="w-full h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200"
                >
                  {es
                    ? `Mostrar más (${queue.length - visibleQueueCount} restantes)`
                    : `Show more (${queue.length - visibleQueueCount} remaining)`}
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {activeSheet === 'timer' && (
        <div className="space-y-3">
          {sleepLabel && (
            <div className="px-4 py-3 rounded-xl bg-zinc-900 border border-white/10 flex items-center justify-between">
              <span className="text-xs text-zinc-400">{translate(lang, 'timer')}</span>
              <span className="text-sm font-mono-tabular font-semibold" style={{ color: accentColor }}>
                {sleepLabel}
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-2.5">
            {[15, 30, 45, 60].map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  onSelectTimer(m);
                  onClose();
                }}
                className="h-12 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-sm font-semibold text-white font-mono-tabular"
              >
                {m} {translate(lang, 'minutes')}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => {
              onSelectTimer('end');
              onClose();
            }}
            className="w-full h-11 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-sm font-semibold text-white"
          >
            {translate(lang, 'endOfTrack')}
          </button>
          <button
            type="button"
            onClick={() => {
              onSelectTimer('off');
              onClose();
            }}
            className="w-full h-11 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-sm font-semibold text-rose-300"
          >
            {translate(lang, 'off')}
          </button>
        </div>
      )}

      {activeSheet === 'eq' && (
        <Equalizer32Panel
          es={es}
          accentColor={accentColor}
          eqEnabled={eqEnabled}
          eqPreset={eqPreset}
          eqGains={eqGains}
          eqPreamp={eqPreamp}
          onToggleEqEnabled={onToggleEqEnabled}
          onSelectEqPreset={onSelectEqPreset}
          onChangeEqBand={onChangeEqBand}
          onChangeEqPreamp={onChangeEqPreamp}
        />
      )}

      {activeSheet === 'platform' && (
        <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/70 border border-white/10 overflow-hidden">
          {(
            [
              ['youtube', 'YouTube', es ? 'Catálogo y búsqueda en vivo' : 'Live catalog & search'],
              ['soundcloud', 'SoundCloud', es ? 'Búsqueda y mezclas' : 'Search & mixes'],
              ['spotify', 'Spotify', es ? 'Búsqueda y enlaces' : 'Search & links'],
              ['deezer', 'Deezer', es ? 'Catálogo global' : 'Global catalog'],
              ['yandex', 'Yandex', es ? 'Cintas nocturnas' : 'Night tapes'],
              ['vk', 'VK', es ? 'Sesiones analógicas' : 'Analog sessions'],
              ['radio', 'Radio FM', es ? 'Streams en vivo 24/7' : '24/7 Live streams'],
              ['all', translate(lang, 'all'), es ? 'Combinar todas las fuentes' : 'Combine all sources'],
            ] as const
          ).map(([id, title, sub]) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                onSelectPlatform(id);
                onClose();
              }}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{title}</p>
                <p className="text-xs text-zinc-400">{sub}</p>
              </div>
              {platform === id && <span style={{ color: accentColor }}>✓</span>}
            </button>
          ))}
        </div>
      )}

      {activeSheet === 'language' && (
        <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/70 border border-white/10 overflow-hidden">
          {[
            ['system', `🌐 ${translate(lang, 'systemDefault')}`],
            ['es', '🇪🇸 Español'],
            ['en', '🇺🇸 English'],
          ].map(([code, label]) => (
            <button
              key={code}
              type="button"
              onClick={() => {
                onSelectLanguage(code as Language);
                onClose();
              }}
              className="w-full flex items-center justify-between px-4 py-4 text-left hover:bg-white/[0.04]"
            >
              <span className="text-sm font-semibold text-white">{label}</span>
              {lang === code && <span style={{ color: accentColor }}>✓</span>}
            </button>
          ))}
        </div>
      )}

      {activeSheet === 'services' && (
        <div className="divide-y divide-white/5 rounded-xl bg-zinc-900/70 border border-white/10 overflow-hidden">
          <button
            type="button"
            onClick={() => onOpenSheet('youtubeLogin')}
            className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
          >
            <div>
              <p className="text-sm font-semibold text-white">YouTube</p>
              <p className="text-xs text-zinc-400">
                {youtubeAccount?.email || (youtubeApiKey ? 'API Key' : translate(lang, 'disconnected'))}
              </p>
            </div>
            <span className="text-sm font-bold" style={{ color: accentColor }}>
              {youtubeAccount || youtubeApiKey ? '✓' : '+'}
            </span>
          </button>

          {['Spotify', 'VK Music', 'Yandex Music', 'SoundCloud'].map((srv) => {
            const key = srv.toLowerCase();
            const conn = connectedServices.includes(key);
            return (
              <button
                key={srv}
                type="button"
                onClick={() => onToggleService(key)}
                className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
              >
                <div>
                  <p className="text-sm font-semibold text-white">{srv}</p>
                  <p className="text-xs text-zinc-400">
                    {conn ? translate(lang, 'connected') : translate(lang, 'disconnected')}
                  </p>
                </div>
                <span className="text-sm font-bold" style={conn ? { color: accentColor } : undefined}>
                  {conn ? '✓' : '+'}
                </span>
              </button>
            );
          })}
        </div>
      )}

      {activeSheet === 'youtubeLogin' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-3.5">
            {youtubeAccount && (
              <div className="flex items-center gap-3">
                {youtubeAccount.photoUrl ? (
                  <img
                    src={youtubeAccount.photoUrl}
                    alt={youtubeAccount.name || 'YouTube'}
                    referrerPolicy="no-referrer"
                    className="w-11 h-11 rounded-full object-cover border border-white/15 shrink-0"
                  />
                ) : (
                  <div className="w-11 h-11 rounded-full bg-white/10 flex items-center justify-center shrink-0">
                    <User className="w-5 h-5 text-white" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-white truncate">
                    {youtubeAccount.name || youtubeAccount.email || 'YouTube'}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">
                    {youtubeAccount.email || translate(lang, 'connected')}
                  </p>
                </div>
              </div>
            )}

            {!youtubeSignedIn ? (
              <div className="space-y-2.5">
                <p className="text-xs text-zinc-400">
                  {es
                    ? 'Inicia sesión con tu cuenta de Google para importar tus playlists y vídeos con Me gusta de YouTube.'
                    : 'Sign in with your Google account to sync your YouTube playlists and liked music.'}
                </p>
                <button
                  type="button"
                  disabled={signingInYt}
                  onClick={async () => {
                    setSigningInYt(true);
                    try {
                      await onGoogleSignInYouTube();
                    } finally {
                      setSigningInYt(false);
                    }
                  }}
                  className="w-full h-11 px-4 rounded-full bg-white hover:bg-zinc-100 text-zinc-900 font-semibold text-sm flex items-center justify-center gap-3 shadow transition-transform active:scale-[0.99] disabled:opacity-60"
                >
                  <svg viewBox="0 0 48 48" className="w-5 h-5 shrink-0" aria-hidden="true">
                    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                    <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
                    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
                  </svg>
                  <span>
                    {signingInYt
                      ? es
                        ? 'Conectando...'
                        : 'Signing in...'
                      : es
                      ? 'Iniciar sesión con Google'
                      : 'Sign in with Google'}
                  </span>
                </button>
              </div>
            ) : (
              <div className="flex flex-col sm:flex-row gap-2">
                <button
                  type="button"
                  disabled={youtubeSyncing}
                  onClick={() => onSyncYouTubeLibrary()}
                  className="flex-1 h-10 px-4 rounded-xl font-semibold text-xs text-zinc-950 inline-flex items-center justify-center gap-2 disabled:opacity-60"
                  style={{ backgroundColor: accentColor }}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${youtubeSyncing ? 'animate-spin' : ''}`} />
                  <span>
                    {youtubeSyncing
                      ? es
                        ? 'Sincronizando...'
                        : 'Syncing...'
                      : es
                      ? 'Sincronizar biblioteca de YouTube'
                      : 'Sync YouTube Library'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={onSignOutYoutube}
                  className="px-4 h-10 rounded-xl bg-zinc-800 text-xs font-semibold text-rose-300"
                >
                  {es ? 'Cerrar sesión' : 'Sign out'}
                </button>
              </div>
            )}

            {youtubeSyncError && (
              <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 p-3 text-xs text-rose-200 space-y-2">
                <p>{youtubeSyncError}</p>
                <button
                  type="button"
                  onClick={() => onOpenSheet('importLink')}
                  className="underline font-semibold text-white hover:text-zinc-200"
                >
                  {es ? 'Importar playlist de YouTube por enlace →' : 'Import YouTube playlist by URL →'}
                </button>
              </div>
            )}
          </div>

          <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-3">
            <p className="text-xs text-zinc-400">YouTube Data API v3 Key ({es ? 'opcional' : 'optional'})</p>
            <input
              value={ytKeyInput}
              onChange={(e) => setYtKeyInput(e.target.value)}
              placeholder="AIza..."
              className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
            />
            <button
              type="button"
              onClick={() => onSaveYoutubeApiKey(ytKeyInput.trim())}
              className="w-full h-10 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white"
            >
              {translate(lang, 'save')}
            </button>
          </div>
        </div>
      )}

      {(activeSheet === 'trackContext' || (activeSheet === 'queue' && queueMenu)) && menuTrack && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 pb-3 mb-2 border-b border-white/10">
            <CoverArt track={menuTrack} alt={menuTrack.title} className="w-12 h-12" rounded="rounded-lg" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">{menuTrack.title}</p>
              <p className="text-xs text-zinc-400 truncate">{menuTrack.artist}</p>
            </div>
          </div>
          {queueMenu && activeSheet === 'queue' && (
            <ActionButton
              icon={X}
              label={es ? 'Quitar de la cola' : 'Remove from queue'}
              onClick={() => {
                if (queue[queueMenu.index] === queueMenu.track) {
                  onRemoveFromQueueIndex(queueMenu.index);
                }
                closeTrackMenu();
              }}
            />
          )}
          <ActionButton
            icon={ListPlus}
            label={translate(lang, 'playNext')}
            onClick={() => {
              onContextPlayNext(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={ListEnd}
            label={translate(lang, 'toQueue')}
            onClick={() => {
              onContextToQueue(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={Heart}
            label={likedTrackIds.has(menuTrack.id) ? translate(lang, 'favorites') + ' ✓' : translate(lang, 'favorites')}
            onClick={() => {
              onContextLike(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={Radio}
            label={translate(lang, 'startRadio')}
            sub={es ? 'Crear emisora con canciones similares' : 'Build station from similar songs'}
            onClick={() => {
              onContextTaste(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={Plus}
            label={translate(lang, 'addPlaylist')}
            onClick={() => onContextAddToPlaylist(menuTrack)}
          />
          <ActionButton
            icon={Download}
            label={translate(lang, 'download')}
            onClick={() => {
              onContextDownload(menuTrack);
              closeTrackMenu();
            }}
          />
          <ActionButton
            icon={User}
            label={`${translate(lang, 'goArtist')} · ${menuTrack.artist}`}
            onClick={() => {
              onContextGoArtist(menuTrack);
              onClose();
            }}
          />
          {onContextGoAlbum && menuTrack.album && (
            <ActionButton
              icon={Disc3}
              label={`${es ? 'Ver álbum' : 'View album'} · ${menuTrack.album}`}
              onClick={() => {
                onContextGoAlbum(menuTrack);
                onClose();
              }}
            />
          )}
          <ActionButton
            icon={Share2}
            label={translate(lang, 'share')}
            onClick={() => {
              onContextShare(menuTrack);
              closeTrackMenu();
            }}
          />
          {extractYouTubeId(menuTrack.youtubeId || menuTrack.src) && (
            <ActionButton
              icon={Youtube}
              label={es ? 'Abrir en YouTube' : 'Open in YouTube'}
              onClick={() => {
                onContextOpenYouTube(menuTrack);
                closeTrackMenu();
              }}
            />
          )}
          <ActionButton
            icon={Ban}
            label={translate(lang, 'notInterested')}
            danger
            onClick={() => {
              onContextNotInterested(menuTrack);
              closeTrackMenu();
            }}
          />
        </div>
      )}

      {activeSheet === 'playerMenu' && currentTrack && (
        <div className="space-y-1">
          {extractYouTubeId(currentTrack.youtubeId || currentTrack.src) && (
            <ActionButton
              icon={Youtube}
              label={es ? 'Abrir en YouTube' : 'Open in YouTube'}
              onClick={() => {
                onContextOpenYouTube(currentTrack);
                onClose();
              }}
            />
          )}
          <ActionButton
            icon={Share2}
            label={translate(lang, 'share')}
            onClick={() => {
              onContextShare(currentTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Download}
            label={translate(lang, 'download')}
            onClick={() => {
              onContextDownload(currentTrack);
              onClose();
            }}
          />
          <ActionButton
            icon={Pencil}
            label={translate(lang, 'editTrack')}
            onClick={() => onOpenSheet('editTrack')}
          />
          <ActionButton
            icon={Plus}
            label={translate(lang, 'addPlaylist')}
            onClick={() => onContextAddToPlaylist(currentTrack)}
          />
          <ActionButton
            icon={User}
            label={translate(lang, 'goArtist')}
            onClick={() => {
              onContextGoArtist(currentTrack);
              onClose();
            }}
          />
          {onContextGoAlbum && currentTrack.album && (
            <ActionButton
              icon={Disc3}
              label={`${es ? 'Ver álbum' : 'View album'} · ${currentTrack.album}`}
              onClick={() => {
                onContextGoAlbum(currentTrack);
                onClose();
              }}
            />
          )}
          <ActionButton
            icon={Clock}
            label={translate(lang, 'sleep')}
            onClick={() => onOpenSheet('timer')}
          />
          <ActionButton
            icon={Ban}
            label={translate(lang, 'notInterested')}
            danger
            onClick={() => {
              onContextNotInterested(currentTrack);
              onClose();
            }}
          />
        </div>
      )}

      {activeSheet === 'editTrack' && currentTrack && (
        <div className="space-y-3">
          {[
            [translate(lang, 'title'), editTitle, setEditTitle],
            [translate(lang, 'artist'), editArtist, setEditArtist],
            [translate(lang, 'album'), editAlbum, setEditAlbum],
            [translate(lang, 'year'), editYear, setEditYear],
            [translate(lang, 'genre'), editGenre, setEditGenre],
            [translate(lang, 'coverUrl'), editCover, setEditCover],
          ].map(([lbl, val, setter]) => (
            <div key={String(lbl)}>
              <label className="block text-xs text-zinc-400 mb-1">{String(lbl)}</label>
              <input
                value={String(val)}
                onChange={(e) => (setter as React.Dispatch<React.SetStateAction<string>>)(e.target.value)}
                className="w-full h-10 px-3 rounded-xl bg-zinc-900 border border-white/10 text-sm text-white"
              />
            </div>
          ))}

          <label className="flex items-center justify-center gap-2 w-full h-10 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 cursor-pointer">
            <ImagePlus className="w-4 h-4" />
            <span>{es ? 'Elegir imagen del dispositivo' : 'Pick cover image from device'}</span>
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                try {
                  const dataUrl = await fileToCoverDataUrl(file);
                  setEditCover(dataUrl);
                } catch {
                  // Ignore invalid image
                }
              }}
            />
          </label>

          <button
            type="button"
            onClick={() => {
              onSaveTrackEdits(currentTrack.id, {
                title: editTitle.trim() || currentTrack.title,
                artist: editArtist.trim() || currentTrack.artist,
                album: editAlbum.trim(),
                year: editYear.trim(),
                genre: editGenre.trim(),
                cover: editCover.trim() || currentTrack.cover,
              });
              onClose();
            }}
            className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 mt-2"
            style={{ backgroundColor: accentColor }}
          >
            {translate(lang, 'save')}
          </button>
        </div>
      )}
    </SheetShell>
  );
};
