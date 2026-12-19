import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AudioLines,
  Ban,
  BellRing,
  Bug,
  Clock,
  Disc3,
  Download,
  Eye,
  EyeOff,
  FileUp,
  FolderOpen,
  Globe,
  Heart,
  ImagePlus,
  Infinity as InfinityIcon,
  Info,
  Link2,
  ListEnd,
  ListPlus,
  Mic,
  Moon,
  MoreVertical,
  Pencil,
  Play,
  Plus,
  Radio,
  RefreshCw,
  RotateCcw,
  Search,
  Share,
  Share2,
  SlidersHorizontal,
  Timer,
  Trash2,
  User,
  UserPlus,
  Wand2,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { audioEngine, EQ_FREQUENCIES, EQ_PRESETS, formatEqFreqLabel } from '../lib/audioEngine';
import { fileToCoverDataUrl } from '../lib/audioMetadata';
import { extractYouTubeId, formatTime } from '../lib/importers';
import { resolveLanguage, translate } from '../i18n';
import type {
  EqPresetId,
  Language,
  PlatformId,
  Playlist,
  Track,
  GoogleAccount,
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
  | 'googleLogin'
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

type EqBandCount = 5 | 10 | 16 | 32;

const EQ_BAND_INDEX_MAP: Record<EqBandCount, number[]> = {
  5: [2, 8, 17, 23, 29],
  10: [2, 5, 8, 11, 14, 17, 20, 23, 26, 29],
  16: [0, 2, 4, 6, 8, 10, 12, 14, 16, 18, 20, 22, 24, 26, 29, 31],
  32: EQ_FREQUENCIES.map((_, i) => i),
};

function readStoredBandCount(): EqBandCount {
  try {
    const raw = Number(localStorage.getItem('melodic_eq_band_count'));
    if (raw === 5 || raw === 10 || raw === 16 || raw === 32) return raw;
  } catch {
    // Ignore
  }
  return 32;
}

function readStoredBandsHidden(): boolean {
  try {
    return localStorage.getItem('melodic_eq_bands_hidden') === '1';
  } catch {
    return false;
  }
}

interface VerticalListEqRowProps {
  freq: number;
  value: number;
  enabled: boolean;
  accentColor: string;
  active: boolean;
  onFocusBand: () => void;
  onBlurBand: () => void;
  onChange: (db: number) => void;
  rowRef?: (el: HTMLDivElement | null) => void;
}

const VerticalListEqRow: React.FC<VerticalListEqRowProps> = ({
  freq,
  value,
  enabled,
  accentColor,
  active,
  onFocusBand,
  onBlurBand,
  onChange,
  rowRef,
}) => {
  const pct = ((value + 12) / 24) * 100;
  const fillLeft = value >= 0 ? 50 : pct;
  const fillWidth = Math.abs(pct - 50);
  const label = formatEqFreqLabel(freq);
  const thumbColor = enabled ? (value !== 0 || active ? accentColor : '#f4f4f5') : '#52525b';

  return (
    <div
      ref={rowRef}
      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-xl border transition-colors ${
        active
          ? 'bg-white/[0.06] border-white/20'
          : 'bg-zinc-950/50 border-white/[0.05] hover:border-white/10'
      }`}
    >
      <button
        type="button"
        onDoubleClick={() => onChange(0)}
        title={`${label} Hz`}
        className="w-14 shrink-0 text-left font-mono-tabular text-[11px] font-semibold text-zinc-300 hover:text-white whitespace-nowrap"
      >
        {label} Hz
      </button>

      <div className="relative flex-1 min-w-0 h-8 flex items-center">
        {/* Visual center-zero bipolar track */}
        <div className="pointer-events-none absolute inset-x-0 h-2 rounded-full bg-zinc-800/95 overflow-hidden">
          <div className="absolute inset-y-0 left-1/2 -translate-x-1/2 w-0.5 bg-white/30" />
          <div
            className="absolute inset-y-0 rounded-full transition-[opacity] duration-150"
            style={{
              left: `${fillLeft}%`,
              width: `${fillWidth}%`,
              backgroundColor: enabled ? accentColor : '#71717a',
              opacity: enabled ? 0.92 : 0.45,
            }}
          />
        </div>

        <input
          type="range"
          min={-12}
          max={12}
          step={0.5}
          value={value}
          onFocus={onFocusBand}
          onBlur={onBlurBand}
          onPointerDown={onFocusBand}
          onPointerUp={onBlurBand}
          onPointerCancel={onBlurBand}
          onDoubleClick={() => onChange(0)}
          onChange={(e) => onChange(parseFloat(e.target.value))}
          style={{ '--eq-thumb': thumbColor } as React.CSSProperties}
          className="melodic-eq-range relative z-10 w-full h-8"
          aria-label={`${label} Hz`}
        />
      </div>

      <button
        type="button"
        onDoubleClick={() => onChange(0)}
        className={`w-14 shrink-0 text-right font-mono-tabular text-[11px] whitespace-nowrap ${
          active
            ? 'text-white font-semibold'
            : value !== 0 && enabled
              ? 'text-zinc-200 font-medium'
              : 'text-zinc-500'
        }`}
      >
        {value > 0 ? `+${value}` : value} dB
      </button>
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
  const rowRefs = useRef<Record<number, HTMLDivElement | null>>({});
  const [activeBandIdx, setActiveBandIdx] = useState<number | null>(null);
  const [bandCount, setBandCount] = useState<EqBandCount>(readStoredBandCount);
  const [bandsHidden, setBandsHidden] = useState<boolean>(readStoredBandsHidden);

  const normalizedGains = EQ_FREQUENCIES.map((_, i) => {
    const v = Number(eqGains[i]);
    return Number.isFinite(v) ? Math.max(-12, Math.min(12, v)) : 0;
  });

  const activeIndices = EQ_BAND_INDEX_MAP[bandCount];

  const handleChangeBandCount = (next: EqBandCount) => {
    setBandCount(next);
    try {
      localStorage.setItem('melodic_eq_band_count', String(next));
    } catch {
      // Ignore
    }
  };

  const handleToggleHidden = () => {
    setBandsHidden((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('melodic_eq_bands_hidden', next ? '1' : '0');
      } catch {
        // Ignore
      }
      return next;
    });
  };

  // Build smooth SVG response path across active bands on log-frequency axis
  const svgW = 640;
  const svgH = 92;
  const padX = 10;
  const padY = 10;
  const plotW = svgW - padX * 2;
  const plotH = svgH - padY * 2;
  const minLog = Math.log10(EQ_FREQUENCIES[0]);
  const maxLog = Math.log10(EQ_FREQUENCIES[EQ_FREQUENCIES.length - 1]);

  const points = activeIndices.map((bandIdx) => {
    const effectiveGain = eqEnabled ? normalizedGains[bandIdx] : 0;
    const x = padX + ((Math.log10(EQ_FREQUENCIES[bandIdx]) - minLog) / (maxLog - minLog)) * plotW;
    const y = padY + ((12 - effectiveGain) / 24) * plotH;
    return { bandIdx, x, y };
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
  const areaPath =
    points.length > 0
      ? `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${midY.toFixed(1)} L ${points[0].x.toFixed(1)} ${midY.toFixed(1)} Z`
      : '';

  const scrollToBand = (bandIndex: number) => {
    const closest = activeIndices.reduce((best, curr) =>
      Math.abs(curr - bandIndex) < Math.abs(best - bandIndex) ? curr : best
    );
    rowRefs.current[closest]?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setActiveBandIdx(closest);
  };

  const activePoint = activeBandIdx !== null ? points.find((p) => p.bandIdx === activeBandIdx) : undefined;

  return (
    <div className="space-y-4">
      {/* Header Row */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white">
            {es ? `Ecualizador DSP de ${bandCount} bandas` : `${bandCount}-Band DSP Equalizer`}
          </p>
          <p className="text-[11px] font-mono-tabular text-zinc-400">
            20 Hz – 20 kHz · {es ? 'Bandas en vertical' : 'Vertical stack'}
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

      {/* Live Frequency Response Curve */}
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
          {areaPath && <path d={areaPath} fill="url(#eqCurveGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={eqEnabled ? accentColor : '#71717a'}
              strokeWidth="2.2"
              strokeLinecap="round"
            />
          )}
          {bandCount < 32 &&
            points.map((pt) => (
              <circle
                key={pt.bandIdx}
                cx={pt.x}
                cy={pt.y}
                r={activeBandIdx === pt.bandIdx ? 4.5 : 2.6}
                fill={eqEnabled ? accentColor : '#71717a'}
                stroke={activeBandIdx === pt.bandIdx ? '#ffffff' : 'rgba(9,9,11,0.85)'}
                strokeWidth="1.2"
              />
            ))}
          {bandCount === 32 && activePoint && (
            <circle
              cx={activePoint.x}
              cy={activePoint.y}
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

      {/* Band Count Selector (5 / 10 / 16 / 32) + Hide/Show Toggle */}
      <div className="flex items-center justify-between gap-2 flex-wrap rounded-xl bg-zinc-900/70 border border-white/10 px-3 py-2.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] font-medium text-zinc-400 mr-1 whitespace-nowrap">
            {es ? 'Bandas:' : 'Bands:'}
          </span>
          {([5, 10, 16, 32] as const).map((count) => {
            const active = bandCount === count;
            return (
              <button
                key={count}
                type="button"
                onClick={() => handleChangeBandCount(count)}
                className={`min-w-[36px] min-h-[34px] px-2.5 rounded-lg text-xs font-mono-tabular font-semibold transition-colors ${
                  active
                    ? 'text-zinc-950'
                    : 'bg-zinc-950 text-zinc-300 border border-white/10 hover:bg-zinc-800'
                }`}
                style={active ? { backgroundColor: accentColor } : undefined}
                aria-pressed={active}
              >
                {count}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={handleToggleHidden}
          className="min-h-[34px] px-3 rounded-lg bg-zinc-950 hover:bg-zinc-800 border border-white/10 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 shrink-0"
          aria-expanded={!bandsHidden}
        >
          {bandsHidden ? (
            <>
              <Eye className="w-3.5 h-3.5" style={{ color: accentColor }} />
              <span>{es ? 'Mostrar bandas' : 'Show bands'}</span>
            </>
          ) : (
            <>
              <EyeOff className="w-3.5 h-3.5 text-zinc-400" />
              <span>{es ? 'Ocultar' : 'Hide'}</span>
            </>
          )}
        </button>
      </div>

      {/* Vertical Band Controls */}
      {!bandsHidden && (
        <div className="space-y-2.5">
          {bandCount >= 16 && (
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {[
                  ['Sub', 0],
                  ['Bass', 7],
                  ['Mid', 14],
                  ['Pres', 21],
                  ['Air', 27],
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
                {es ? 'Doble toque = 0 dB' : 'Double-tap = 0 dB'}
              </span>
            </div>
          )}

          <div className="rounded-xl bg-zinc-900/70 border border-white/10 p-2.5 space-y-1.5">
            {activeIndices.map((idx) => {
              const freq = EQ_FREQUENCIES[idx];
              return (
                <VerticalListEqRow
                  key={freq}
                  rowRef={(el) => {
                    rowRefs.current[idx] = el;
                  }}
                  freq={freq}
                  value={normalizedGains[idx] ?? 0}
                  enabled={eqEnabled}
                  accentColor={accentColor}
                  active={activeBandIdx === idx}
                  onFocusBand={() => setActiveBandIdx(idx)}
                  onBlurBand={() => setActiveBandIdx((prev) => (prev === idx ? null : prev))}
                  onChange={(db) => onChangeEqBand(idx, db)}
                />
              );
            })}
          </div>
        </div>
      )}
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
  googleAccount: GoogleAccount | null;
  googleSignedIn: boolean;
  googleAuthError: string | null;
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
  onRenamePlaylist: (playlistId: string, name: string) => void;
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
  onGoogleSignIn: () => Promise<void>;
  onSignOutGoogle: () => void;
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
  onShowToast?: (msg: string) => void;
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
  googleAccount,
  googleSignedIn,
  googleAuthError,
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
  onRenamePlaylist,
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
  onGoogleSignIn,
  onSignOutGoogle,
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
  onShowToast,
}) => {
  const es = resolveLanguage(lang) === 'es';
  const [plName, setPlName] = useState('');
  const [plDesc, setPlDesc] = useState('');
  const [plFilterQuery, setPlFilterQuery] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkTitle, setLinkTitle] = useState('');
  const [linkArtist, setLinkArtist] = useState('');
  const [importingLink, setImportingLink] = useState(false);
  const [signingInYt, setSigningInYt] = useState(false);


  const [editTitle, setEditTitle] = useState('');
  const [editArtist, setEditArtist] = useState('');
  const [editAlbum, setEditAlbum] = useState('');
  const [editYear, setEditYear] = useState('');
  const [editGenre, setEditGenre] = useState('');
  const [editCover, setEditCover] = useState('');
  const [visiblePlaylistCount, setVisiblePlaylistCount] = useState(120);
  const [visibleQueueCount, setVisibleQueueCount] = useState(120);
  const [queueMenu, setQueueMenu] = useState<{ track: Track; index: number } | null>(null);
  const [popupSection, setPopupSection] = useState<
    null | 'audioSource' | 'lyricsOffset' | 'songInfo' | 'automix' | 'speedMode'
  >(null);
  const [audioSourcePref, setAudioSourcePref] = useState<string>(() => {
    try {
      return localStorage.getItem('melodic_audio_source_pref') || 'Standard Opus +5';
    } catch {
      return 'Standard Opus +5';
    }
  });
  const [audioTrackMode, setAudioTrackMode] = useState<'Original' | 'Vocal' | 'Instrumental'>('Original');
  const [automixSec, setAutomixSec] = useState<number>(() => {
    try {
      const n = Number(localStorage.getItem('melodic_automix_sec') || '0');
      return Number.isFinite(n) ? n : 0;
    } catch {
      return 0;
    }
  });
  const [speedMode, setSpeedMode] = useState<'normal' | 'slowed' | 'nightcore'>(() =>
    audioEngine.getPlaybackSpeedMode()
  );
  const [lyricsOffsetMap, setLyricsOffsetMap] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem('melodic_lyrics_offsets');
      return raw ? (JSON.parse(raw) as Record<string, number>) : {};
    } catch {
      return {};
    }
  });

  useEffect(() => {
    if (activeSheet !== 'queue' || (queueMenu && queue[queueMenu.index] !== queueMenu.track)) {
      setQueueMenu(null);
    }
  }, [activeSheet, queue, queueMenu]);

  useEffect(() => {
    setPopupSection(null);
    setSpeedMode(audioEngine.getPlaybackSpeedMode());
  }, [activeSheet, contextTrack?.id, currentTrack?.id, queueMenu?.track.id]);

  const menuTrack =
    activeSheet === 'queue'
      ? queueMenu?.track
      : activeSheet === 'playerMenu'
      ? currentTrack
      : contextTrack;
  const closeTrackMenu = () => {
    setPopupSection(null);
    if (activeSheet === 'queue') setQueueMenu(null);
    else onClose();
  };

  const isFloatingTrackMenu = Boolean(
    menuTrack &&
      (activeSheet === 'trackContext' ||
        activeSheet === 'playerMenu' ||
        (activeSheet === 'queue' && queueMenu))
  );

  useEffect(() => {
    if (!isFloatingTrackMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        closeTrackMenu();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const adjustLyricsOffset = (trackId: string, delta: number | 'reset') => {
    setLyricsOffsetMap((prev) => {
      const cur = prev[trackId] ?? 0;
      const nextVal = delta === 'reset' ? 0 : Math.round((cur + delta) * 10) / 10;
      const next = { ...prev, [trackId]: nextVal };
      try {
        localStorage.setItem('melodic_lyrics_offsets', JSON.stringify(next));
      } catch {
        // Ignore storage errors
      }
      return next;
    });
  };

  const notify = (msg: string) => {
    if (onShowToast) onShowToast(msg);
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
    if (activeSheet === 'editTrack' && currentTrack) {
      setEditTitle(currentTrack.title || '');
      setEditArtist(currentTrack.artist || '');
      setEditAlbum(currentTrack.album || '');
      setEditYear(currentTrack.year || '');
      setEditGenre(currentTrack.genre || '');
      setEditCover(currentTrack.cover || '');
    }
  }, [activeSheet, currentTrack, googleAccount]);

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
      case 'googleLogin':
        return 'Google';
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

  if (isFloatingTrackMenu && menuTrack) {
    const isPlayerMenu = activeSheet === 'playerMenu';
    const currentOffset = lyricsOffsetMap[menuTrack.id] ?? 0;
    const offsetLabel = `${currentOffset > 0 ? '+' : ''}${currentOffset.toFixed(1)} s`;
    const activeCodec =
      (isPlayerMenu || currentTrack?.id === menuTrack.id) && audioEngine.currentCodec
        ? audioEngine.currentCodec
        : menuTrack.codec || audioSourcePref;
    const speedLabel =
      speedMode === 'slowed'
        ? 'Slowed'
        : speedMode === 'nightcore'
        ? 'Nightcore'
        : undefined;
    const popupAccent = '#4fd1c5';

    const PopupRow = ({
      icon: Icon,
      label,
      sub,
      value,
      valueActive,
      onClick,
      danger,
    }: {
      icon: React.ComponentType<{ className?: string }>;
      label: string;
      sub?: string;
      value?: string;
      valueActive?: boolean;
      onClick: () => void;
      danger?: boolean;
    }) => (
      <button
        type="button"
        onClick={onClick}
        className={`w-full min-h-[48px] px-5 py-2.5 flex items-center gap-4 text-left hover:bg-white/[0.06] active:bg-white/[0.1] transition-colors ${
          danger ? 'text-rose-400' : 'text-zinc-100'
        }`}
      >
        <Icon className="w-[21px] h-[21px] shrink-0 text-white/90" />
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-medium leading-tight truncate">{label}</p>
          {sub && <p className="text-[12px] text-zinc-400 leading-tight truncate mt-0.5">{sub}</p>}
        </div>
        {value && (
          <span
            className="text-[13px] font-semibold shrink-0 max-w-[130px] truncate"
            style={{ color: valueActive ? accentColor : popupAccent }}
          >
            {value}
          </span>
        )}
      </button>
    );

    const handleCopyTrackLog = async () => {
      const logPayload = [
        `Melodic Track Log`,
        `Title: ${menuTrack.title}`,
        `Artist: ${menuTrack.artist}`,
        `Album: ${menuTrack.album || '—'}`,
        `Source: ${menuTrack.platform || '—'}`,
        `Audio profile: ${activeCodec}`,
        `Audio track: ${audioTrackMode}`,
        `Duration: ${menuTrack.duration > 0 ? formatTime(menuTrack.duration) : 'LIVE'}`,
        `Lyrics offset: ${offsetLabel}`,
        `Speed mode: ${speedMode}`,
        `Automix: ${automixSec > 0 ? `${automixSec}s` : 'Off'}`,
        `ID: ${menuTrack.id}`,
      ].join('\n');
      try {
        await navigator.clipboard.writeText(logPayload);
        notify(es ? 'Registro copiado al portapapeles' : 'Log copied to clipboard');
      } catch {
        notify(es ? 'No se pudo copiar el registro' : 'Unable to copy log');
      }
      closeTrackMenu();
    };

    const popup = (
      <div className="fixed inset-0 z-[70] flex items-end sm:items-center justify-end sm:justify-center p-3 sm:p-4">
        <div
          className="absolute inset-0 bg-black/55 backdrop-blur-[3px]"
          onClick={closeTrackMenu}
          aria-hidden="true"
        />
        <div
          role="dialog"
          aria-modal="true"
          aria-label={menuTrack.title}
          className="relative z-10 w-[min(86vw,356px)] max-h-[86vh] overflow-y-auto no-scrollbar rounded-[32px] bg-[#141715]/82 backdrop-blur-2xl border border-white/15 shadow-[0_24px_80px_rgba(0,0,0,0.82)] py-2"
        >
          {/* Top Centered Share Action */}
          <div className="flex items-center justify-center pt-3 pb-3.5">
            <button
              type="button"
              onClick={() => {
                onContextShare(menuTrack);
                closeTrackMenu();
              }}
              className="flex flex-col items-center gap-1.5 px-8 py-1.5 rounded-2xl hover:bg-white/[0.06] active:scale-95 transition-all text-white"
              aria-label={translate(lang, 'share')}
            >
              <Share className="w-[22px] h-[22px]" />
              <span className="text-[12px] font-medium text-zinc-200">
                {translate(lang, 'share')}
              </span>
            </button>
          </div>

          <div className="mx-5 border-t border-white/[0.08]" />

          {/* Group 1: Audio source, Audio track, Lyrics offset, Ringtone */}
          <div className="py-1.5">
            <PopupRow
              icon={AudioLines}
              label={es ? 'Fuente de audio' : 'Audio source'}
              value={activeCodec}
              onClick={() =>
                setPopupSection((prev) => (prev === 'audioSource' ? null : 'audioSource'))
              }
            />
            {popupSection === 'audioSource' && (
              <div className="mx-5 my-1 p-2 rounded-2xl bg-black/40 border border-white/10 flex flex-wrap gap-1.5">
                {['Standard Opus +5', 'High AAC 256', 'Lossless FLAC', 'Original'].map((opt) => (
                  <button
                    key={opt}
                    type="button"
                    onClick={() => {
                      setAudioSourcePref(opt);
                      try {
                        localStorage.setItem('melodic_audio_source_pref', opt);
                      } catch {
                        // Ignore
                      }
                      notify(es ? `Fuente: ${opt}` : `Source: ${opt}`);
                      setPopupSection(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                      audioSourcePref === opt
                        ? 'text-zinc-950'
                        : 'bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]'
                    }`}
                    style={audioSourcePref === opt ? { backgroundColor: accentColor } : undefined}
                  >
                    {opt}
                  </button>
                ))}
              </div>
            )}

            <PopupRow
              icon={Globe}
              label={es ? 'Pista de audio' : 'Audio track'}
              value={audioTrackMode}
              onClick={() => {
                const order: Array<'Original' | 'Vocal' | 'Instrumental'> = [
                  'Original',
                  'Vocal',
                  'Instrumental',
                ];
                const next = order[(order.indexOf(audioTrackMode) + 1) % order.length];
                setAudioTrackMode(next);
                notify(es ? `Pista de audio: ${next}` : `Audio track: ${next}`);
              }}
            />

            <PopupRow
              icon={SlidersHorizontal}
              label={es ? 'Desfase de letras' : 'Lyrics offset'}
              value={offsetLabel}
              onClick={() =>
                setPopupSection((prev) => (prev === 'lyricsOffset' ? null : 'lyricsOffset'))
              }
            />
            {popupSection === 'lyricsOffset' && (
              <div className="mx-5 my-1 px-3 py-2 rounded-2xl bg-black/40 border border-white/10 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => adjustLyricsOffset(menuTrack.id, -0.5)}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white font-mono-tabular"
                >
                  −0.5 s
                </button>
                <button
                  type="button"
                  onClick={() => adjustLyricsOffset(menuTrack.id, 'reset')}
                  className="px-2.5 py-1.5 rounded-xl text-xs font-mono-tabular font-bold"
                  style={{ color: popupAccent }}
                >
                  {offsetLabel}
                </button>
                <button
                  type="button"
                  onClick={() => adjustLyricsOffset(menuTrack.id, 0.5)}
                  className="px-3 py-1.5 rounded-xl bg-white/[0.08] hover:bg-white/[0.15] text-xs font-semibold text-white font-mono-tabular"
                >
                  +0.5 s
                </button>
              </div>
            )}

            <PopupRow
              icon={BellRing}
              label={es ? 'Poner como tono' : 'Set as Ringtone'}
              onClick={() => {
                onContextDownload(menuTrack);
                notify(
                  es
                    ? 'Audio preparado para usar como tono de llamada'
                    : 'Audio prepared to set as ringtone'
                );
                closeTrackMenu();
              }}
            />
          </div>

          <div className="mx-5 border-t border-white/[0.08]" />

          {/* Group 2: Start radio, Add to playlist, Download (+ Queue remove) */}
          <div className="py-1.5">
            {queueMenu && activeSheet === 'queue' && (
              <PopupRow
                icon={X}
                label={es ? 'Quitar de la cola' : 'Remove from queue'}
                danger
                onClick={() => {
                  if (queue[queueMenu.index] === queueMenu.track) {
                    onRemoveFromQueueIndex(queueMenu.index);
                  }
                  closeTrackMenu();
                }}
              />
            )}
            <PopupRow
              icon={ListEnd}
              label={translate(lang, 'playNext')}
              onClick={() => {
                onContextPlayNext(menuTrack);
                closeTrackMenu();
              }}
            />
            <PopupRow
              icon={ListPlus}
              label={translate(lang, 'toQueue')}
              onClick={() => {
                onContextToQueue(menuTrack);
                closeTrackMenu();
              }}
            />
            <PopupRow
              icon={Radio}
              label={translate(lang, 'startRadio')}
              onClick={() => {
                onContextTaste(menuTrack);
                closeTrackMenu();
              }}
            />
            <PopupRow
              icon={Plus}
              label={translate(lang, 'addPlaylist')}
              onClick={() => {
                setPopupSection(null);
                onContextAddToPlaylist(menuTrack);
              }}
            />
            <PopupRow
              icon={Download}
              label={translate(lang, 'download')}
              onClick={() => {
                onContextDownload(menuTrack);
                closeTrackMenu();
              }}
            />
          </div>

          <div className="mx-5 border-t border-white/[0.08]" />

          {/* Group 3: Open artist, Open album, Song info */}
          <div className="py-1.5">
            <PopupRow
              icon={Mic}
              label={es ? 'Abrir artista' : 'Open artist'}
              sub={menuTrack.artist}
              onClick={() => {
                onContextGoArtist(menuTrack);
                closeTrackMenu();
              }}
            />
            {onContextGoAlbum && (
              <PopupRow
                icon={Disc3}
                label={es ? 'Abrir álbum' : 'Open album'}
                sub={menuTrack.album || menuTrack.title}
                onClick={() => {
                  onContextGoAlbum(menuTrack);
                  closeTrackMenu();
                }}
              />
            )}
            <PopupRow
              icon={Info}
              label={es ? 'Info de la canción' : 'Song info'}
              onClick={() =>
                setPopupSection((prev) => (prev === 'songInfo' ? null : 'songInfo'))
              }
            />
            {popupSection === 'songInfo' && (
              <div className="mx-5 my-1 p-3 rounded-2xl bg-black/45 border border-white/10 space-y-2.5 text-xs">
                <div className="flex items-center gap-2.5">
                  <CoverArt track={menuTrack} alt={menuTrack.title} className="w-10 h-10 shrink-0" rounded="rounded-lg" />
                  <div className="min-w-0">
                    <p className="font-semibold text-white truncate">{menuTrack.title}</p>
                    <p className="text-zinc-400 truncate">{menuTrack.artist}</p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] text-zinc-300">
                  <span className="text-zinc-500">{es ? 'Álbum' : 'Album'}</span>
                  <span className="truncate text-right">{menuTrack.album || '—'}</span>
                  <span className="text-zinc-500">{es ? 'Duración' : 'Duration'}</span>
                  <span className="font-mono-tabular text-right">
                    {menuTrack.duration > 0 ? formatTime(menuTrack.duration) : 'LIVE'}
                  </span>
                  <span className="text-zinc-500">{es ? 'Género' : 'Genre'}</span>
                  <span className="truncate text-right">{menuTrack.genre || '—'}</span>
                  <span className="text-zinc-500">{es ? 'Fuente' : 'Source'}</span>
                  <span className="truncate text-right uppercase">{menuTrack.platform || '—'}</span>
                </div>
                <div className="flex flex-wrap gap-1.5 pt-1 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      onContextLike(menuTrack);
                      closeTrackMenu();
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white inline-flex items-center gap-1"
                  >
                    <Heart className={`w-3.5 h-3.5 ${likedTrackIds.has(menuTrack.id) ? 'fill-current text-rose-400' : ''}`} />
                    <span>{likedTrackIds.has(menuTrack.id) ? (es ? 'Guardada' : 'Liked') : (es ? 'Favorita' : 'Like')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onContextPlayNext(menuTrack);
                      closeTrackMenu();
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white inline-flex items-center gap-1"
                  >
                    <ListEnd className="w-3.5 h-3.5" />
                    <span>{translate(lang, 'playNext')}</span>
                  </button>
                  {isPlayerMenu && (
                    <button
                      type="button"
                      onClick={() => onOpenSheet('editTrack')}
                      className="px-2.5 py-1.5 rounded-lg bg-white/[0.08] hover:bg-white/[0.15] text-white inline-flex items-center gap-1"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                      <span>{translate(lang, 'editTrack')}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      onContextNotInterested(menuTrack);
                      closeTrackMenu();
                    }}
                    className="px-2.5 py-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 inline-flex items-center gap-1"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>{translate(lang, 'notInterested')}</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="mx-5 border-t border-white/[0.08]" />

          {/* Group 4: Sleep timer, Automix overview, Equalizer, Slowed / Nightcore, Copy log */}
          <div className="py-1.5">
            <PopupRow
              icon={Moon}
              label={translate(lang, 'timer')}
              value={sleepLabel || undefined}
              valueActive={!!sleepLabel}
              onClick={() => onOpenSheet('timer')}
            />
            <PopupRow
              icon={AudioLines}
              label={es ? 'Vista Automix' : 'Automix overview'}
              value={automixSec > 0 ? `${automixSec} s` : undefined}
              onClick={() =>
                setPopupSection((prev) => (prev === 'automix' ? null : 'automix'))
              }
            />
            {popupSection === 'automix' && (
              <div className="mx-5 my-1 p-2 rounded-2xl bg-black/40 border border-white/10 flex flex-wrap gap-1.5">
                {[0, 3, 6, 9, 12].map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => {
                      setAutomixSec(sec);
                      try {
                        localStorage.setItem('melodic_automix_sec', String(sec));
                      } catch {
                        // Ignore
                      }
                      notify(
                        sec === 0
                          ? es
                            ? 'Automix desactivado'
                            : 'Automix off'
                          : es
                          ? `Automix: fundido de ${sec} s`
                          : `Automix: ${sec}s crossfade`
                      );
                      setPopupSection(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold font-mono-tabular transition-colors ${
                      automixSec === sec
                        ? 'text-zinc-950'
                        : 'bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]'
                    }`}
                    style={automixSec === sec ? { backgroundColor: accentColor } : undefined}
                  >
                    {sec === 0 ? (es ? 'Off' : 'Off') : `${sec} s`}
                  </button>
                ))}
              </div>
            )}

            <PopupRow
              icon={SlidersHorizontal}
              label={translate(lang, 'equalizer')}
              value={eqEnabled ? 'ON' : undefined}
              valueActive={eqEnabled}
              onClick={() => onOpenSheet('eq')}
            />

            <PopupRow
              icon={Timer}
              label={es ? 'Modo Slowed / Nightcore' : 'Slowed / Nightcore Mode'}
              value={speedLabel}
              onClick={() =>
                setPopupSection((prev) => (prev === 'speedMode' ? null : 'speedMode'))
              }
            />
            {popupSection === 'speedMode' && (
              <div className="mx-5 my-1 p-2 rounded-2xl bg-black/40 border border-white/10 flex flex-wrap gap-1.5">
                {(
                  [
                    ['normal', es ? 'Normal (1.0×)' : 'Normal (1.0×)'],
                    ['slowed', 'Slowed (0.85×)'],
                    ['nightcore', 'Nightcore (1.22×)'],
                  ] as const
                ).map(([mode, lbl]) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => {
                      audioEngine.setPlaybackSpeedMode(mode);
                      setSpeedMode(mode);
                      notify(es ? `Velocidad: ${lbl}` : `Speed: ${lbl}`);
                      setPopupSection(null);
                    }}
                    className={`px-2.5 py-1.5 rounded-xl text-[11px] font-semibold transition-colors ${
                      speedMode === mode
                        ? 'text-zinc-950'
                        : 'bg-white/[0.06] text-zinc-200 hover:bg-white/[0.12]'
                    }`}
                    style={speedMode === mode ? { backgroundColor: accentColor } : undefined}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            )}

            <PopupRow
              icon={Bug}
              label={es ? 'Copiar registro' : 'Copy log'}
              onClick={() => void handleCopyTrackLog()}
            />
          </div>
        </div>
      </div>
    );

    return typeof document !== 'undefined' ? createPortal(popup, document.body) : popup;
  }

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
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={plFilterQuery}
                  onChange={(e) => setPlFilterQuery(e.target.value)}
                  placeholder={es ? 'Buscar playlist…' : 'Search playlist…'}
                  className="w-full h-10 pl-9 pr-8 rounded-xl bg-zinc-900 border border-white/10 text-xs sm:text-sm text-white placeholder:text-zinc-500"
                />
                {plFilterQuery && (
                  <button
                    type="button"
                    onClick={() => setPlFilterQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full text-zinc-400 hover:text-white flex items-center justify-center"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <div className="space-y-1 max-h-44 overflow-y-auto">
                {playlists
                  .filter(
                    (pl) =>
                      !plFilterQuery.trim() ||
                      pl.name.toLowerCase().includes(plFilterQuery.trim().toLowerCase())
                  )
                  .map((pl) => (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => {
                        onAddTrackToExistingPlaylist(pl.id, pendingTrackForPlaylist);
                        setPlFilterQuery('');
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
                  const next = window.prompt(
                    lang === 'es' ? 'Nuevo nombre de la playlist' : 'New playlist name',
                    selectedPlaylist.name
                  );
                  if (next && next.trim()) onRenamePlaylist(selectedPlaylist.id, next);
                }}
                className="min-w-[40px] min-h-[40px] rounded-xl bg-white/10 text-zinc-100 flex items-center justify-center"
                aria-label="Rename playlist"
              >
                <Pencil className="w-4 h-4" />
              </button>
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
              ['youtube', 'YouTube Music', es ? 'Catálogo y búsqueda en vivo' : 'Live catalog & search'],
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
          <div className="w-full flex items-center justify-between px-4 py-3.5">
            <div>
              <p className="text-sm font-semibold text-white">YouTube Music</p>
              <p className="text-xs text-zinc-400">Innertube</p>
            </div>
            <span className="text-sm font-bold" style={{ color: accentColor }}>
              ✓
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenSheet('googleLogin')}
            className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
          >
            <div>
              <p className="text-sm font-semibold text-white">Google</p>
              <p className="text-xs text-zinc-400">{googleAccount?.email || translate(lang, 'disconnected')}</p>
            </div>
            <span className="text-sm font-bold" style={{ color: accentColor }}>
              {googleAccount ? '✓' : '+'}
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

      {activeSheet === 'googleLogin' && (
        <div className="space-y-4">
          <div className="rounded-2xl bg-zinc-900 border border-white/10 p-4 space-y-3.5">
            {googleAccount && (
              <div className="flex items-center gap-3">
                {googleAccount.photoUrl ? (
                  <img
                    src={googleAccount.photoUrl}
                    alt={googleAccount.name || 'Google'}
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
                    {googleAccount.name || googleAccount.email || 'Google'}
                  </p>
                  <p className="text-xs text-zinc-400 truncate">
                    {googleAccount.email || translate(lang, 'connected')}
                  </p>
                </div>
              </div>
            )}

            {!googleSignedIn ? (
              <div className="space-y-2.5">
                <p className="text-xs text-zinc-400">
                  {es
                    ? 'Inicia sesión con tu cuenta de Google para conectar Google Drive.'
                    : 'Sign in with your Google account to connect Google Drive.'}
                </p>
                <button
                  type="button"
                  disabled={signingInYt}
                  onClick={async () => {
                    setSigningInYt(true);
                    try {
                      await onGoogleSignIn();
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
                  onClick={onSignOutGoogle}
                  className="px-4 h-10 rounded-xl bg-zinc-800 text-xs font-semibold text-rose-300"
                >
                  {es ? 'Cerrar sesión' : 'Sign out'}
                </button>
              </div>
            )}

            {googleAuthError && (
              <div className="rounded-xl bg-rose-950/50 border border-rose-500/30 p-3 text-xs text-rose-200">
                <p>{googleAuthError}</p>
              </div>
            )}
          </div>
        </div>
      )}

      {(activeSheet === 'trackContext' || (activeSheet === 'queue' && queueMenu)) && menuTrack && (
        <div className="space-y-2">
          <div className="flex items-center gap-3 pb-3 mb-2 border-b border-white/10">
            <CoverArt track={menuTrack} alt={menuTrack.title} className="w-12 h-12" rounded="rounded-lg" zoom />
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
