import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  Clock,
  Download,
  Heart,
  ListMusic,
  ListPlus,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Radio,
  Repeat,
  Repeat1,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  User,
  Volume2,
  X,
} from 'lucide-react';
import { CoverArt } from './CoverArt';
import { audioEngine } from '../lib/audioEngine';
import { extractYouTubeId, formatTime, getYouTubeCoverCandidates, resolveTrackCover, upgradeCoverUrl } from '../lib/importers';
import { translate } from '../i18n';
import type { AudioQuality, Language, PlayerBackground, RepeatMode, Track } from '../types';

interface FullPlayerDrawerProps {
  open: boolean;
  lang: Language;
  track: Track | null;
  isPlaying: boolean;
  isLiked: boolean;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  currentTime: number;
  duration: number;
  volume: number;
  queueCount: number;
  sleepLabel: string | null;
  activeStationLabel: string | null;
  stationLoading: boolean;
  ytBlocked?: boolean;
  overlayOpen?: boolean;
  codecLabel?: string;
  audioQuality: AudioQuality;
  backgroundMode: PlayerBackground;
  visualizerEnabled: boolean;
  accentColor: string;
  onClose: () => void;
  onTogglePlay: () => void;
  onPrev: () => void;
  onNext: () => void;
  onSeek: (secs: number) => void;
  onVolumeChange: (vol: number) => void;
  onToggleShuffle: () => void;
  onToggleRepeat: () => void;
  onToggleLike: () => void;
  onStartRadio: () => void;
  onGoArtist: () => void;
  onOpenEq: () => void;
  onOpenQueue: () => void;
  onOpenTimer: () => void;
  onOpenEdit: () => void;
  onAddToPlaylist: () => void;
  onDownload: () => void;
  onShare: () => void;
}

interface CanvasParticle {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
}

const AudioCanvasOverlay: React.FC<{
  active: boolean;
  enabled: boolean;
  videoActive: boolean;
  accentColor: string;
}> = ({ active, enabled, videoActive, accentColor }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef(active);
  const videoActiveRef = useRef(videoActive);

  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  useEffect(() => {
    videoActiveRef.current = videoActive;
  }, [videoActive]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !enabled) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const particles: CanvasParticle[] = Array.from({ length: 34 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1 + Math.random() * 2.2,
      vy: 0.00045 + Math.random() * 0.001,
      vx: (Math.random() - 0.5) * 0.00045,
      alpha: 0.16 + Math.random() * 0.38,
    }));

    let rafId = 0;
    let phase = 0;
    let smoothEnergy = 0;
    const smoothBins = new Float32Array(44);

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || window.innerWidth;
      const h = canvas.clientHeight || window.innerHeight;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const isVideo = videoActiveRef.current;
      const isLive = activeRef.current;
      const freq = audioEngine.getFrequencyData(smoothBins.length);

      let energy = 0;
      for (let i = 0; i < smoothBins.length; i++) {
        const target = isLive ? freq[i] || 0.12 : 0.05;
        smoothBins[i] += (target - smoothBins[i]) * 0.24;
        if (i < 16) energy += smoothBins[i];
      }
      energy /= 16;
      smoothEnergy += (energy - smoothEnergy) * 0.14;

      if (!prefersReducedMotion) {
        phase += isLive ? 0.032 + smoothEnergy * 0.035 : 0.007;
      }

      // Reactive radial energy halo anchored behind the lower canvas horizon
      const glowCenterY = isVideo ? h * 0.55 : h * 0.72;
      const glowRadius = Math.max(w, h) * (isVideo ? 0.55 : 0.48 + smoothEnergy * 0.16);
      const glow = ctx.createRadialGradient(w * 0.5, glowCenterY, 10, w * 0.5, glowCenterY, glowRadius);
      glow.addColorStop(0, `${accentColor}${isLive ? '2e' : '14'}`);
      glow.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, w, h);

      // Ambient drifting particles
      for (const p of particles) {
        if (!prefersReducedMotion) {
          p.y -= p.vy * (isLive ? 1 + smoothEnergy * 2.4 : 0.35);
          p.x += p.vx + Math.sin(phase + p.y * 6) * 0.0003;
          if (p.y < -0.02) p.y = 1.02;
          if (p.x < -0.02) p.x = 1.02;
          if (p.x > 1.02) p.x = -0.02;
        }
        ctx.fillStyle = `rgba(255, 255, 255, ${(p.alpha * (0.6 + smoothEnergy * 0.85)).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(p.x * w, p.y * h, p.r * (1 + smoothEnergy * 0.5), 0, Math.PI * 2);
        ctx.fill();
      }

      // Harmonic wave + dot-matrix spectrum across lower horizon
      const count = smoothBins.length;
      const baseY = isVideo ? h * 0.32 : h * 0.67;
      const span = Math.min(w - 32, 680);
      const startX = (w - span) / 2;

      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const amp = smoothBins[i];
        const x = startX + (span / (count - 1)) * i;
        const envelope = Math.sin((i / (count - 1)) * Math.PI);
        const dy = baseY - amp * 34 * envelope * (0.4 + 0.6 * Math.abs(Math.sin(phase + i * 0.25)));
        if (i === 0) ctx.moveTo(x, dy);
        else ctx.lineTo(x, dy);
      }
      ctx.strokeStyle = isLive ? `${accentColor}aa` : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      for (let i = 0; i < count; i++) {
        const amp = smoothBins[i];
        const envelope = Math.sin((i / (count - 1)) * Math.PI);
        const dx = startX + (span / (count - 1)) * i;
        const lift = amp * 34 * envelope * Math.abs(Math.sin(phase + i * 0.28));
        const dy = baseY - lift;
        const r = 1.15 + amp * 2.1 * envelope;
        ctx.fillStyle = `rgba(255, 255, 255, ${(0.22 + amp * 0.65).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(dx, dy, r, 0, Math.PI * 2);
        ctx.fill();
      }

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [enabled, accentColor]);

  if (!enabled) return null;
  return (
    <canvas
      ref={canvasRef}
      className={
        videoActive
          ? 'absolute inset-x-0 bottom-0 h-[42%] w-full pointer-events-none'
          : 'absolute inset-0 w-full h-full pointer-events-none'
      }
      aria-hidden="true"
    />
  );
};

function resolveFallbackCodec(track: Track): string {
  if (track.codec) return track.codec;
  const yt = track.youtubeId || extractYouTubeId(track.src || '');
  if (yt) return 'Opus / AAC';
  const s = `${track.mime || ''} ${track.src || ''}`.toLowerCase();
  if (s.includes('flac')) return 'FLAC';
  if (s.includes('mpeg') || s.includes('.mp3')) return 'MP3';
  if (s.includes('opus')) return 'Opus';
  if (s.includes('aac') || s.includes('.m4a') || s.includes('mp4')) return 'AAC · M4A';
  if (s.includes('ogg') || s.includes('vorbis')) return 'Vorbis · OGG';
  if (s.includes('wav')) return 'PCM · WAV';
  return track.platform === 'radio' ? 'MP3 · Stream' : 'Audio Stream';
}

export const FullPlayerDrawer: React.FC<FullPlayerDrawerProps> = ({
  open,
  lang,
  track,
  isPlaying,
  isLiked,
  isShuffle,
  repeatMode,
  currentTime,
  duration,
  volume,
  queueCount,
  sleepLabel,
  activeStationLabel,
  stationLoading,
  ytBlocked = false,
  overlayOpen = false,
  codecLabel,
  audioQuality,
  backgroundMode,
  visualizerEnabled,
  accentColor,
  onClose,
  onTogglePlay,
  onPrev,
  onNext,
  onSeek,
  onVolumeChange,
  onToggleShuffle,
  onToggleRepeat,
  onToggleLike,
  onStartRadio,
  onGoArtist,
  onOpenEq,
  onOpenQueue,
  onOpenTimer,
  onOpenEdit,
  onAddToPlaylist,
  onDownload,
  onShare,
}) => {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [coverIdx, setCoverIdx] = useState(0);
  const [coverFailed, setCoverFailed] = useState(false);

  const es = lang === 'es';
  const ytIdForTrack = track ? track.youtubeId || extractYouTubeId(track.src || '') : null;

  useEffect(() => {
    setDetailsOpen(false);
  }, [open, track?.id]);

  // Keep external embed engine hidden behind Melodic UI at all times
  useEffect(() => {
    audioEngine.setYtFullscreenVisible(false);
    audioEngine.setOverlayHidden(true);
  }, [open, detailsOpen, overlayOpen, track?.id]);

  useEffect(() => {
    setCoverIdx(0);
    setCoverFailed(false);
  }, [track?.id, track?.cover, track?.youtubeId, track?.src]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (detailsOpen) setDetailsOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, detailsOpen, onClose]);

  if (!open || !track) return null;

  const displayCodec = codecLabel || resolveFallbackCodec(track);

  const coverCandidates: string[] = [];
  const primaryCover = upgradeCoverUrl(resolveTrackCover(track));
  if (primaryCover) coverCandidates.push(primaryCover);
  if (ytIdForTrack) {
    for (const c of getYouTubeCoverCandidates(ytIdForTrack)) {
      if (!coverCandidates.includes(c)) coverCandidates.push(c);
    }
  }
  const coverUrl = coverCandidates[coverIdx] || primaryCover;
  const tryNextCover = () => {
    if (coverIdx + 1 < coverCandidates.length) {
      setCoverIdx((i) => i + 1);
    } else {
      setCoverFailed(true);
    }
  };

  const sliderVal = duration > 0 ? Math.floor((currentTime / duration) * 1000) : 0;

  const hudLayer = (
    <div
      className="fixed inset-0 z-[56] flex flex-col justify-between overflow-hidden text-white select-none"
      role="dialog"
      aria-modal="true"
      aria-label={es ? 'Reproductor de audio Melodic' : 'Melodic audio player'}
    >
      {/* Audio Canvas Overlay */}
      <AudioCanvasOverlay
        active={isPlaying}
        enabled={visualizerEnabled}
        videoActive={false}
        accentColor={accentColor}
      />

      {/* Top Scrim & Controls */}
      <header className="relative z-20 flex items-center justify-between px-4 pt-safe-top pb-8 bg-gradient-to-b from-black/80 via-black/35 to-transparent shrink-0">
        <button
          type="button"
          onClick={onClose}
          className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-black/45 backdrop-blur-md text-white hover:bg-black/70 transition-colors"
          aria-label={translate(lang, 'close')}
        >
          <ChevronDown className="w-6 h-6" />
        </button>

        <div className="min-w-0 px-3 text-center">
          <p className="text-[11px] font-medium tracking-wider text-zinc-200/95 truncate">
            {activeStationLabel
              ? `${translate(lang, 'stationActive')} · ${activeStationLabel}`
              : track.album || (track.platform === 'youtube' ? 'MELODIC' : track.platform.toUpperCase())}
          </p>
        </div>

        <div className="w-11" />
      </header>

      {/* Open Center Zone: Full-bleed animated Melodic cover & reactive canvas */}
      <div className="flex-1" />

      {/* Bottom Scrim & Transport Controls */}
      <footer className="relative z-20 px-5 sm:px-8 pb-5 pt-10 bg-gradient-to-t from-black via-black/85 to-transparent shrink-0">
        <div className="max-w-xl mx-auto space-y-4">
          {ytBlocked && (
            <button
              type="button"
              onClick={onTogglePlay}
              className="w-full py-2 px-3 rounded-xl bg-amber-500/20 border border-amber-400/35 text-xs text-amber-200 text-center font-medium"
            >
              {es
                ? 'Pulsa aquí para iniciar la reproducción'
                : 'Tap here to start playback'}
            </button>
          )}

          {/* Title + Artist + Unboxed Codec Info */}
          <div className="min-w-0">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-white truncate drop-shadow">
              {track.title}
            </h2>
            <p className="text-sm sm:text-base text-zinc-200/90 truncate mt-0.5">{track.artist}</p>
            <p className="text-[11px] font-mono-tabular text-zinc-400 truncate mt-1">
              {es ? 'Códec' : 'Codec'}: {displayCodec}
            </p>
          </div>

          {/* Seek Scrubber */}
          <div>
            <input
              type="range"
              min={0}
              max={1000}
              value={sliderVal}
              disabled={duration <= 0}
              onChange={(e) => {
                if (duration > 0) onSeek((Number(e.target.value) / 1000) * duration);
              }}
              className="melodic-range w-full disabled:opacity-45"
              aria-label="Seek timeline"
            />
            <div className="flex justify-between text-[11px] font-mono-tabular text-zinc-300 mt-1">
              <span>{formatTime(currentTime)}</span>
              <span>{duration > 0 ? formatTime(duration) : 'LIVE'}</span>
            </div>
          </div>

          {/* Primary Transport Bar */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onToggleShuffle}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors ${
                isShuffle ? 'bg-white/15' : 'text-zinc-300 hover:text-white'
              }`}
              style={isShuffle ? { color: accentColor } : undefined}
              aria-label="Shuffle"
            >
              <Shuffle className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={onPrev}
              className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors"
              aria-label="Previous track"
            >
              <SkipBack className="w-7 h-7 fill-current" />
            </button>

            <button
              type="button"
              onClick={onTogglePlay}
              className="w-16 h-16 flex items-center justify-center rounded-full bg-white text-black shadow-[0_8px_32px_rgba(255,255,255,0.28)] active:scale-95 transition-transform"
              aria-label={isPlaying ? 'Pause' : 'Play'}
            >
              {isPlaying ? <Pause className="w-7 h-7 fill-current" /> : <Play className="w-7 h-7 fill-current ml-0.5" />}
            </button>

            <button
              type="button"
              onClick={onNext}
              className="min-w-[48px] min-h-[48px] flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-colors"
              aria-label="Next track"
            >
              <SkipForward className="w-7 h-7 fill-current" />
            </button>

            <button
              type="button"
              onClick={onToggleRepeat}
              className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full transition-colors ${
                repeatMode !== 'off' ? 'bg-white/15' : 'text-zinc-300 hover:text-white'
              }`}
              style={repeatMode !== 'off' ? { color: accentColor } : undefined}
              aria-label="Repeat mode"
            >
              {repeatMode === 'one' ? <Repeat1 className="w-5 h-5" /> : <Repeat className="w-5 h-5" />}
            </button>
          </div>

          {/* Lower Bottom Bar: Three-Dots Options Button in Thumb Zone */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              onClick={onToggleLike}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label={translate(lang, 'favorites')}
            >
              <Heart
                className="w-5 h-5"
                style={isLiked ? { color: accentColor, fill: accentColor } : undefined}
              />
            </button>

            <button
              type="button"
              onClick={onOpenQueue}
              className="min-w-[44px] min-h-[44px] px-3 flex items-center justify-center gap-1.5 rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition-colors text-xs font-mono-tabular"
              aria-label={translate(lang, 'queue')}
            >
              <ListMusic className="w-4 h-4" />
              <span>{queueCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setDetailsOpen((v) => !v)}
              className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-transform active:scale-95"
              aria-expanded={detailsOpen}
              aria-label={translate(lang, 'details')}
            >
              <MoreVertical className="w-5 h-5" />
              {(activeStationLabel || sleepLabel) && (
                <span
                  className="absolute top-2 right-2 w-2 h-2 rounded-full"
                  style={{ backgroundColor: accentColor }}
                  aria-hidden="true"
                />
              )}
            </button>
          </div>
        </div>
      </footer>

      {/* Unified Floating Details Panel */}
      {detailsOpen && (
        <div className="fixed inset-0 z-40 pointer-events-auto flex items-end sm:items-center justify-center p-3 sm:p-6">
          <div
            className="absolute inset-0 bg-black/65 backdrop-blur-md"
            onClick={() => setDetailsOpen(false)}
            aria-hidden="true"
          />
          <div
            role="region"
            aria-label={translate(lang, 'details')}
            className="relative z-10 w-full max-w-md max-h-[82vh] overflow-y-auto rounded-3xl bg-[#111114]/95 backdrop-blur-2xl border border-white/15 p-5 shadow-2xl space-y-5"
          >
            {/* Panel Header with Cover & Metadata */}
            <div className="flex items-start gap-3.5">
              <CoverArt track={track} alt={track.title} className="w-16 h-16 shrink-0" rounded="rounded-2xl" />
              <div className="min-w-0 flex-1">
                <h3 className="font-display text-base font-bold text-white truncate">{track.title}</h3>
                <p className="text-sm text-zinc-300 truncate">{track.artist}</p>
                <p className="text-xs text-zinc-400 mt-1 truncate">
                  {[
                    track.album || (es ? 'Sencillo' : 'Single'),
                    track.year,
                    track.genre,
                    track.platform === 'youtube' ? 'MELODIC' : track.platform.toUpperCase(),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailsOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-zinc-200 shrink-0"
                aria-label={translate(lang, 'close')}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Technical & Codec Specs Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-2.5 border-y border-white/10 text-center">
              <div>
                <p className="text-[11px] text-zinc-400">{translate(lang, 'source')}</p>
                <p className="text-xs font-semibold text-white mt-0.5 uppercase">
                  {track.platform === 'youtube' ? 'MELODIC' : track.platform}
                </p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-400">{es ? 'Códec' : 'Codec'}</p>
                <p className="text-xs font-mono-tabular font-semibold text-white mt-0.5 truncate">{displayCodec}</p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-400">{es ? 'Calidad' : 'Quality'}</p>
                <p className="text-xs font-semibold text-white mt-0.5 uppercase">{audioQuality}</p>
              </div>
              <div>
                <p className="text-[11px] text-zinc-400">{es ? 'Duración' : 'Duration'}</p>
                <p className="text-xs font-mono-tabular font-semibold text-white mt-0.5">
                  {duration > 0 ? formatTime(duration) : 'LIVE'}
                </p>
              </div>
            </div>

            {/* Primary Station CTA: Start Radio with this Song */}
            <button
              type="button"
              disabled={stationLoading}
              onClick={() => {
                onStartRadio();
                setDetailsOpen(false);
              }}
              className="w-full min-h-[48px] px-4 rounded-2xl font-semibold text-sm text-zinc-950 flex items-center justify-center gap-2.5 shadow-lg transition-transform active:scale-[0.98] disabled:opacity-60"
              style={{ backgroundColor: accentColor }}
            >
              <Radio className={`w-4 h-4 ${stationLoading ? 'animate-spin' : ''}`} />
              <span>
                {stationLoading
                  ? es
                    ? 'Creando emisora...'
                    : 'Starting station...'
                  : activeStationLabel
                  ? es
                    ? `Reiniciar emisora · ${track.title}`
                    : `Restart station · ${track.title}`
                  : translate(lang, 'startRadio')}
              </span>
            </button>

            {/* Volume Control */}
            <div className="flex items-center gap-3 px-1">
              <Volume2 className="w-4 h-4 text-zinc-400 shrink-0" />
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(volume * 100)}
                onChange={(e) => onVolumeChange(Number(e.target.value) / 100)}
                className="melodic-range w-full"
                aria-label="Volume"
              />
              <span className="text-xs font-mono-tabular text-zinc-400 w-9 text-right">
                {Math.round(volume * 100)}%
              </span>
            </div>

            {/* Unified Actions Grid */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={onToggleLike}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Heart
                  className="w-5 h-5"
                  style={isLiked ? { color: accentColor, fill: accentColor } : undefined}
                />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'favorites')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onAddToPlaylist();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <ListPlus className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">Playlist</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onOpenQueue();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <ListMusic className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 font-mono-tabular truncate w-full">
                  {translate(lang, 'queue')} ({queueCount})
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onOpenEq();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <SlidersHorizontal className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'equalizer')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onOpenTimer();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Clock className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 font-mono-tabular truncate w-full">
                  {sleepLabel || translate(lang, 'timer')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onOpenEdit();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Pencil className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'edit')}
                </span>
              </button>

              <button
                type="button"
                onClick={onDownload}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Download className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'download')}
                </span>
              </button>

              <button
                type="button"
                onClick={onShare}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <Share2 className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {translate(lang, 'share')}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onGoArtist();
                }}
                className="min-h-[56px] p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.12] flex flex-col items-center justify-center gap-1.5 text-center transition-colors"
              >
                <User className="w-5 h-5 text-white" />
                <span className="text-[11px] font-medium text-zinc-200 truncate w-full">
                  {es ? 'Artista' : 'Artist'}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Full-Bleed Backdrop Layer (z-50) */}
      <div className="fixed inset-0 z-50 overflow-hidden bg-black">
        {!coverFailed ? (
          <img
            src={coverUrl}
            alt={track.title}
            decoding="async"
            referrerPolicy="no-referrer"
            onLoad={(e) => {
              if (coverUrl.includes('ytimg.com') && e.currentTarget.naturalWidth <= 120) {
                tryNextCover();
              }
            }}
            onError={tryNextCover}
            className={`w-full h-full object-cover object-center ${
              isPlaying ? 'animate-canvas-drift' : 'animate-canvas-paused'
            }`}
          />
        ) : (
          <div
            className="w-full h-full"
            style={{
              background: `radial-gradient(circle at 50% 35%, ${accentColor}44, #09090b 75%)`,
            }}
          />
        )}

        {/* Atmospheric Color Tint Overlay */}
        <div
          className="absolute inset-0 pointer-events-none"
          style={{
            background:
              backgroundMode === 'none'
                ? 'rgba(0,0,0,0.28)'
                : backgroundMode === 'color'
                ? `radial-gradient(circle at 50% 25%, ${accentColor}30, rgba(0,0,0,0.5) 75%)`
                : 'linear-gradient(180deg, rgba(0,0,0,0.5) 0%, rgba(0,0,0,0.1) 38%, rgba(0,0,0,0.25) 62%, rgba(0,0,0,0.92) 100%)',
          }}
        />
      </div>

      {/* Portaled Interactive HUD & Live Canvas Overlay above Video/Backdrop */}
      {typeof document !== 'undefined' ? createPortal(hudLayer, document.body) : hudLayer}
    </>
  );
};
