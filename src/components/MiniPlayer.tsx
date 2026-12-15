import React from 'react';
import { Check, Pause, Play, Plus, SkipForward } from 'lucide-react';
import { CoverArt } from './CoverArt';
import { formatTime } from '../lib/importers';
import type { MiniPlayerStyle, Track } from '../types';

interface MiniPlayerProps {
  track: Track | null;
  isPlaying: boolean;
  isLiked: boolean;
  currentTime: number;
  duration: number;
  styleMode: MiniPlayerStyle;
  accentColor: string;
  onExpand: () => void;
  onTogglePlay: () => void;
  onNext: () => void;
  onToggleLike: () => void;
}

export const MiniPlayer: React.FC<MiniPlayerProps> = ({
  track,
  isPlaying,
  isLiked,
  currentTime,
  duration,
  styleMode,
  accentColor,
  onExpand,
  onTogglePlay,
  onNext,
  onToggleLike,
}) => {
  const touchStartRef = React.useRef<{ x: number; y: number; time: number } | null>(null);
  const swipedUpRef = React.useRef(false);

  if (!track) return null;

  const progress = duration > 0 ? Math.min(100, Math.max(0, (currentTime / duration) * 100)) : 0;

  const wrapperClass =
    styleMode === 'pill'
      ? 'rounded-full mx-3 lg:mx-6 px-3 py-1.5 bg-[#121216]/30 border border-white/[0.10] shadow-[0_8px_24px_rgba(0,0,0,0.35)]'
      : styleMode === 'minimal'
      ? 'rounded-2xl mx-3 lg:mx-6 px-3 py-1.5 bg-[#121216]/25 border border-white/[0.08] shadow-[0_6px_20px_rgba(0,0,0,0.3)]'
      : styleMode === 'deck'
      ? 'rounded-[20px] mx-3 lg:mx-6 px-3.5 py-2 bg-[#121216]/34 border border-white/[0.12] shadow-[0_8px_24px_rgba(0,0,0,0.35)]'
      : 'rounded-[20px] mx-3 lg:mx-6 px-3 py-1.5 bg-[#121216]/30 border border-white/[0.10] shadow-[0_8px_24px_rgba(0,0,0,0.35)]';

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => {
        if (swipedUpRef.current) {
          swipedUpRef.current = false;
          return;
        }
        onExpand();
      }}
      onTouchStart={(e) => {
        if (e.touches.length !== 1) return;
        swipedUpRef.current = false;
        touchStartRef.current = {
          x: e.touches[0].clientX,
          y: e.touches[0].clientY,
          time: Date.now(),
        };
      }}
      onTouchEnd={(e) => {
        const start = touchStartRef.current;
        touchStartRef.current = null;
        if (!start || e.changedTouches.length !== 1) return;
        const dx = e.changedTouches[0].clientX - start.x;
        const dy = e.changedTouches[0].clientY - start.y;
        if (dy < -24 && Math.abs(dy) > Math.abs(dx) * 1.15) {
          swipedUpRef.current = true;
          onExpand();
        }
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onExpand();
        }
      }}
      className={`relative overflow-hidden backdrop-blur-2xl transition-all duration-200 cursor-pointer select-none touch-pan-x ${wrapperClass}`}
      aria-label={`Open full player for ${track.title}`}
    >
      {/* Signature translucent progress tint fill */}
      <div
        className="absolute inset-y-0 left-0 pointer-events-none transition-all duration-300"
        style={{
          width: `${progress}%`,
          background:
            'linear-gradient(90deg, color-mix(in srgb, var(--accent) 44%, transparent), color-mix(in srgb, var(--accent) 28%, transparent))',
        }}
      />

      <div className="relative z-10 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <CoverArt
            track={track}
            alt={track.title}
            className={styleMode === 'minimal' ? 'w-9 h-9' : 'w-10 h-10'}
            rounded="rounded-xl"
          />
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate leading-tight drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
              {track.title}
            </p>
            <p className="text-xs text-zinc-200/85 truncate mt-0.5 drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
              {track.artist}
              {styleMode === 'deck' && duration > 0 ? ` · ${formatTime(currentTime)} / ${formatTime(duration)}` : ''}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-0.5 shrink-0" onClick={(e) => e.stopPropagation()}>
          {styleMode !== 'minimal' && (
            <button
              type="button"
              onClick={onToggleLike}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Favorite"
            >
              {isLiked ? (
                <Check className="w-5 h-5" style={{ color: accentColor }} />
              ) : (
                <Plus className="w-5 h-5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onTogglePlay}
            className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-white hover:bg-white/10 transition-transform active:scale-95"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            {isPlaying ? <Pause className="w-5 h-5 fill-current" /> : <Play className="w-5 h-5 fill-current ml-0.5" />}
          </button>
          {styleMode === 'deck' && (
            <button
              type="button"
              onClick={onNext}
              className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-full text-zinc-200 hover:text-white hover:bg-white/10 transition-colors"
              aria-label="Next track"
            >
              <SkipForward className="w-5 h-5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
