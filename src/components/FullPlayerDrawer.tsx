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
  Mic2,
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
import { StationStarsIcon } from './StationStarsIcon';
import { fetchLyrics, type LyricsResult } from '../lib/lyrics';
import { audioEngine } from '../lib/audioEngine';
import { extractYouTubeId, formatTime, getYouTubeCoverCandidates, resolveTrackCover, upgradeCoverUrl } from '../lib/importers';
import { resolveLanguage, translate } from '../i18n';
import type { Language, PlayerBackground, RepeatMode, Track } from '../types';

interface FullPlayerDrawerProps {
  open: boolean;
  partial: boolean;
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
  onOpenMenu?: () => void;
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

    let phase = 0;
    let smoothAmp = activeRef.current ? 1 : 0;
    let smoothEnergy = 0;
    let lastTs = performance.now();
    let rafId = 0;

    const render = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = canvas.clientWidth || 320;
      const h = canvas.clientHeight || 44;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);

      const playing = activeRef.current;
      const targetAmp = playing ? 1 : 0;
      smoothAmp += (targetAmp - smoothAmp) * Math.min(1, dt * 10);

      if (playing && visRef.current) {
        const freq = audioEngine.getFrequencyData(24);
        let energy = 0;
        for (let i = 0; i < 12; i++) energy += freq[i] || 0;
        energy /= 12;
        smoothEnergy += (energy - smoothEnergy) * Math.min(1, dt * 8);
      } else {
        smoothEnergy += (0 - smoothEnergy) * Math.min(1, dt * 6);
      }

      if (!prefersReducedMotion && smoothAmp > 0.005) {
        phase += dt * (4.8 + smoothEnergy * 2.2) * (0.35 + 0.65 * smoothAmp);
      }

      const padX = 10;
      const span = Math.max(20, w - padX * 2);
      const midY = h * 0.5;
      const prog = progressRef.current;
      const thumbX = padX + prog * span;
      const accent = accentRef.current || '#f59e0b';

      // Unplayed straight flat track segment (thumbX -> end)
      if (thumbX < padX + span - 0.5) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(thumbX, midY);
        ctx.lineTo(padX + span, midY);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
        ctx.lineWidth = 2.4;
        ctx.lineCap = 'round';
        ctx.stroke();
        ctx.restore();
      }

      // Played straight line segment keeping the wave scrubber's gradient & energy glow (padX -> thumbX)
      const playedWidth = thumbX - padX;
      if (playedWidth > 0.5) {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(padX, midY);
        ctx.lineTo(thumbX, midY);

        if (playing || scrubbingRef.current) {
          ctx.shadowColor = `${accent}88`;
          ctx.shadowBlur = scrubbingRef.current
            ? 12
            : 6 + (visRef.current ? smoothEnergy * 5 * smoothAmp : 0);
        }
        const waveGradient = ctx.createLinearGradient(padX, midY, thumbX, midY);
        waveGradient.addColorStop(0, '#38bdf8');
        waveGradient.addColorStop(1, '#f59e0b');
        ctx.strokeStyle = waveGradient;
        ctx.lineWidth = 3.2;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.restore();
      }

      // Namida vertical capsule scrubber thumb
      const pillW = scrubbingRef.current ? 5.5 : 4.5;
      const pillH = scrubbingRef.current ? 21 : 17;
      const pillX = thumbX - pillW / 2;
      const pillY = midY - pillH / 2;
      const pillR = pillW / 2;

      const traceCapsule = (x: number, y: number, cw: number, ch: number, cr: number) => {
        const r = Math.min(cr, cw / 2, ch / 2);
        ctx.beginPath();
        ctx.moveTo(x + r, y);
        ctx.lineTo(x + cw - r, y);
        ctx.arcTo(x + cw, y, x + cw, y + r, r);
        ctx.lineTo(x + cw, y + ch - r);
        ctx.arcTo(x + cw, y + ch, x + cw - r, y + ch, r);
        ctx.lineTo(x + r, y + ch);
        ctx.arcTo(x, y + ch, x, y + ch - r, r);
        ctx.lineTo(x, y + r);
        ctx.arcTo(x, y, x + r, y, r);
        ctx.closePath();
      };

      ctx.save();
      ctx.shadowColor = `${accent}aa`;
      ctx.shadowBlur = scrubbingRef.current ? 14 : 8;
      ctx.fillStyle = accent;
      traceCapsule(pillX, pillY, pillW, pillH, pillR);
      ctx.fill();

      // Subtle bright inner core for legibility over dark or colorful art
      ctx.shadowBlur = 0;
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      traceCapsule(pillX + 1, pillY + 2, Math.max(1.5, pillW - 2), Math.max(4, pillH - 4), pillR);
      ctx.fill();
      ctx.restore();

      if (!prefersReducedMotion) {
        rafId = requestAnimationFrame(render);
      }
    };

    rafId = requestAnimationFrame(render);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, []);

  const calcSecondsFromClientX = (clientX: number) => {
    const el = containerRef.current;
    if (!el || duration <= 0) return 0;
    const rect = el.getBoundingClientRect();
    const padX = 10;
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
  partial,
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
  onOpenMenu,
}) => {
  const [showLyrics, setShowLyrics] = useState(false);
  const [lyrics, setLyrics] = useState<LyricsResult | null>(null);
  const [lyricsState, setLyricsState] = useState<'idle' | 'loading' | 'none'>('idle');
  const activeLyricRef = useRef<HTMLParagraphElement | null>(null);
  useEffect(() => {
    if (!showLyrics) return;
    let alive = true;
    setLyrics(null);
    setLyricsState('loading');
    void fetchLyrics(track?.title || "", track?.artist || "", track?.duration).then((r) => {
      if (!alive) return;
      setLyrics(r);
      setLyricsState(r ? 'idle' : 'none');
    });
    return () => {
      alive = false;
    };
  }, [showLyrics, track?.id, track?.title, track?.artist, track?.duration]);
  const activeLyricIdx = lyrics?.synced.length
    ? lyrics.synced.reduce((acc, l, idx) => (l.time <= currentTime + 0.25 ? idx : acc), -1)
    : -1;
  useEffect(() => {
    activeLyricRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, [activeLyricIdx]);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [coverIdx, setCoverIdx] = useState(0);
  const [coverFailed, setCoverFailed] = useState(false);
  const [dragOffsetY, setDragOffsetY] = useState(0);
  const [dragUpY, setDragUpY] = useState(0);
  const [isSwipingDown, setIsSwipingDown] = useState(false);
  const [isSwipingUp, setIsSwipingUp] = useState(false);
  const [isDismissing, setIsDismissing] = useState(false);

  const swipeStateRef = useRef<{
    active: boolean;
    startX: number;
    startY: number;
    startTime: number;
    direction: 'none' | 'down' | 'up' | 'horizontal';
  }>({ active: false, startX: 0, startY: 0, startTime: 0, direction: 'none' });
  const dragOffsetRef = useRef(0);
  const rawUpDistRef = useRef(0);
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
      dragOffsetRef.current = 0;
      rawUpDistRef.current = 0;
      setDragOffsetY(0);
      setDragUpY(0);
      setIsSwipingDown(false);
      setIsSwipingUp(false);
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
    const footer = e.currentTarget.querySelector<HTMLElement>('.melodic-full-player-footer');
    if (footer?.contains(e.target as Node) && footer.scrollHeight > footer.clientHeight) return;
    if (
      e.target instanceof HTMLElement &&
      e.target.closest('input, textarea, select, [data-no-swipe="true"]')
    ) {
      return;
    }
    const t = e.touches[0];
    dragOffsetRef.current = 0;
    rawUpDistRef.current = 0;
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
      if (dy > 8 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        st.direction = 'down';
        setIsSwipingDown(true);
      } else if (dy < -8 && Math.abs(dy) > Math.abs(dx) * 1.1) {
        st.direction = 'up';
        setIsSwipingUp(true);
      } else {
        st.direction = 'horizontal';
        st.active = false;
        return;
      }
    }

    if (st.direction === 'down') {
      const nextOffset = Math.max(0, dy);
      dragOffsetRef.current = nextOffset;
      setDragOffsetY(nextOffset);
    } else if (st.direction === 'up') {
      const upDist = Math.max(0, -dy);
      rawUpDistRef.current = upDist;
      setDragUpY(Math.min(72, upDist * 0.42));
    }
  };

  const handleTouchEnd = () => {
    const st = swipeStateRef.current;
    if (!st.active) return;
    const dir = st.direction;
    const currentDown = dragOffsetRef.current;
    const currentUp = rawUpDistRef.current;
    st.active = false;
    st.direction = 'none';
    dragOffsetRef.current = 0;
    rawUpDistRef.current = 0;
    setIsSwipingDown(false);
    setIsSwipingUp(false);
    setDragUpY(0);

    const elapsed = Math.max(16, Date.now() - st.startTime);

    if (dir === 'up') {
      const velocityUp = currentUp / elapsed;
      if (currentUp > 52 || (currentUp > 22 && velocityUp > 0.32)) {
        onOpenQueue();
      }
      return;
    }

    if (dir !== 'down') return;

    const velocityDown = currentDown / elapsed;
    if (currentDown > 92 || (currentDown > 32 && velocityDown > 0.45)) {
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

  const footerLiftStyle: React.CSSProperties = {
    transform: dragUpY > 0 ? `translate3d(0, -${dragUpY}px, 0)` : undefined,
    transition: isSwipingUp ? 'none' : 'transform 220ms cubic-bezier(0.22, 1, 0.36, 1)',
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
      className={`fixed ${partial ? 'inset-x-0 bottom-0 top-[12dvh] rounded-t-3xl melodic-player-panel' : 'inset-0'} ${detailsOpen ? 'z-[101]' : 'z-[56]'} flex flex-col justify-between overflow-hidden text-white select-none overscroll-none ${
        detailsOpen || partial ? 'touch-pan-y' : 'touch-none'
      }`}
      style={swipeTransformStyle}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      role="dialog"
      aria-modal={partial ? undefined : true}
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
      <header className={`relative z-20 flex flex-col px-4 ${partial ? 'pt-1 pb-1' : 'pt-safe-top pb-8'} bg-gradient-to-b from-black/80 via-black/35 to-transparent shrink-0`}>
        <div className="w-10 h-1 rounded-full bg-white/30 mx-auto mt-1.5 mb-2" aria-hidden="true" />
        <div className="relative flex items-center justify-between min-h-[44px]">
          <button
            type="button"
            onClick={onClose}
            className="relative z-10 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-black/45 backdrop-blur-md text-white hover:bg-black/70 transition-colors shrink-0"
            aria-label={translate(lang, 'close')}
          >
            <ChevronDown className="w-6 h-6" />
          </button>

          <div className="absolute left-1/2 -translate-x-1/2 max-w-[calc(100%-176px)] px-2 text-center pointer-events-none">
            <p className="text-[11px] font-medium tracking-wider text-zinc-200/95 truncate">
              {activeStationLabel
                ? `${translate(lang, 'stationActive')} · ${activeStationLabel}`
                : track.album || (track.platform === 'youtube' ? 'MELODIC' : track.platform.toUpperCase())}
            </p>
          </div>

          <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setShowLyrics((v) => !v)}
            className={`min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full backdrop-blur-md transition-colors ${
              showLyrics ? 'bg-white/15' : 'bg-black/45 text-zinc-400 hover:text-white'
            }`}
            style={showLyrics ? { color: accentColor } : undefined}
            aria-label={es ? 'Letra' : 'Lyrics'}
          >
            <Mic2 className="w-5 h-5" />
          </button>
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
        </div>
      </header>

      {/* Open Center Zone: Full-bleed animated Melodic cover & reactive canvas */}
      {showLyrics ? (
        <div className="flex-1 min-h-0 overflow-y-auto px-6 py-6 text-center bg-black/55 backdrop-blur-md z-10">
          {lyricsState === 'loading' && (
            <p className="text-sm text-zinc-300 mt-10">{es ? 'Buscando letra…' : 'Looking for lyrics…'}</p>
          )}
          {lyricsState === 'none' && (
            <p className="text-sm text-zinc-300 mt-10">{es ? 'Letra no disponible' : 'Lyrics not available'}</p>
          )}
          {lyrics?.synced.length ? (
            <div className="space-y-4 py-[30vh]">
              {lyrics.synced.map((l, idx) => (
                <p
                  key={`${l.time}_${idx}`}
                  ref={idx === activeLyricIdx ? activeLyricRef : undefined}
                  onClick={() => onSeek(l.time)}
                  className={`text-xl font-bold leading-snug cursor-pointer transition-all ${
                    idx === activeLyricIdx ? 'text-white scale-105' : 'text-white/40'
                  }`}
                >
                  {l.text || '♪'}
                </p>
              ))}
            </div>
          ) : lyrics?.plain ? (
            <p className="whitespace-pre-line text-base text-white/90 leading-relaxed">{lyrics.plain}</p>
          ) : null}
        </div>
      ) : (
        <div className="flex-1 min-h-0" />
      )}

      {/* Bottom Scrim & Transport Controls */}
      <footer
        className={`melodic-full-player-footer relative z-20 px-5 sm:px-8 bg-gradient-to-t from-black via-black/85 to-transparent ${
          partial ? 'min-h-0 overflow-y-auto pb-safe pt-2' : 'pb-5 pt-10 shrink-0'
        }`}
        style={footerLiftStyle}
      >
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

          {/* Lower Bottom Bar: Start Station (Radio), Like, Share & Three-Dots Options */}
          <div className="flex items-center justify-between pt-1">
            <button
              type="button"
              disabled={stationLoading}
              onClick={onStartRadio}
              className={`min-w-[44px] min-h-[44px] px-2 flex items-center justify-center gap-1.5 rounded-full transition-all active:scale-95 disabled:opacity-60 ${
                activeStationLabel
                  ? 'bg-white/15 ring-1 ring-white/20'
                  : 'text-zinc-300 hover:text-white hover:bg-white/10'
              }`}
              style={
                activeStationLabel
                  ? { color: accentColor, boxShadow: `0 0 16px ${accentColor}33` }
                  : undefined
              }
              aria-label={translate(lang, 'startRadio')}
              aria-pressed={!!activeStationLabel}
              title={
                es
                  ? 'Iniciar emisora con artistas aleatorios del mismo género'
                  : 'Start station with random artists of the same genre'
              }
            >
              <StationStarsIcon className={`w-5 h-5 ${stationLoading ? 'animate-spin' : ''}`} />
              {activeStationLabel && (
                <span className="text-[11px] font-semibold tracking-wide pr-1 max-w-[110px] truncate">
                  {es ? 'Radio' : 'Radio'}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={onToggleLike}
              className="ml-auto mr-1 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label={translate(lang, 'favorites')}
              aria-pressed={isLiked}
              title={translate(lang, 'favorites')}
            >
              <Heart
                className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`}
                style={isLiked ? { color: accentColor } : undefined}
              />
            </button>

            <button
              type="button"
              onClick={onShare}
              className="mr-2 min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-300 hover:text-white hover:bg-white/10 transition-colors"
              aria-label={translate(lang, 'share')}
              title={translate(lang, 'share')}
            >
              <Share2 className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (onOpenMenu) {
                  onOpenMenu();
                } else {
                  setDetailsOpen((v) => !v);
                }
              }}
              className="relative min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-transform active:scale-95"
              aria-expanded={onOpenMenu ? undefined : detailsOpen}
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
                <StationStarsIcon className={`w-4 h-4 ${stationLoading ? 'animate-spin' : ''}`} />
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
      <div
        className={`fixed ${partial ? 'inset-x-0 bottom-0 top-[12dvh] rounded-t-3xl melodic-player-panel' : 'inset-0'} z-50 overflow-hidden bg-black`}
        style={swipeTransformStyle}
      >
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
