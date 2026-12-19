import type { EqPresetId } from '../types';
import { extractYouTubeId } from './importers';
import { isPersistentLocalUri, resolveLocalAudioBlobUrl } from './storage';
import {
  ensureLocalProxyOrigin,
  getCachedLocalProxyOrigin,
  isAndroidApkRuntime,
  onNativeMediaAction,
  requestNativeNotificationPermission,
  resolveBackendUrl,
  syncNativeBackgroundPlayback,
} from './androidBridge';
import {
  resolveTrackAudioClient,
  safeApiFetchJson,
  supportsDirectBrowserCors,
} from './directResolver';

interface YtPlayerInstance {
  playVideo?: () => void;
  pauseVideo?: () => void;
  stopVideo?: () => void;
  seekTo?: (seconds: number, allowSeekAhead?: boolean) => void;
  setVolume?: (volume: number) => void;
  setPlaybackRate?: (rate: number) => void;
  getCurrentTime?: () => number;
  getDuration?: () => number;
  getPlayerState?: () => number;
  loadVideoById?: (videoId: string) => void;
  destroy?: () => void;
}

interface YtGlobalNamespace {
  Player: new (
    el: string | HTMLElement,
    opts: {
      width?: number | string;
      height?: number | string;
      videoId?: string;
      host?: string;
      playerVars?: Record<string, string | number>;
      events?: {
        onReady?: (ev: { target: YtPlayerInstance }) => void;
        onStateChange?: (ev: { data: number; target: YtPlayerInstance }) => void;
        onError?: (ev: { data: number; target: YtPlayerInstance }) => void;
      };
    }
  ) => YtPlayerInstance;
  PlayerState?: {
    UNSTARTED?: number;
    ENDED?: number;
    PLAYING?: number;
    PAUSED?: number;
    BUFFERING?: number;
    CUED?: number;
  };
}

let ytApiLoadPromise: Promise<YtGlobalNamespace | null> | null = null;

function ensureYtIframeApi(): Promise<YtGlobalNamespace | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  const win = window as unknown as {
    YT?: YtGlobalNamespace;
    onYouTubeIframeAPIReady?: () => void;
  };
  if (win.YT?.Player) {
    return Promise.resolve(win.YT);
  }
  if (!ytApiLoadPromise) {
    ytApiLoadPromise = new Promise<YtGlobalNamespace | null>((resolve) => {
      let settled = false;
      const finish = (yt: YtGlobalNamespace | null) => {
        if (settled) return;
        settled = true;
        resolve(yt);
      };
      const timer = window.setTimeout(() => {
        if (win.YT?.Player) {
          finish(win.YT);
        } else {
          ytApiLoadPromise = null;
          finish(null);
        }
      }, 7000);

      const prevReady = win.onYouTubeIframeAPIReady;
      win.onYouTubeIframeAPIReady = () => {
        try {
          prevReady?.();
        } catch {
          // Ignore previous callback errors
        }
        window.clearTimeout(timer);
        finish(win.YT?.Player ? win.YT : null);
      };

      const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
      if (!existing) {
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        tag.async = true;
        tag.onerror = () => {
          window.clearTimeout(timer);
          ytApiLoadPromise = null;
          finish(null);
        };
        document.head.appendChild(tag);
      } else {
        const poll = window.setInterval(() => {
          if (win.YT?.Player) {
            window.clearInterval(poll);
            window.clearTimeout(timer);
            finish(win.YT);
          }
        }, 120);
        window.setTimeout(() => window.clearInterval(poll), 7000);
      }
    });
  }
  return ytApiLoadPromise;
}

export const EQ_FREQUENCIES = [
  20, 25, 31.5, 40, 50, 63, 80, 100,
  125, 160, 200, 250, 315, 400, 500, 630,
  800, 1000, 1250, 1600, 2000, 2500, 3150, 4000,
  5000, 6300, 8000, 10000, 12500, 16000, 18000, 20000,
] as const;

export function formatEqFreqLabel(freq: number): string {
  if (freq >= 1000) {
    return `${Number((freq / 1000).toFixed(2))}k`;
  }
  return String(freq);
}

export const EQ_PRESETS: Record<EqPresetId, number[]> = {
  flat: [
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
  bass: [
    6.5, 6.5, 6, 5.5, 5, 4.5, 4, 3.5,
    2.5, 1.5, 1, 0.5, 0, -0.5, -1, -1,
    -0.5, 0, 0, 0, 0, 0, 0, -0.5,
    -0.5, -1, -1, -1.5, -1.5, -2, -2, -2,
  ],
  pop: [
    -1.5, -1, -0.5, 0, 0.5, 1.5, 2, 2.5,
    2, 1.5, 0.5, 0, 0, 0.5, 1.5, 2.5,
    3, 3.5, 4, 3.5, 3, 2.5, 2, 1.5,
    1.5, 2, 2, 1.5, 1, 0, -0.5, -1,
  ],
  rock: [
    4.5, 5, 5, 4.5, 4, 3.5, 3, 2.5,
    1.5, 0.5, 0, -0.5, -1.5, -1.5, -1.5, -1,
    -0.5, 0, 0.5, 1.5, 2.5, 3, 3.5, 4,
    4.5, 4.5, 4, 3.5, 3, 2.5, 2, 1.5,
  ],
  electronic: [
    6, 6.5, 6.5, 6, 5, 4, 3, 2,
    1, 0, -0.5, -1, -1, -1, -0.5, 0,
    0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5,
    4, 4.5, 4.5, 4, 3.5, 3, 2.5, 2,
  ],
  vocal: [
    -3.5, -3, -2.5, -2, -1.5, -1, -0.5, 0,
    0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4,
    4.5, 5, 5.5, 5, 4.5, 3.5, 2.5, 1.5,
    0.5, -0.5, -1, -1, -0.5, 0, 0, -0.5,
  ],
  jazz: [
    2, 2.5, 3, 3, 2.5, 2.5, 2, 2,
    1.5, 1, 0.5, 0.5, 0.5, 1, 1.5, 1.5,
    1, 0.5, 0.5, 1, 1.5, 2, 2.5, 3,
    3, 3, 2.5, 2, 1.5, 1, 0.5, 0.5,
  ],
  custom: [
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, 0, 0, 0, 0,
  ],
};

function normalizeEqGains(raw: unknown, fallbackPreset: EqPresetId): number[] {
  const len = EQ_FREQUENCIES.length;
  if (Array.isArray(raw) && raw.length === len) {
    return raw.map((v) => {
      const n = Number(v);
      return Number.isFinite(n) ? Math.max(-12, Math.min(12, Math.round(n * 2) / 2)) : 0;
    });
  }
  if (Array.isArray(raw) && raw.length === 5) {
    const oldFreqs = [60, 230, 910, 3600, 14000].map((f) => Math.log10(f));
    const oldVals = raw.map((v) => (Number.isFinite(Number(v)) ? Math.max(-12, Math.min(12, Number(v))) : 0));
    return EQ_FREQUENCIES.map((freq) => {
      const lf = Math.log10(freq);
      if (lf <= oldFreqs[0]) return Math.round(oldVals[0] * 2) / 2;
      if (lf >= oldFreqs[oldFreqs.length - 1]) return Math.round(oldVals[oldVals.length - 1] * 2) / 2;
      for (let i = 0; i < oldFreqs.length - 1; i++) {
        if (lf >= oldFreqs[i] && lf <= oldFreqs[i + 1]) {
          const t = (lf - oldFreqs[i]) / (oldFreqs[i + 1] - oldFreqs[i]);
          const val = oldVals[i] + (oldVals[i + 1] - oldVals[i]) * t;
          return Math.round(val * 2) / 2;
        }
      }
      return 0;
    });
  }
  return [...EQ_PRESETS[fallbackPreset]];
}

function codecFromMimeOrUrl(mime?: string, src?: string): string {
  const m = String(mime || '').toLowerCase();
  const s = String(src || '').toLowerCase();
  if (m.includes('mpeg') || m.includes('mp3') || /\.mp3(\?|$)/i.test(s)) return 'MP3';
  if (m.includes('flac') || /\.flac(\?|$)/i.test(s)) return 'FLAC';
  if (m.includes('opus') || /\.opus(\?|$)/i.test(s)) return 'Opus';
  if (m.includes('webm') || /\.webm(\?|$)|\.weba(\?|$)/i.test(s)) return 'Opus · WebM';
  if (m.includes('aacp')) return 'HE-AAC';
  if (m.includes('aac') || m.includes('mp4') || /\.(m4a|aac)(\?|$)/i.test(s)) return 'AAC · M4A';
  if (m.includes('ogg') || m.includes('vorbis') || /\.ogg(\?|$)/i.test(s)) return 'Vorbis · OGG';
  if (m.includes('wav') || /\.wav(\?|$)/i.test(s)) return 'PCM · WAV';
  return 'HTTP Stream';
}

class MelodicAudioEngine {
  public audio: HTMLAudioElement;
  private plainAudio: HTMLAudioElement;
  private usingPlainAudio = false;
  private fallbackDirectUrl: string | null = null;
  private plainProxyFallbackUrl: string | null = null;

  private usingYtIframe = false;
  private ytPlayer: YtPlayerInstance | null = null;
  private ytPlayerReady = false;
  private ytPlayerInitPromise: Promise<boolean> | null = null;
  private currentYtVideoId: string | null = null;
  private currentYtMeta: { title?: string; artist?: string; duration?: number } | null = null;
  private ytLoadSeq = -1;
  private ytProgressTimer: number | null = null;
  private ytAutoplayTimer: number | null = null;
  private ytIgnorePauseUntil = 0;
  private userInitiatedPause = false;
  private isLoadingNewTrack = false;
  private bgYtRescueInFlightSeq = -1;
  private bgYtAutoResumeCount = 0;

  public isPlaying = false;
  public eqEnabled: boolean;
  public currentPreset: EqPresetId;
  public customGains: number[];
  public preampDb: number;
  public currentCodec = '';

  private audioCtx: AudioContext | null = null;
  private sourceNode: MediaElementAudioSourceNode | null = null;
  private preampNode: GainNode | null = null;
  private filters: BiquadFilterNode[] = [];
  private stereoBusNode: GainNode | null = null;
  private splitterNode: ChannelSplitterNode | null = null;
  private mergerNode: ChannelMergerNode | null = null;
  private soxFilterNode: BiquadFilterNode | null = null;
  private limiterNode: DynamicsCompressorNode | null = null;
  private analyser: AnalyserNode | null = null;
  private freqBuffer: Uint8Array | null = null;
  private webAudioFailed = false;
  private monoPlayback = false;
  private stereoSwap = false;
  private soxCutoffRatio = 57;
  private preferredDriver: 'webaudio' | 'html5' | 'direct' = 'webaudio';
  private focusDucked = false;

  private volume = 0.9;
  private playbackSpeedMode: 'normal' | 'slowed' | 'nightcore' = 'normal';
  private mediaSessionEnabled = true;
  private activeLoadSeq = 0;
  private localRecoverySeq = -1;
  private fallbackYtIdOnStreamError: string | null = null;
  private fallbackYtMetaOnStreamError: { title?: string; artist?: string; duration?: number } | null = null;
  private remoteContentLength = 0;
  private currentMeta: { title: string; artist: string; album: string; cover: string } = {
    title: 'Melodic',
    artist: '',
    album: '',
    cover: '',
  };
  private lastPositionSyncAt = 0;
  private lastNativeSyncAt = 0;

  public onPlayStateChange?: (playing: boolean) => void;
  public onTimeUpdate?: (current: number, duration: number) => void;
  public onTrackEnd?: () => void;
  public onNextTrackAction?: () => void;
  public onPrevTrackAction?: () => void;
  public onError?: (msg: string) => void;
  public onLocalRecoveryNeeded?: (failedSrc: string) => Promise<string | null>;
  public onYtError?: (videoId: string, code: number) => void;
  public onYtAutoplayBlocked?: (blocked: boolean) => void;
  public onCodecChange?: (codec: string) => void;

  constructor() {
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.audio.crossOrigin = 'anonymous';
    this.audio.volume = this.volume;

    // Clean fallback HTMLAudioElement never bound to createMediaElementSource (never muted by CORS or suspended AudioContext)
    this.plainAudio = new Audio();
    this.plainAudio.preload = 'auto';
    this.plainAudio.volume = this.volume;

    this.eqEnabled = localStorage.getItem('melodic_eq_enabled') !== '0';
    const savedPreset = localStorage.getItem('melodic_eq_preset') as EqPresetId;
    this.currentPreset = savedPreset && EQ_PRESETS[savedPreset] ? savedPreset : 'flat';
    this.preampDb = parseFloat(localStorage.getItem('melodic_eq_preamp') || '0') || 0;
    try {
      const savedGains = JSON.parse(localStorage.getItem('melodic_eq_gains') || 'null');
      this.customGains = normalizeEqGains(savedGains, this.currentPreset);
    } catch {
      this.customGains = [...EQ_PRESETS[this.currentPreset]];
    }

    this.bindHtmlAudioEvents();
    this.setupMediaSessionHandlers();
    this.setupBackgroundResilience();
  }

  private resolveAbsoluteArtworkUrl(rawCover?: string): string {
    const trimmed = String(rawCover || '').trim();
    if (!trimmed) return '';
    if (trimmed.startsWith('data:image/svg')) return '';
    if (/^(data:image\/|https?:\/\/)/i.test(trimmed)) return trimmed;
    if (typeof window !== 'undefined' && trimmed.startsWith('/')) {
      try {
        return new URL(trimmed, window.location.origin).href;
      } catch {
        return trimmed;
      }
    }
    return trimmed;
  }

  private handoffWebAudioToPlainInBackground() {
    if (!this.isPlaying || this.usingYtIframe || this.usingPlainAudio) return;
    const target = this.fallbackDirectUrl || this.audio.src;
    if (!target) return;
    const resumePos = Number.isFinite(this.audio.currentTime) ? this.audio.currentTime : 0;
    this.fallbackDirectUrl = null;
    this.playOnPlainAudio(target, resumePos);
  }

  private rescueYtIframeInBackground() {
    if (!this.usingYtIframe || this.userInitiatedPause || !this.currentYtVideoId) return;
    if (this.bgYtAutoResumeCount < 2) {
      this.bgYtAutoResumeCount++;
      this.ytIgnorePauseUntil = Date.now() + 900;
      try {
        this.ytPlayer?.playVideo?.();
      } catch {
        // Ignore YT resume error
      }
    }
    const ytId = this.currentYtVideoId;
    const meta = this.currentYtMeta;
    const seqAtStart = this.activeLoadSeq;
    const resumeTime = this.getCurrentTime();
    if (this.bgYtRescueInFlightSeq === seqAtStart || (!meta?.title && !meta?.artist)) return;
    this.bgYtRescueInFlightSeq = seqAtStart;

    void this.tryResolveFallbackStream(ytId, meta, true).then((hit) => {
      if (!hit?.url || seqAtStart !== this.activeLoadSeq || this.userInitiatedPause) return;
      if (typeof document !== 'undefined' && document.hidden) {
        this.fallbackYtIdOnStreamError = ytId;
        this.fallbackYtMetaOnStreamError = meta;
        this.playOnPlainAudio(hit.url, resumeTime);
      }
    });
  }

  private setupBackgroundResilience() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden) {
          this.bgYtAutoResumeCount = 0;
          if (
            this.isPlaying &&
            !this.usingYtIframe &&
            !this.usingPlainAudio &&
            this.audioCtx &&
            this.audioCtx.state !== 'running'
          ) {
            this.audioCtx.resume().catch(() => {});
          }
          return;
        }

        if (!this.isPlaying) return;
        this.syncPositionAndNative(true);

        if (this.usingYtIframe) {
          if (!this.userInitiatedPause) {
            window.setTimeout(() => {
              if (
                typeof document !== 'undefined' &&
                document.hidden &&
                this.usingYtIframe &&
                this.isPlaying &&
                !this.userInitiatedPause
              ) {
                const st = this.ytPlayer?.getPlayerState?.();
                if (st === 2 || st === -1 || st === 5) {
                  this.rescueYtIframeInBackground();
                }
              }
            }, 350);
          }
          return;
        }

        if (!this.usingPlainAudio && this.audioCtx && this.audioCtx.state !== 'running') {
          this.audioCtx.resume().catch(() => {
            if (typeof document !== 'undefined' && document.hidden) {
              this.handoffWebAudioToPlainInBackground();
            }
          });
          window.setTimeout(() => {
            if (
              this.isPlaying &&
              !this.usingYtIframe &&
              !this.usingPlainAudio &&
              this.audioCtx &&
              this.audioCtx.state !== 'running'
            ) {
              this.handoffWebAudioToPlainInBackground();
            }
          }, 120);
        }
      });
    }

    onNativeMediaAction((ev) => {
      switch (ev.action) {
        case 'play':
          this.play();
          break;
        case 'pause':
          this.pause();
          break;
        case 'next':
          this.onNextTrackAction?.();
          break;
        case 'prev':
          this.onPrevTrackAction?.();
          break;
        case 'seek':
          if (typeof ev.position === 'number' && Number.isFinite(ev.position)) {
            this.seek(Math.max(0, ev.position));
          }
          break;
        case 'duck':
          this.setAudioFocusDuck(true);
          break;
        case 'unduck':
          this.setAudioFocusDuck(false);
          break;
      }
    });
  }

  private syncPositionAndNative(forceNative = false) {
    const pos = this.getCurrentTime();
    const dur = this.getDuration();
    const now = Date.now();

    if (this.mediaSessionEnabled && typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.playbackState = this.isPlaying ? 'playing' : 'paused';
        if (typeof navigator.mediaSession.setPositionState === 'function' && Number.isFinite(dur) && dur > 0) {
          if (forceNative || now - this.lastPositionSyncAt >= 1500) {
            this.lastPositionSyncAt = now;
            navigator.mediaSession.setPositionState({
              duration: dur,
              playbackRate: this.isPlaying ? 1 : 0,
              position: Math.max(0, Math.min(dur, Number.isFinite(pos) ? pos : 0)),
            });
          }
        }
      } catch {
        // Ignore unsupported positionState values on live streams
      }
    }

    if (this.mediaSessionEnabled && (forceNative || now - this.lastNativeSyncAt >= 4000)) {
      this.lastNativeSyncAt = now;
      syncNativeBackgroundPlayback({
        title: this.currentMeta.title || 'Melodic',
        artist: this.currentMeta.artist || '',
        album: this.currentMeta.album || '',
        cover: this.resolveAbsoluteArtworkUrl(this.currentMeta.cover),
        isPlaying: this.isPlaying,
        duration: Number.isFinite(dur) && dur > 0 ? dur : 0,
        position: Number.isFinite(pos) && pos >= 0 ? pos : 0,
      });
    }
  }

  private applyMediaMetadata() {
    if (!this.mediaSessionEnabled) return;
    const resolvedCover = this.resolveAbsoluteArtworkUrl(this.currentMeta.cover);
    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: this.currentMeta.title || 'Melodic',
          artist: this.currentMeta.artist || '',
          album: this.currentMeta.album || '',
          artwork: resolvedCover
            ? [
                { src: resolvedCover, sizes: '512x512', type: 'image/jpeg' },
                { src: resolvedCover, sizes: '1080x1080', type: 'image/jpeg' },
              ]
            : [],
        });
      } catch {
        // Ignore MediaMetadata errors
      }
    }
    this.syncPositionAndNative(true);
  }

  public updateMediaMetadata(
    patch: Partial<{ title: string; artist: string; album: string; cover: string }>
  ) {
    this.currentMeta = {
      title: patch.title !== undefined ? patch.title : this.currentMeta.title,
      artist: patch.artist !== undefined ? patch.artist : this.currentMeta.artist,
      album: patch.album !== undefined ? patch.album : this.currentMeta.album,
      cover: patch.cover !== undefined ? patch.cover : this.currentMeta.cover,
    };
    this.applyMediaMetadata();
  }

  private get activeHtmlAudio(): HTMLAudioElement {
    return this.usingPlainAudio ? this.plainAudio : this.audio;
  }

  public hasActiveSource(): boolean {
    if (this.usingYtIframe && this.currentYtVideoId) return true;
    return Boolean(this.audio.src || this.plainAudio.src);
  }

  private setCodec(codec: string) {
    this.currentCodec = codec;
    this.onCodecChange?.(codec);
  }

  private clearYtTimers() {
    if (this.ytProgressTimer !== null) {
      window.clearInterval(this.ytProgressTimer);
      this.ytProgressTimer = null;
    }
    if (this.ytAutoplayTimer !== null) {
      window.clearTimeout(this.ytAutoplayTimer);
      this.ytAutoplayTimer = null;
    }
  }

  private stopYtIframe() {
    this.usingYtIframe = false;
    this.currentYtVideoId = null;
    this.currentYtMeta = null;
    this.clearYtTimers();
    try {
      this.ytPlayer?.pauseVideo?.();
      this.ytPlayer?.stopVideo?.();
    } catch {
      // Ignore YT player stop errors
    }
    this.onYtAutoplayBlocked?.(false);
  }

  private ensureYtHostMount(): HTMLElement | null {
    if (typeof document === 'undefined') return null;
    let host = document.getElementById('melodic-yt-iframe-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'melodic-yt-iframe-host';
      host.setAttribute('aria-hidden', 'true');
      host.tabIndex = -1;
      host.style.position = 'fixed';
      host.style.right = '0';
      host.style.bottom = '0';
      host.style.width = '240px';
      host.style.height = '135px';
      host.style.opacity = '0.001';
      host.style.pointerEvents = 'none';
      host.style.userSelect = 'none';
      host.style.contain = 'strict';
      host.style.zIndex = '-1';
      host.style.overflow = 'hidden';
      const mount = document.createElement('div');
      mount.id = 'melodic-yt-player-mount';
      host.appendChild(mount);
      document.body.appendChild(host);
    }
    let mount = document.getElementById('melodic-yt-player-mount');
    if (!mount) {
      mount = document.createElement('div');
      mount.id = 'melodic-yt-player-mount';
      host.appendChild(mount);
    }
    return mount;
  }

  private startYtProgressPolling(seq: number) {
    if (this.ytProgressTimer !== null) {
      window.clearInterval(this.ytProgressTimer);
    }
    this.ytProgressTimer = window.setInterval(() => {
      if (!this.usingYtIframe || seq !== this.activeLoadSeq || !this.ytPlayerReady) {
        this.clearYtTimers();
        return;
      }
      try {
        const curr = Number(this.ytPlayer?.getCurrentTime?.() || 0);
        const dur = Number(this.ytPlayer?.getDuration?.() || 0);
        this.onTimeUpdate?.(Number.isFinite(curr) ? curr : 0, Number.isFinite(dur) ? dur : 0);
        this.syncPositionAndNative(false);
      } catch {
        // Ignore transient YT polling read error
      }
    }, 300);
  }

  private async ensureYtPlayer(initialVideoId: string): Promise<boolean> {
    if (this.ytPlayer && this.ytPlayerReady) return true;
    if (this.ytPlayerInitPromise) return this.ytPlayerInitPromise;

    this.ytPlayerInitPromise = (async () => {
      const YT = await ensureYtIframeApi();
      const mount = this.ensureYtHostMount();
      if (!YT?.Player || !mount) return false;

      return await new Promise<boolean>((resolve) => {
        let settled = false;
        const done = (ok: boolean) => {
          if (settled) return;
          settled = true;
          resolve(ok);
        };
        const timer = window.setTimeout(() => done(false), 7500);

        try {
          const originParam =
            typeof window !== 'undefined' && /^https?:$/i.test(window.location.protocol)
              ? window.location.origin
              : undefined;
          this.ytPlayer = new YT.Player(mount, {
            width: 240,
            height: 135,
            videoId: initialVideoId,
            host: 'https://www.youtube.com',
            playerVars: {
              autoplay: 1,
              controls: 0,
              disablekb: 1,
              enablejsapi: 1,
              fs: 0,
              iv_load_policy: 3,
              modestbranding: 1,
              playsinline: 1,
              rel: 0,
              ...(originParam ? { origin: originParam } : {}),
            },
            events: {
              onReady: (ev) => {
                window.clearTimeout(timer);
                this.ytPlayerReady = true;
                this.ytPlayer = ev.target;
                try {
                  const normGain = localStorage.getItem('melodic_norm') === '1' ? 0.78 : 1.0;
                  const duckGain = this.focusDucked ? 0.35 : 1.0;
                  ev.target.setVolume?.(Math.round(this.volume * normGain * duckGain * 100));
                } catch {
                  // Ignore volume init error
                }
                done(true);
              },
              onStateChange: (ev) => {
                if (!this.usingYtIframe || this.ytLoadSeq !== this.activeLoadSeq) return;
                const state = ev.data;
                // 1 = PLAYING, 2 = PAUSED, 0 = ENDED, 3 = BUFFERING, -1 = UNSTARTED, 5 = CUED
                if (state === 1) {
                  if (this.ytAutoplayTimer !== null) {
                    window.clearTimeout(this.ytAutoplayTimer);
                    this.ytAutoplayTimer = null;
                  }
                  this.isLoadingNewTrack = false;
                  this.onYtAutoplayBlocked?.(false);
                  this.isPlaying = true;
                  this.onPlayStateChange?.(true);
                  this.syncPositionAndNative(true);
                  this.startYtProgressPolling(this.ytLoadSeq);
                } else if (state === 2) {
                  if (Date.now() < this.ytIgnorePauseUntil) return;
                  if (typeof document !== 'undefined' && document.hidden && !this.userInitiatedPause) {
                    this.rescueYtIframeInBackground();
                    return;
                  }
                  this.isPlaying = false;
                  this.onPlayStateChange?.(false);
                  this.syncPositionAndNative(true);
                } else if (state === 0) {
                  if (Date.now() < this.ytIgnorePauseUntil) return;
                  this.isPlaying = false;
                  this.onPlayStateChange?.(false);
                  this.syncPositionAndNative(true);
                  this.onTrackEnd?.();
                } else if (state === 3) {
                  if (this.ytAutoplayTimer !== null) {
                    window.clearTimeout(this.ytAutoplayTimer);
                    this.ytAutoplayTimer = null;
                  }
                  this.onYtAutoplayBlocked?.(false);
                }
              },
              onError: (ev) => {
                if (!this.usingYtIframe || this.ytLoadSeq !== this.activeLoadSeq) return;
                const ytId = this.currentYtVideoId;
                const fallbackMeta = this.currentYtMeta;
                const seqAtErr = this.ytLoadSeq;
                this.clearYtTimers();
                if (!ytId) return;
                void this.recoverUnplayableYtWithPreview(ytId, fallbackMeta, seqAtErr, ev.data);
              },
            },
          });
        } catch {
          window.clearTimeout(timer);
          done(false);
        }
      });
    })();

    const ok = await this.ytPlayerInitPromise;
    if (!ok) {
      this.ytPlayerInitPromise = null;
    }
    return ok;
  }

  private async recoverUnplayableYtWithPreview(
    ytId: string,
    meta: { title?: string; artist?: string; duration?: number } | null,
    seq: number,
    code: number
  ) {
    // Try full fallback / studio preview only after both Innertube and YT IFrame failed
    const resolved = await this.tryResolveFallbackStream(ytId, meta, true);
    if (seq !== this.activeLoadSeq) return;
    if (resolved?.url) {
      this.stopYtIframe();
      this.fallbackYtIdOnStreamError = ytId;
      this.fallbackYtMetaOnStreamError = meta;
      this.playDirectAudioUrl(resolved.url, resolved.codec, undefined, seq);
      return;
    }
    this.stopYtIframe();
    this.failUnplayableYtTrack(ytId, code);
  }

  private async playViaYtIframe(
    videoId: string,
    seq: number,
    meta?: { title?: string; artist?: string; duration?: number }
  ) {
    this.audio.pause();
    this.plainAudio.pause();
    this.usingPlainAudio = false;
    this.usingYtIframe = true;
    this.currentYtVideoId = videoId;
    this.currentYtMeta = meta || null;
    this.ytLoadSeq = seq;
    this.ytIgnorePauseUntil = Date.now() + 900;
    this.setCodec('YouTube · Stream');

    const ready = await this.ensureYtPlayer(videoId);
    if (seq !== this.activeLoadSeq) return;
    if (!ready || !this.ytPlayer) {
      await this.recoverUnplayableYtWithPreview(videoId, meta || null, seq, 150);
      return;
    }

    try {
      const normGain = localStorage.getItem('melodic_norm') === '1' ? 0.78 : 1.0;
      const duckGain = this.focusDucked ? 0.35 : 1.0;
      this.ytPlayer.setVolume?.(Math.round(this.volume * normGain * duckGain * 100));
      this.ytPlayer.loadVideoById?.(videoId);
      this.ytPlayer.playVideo?.();
      this.isPlaying = true;
      this.onPlayStateChange?.(true);
      this.syncPositionAndNative(true);

      if (this.ytAutoplayTimer !== null) {
        window.clearTimeout(this.ytAutoplayTimer);
      }
      this.ytAutoplayTimer = window.setTimeout(() => {
        if (!this.usingYtIframe || seq !== this.activeLoadSeq) return;
        const st = this.ytPlayer?.getPlayerState?.();
        // If still unstarted (-1) or cued (5) after 2.4s, prompt user tap to resume
        if (st === -1 || st === 5) {
          this.isPlaying = false;
          this.onPlayStateChange?.(false);
          this.onYtAutoplayBlocked?.(true);
        }
      }, 2400);
    } catch {
      await this.recoverUnplayableYtWithPreview(videoId, meta || null, seq, 150);
    }
  }

  private bindElementEvents(el: HTMLAudioElement, isPlain: boolean) {
    el.addEventListener('play', () => {
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        this.isLoadingNewTrack = false;
        this.userInitiatedPause = false;
        this.isPlaying = true;
        this.onYtAutoplayBlocked?.(false);
        this.onPlayStateChange?.(true);
        this.syncPositionAndNative(true);
        if (!isPlain && this.audioCtx && this.audioCtx.state !== 'running') {
          const playSeq = this.activeLoadSeq;
          const hidden = typeof document !== 'undefined' && document.hidden;
          this.audioCtx.resume().catch(() => {});
          window.setTimeout(() => {
            if (
              playSeq === this.activeLoadSeq &&
              !this.usingYtIframe &&
              !this.usingPlainAudio &&
              !el.paused &&
              this.audioCtx &&
              this.audioCtx.state !== 'running'
            ) {
              this.handoffWebAudioToPlainInBackground();
            }
          }, hidden ? 90 : 450);
        }
      }
    });
    el.addEventListener('loadedmetadata', () => {
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        this.syncPositionAndNative(true);
        if (this.remoteContentLength > 0) {
          const dur = Number.isFinite(el.duration) ? el.duration : 0;
          if (dur > 1 && this.currentCodec && !this.currentCodec.includes('kbps')) {
            const kbps = Math.round((this.remoteContentLength * 8) / 1000 / dur);
            if (kbps >= 32 && kbps <= 2000) {
              this.setCodec(`${this.currentCodec} · ${kbps} kbps`);
            }
          }
        }
      }
    });
    el.addEventListener('pause', () => {
      if (this.isLoadingNewTrack) return;
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
      }
    });
    el.addEventListener('ended', () => {
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
        this.onTrackEnd?.();
      }
    });
    el.addEventListener('timeupdate', () => {
      if (this.usingPlainAudio === isPlain && !this.usingYtIframe) {
        const dur = Number.isFinite(el.duration) ? el.duration : 0;
        this.onTimeUpdate?.(el.currentTime || 0, dur);
        this.syncPositionAndNative(false);
      }
    });
    el.addEventListener('error', () => {
      if (this.usingPlainAudio !== isPlain || this.usingYtIframe || !el.getAttribute('src')) return;
      const seqAtErr = this.activeLoadSeq;

      if (!isPlain && this.fallbackDirectUrl) {
        const directUrl = this.fallbackDirectUrl;
        this.fallbackDirectUrl = null;
        this.playOnPlainAudio(directUrl);
        return;
      }

      if (isPlain && this.plainProxyFallbackUrl) {
        const proxyUrl = this.plainProxyFallbackUrl;
        this.plainProxyFallbackUrl = null;
        this.playOnPlainAudio(proxyUrl);
        return;
      }

      if (this.fallbackYtIdOnStreamError) {
        const ytId = this.fallbackYtIdOnStreamError;
        const ytMeta = this.fallbackYtMetaOnStreamError;
        this.fallbackYtIdOnStreamError = null;
        this.fallbackYtMetaOnStreamError = null;
        void this.playViaYtIframe(ytId, seqAtErr, ytMeta || undefined);
        return;
      }

      if (el.src.startsWith('blob:') && this.localRecoverySeq !== seqAtErr && this.onLocalRecoveryNeeded) {
        this.localRecoverySeq = seqAtErr;
        const failedSrc = el.src;
        void this.onLocalRecoveryNeeded(failedSrc).then((recoveredUrl) => {
          if (seqAtErr !== this.activeLoadSeq) return;
          if (recoveredUrl) {
            this.playDirectAudioUrl(recoveredUrl, this.currentCodec || undefined, undefined, seqAtErr);
          } else {
            this.isLoadingNewTrack = false;
            this.isPlaying = false;
            this.onPlayStateChange?.(false);
            this.onError?.('Archivo local expirado o inaccesible; usa Recuperar en Biblioteca');
          }
        });
        return;
      }

      if (seqAtErr !== this.activeLoadSeq) return;
      this.isLoadingNewTrack = false;
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
      if (el.src.startsWith('blob:')) {
        this.onError?.('Archivo local expirado; usa Recuperar en Biblioteca');
      } else {
        this.onError?.('Audio stream could not be loaded');
      }
    });
  }

  private bindHtmlAudioEvents() {
    this.bindElementEvents(this.audio, false);
    this.bindElementEvents(this.plainAudio, true);
  }

  private setupMediaSessionHandlers() {
    if (this.mediaSessionEnabled && typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
      const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
        ['play', () => this.play()],
        ['pause', () => this.pause()],
        ['stop', () => this.pause()],
        ['nexttrack', () => this.onNextTrackAction?.()],
        ['previoustrack', () => this.onPrevTrackAction?.()],
        [
          'seekto',
          (details) => {
            if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
              this.seek(Math.max(0, details.seekTime));
            }
          },
        ],
        [
          'seekbackward',
          (details) => {
            const offset = details.seekOffset || 10;
            this.seek(Math.max(0, this.getCurrentTime() - offset));
          },
        ],
        [
          'seekforward',
          (details) => {
            const offset = details.seekOffset || 10;
            const dur = this.getDuration();
            const target = this.getCurrentTime() + offset;
            this.seek(dur > 0 ? Math.min(dur, target) : target);
          },
        ],
      ];
      for (const [action, handler] of handlers) {
        try {
          navigator.mediaSession.setActionHandler(action, handler);
        } catch {
          // Ignore unsupported actions
        }
      }
    }
  }

  public setMediaSessionEnabled(enabled: boolean) {
    this.mediaSessionEnabled = enabled;
    if (enabled) {
      this.setupMediaSessionHandlers();
      this.applyMediaMetadata();
      return;
    }
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      for (const action of [
        'play',
        'pause',
        'stop',
        'nexttrack',
        'previoustrack',
        'seekto',
        'seekbackward',
        'seekforward',
      ] as const) {
        navigator.mediaSession.setActionHandler(action, null);
      }
    } catch {
      // Ignore unsupported actions
    }
  }

  public initWebAudio() {
    if (this.audioCtx || this.webAudioFailed) return;
    try {
      const AudioCtx =
        window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.audioCtx = new AudioCtx();
      this.audioCtx.onstatechange = () => {
        if (
          this.isPlaying &&
          !this.usingYtIframe &&
          !this.usingPlainAudio &&
          this.audioCtx &&
          this.audioCtx.state !== 'running'
        ) {
          const isBg = typeof document !== 'undefined' && document.hidden;
          this.audioCtx.resume().catch(() => {
            if (isBg) this.handoffWebAudioToPlainInBackground();
          });
          if (isBg) {
            window.setTimeout(() => {
              if (
                this.isPlaying &&
                !this.usingYtIframe &&
                !this.usingPlainAudio &&
                this.audioCtx &&
                this.audioCtx.state !== 'running'
              ) {
                this.handoffWebAudioToPlainInBackground();
              }
            }, 80);
          }
        }
      };
      this.sourceNode = this.audioCtx.createMediaElementSource(this.audio);
      this.preampNode = this.audioCtx.createGain();
      this.preampNode.gain.value = Math.pow(10, this.preampDb / 20);

      this.filters = EQ_FREQUENCIES.map((freq, idx) => {
        const f = this.audioCtx!.createBiquadFilter();
        const isEdge = idx === 0 || idx === EQ_FREQUENCIES.length - 1;
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        // 1/3-octave constant-Q (~4.318) prevents adjacent band summing peaks on 32-band DSP
        f.Q.value = isEdge ? 0.707 : 4.32;
        f.gain.value = this.eqEnabled ? this.customGains[idx] || 0 : 0;
        return f;
      });

      // Explicit stereo bus guarantees mono (1-channel) audio upmixes cleanly into L+R
      this.stereoBusNode = this.audioCtx.createGain();
      this.stereoBusNode.channelCount = 2;
      this.stereoBusNode.channelCountMode = 'explicit';
      this.stereoBusNode.channelInterpretation = 'speakers';

      this.splitterNode = this.audioCtx.createChannelSplitter(2);
      this.mergerNode = this.audioCtx.createChannelMerger(2);

      this.soxFilterNode = this.audioCtx.createBiquadFilter();
      this.soxFilterNode.type = 'lowpass';
      this.soxFilterNode.Q.value = 0.707;

      this.limiterNode = this.audioCtx.createDynamicsCompressor();
      this.limiterNode.threshold.value = -0.5;
      this.limiterNode.knee.value = 1.5;
      this.limiterNode.ratio.value = 16;
      this.limiterNode.attack.value = 0.002;
      this.limiterNode.release.value = 0.08;

      this.analyser = this.audioCtx.createAnalyser();
      this.analyser.fftSize = 128;
      this.analyser.smoothingTimeConstant = 0.82;
      this.freqBuffer = new Uint8Array(this.analyser.frequencyBinCount);

      let prev: AudioNode = this.sourceNode;
      prev.connect(this.preampNode);
      prev = this.preampNode;
      for (const f of this.filters) {
        prev.connect(f);
        prev = f;
      }
      prev.connect(this.stereoBusNode);
      this.applyChannelRouting();
      this.soxFilterNode.connect(this.limiterNode);
      this.limiterNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.applySoxFilter();
    } catch {
      this.webAudioFailed = true;
    }
  }

  private applyChannelRouting() {
    if (!this.stereoBusNode || !this.soxFilterNode || !this.splitterNode || !this.mergerNode) return;
    try {
      this.stereoBusNode.disconnect();
    } catch {
      // Ignore if not yet connected
    }
    try {
      this.splitterNode.disconnect();
    } catch {
      // Ignore if not yet connected
    }
    try {
      this.mergerNode.disconnect();
    } catch {
      // Ignore if not yet connected
    }

    if (this.monoPlayback) {
      this.stereoBusNode.connect(this.splitterNode);
      this.splitterNode.connect(this.mergerNode, 0, 0);
      this.splitterNode.connect(this.mergerNode, 1, 0);
      this.splitterNode.connect(this.mergerNode, 0, 1);
      this.splitterNode.connect(this.mergerNode, 1, 1);
      this.mergerNode.connect(this.soxFilterNode);
    } else if (this.stereoSwap) {
      this.stereoBusNode.connect(this.splitterNode);
      this.splitterNode.connect(this.mergerNode, 0, 1);
      this.splitterNode.connect(this.mergerNode, 1, 0);
      this.mergerNode.connect(this.soxFilterNode);
    } else {
      // Direct stereo bypasses ChannelSplitter/Merger overhead cleanly
      this.stereoBusNode.connect(this.soxFilterNode);
    }
  }

  private applySoxFilter() {
    if (!this.soxFilterNode || !this.audioCtx) return;
    const nyquist = (this.audioCtx.sampleRate || 48000) * 0.5;
    const ratio = Math.max(1, Math.min(100, this.soxCutoffRatio));
    const cutoffHz = Math.min(nyquist - 200, Math.max(12000, nyquist * (0.72 + 0.27 * (ratio / 100))));
    this.soxFilterNode.frequency.value = cutoffHz;
  }

  public setDspOptions(opts: {
    monoPlayback?: boolean;
    stereoSwap?: boolean;
    soxCutoffRatio?: number;
    audioDriver?: 'webaudio' | 'html5' | 'direct';
  }) {
    let routingChanged = false;
    if (typeof opts.monoPlayback === 'boolean' && opts.monoPlayback !== this.monoPlayback) {
      this.monoPlayback = opts.monoPlayback;
      routingChanged = true;
    }
    if (typeof opts.stereoSwap === 'boolean' && opts.stereoSwap !== this.stereoSwap) {
      this.stereoSwap = opts.stereoSwap;
      routingChanged = true;
    }
    if (typeof opts.soxCutoffRatio === 'number') {
      this.soxCutoffRatio = opts.soxCutoffRatio;
      this.applySoxFilter();
    }
    if (opts.audioDriver) {
      this.preferredDriver = opts.audioDriver;
    }
    if (routingChanged) {
      this.applyChannelRouting();
    }
  }

  public setAudioFocusDuck(ducked: boolean) {
    this.focusDucked = ducked;
    this.setVolume(this.volume);
  }

  public async detectOutputDevices(): Promise<Array<{ deviceId: string; label: string }>> {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return [];
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      return devices
        .filter((d) => d.kind === 'audiooutput')
        .map((d) => ({ deviceId: d.deviceId, label: d.label || 'System Output' }));
    } catch {
      return [];
    }
  }

  private unlockAudioContext() {
    this.initWebAudio();
    if (this.audioCtx?.state === 'suspended') {
      this.audioCtx.resume().catch(() => {});
    }
  }

  private failUnplayableYtTrack(ytId: string, code = 150) {
    this.isLoadingNewTrack = false;
    this.stopYtIframe();
    this.audio.pause();
    this.plainAudio.pause();
    this.isPlaying = false;
    this.onPlayStateChange?.(false);
    this.onTimeUpdate?.(0, 0);
    if (this.onYtError) this.onYtError(ytId, code);
    else this.onError?.('Track stream not found');
  }

  private playOnPlainAudio(src: string, seekTime = 0) {
    this.stopYtIframe();
    this.usingPlainAudio = true;
    this.audio.pause();
    this.plainAudio.removeAttribute('crossorigin');
    const isRemoteHttp = /^https?:\/\//i.test(src) && !src.startsWith('http://127.0.0.1:') && !src.includes('/api/audio-proxy');
    this.plainProxyFallbackUrl = isRemoteHttp ? resolveBackendUrl(`/api/audio-proxy?url=${encodeURIComponent(src)}`) : null;
    const normGain = localStorage.getItem('melodic_norm') === '1' ? 0.78 : 1.0;
    const duckGain = this.focusDucked ? 0.35 : 1.0;
    this.plainAudio.volume = this.volume * normGain * duckGain;
    this.plainAudio.src = src;
    this.applyPlaybackRateToElement(this.plainAudio);
    this.plainAudio.load();
    if (seekTime > 0) {
      this.plainAudio.addEventListener(
        'loadedmetadata',
        () => {
          try {
            this.plainAudio.currentTime = seekTime;
          } catch {
            // Ignore seek failure on non-seekable streams
          }
        },
        { once: true }
      );
    }
    this.plainAudio.play().catch((err: unknown) => {
      const name = (err as { name?: string })?.name || '';
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError') {
        this.isLoadingNewTrack = false;
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onYtAutoplayBlocked?.(true);
        return;
      }
      if (this.plainProxyFallbackUrl) {
        const proxyUrl = this.plainProxyFallbackUrl;
        this.plainProxyFallbackUrl = null;
        this.playOnPlainAudio(proxyUrl, seekTime);
        return;
      }
      if (this.fallbackYtIdOnStreamError) {
        const ytId = this.fallbackYtIdOnStreamError;
        const ytMeta = this.fallbackYtMetaOnStreamError;
        this.fallbackYtIdOnStreamError = null;
        this.fallbackYtMetaOnStreamError = null;
        void this.playViaYtIframe(ytId, this.activeLoadSeq, ytMeta || undefined);
        return;
      }
      this.isLoadingNewTrack = false;
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
    });
  }

  private probeRemoteCodec(url: string, seq: number) {
    if (/saavncdn\.com/i.test(url)) {
      if (/_320\.mp4/i.test(url)) {
        this.setCodec('AAC · 320 kbps');
        return;
      }
      if (/_160\.mp4/i.test(url)) {
        this.setCodec('AAC · 160 kbps');
        return;
      }
    }
    void safeApiFetchJson<{
      contentType?: string;
      bitrateKbps?: number;
      sampleRateHz?: number;
      contentLength?: number;
    }>(`/api/audio-meta?url=${encodeURIComponent(url)}`, { timeoutMs: 2800 })
      .then((info) => {
        if (!info || seq !== this.activeLoadSeq) return;
        this.remoteContentLength = info.contentLength || 0;
        const base = codecFromMimeOrUrl(info.contentType, url);
        const parts = [base];
        if (info.bitrateKbps) {
          parts.push(`${info.bitrateKbps} kbps`);
        } else if (info.contentLength && this.getDuration() > 1) {
          const calcKbps = Math.round((info.contentLength * 8) / 1000 / this.getDuration());
          if (calcKbps >= 32 && calcKbps <= 2000) parts.push(`${calcKbps} kbps`);
        }
        const sr = info.sampleRateHz || this.audioCtx?.sampleRate || 0;
        if (sr >= 8000) {
          parts.push(`${(sr / 1000).toFixed(sr % 1000 === 0 ? 0 : 1)} kHz`);
        }
        this.setCodec(parts.join(' · '));
      })
      .catch(() => {});
  }

  private async tryResolveFallbackStream(
    ytId: string,
    meta: { title?: string; artist?: string; duration?: number } | null | undefined,
    allowPreviewFallback: boolean
  ): Promise<{ url: string; codec?: string } | null> {
    if (!meta?.title && !meta?.artist) return null;
    if (allowPreviewFallback) {
      const apiParams = new URLSearchParams({ videoId: ytId });
      if (meta?.title) apiParams.set('title', meta.title);
      if (meta?.artist) apiParams.set('artist', meta.artist);
      if (typeof meta?.duration === 'number' && meta.duration > 0) {
        apiParams.set('duration', String(Math.round(meta.duration)));
      }
      const apiHit = await safeApiFetchJson<{ url?: string | null; source?: string | null }>(
        `/api/fallback-audio?${apiParams.toString()}`,
        { timeoutMs: 4500 }
      );
      if (apiHit?.url) {
        return { url: apiHit.url, codec: apiHit.source === 'saavn' ? 'AAC · 320 kbps' : undefined };
      }
    }
    const clientHit = await resolveTrackAudioClient({
      videoId: ytId,
      title: meta?.title,
      artist: meta?.artist,
      durationHint: meta?.duration,
      allowPreviewFallback,
    });
    if (clientHit?.url) {
      return { url: clientHit.url, codec: clientHit.codec };
    }
    return null;
  }

  private async playDirectAudioUrl(
    src: string,
    explicitCodec?: string,
    explicitMime?: string,
    seq = this.activeLoadSeq
  ) {
    this.stopYtIframe();
    this.unlockAudioContext();
    this.remoteContentLength = 0;

    const initialCodec = explicitCodec || codecFromMimeOrUrl(explicitMime, src);
    this.setCodec(initialCodec);

    const isLoopbackUrl = src.startsWith('http://127.0.0.1:');
    const isLocalOrSameOrigin =
      src.startsWith('blob:') ||
      src.startsWith('data:') ||
      src.startsWith('/') ||
      isLoopbackUrl ||
      (typeof window !== 'undefined' && src.startsWith(window.location.origin));

    const normGain = localStorage.getItem('melodic_norm') === '1' ? 0.78 : 1.0;
    const duckGain = this.focusDucked ? 0.35 : 1.0;

    if (this.preferredDriver === 'html5' || this.webAudioFailed) {
      this.playOnPlainAudio(src);
      return;
    }

    // Ensure AudioContext actually resumes before routing audio through MediaElementAudioSourceNode
    if (this.audioCtx && this.audioCtx.state !== 'running') {
      const ctx = this.audioCtx;
      const waitMs = typeof document !== 'undefined' && document.hidden ? 45 : 140;
      await Promise.race([
        ctx.resume().catch(() => {}),
        new Promise<void>((resolve) => window.setTimeout(resolve, waitMs)),
      ]);
      if (seq !== this.activeLoadSeq) return;
      if ((ctx.state as string) !== 'running') {
        this.playOnPlainAudio(src);
        return;
      }
    }

    const canDirectCors = !isLocalOrSameOrigin && supportsDirectBrowserCors(src);

    this.usingPlainAudio = false;
    this.plainProxyFallbackUrl = null;
    this.plainAudio.pause();
    this.audio.volume = this.volume * normGain * duckGain;

    if (isLocalOrSameOrigin) {
      this.fallbackDirectUrl = src;
      this.audio.crossOrigin = isLoopbackUrl ? 'anonymous' : null;
      this.audio.src = src;
    } else if (canDirectCors) {
      this.fallbackDirectUrl = src;
      this.audio.crossOrigin = 'anonymous';
      this.audio.src = src;
      this.probeRemoteCodec(src, seq);
    } else {
      this.fallbackDirectUrl = src;
      this.audio.crossOrigin = 'anonymous';
      this.audio.src = resolveBackendUrl(`/api/audio-proxy?url=${encodeURIComponent(src)}`);
      this.probeRemoteCodec(src, seq);
    }

    this.audio.load();
    this.applyPlaybackRateToElement(this.audio);
    this.audio.play().catch((err: unknown) => {
      if (seq !== this.activeLoadSeq) return;
      const name = (err as { name?: string })?.name || '';
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError') {
        this.isLoadingNewTrack = false;
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onYtAutoplayBlocked?.(true);
        return;
      }
      if (this.fallbackDirectUrl) {
        const directUrl = this.fallbackDirectUrl;
        this.fallbackDirectUrl = null;
        this.playOnPlainAudio(directUrl);
        return;
      }
      if (this.fallbackYtIdOnStreamError) {
        const ytId = this.fallbackYtIdOnStreamError;
        const ytMeta = this.fallbackYtMetaOnStreamError;
        this.fallbackYtIdOnStreamError = null;
        this.fallbackYtMetaOnStreamError = null;
        void this.playViaYtIframe(ytId, seq, ytMeta || undefined);
        return;
      }
      this.isLoadingNewTrack = false;
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
    });
  }

  public async loadAndPlay(
    srcOrId: string,
    meta?: {
      title?: string;
      artist?: string;
      cover?: string;
      album?: string;
      codec?: string;
      mime?: string;
      storageUri?: string;
      duration?: number;
    }
  ) {
    const seq = ++this.activeLoadSeq;
    this.isLoadingNewTrack = true;
    this.userInitiatedPause = false;
    this.bgYtAutoResumeCount = 0;
    this.bgYtRescueInFlightSeq = -1;
    this.fallbackYtIdOnStreamError = null;
    this.fallbackYtMetaOnStreamError = null;
    this.fallbackDirectUrl = null;
    this.plainProxyFallbackUrl = null;
    this.stopYtIframe();
    this.audio.pause();
    this.plainAudio.pause();
    this.unlockAudioContext();
    requestNativeNotificationPermission();
    if (isAndroidApkRuntime()) {
      await ensureLocalProxyOrigin();
      if (seq !== this.activeLoadSeq) return;
    }

    if (meta) {
      this.currentMeta = {
        title: meta.title || 'Melodic',
        artist: meta.artist || '',
        album: meta.album || '',
        cover: meta.cover || '',
      };
      this.applyMediaMetadata();
    }

    let targetSrc = srcOrId;

    // Resolve persistent local URIs (localdb://, offline://, fshandle://, mediastore://)
    const persistentCandidate = isPersistentLocalUri(targetSrc)
      ? targetSrc
      : (targetSrc.startsWith('blob:') || targetSrc.startsWith('http://127.0.0.1:')) &&
        isPersistentLocalUri(meta?.storageUri)
      ? meta!.storageUri!
      : null;

    if (persistentCandidate) {
      const resolvedUrl = await resolveLocalAudioBlobUrl(persistentCandidate, { requestPermission: true });
      if (seq !== this.activeLoadSeq) return;
      if (resolvedUrl) {
        targetSrc = resolvedUrl;
      } else if (this.onLocalRecoveryNeeded) {
        const recovered = await this.onLocalRecoveryNeeded(persistentCandidate);
        if (seq !== this.activeLoadSeq) return;
        if (recovered) {
          targetSrc = recovered;
        } else {
          this.isLoadingNewTrack = false;
          this.isPlaying = false;
          this.onPlayStateChange?.(false);
          this.onError?.('Archivo local no disponible; vuelve a vincular la carpeta');
          return;
        }
      } else {
        this.isLoadingNewTrack = false;
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onError?.('Archivo local no disponible; vuelve a vincular la carpeta');
        return;
      }
    }

    if (targetSrc.startsWith('resolve://')) {
      const resolved = await this.tryResolveFallbackStream('', meta, true);
      if (seq !== this.activeLoadSeq) return;
      if (resolved?.url) {
        await this.playDirectAudioUrl(resolved.url, resolved.codec || meta?.codec, meta?.mime, seq);
        return;
      }
      this.isLoadingNewTrack = false;
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
      this.onError?.('Busca la canción en YouTube para seleccionar el vídeo correcto');
      return;
    }

    const ytId = extractYouTubeId(targetSrc);
    if (ytId) {
      const ytMeta = {
        title: meta?.title,
        artist: meta?.artist,
        duration: meta?.duration,
      };
      // Tier 1: Server/Native /api/yt-audio (Innertube + strict studio match on server)
      const params = new URLSearchParams({ videoId: ytId });
      if (meta?.title) params.set('title', meta.title);
      if (meta?.artist) params.set('artist', meta.artist);
      if (typeof meta?.duration === 'number' && meta.duration > 0) {
        params.set('duration', String(Math.round(meta.duration)));
      }
      const ytData = await safeApiFetchJson<{ url?: string | null; source?: string | null }>(
        `/api/yt-audio?${params.toString()}`,
        {
          timeoutMs: isAndroidApkRuntime() ? 10000 : 7500,
        }
      );
      if (seq !== this.activeLoadSeq) return;
      if (ytData?.url) {
        this.fallbackYtIdOnStreamError = ytId;
        this.fallbackYtMetaOnStreamError = ytMeta;
        const resolvedCodec =
          ytData.source === 'saavn' ? 'AAC · 320 kbps' : meta?.codec;
        await this.playDirectAudioUrl(ytData.url, resolvedCodec, meta?.mime, seq);
        return;
      }

      // Tier 2: Client-side high-confidence studio stream (when backend was unavailable/offline)
      const strictClientHit = await this.tryResolveFallbackStream(ytId, ytMeta, false);
      if (seq !== this.activeLoadSeq) return;
      if (strictClientHit?.url) {
        this.fallbackYtIdOnStreamError = ytId;
        this.fallbackYtMetaOnStreamError = ytMeta;
        await this.playDirectAudioUrl(strictClientHit.url, strictClientHit.codec || meta?.codec, meta?.mime, seq);
        return;
      }

      // Tier 3: Built-in YouTube IFrame Player (uses user's browser IP — handles live 24/7 radio & full YT catalog)
      await this.playViaYtIframe(ytId, seq, ytMeta);
      return;
    }

    await this.playDirectAudioUrl(targetSrc, meta?.codec, meta?.mime, seq);
  }

  public play() {
    this.userInitiatedPause = false;
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.onYtAutoplayBlocked?.(false);
        this.ytPlayer.playVideo?.();
        this.isPlaying = true;
        this.onPlayStateChange?.(true);
        this.syncPositionAndNative(true);
      } catch {
        // Ignore YT play error
      }
      return;
    }
    this.unlockAudioContext();
    this.activeHtmlAudio.play().catch(() => {
      if (!this.usingPlainAudio && this.fallbackDirectUrl) {
        const directUrl = this.fallbackDirectUrl;
        this.fallbackDirectUrl = null;
        this.playOnPlainAudio(directUrl);
      }
    });
  }

  public pause() {
    this.userInitiatedPause = true;
    this.isLoadingNewTrack = false;
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.ytPlayer.pauseVideo?.();
      } catch {
        // Ignore YT pause error
      }
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
      this.syncPositionAndNative(true);
      return;
    }
    this.audio.pause();
    this.plainAudio.pause();
  }

  public togglePlay() {
    if (this.isPlaying) this.pause();
    else this.play();
  }

  public seek(seconds: number) {
    if (!Number.isFinite(seconds)) return;
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.ytPlayer.seekTo?.(Math.max(0, seconds), true);
        const dur = this.getDuration();
        this.onTimeUpdate?.(Math.max(0, seconds), dur);
        this.syncPositionAndNative(true);
      } catch {
        // Ignore YT seek error
      }
      return;
    }
    const el = this.activeHtmlAudio;
    el.currentTime = seconds;
    const dur = Number.isFinite(el.duration) ? el.duration : 0;
    this.onTimeUpdate?.(seconds, dur);
  }

  public getCurrentTime(): number {
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        const t = Number(this.ytPlayer.getCurrentTime?.() || 0);
        return Number.isFinite(t) ? t : 0;
      } catch {
        return 0;
      }
    }
    return this.activeHtmlAudio.currentTime || 0;
  }

  public getDuration(): number {
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        const d = Number(this.ytPlayer.getDuration?.() || 0);
        return Number.isFinite(d) ? d : 0;
      } catch {
        return 0;
      }
    }
    const el = this.activeHtmlAudio;
    return Number.isFinite(el.duration) ? el.duration : 0;
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    const normGain = localStorage.getItem('melodic_norm') === '1' ? 0.78 : 1.0;
    const duckGain = this.focusDucked ? 0.35 : 1.0;
    const effective = this.volume * normGain * duckGain;
    this.audio.volume = effective;
    this.plainAudio.volume = effective;
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.ytPlayer.setVolume?.(Math.round(effective * 100));
      } catch {
        // Ignore YT volume error
      }
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  private speedModeToRate(mode: 'normal' | 'slowed' | 'nightcore'): number {
    if (mode === 'slowed') return 0.85;
    if (mode === 'nightcore') return 1.22;
    return 1;
  }

  private applyPlaybackRateToElement(el: HTMLAudioElement) {
    const rate = this.speedModeToRate(this.playbackSpeedMode);
    const preserves = this.playbackSpeedMode === 'normal';
    try {
      el.playbackRate = rate;
      const pitchEl = el as HTMLAudioElement & {
        preservesPitch?: boolean;
        mozPreservesPitch?: boolean;
        webkitPreservesPitch?: boolean;
      };
      if ('preservesPitch' in pitchEl) pitchEl.preservesPitch = preserves;
      if ('mozPreservesPitch' in pitchEl) pitchEl.mozPreservesPitch = preserves;
      if ('webkitPreservesPitch' in pitchEl) pitchEl.webkitPreservesPitch = preserves;
    } catch {
      // Ignore rate error
    }
  }

  public getPlaybackSpeedMode(): 'normal' | 'slowed' | 'nightcore' {
    return this.playbackSpeedMode;
  }

  public setPlaybackSpeedMode(mode: 'normal' | 'slowed' | 'nightcore') {
    this.playbackSpeedMode = mode;
    this.applyPlaybackRateToElement(this.audio);
    this.applyPlaybackRateToElement(this.plainAudio);
    if (this.usingYtIframe && this.ytPlayer && this.ytPlayerReady) {
      try {
        this.ytPlayer.setPlaybackRate?.(this.speedModeToRate(mode));
      } catch {
        // Ignore YT playback rate error
      }
    }
  }

  private applyFilterGain(filter: BiquadFilterNode, targetDb: number) {
    if (this.audioCtx) {
      filter.gain.setTargetAtTime(targetDb, this.audioCtx.currentTime, 0.015);
    } else {
      filter.gain.value = targetDb;
    }
  }

  public setEqEnabled(enabled: boolean) {
    this.eqEnabled = enabled;
    localStorage.setItem('melodic_eq_enabled', enabled ? '1' : '0');
    this.filters.forEach((f, idx) => {
      this.applyFilterGain(f, enabled ? this.customGains[idx] || 0 : 0);
    });
  }

  public setPreset(preset: EqPresetId) {
    this.currentPreset = preset;
    if (preset !== 'custom') {
      this.customGains = [...EQ_PRESETS[preset]];
    }
    localStorage.setItem('melodic_eq_preset', preset);
    localStorage.setItem('melodic_eq_gains', JSON.stringify(this.customGains));
    this.filters.forEach((f, idx) => {
      this.applyFilterGain(f, this.eqEnabled ? this.customGains[idx] || 0 : 0);
    });
  }

  public setBandGain(bandIndex: number, db: number) {
    if (bandIndex < 0 || bandIndex >= EQ_FREQUENCIES.length) return;
    const clamped = Math.max(-12, Math.min(12, Math.round(db * 2) / 2));
    this.customGains[bandIndex] = clamped;
    this.currentPreset = 'custom';
    localStorage.setItem('melodic_eq_preset', 'custom');
    localStorage.setItem('melodic_eq_gains', JSON.stringify(this.customGains));
    if (this.filters[bandIndex]) {
      this.applyFilterGain(this.filters[bandIndex], this.eqEnabled ? clamped : 0);
    }
  }

  public setAllBandGains(gains: unknown, markCustom = true) {
    this.customGains = normalizeEqGains(gains, this.currentPreset);
    if (markCustom) {
      this.currentPreset = 'custom';
      localStorage.setItem('melodic_eq_preset', 'custom');
    }
    localStorage.setItem('melodic_eq_gains', JSON.stringify(this.customGains));
    this.filters.forEach((f, idx) => {
      this.applyFilterGain(f, this.eqEnabled ? this.customGains[idx] || 0 : 0);
    });
  }

  public setPreampDb(db: number) {
    const clamped = Math.max(-12, Math.min(12, Math.round(db * 2) / 2));
    this.preampDb = clamped;
    localStorage.setItem('melodic_eq_preamp', String(clamped));
    if (this.preampNode) {
      const targetGain = Math.pow(10, clamped / 20);
      if (this.audioCtx) {
        this.preampNode.gain.setTargetAtTime(targetGain, this.audioCtx.currentTime, 0.015);
      } else {
        this.preampNode.gain.value = targetGain;
      }
    }
  }

  public getFrequencyData(outLength = 32): number[] {
    if (!this.isPlaying) {
      return Array.from({ length: outLength }, () => 0.04);
    }
    if (!this.usingYtIframe && !this.usingPlainAudio && this.analyser && this.freqBuffer) {
      this.analyser.getByteFrequencyData(this.freqBuffer as unknown as Uint8Array<ArrayBuffer>);
      const sum = this.freqBuffer.reduce((acc, v) => acc + v, 0);
      if (sum > 0) {
        const result: number[] = [];
        const step = Math.max(1, Math.floor(this.freqBuffer.length / outLength));
        for (let i = 0; i < outLength; i++) {
          const val = this.freqBuffer[Math.min(this.freqBuffer.length - 1, i * step)] / 255;
          result.push(Math.max(0.06, val));
        }
        return result;
      }
    }
    const t = performance.now() / 1000;
    return Array.from({ length: outLength }, (_, i) => {
      const wave =
        0.45 +
        0.25 * Math.sin(t * 4.2 + i * 0.45) +
        0.2 * Math.cos(t * 7.1 - i * 0.25) +
        0.1 * Math.sin(t * 11 + i);
      return Math.max(0.08, Math.min(0.95, wave));
    });
  }
}

export const audioEngine = new MelodicAudioEngine();

