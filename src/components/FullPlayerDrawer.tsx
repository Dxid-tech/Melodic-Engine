import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  ChevronDown,
  Clock,
  Download,
  Heart,
  Infinity as InfinityIcon,
  ListMusic,
  ListPlus,
  MoreVertical,
  Pause,
  Pencil,
  Play,
  Plus,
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
import { resolveLanguage, translate } from '../i18n';
import type { Language, PlayerBackground, RepeatMode, Track } from '../types';

interface FullPlayerDrawerProps {
  open: boolean;
  lang: Language;
  track: Track | null;
  isPlaying: boolean;
  isLiked: boolean;
  isShuffle: boolean;
  repeatMode: RepeatMode;
  infinityQueue: boolean;
  infinityLoading?: boolean;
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
  onToggleInfinityQueue: () => void;
  onToggleLike: () => void;
  onStartRadio: () => void;
  onLoadMoreSimilar: () => void;
  onDislikeCurrent: () => void;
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

const WaveformSeekBar: React.FC<{
  currentTime: number;
  duration: number;
  isPlaying: boolean;
  visualizerEnabled: boolean;
  accentColor: string;
  onSeek: (seconds: number) => void;
}> = ({ currentTime, duration, isPlaying, visualizerEnabled, accentColor, onSeek }) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const [scrubSeconds, setScrubSeconds] = useState<number | null>(null);

  const displayedTime = scrubSeconds ?? currentTime;
  const progress = duration > 0 ? Math.min(1, Math.max(0, displayedTime / duration)) : 0;

  const progressRef = useRef(progress);
  const activeRef = useRef(isPlaying);
  const visRef = useRef(visualizerEnabled);
  const accentRef = useRef(accentColor);
  const scrubbingRef = useRef(false);

  useEffect(() => {
    progressRef.current = progress;
  }, [progress]);

  useEffect(() => {
    activeRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    visRef.current = visualizerEnabled;
  }, [visualizerEnabled]);

  useEffect(() => {
    accentRef.current = accentColor;
  }, [accentColor]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const count = 52;
    const smoothBins = new Float32Array(count);
    let phase = 0;
    let smoothEnergy = 0;
    let rafId = 0;

    const render = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 320;
      const h = canvas.clientHeight || 42;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const isLive = activeRef.current && visRef.current;
      const freq = audioEngine.getFrequencyData(count);

      let energy = 0;
      for (let i = 0; i < count; i++) {
        const target = isLive ? Math.max(0.08, freq[i] || 0.14) : 0.03;
        smoothBins[i] += (target - smoothBins[i]) * 0.25;
        if (i < 20) energy += smoothBins[i];
      }
      energy /= 20;
      smoothEnergy += (energy - smoothEnergy) * 0.16;

      if (!prefersReducedMotion) {
        phase += isLive ? 0.048 + smoothEnergy * 0.045 : 0.008;
      }

      const padX = 8;
      const span = Math.max(20, w - padX * 2);
      const midY = h * 0.52;
      const prog = progressRef.current;
      const thumbX = padX + prog * span;
      const accent = accentRef.current || '#f59e0b';

      const xs: number[] = new Array(count);
      const ys: number[] = new Array(count);

      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const x = padX + span * t;
        const envelope = 0.25 + 0.75 * Math.sin(t * Math.PI);
        const amp = smoothBins[i];
        const wave = isLive
          ? Math.sin(phase + i * 0.36) * amp * 13.5 * envelope
          : Math.sin(phase + i * 0.28) * 1.4 * envelope;
        xs[i] = x;
        ys[i] = Math.max(5, Math.min(h - 5, midY + wave));
      }

      // Compute interpolated thumbY right on the wave curve
      const exactIdx = prog * (count - 1);
      const i0 = Math.min(count - 1, Math.max(0, Math.floor(exactIdx)));
      const i1 = Math.min(count - 1, i0 + 1);
      const frac = exactIdx - i0;
      const thumbY = ys[i0] + (ys[i1] - ys[i0]) * frac;

      // Draw unplayed curve segment (thumbX -> end)
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(thumbX, thumbY);
      for (let i = 0; i < count; i++) {
        if (xs[i] > thumbX) ctx.lineTo(xs[i], ys[i]);
      }
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.26)';
      ctx.lineWidth = 1.75;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // Draw played curve segment (start -> thumbX)
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(xs[0], ys[0]);
      for (let i = 1; i < count; i++) {
        if (xs[i] <= thumbX) ctx.lineTo(xs[i], ys[i]);
      }
      ctx.lineTo(thumbX, thumbY);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.restore();

      // Draw harmonic dot-matrix nodes along the moving wave
      for (let i = 0; i < count; i++) {
        const amp = smoothBins[i];
        const played = xs[i] <= thumbX;
        const r = isLive ? 1.05 + amp * 1.65 : 1.0;
        ctx.fillStyle = played
          ? `rgba(255, 255, 255, ${(0.55 + amp * 0.45).toFixed(3)})`
          : `rgba(255, 255, 255, ${(0.18 + amp * 0.35).toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(xs[i], ys[i], r, 0, Math.PI * 2);
        ctx.fill();
      }

      // Outer glow + solid scrubber thumb
      const thumbRadius = scrubbingRef.current ? 7 : 5.5;
      ctx.save();
      ctx.fillStyle = `${accent}40`;
      ctx.beginPath();
      ctx.arc(thumbX, thumbY, thumbRadius + 5, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.arc(thumbX, thumbY, thumbRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    render();
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const calcSecondsFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el || duration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const padX = 8;
    const span = Math.max(1, rect.width - padX * 2);
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left - padX) / span));
    return ratio * duration;
  };

  return (
    <div>
      <div
        ref={containerRef}
        data-no-swipe="true"
        role="slider"
        tabIndex={duration > 0 ? 0 : -1}
        aria-label="Seek timeline"
        aria-valuemin={0}
        aria-valuemax={Math.max(0, Math.round(duration))}
        aria-valuenow={Math.round(displayedTime)}
        onPointerDown={(e) => {
          if (duration <= 0) return;
          e.stopPropagation();
          draggingRef.current = true;
          scrubbingRef.current = true;
          try {
            e.currentTarget.setPointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
          const sec = calcSecondsFromClientX(e.clientX);
          setScrubSeconds(sec);
          onSeek(sec);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current || duration <= 0) return;
          e.stopPropagation();
          const sec = calcSecondsFromClientX(e.clientX);
          setScrubSeconds(sec);
          onSeek(sec);
        }}
        onPointerUp={(e) => {
          if (!draggingRef.current) return;
          draggingRef.current = false;
          scrubbingRef.current = false;
          setScrubSeconds(null);
          try {
            e.currentTarget.releasePointerCapture(e.pointerId);
          } catch {
            // Ignore
          }
        }}
        onPointerCancel={() => {
          draggingRef.current = false;
          scrubbingRef.current = false;
          setScrubSeconds(null);
        }}
        onKeyDown={(e) => {
          if (duration <= 0) return;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            onSeek(Math.min(duration, currentTime + 5));
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            onSeek(Math.max(0, currentTime - 5));
          }
        }}
        className={`relative w-full h-11 touch-none select-none ${
          duration > 0 ? 'cursor-pointer' : 'opacity-45 cursor-default'
        }`}
      >
        <canvas ref={canvasRef} className="w-full h-full block" />
      </div>
      <div className="flex justify-between text-[11px] font-mono-tabular text-zinc-300 mt-0.5">
        <span>{formatTime(displayedTime)}</span>
        <span>{duration > 0 ? formatTime(duration) : 'LIVE'}</span>
      </div>
    </div>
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
  infinityQueue,
  infinityLoading = false,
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
  onToggleInfinityQueue,
  onToggleLike,
  onStartRadio,
  onLoadMoreSimilar,
  onDislikeCurrent,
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
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [isSwipingDown, setIsSwipingDown] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);

  const swipeStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    direction: 'none' | 'vertical' | 'horizontal';
  }>({ active: false, startX: 0, startY: 0, startTime: 0, direction: 'none' });
  const closeAnimTimerRef = useRef<number | null>(null);

  const es = resolveLanguage(lang) === 'es';
  const ytIdForTrack = track ? track.youtubeId || extractYouTubeId(track.src || '') : null;

  useEffect(() => {
    setDetailsOpen(false);
  }, [open, track?.id]);

  useEffect(() => {
    if (!open) {
      if (closeAnimTimerRef.current) {
        window.clearTimeout(closeAnimTimerRef.current);
        closeAnimTimerRef.current = null;
      }
      setDragOffsetY(0);
      setIsSwipingDown(false);
      setIsDismissing(false);
      swipeStateRef.current.active = false;
      swipeStateRef.current.direction = 'none';
    }
  }, [open]);

  useEffect(() => {
    return () => {
      if (closeAnimTimerRef.current) window.clearTimeout(closeAnimTimerRef.current);
    };
  }, []);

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
    if (!open || overlayOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (detailsOpen) setDetailsOpen(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, overlayOpen, detailsOpen, onClose]);

  if (!open || !track) return null;

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (detailsOpen || overlayOpen || isDismissing || e.touches.length !== 1) return;
    if (
      e.target instanceof HTMLElement &&
      e.target.closest('input, textarea, select, [data-no-swipe="true"]')
    ) {
      return;
    }
    const t = e.touches[0];
    swipeStateRef.current = {
      active: true,
      startX: t.clientX,
      startY: t.clientY,
      startTime: Date.now(),
      direction: 'none',
    };
  };

  const handleTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    const st = swipeStateRef.current;
    if (!st.active || e.touches.length !== 1) return;
    const dx = e.touches[0].clientX - st.startX;
    const dy = e.touches[0].clientY - st.startY;

    if (st.direction === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.15) {
        st.direction = 'vertical';
        setIsSwipingDown(true);
      } else {
        st.direction = 'horizontal';
        st.active = false;
        return;
      }
    }

    if (st.direction === 'vertical') {
      setDragOffsetY(Math.max(0, dy));
    }
  };

  const handleTouchEnd = () => {
    const st = swipeStateRef.current;
    if (!st.active) return;
    const wasVertical = st.direction === 'vertical';
    st.active = false;
    st.direction = 'none';
    setIsSwipingDown(false);
    if (!wasVertical) return;

    const elapsed = Math.max(16, Date.now() - st.startTime);
    const velocity = dragOffsetY / elapsed;
    if (dragOffsetY > 92 || (dragOffsetY > 32 && velocity > 0.45)) {
      setIsDismissing(true);
      const targetY = typeof window !== 'undefined' ? Math.max(window.innerHeight, 720) : 800;
      setDragOffsetY(targetY);
      closeAnimTimerRef.current = window.setTimeout(() => {
        closeAnimTimerRef.current = null;
        onClose();
      }, 150);
    } else {
      setDragOffsetY(0);
    }
  };

  const swipeTransformStyle: React.CSSProperties = {
    transform: dragOffsetY > 0 ? `translate3d(0, ${dragOffsetY}px, 0)` : undefined,
    opacity: dragOffsetY > 0 ? Math.max(0.35, 1 - dragOffsetY / 520) : 1,
    transition: isSwipingDown
      ? 'none'
      : isDismissing
      ? 'transform 150ms ease-out, opacity 150ms ease-out'
      : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 220ms ease',
  };

  const displayCodec = codecLabel || resolveFallbackCodec(track);

  const coverCandidates: string[] = [];
  const primaryCover = upgradeCoverUrl(resolveTrackCover(track));
  if (primaryCover) {
    coverCandidates.push(primaryCover);
    if (/\/1000x1000bb\./i.test(primaryCover)) {
      coverCandidates.push(primaryCover.replace(/\/1000x1000bb\./i, '/600x600bb.'));
    }
  }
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

  const hudLayer = (
    <div
      className="fixed inset-0 z-[56] flex flex-col justify-between overflow-hidden text-white select-none overscroll-none touch-pan-x"
      style={swipeTransformStyle}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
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
      <header className="relative z-20 flex flex-col px-4 pt-safe-top pb-8 bg-gradient-to-b from-black/80 via-black/35 to-transparent shrink-0">
        <div className="w-10 h-1 rounded-full bg-white/30 mx-auto mt-1.5 mb-2" aria-hidden="true" />
        <div className="flex items-center justify-between">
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

          <button
            type="button"
            onClick={onToggleInfinityQueue}
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full backdrop-blur-md transition-colors ${
              infinityQueue ? 'bg-white/15' : 'bg-black/45 text-zinc-400 hover:text-white'
            }`}
            style={infinityQueue ? { color: accentColor } : undefined}
            aria-label={es ? 'Cola infinita' : 'Infinity queue'}
            title={es ? 'Cola infinita' : 'Infinity queue'}
          >
            <InfinityIcon className="w-5 h-5" />
          </button>
        </div>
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
            <button
              type="button"
              onClick={onGoArtist}
              className="text-sm sm:text-base text-zinc-200/90 hover:text-white hover:underline truncate mt-0.5 block max-w-full text-left"
            >
              {track.artist}
            </button>
            <p className="text-[11px] font-mono-tabular text-zinc-400 truncate mt-1">
              {es ? 'Códec' : 'Codec'}: {displayCodec}
            </p>
          </div>

          {/* Moving Harmonic Wave Playback Bar */}
          <WaveformSeekBar
            currentTime={currentTime}
            duration={duration}
            isPlaying={isPlaying}
            visualizerEnabled={visualizerEnabled}
            accentColor={accentColor}
            onSeek={onSeek}
          />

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
            <div className="grid grid-cols-3 gap-3 py-2.5 border-y border-white/10 text-center">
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
                <p className="text-[11px] text-zinc-400">{es ? 'Duración' : 'Duration'}</p>
                <p className="text-xs font-mono-tabular font-semibold text-white mt-0.5">
                  {duration > 0 ? formatTime(duration) : 'LIVE'}
                </p>
              </div>
            </div>

            {/* Primary Station CTA: Start Radio + Load More Similar + Infinity Toggle */}
            <div className="space-y-2">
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

              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={infinityLoading || stationLoading}
                  onClick={onLoadMoreSimilar}
                  className="min-h-[44px] px-3 rounded-2xl bg-white/[0.08] hover:bg-white/[0.14] border border-white/10 text-xs font-semibold text-white flex items-center justify-center gap-2 transition-colors disabled:opacity-50"
                >
                  <Plus className={`w-4 h-4 ${infinityLoading ? 'animate-spin' : ''}`} />
                  <span className="truncate">
                    {infinityLoading
                      ? es
                        ? 'Cargando...'
                        : 'Loading...'
                      : es
                      ? 'Más música similar'
                      : 'Load more similar'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={onToggleInfinityQueue}
                  className={`min-h-[44px] px-3 rounded-2xl border text-xs font-semibold flex items-center justify-center gap-2 transition-colors ${
                    infinityQueue
                      ? 'bg-white/15 border-white/25 text-white'
                      : 'bg-white/[0.05] border-white/10 text-zinc-400 hover:text-white'
                  }`}
                  style={infinityQueue ? { borderColor: `${accentColor}88`, color: accentColor } : undefined}
                >
                  <InfinityIcon className="w-4 h-4" />
                  <span className="truncate">{es ? 'Cola infinita' : 'Infinity queue'}</span>
                </button>
              </div>
            </div>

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

              <button
                type="button"
                onClick={() => {
                  setDetailsOpen(false);
                  onDislikeCurrent();
                }}
                className="col-span-3 min-h-[48px] px-3 rounded-2xl bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/20 flex items-center justify-center gap-2 text-center transition-colors"
              >
                <Ban className="w-4 h-4 text-rose-400" />
                <span className="text-xs font-semibold text-rose-300">
                  {es ? 'No me gusta · Retirar canción' : 'Not interested · Remove song'}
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
      <div className="fixed inset-0 z-50 overflow-hidden bg-black" style={swipeTransformStyle}>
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
