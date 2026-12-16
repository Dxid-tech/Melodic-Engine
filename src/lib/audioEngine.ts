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
  isBackendDown,
  markBackendDown,
  resolveTrackAudioClient,
  safeApiFetchJson,
  searchMusicDirectClient,
  supportsDirectBrowserCors,
} from './directResolver';

declare global {
  interface Window {
    YT?: {
      Player: new (
        elementId: string | HTMLElement,
        options: {
          height?: string | number;
          width?: string | number;
          videoId?: string;
          host?: string;
          playerVars?: Record<string, string | number>;
          events?: {
            onReady?: () => void;
            onStateChange?: (e: { data: number }) => void;
            onError?: (e: { data: number }) => void;
          };
        }
      ) => YTPlayerInstance;
      PlayerState?: {
        ENDED: number;
        PLAYING: number;
        PAUSED: number;
        BUFFERING: number;
        CUED: number;
      };
    };
    onYouTubeIframeAPIReady?: () => void;
  }
}

interface YTPlayerInstance {
  loadVideoById: (id: string) => void;
  playVideo: () => void;
  pauseVideo: () => void;
  unMute?: () => void;
  seekTo: (seconds: number, allowSeekAhead: boolean) => void;
  getCurrentTime: () => number;
  getDuration: () => number;
  getPlayerState: () => number;
  setVolume: (vol: number) => void;
  destroy?: () => void;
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

  public ytMode = false;
  public ytDuration = 0;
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

  private ytPlayer: YTPlayerInstance | null = null;
  private ytReady = false;
  private ytApiLoading = false;
  private ytPlayerCreating = false;
  private currentYtId: string | null = null;
  private pendingYtId: string | null = null;
  private initialYtId: string | null = null;
  private ytTimer: number | null = null;
  private ytStallTimer: number | null = null;
  private ytWantPlay = false;
  private volume = 0.9;
  private mediaSessionEnabled = true;
  private activeLoadSeq = 0;
  private localRecoverySeq = -1;
  private fallbackYtIdOnStreamError: string | null = null;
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
  public onYtModeChange?: (ytActive: boolean) => void;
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
    this.preloadYouTubeApi();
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

  private setupBackgroundResilience() {
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (!this.isPlaying || this.ytMode) return;
        if (!this.usingPlainAudio && this.audioCtx && this.audioCtx.state !== 'running') {
          this.audioCtx.resume().catch(() => {});
          window.setTimeout(() => {
            if (
              this.isPlaying &&
              !this.ytMode &&
              !this.usingPlainAudio &&
              this.audioCtx &&
              this.audioCtx.state !== 'running'
            ) {
              const target = this.fallbackDirectUrl || this.audio.src;
              if (target) {
                this.fallbackDirectUrl = null;
                this.playOnPlainAudio(target, this.audio.currentTime || 0);
              }
            }
          }, 400);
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

    if ((this.mediaSessionEnabled || isAndroidApkRuntime()) && (forceNative || now - this.lastNativeSyncAt >= 4000)) {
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
    if (this.ytMode && this.currentYtId) return true;
    return Boolean(this.audio.src || this.plainAudio.src);
  }

  private setCodec(codec: string) {
    this.currentCodec = codec;
    this.onCodecChange?.(codec);
  }

  private preloadYouTubeApi() {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (window.YT?.Player) {
      if (!this.ytPlayer && !this.ytPlayerCreating) {
        this.mountYouTubePlayer(this.pendingYtId || undefined);
      }
      return;
    }
    if (this.ytApiLoading) return;
    const existing = document.querySelector('script[src*="youtube.com/iframe_api"]');
    if (existing) return;
    this.ytApiLoading = true;
    window.onYouTubeIframeAPIReady = () => {
      this.ytApiLoading = false;
      if (!this.ytPlayer && !this.ytPlayerCreating) {
        this.mountYouTubePlayer(this.pendingYtId || undefined);
      }
    };
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    document.head.appendChild(script);
  }

  private bindElementEvents(el: HTMLAudioElement, isPlain: boolean) {
    el.addEventListener('play', () => {
      if (!this.ytMode && this.usingPlainAudio === isPlain) {
        this.isPlaying = true;
        this.onPlayStateChange?.(true);
        this.syncPositionAndNative(true);
        if (!isPlain && this.audioCtx?.state === 'suspended') {
          const playSeq = this.activeLoadSeq;
          this.audioCtx.resume().catch(() => {});
          window.setTimeout(() => {
            if (
              playSeq === this.activeLoadSeq &&
              !this.ytMode &&
              !this.usingPlainAudio &&
              !el.paused &&
              this.audioCtx?.state !== 'running'
            ) {
              const target = this.fallbackDirectUrl || el.src;
              if (target) {
                this.fallbackDirectUrl = null;
                this.playOnPlainAudio(target, el.currentTime || 0);
              }
            }
          }, 550);
        }
      }
    });
    el.addEventListener('loadedmetadata', () => {
      if (!this.ytMode && this.usingPlainAudio === isPlain) {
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
      if (!this.ytMode && this.usingPlainAudio === isPlain) {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
      }
    });
    el.addEventListener('ended', () => {
      if (!this.ytMode && this.usingPlainAudio === isPlain) {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.syncPositionAndNative(true);
        this.onTrackEnd?.();
      }
    });
    el.addEventListener('timeupdate', () => {
      if (!this.ytMode && this.usingPlainAudio === isPlain) {
        const dur = Number.isFinite(el.duration) ? el.duration : 0;
        this.onTimeUpdate?.(el.currentTime || 0, dur);
        this.syncPositionAndNative(false);
      }
    });
    el.addEventListener('error', () => {
      if (this.ytMode || this.usingPlainAudio !== isPlain || !el.getAttribute('src')) return;
      const seqAtErr = this.activeLoadSeq;

      if (!isPlain && el.src.includes('/api/audio-proxy')) {
        markBackendDown();
      }

      if (!isPlain && this.fallbackDirectUrl) {
        const directUrl = this.fallbackDirectUrl;
        this.fallbackDirectUrl = null;
        this.playOnPlainAudio(directUrl);
        return;
      }

      if (this.fallbackYtIdOnStreamError) {
        const ytId = this.fallbackYtIdOnStreamError;
        this.fallbackYtIdOnStreamError = null;
        this.startYouTubeIframe(ytId);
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
            this.isPlaying = false;
            this.onPlayStateChange?.(false);
            this.onError?.('Archivo local expirado o inaccesible; usa Recuperar en Biblioteca');
          }
        });
        return;
      }

      if (seqAtErr !== this.activeLoadSeq) return;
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
          !this.ytMode &&
          !this.usingPlainAudio &&
          this.audioCtx &&
          this.audioCtx.state !== 'running'
        ) {
          this.audioCtx.resume().catch(() => {});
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
      prev.connect(this.splitterNode);
      this.applyChannelRouting();
      this.mergerNode.connect(this.soxFilterNode);
      this.soxFilterNode.connect(this.limiterNode);
      this.limiterNode.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
      this.applySoxFilter();
    } catch {
      this.webAudioFailed = true;
    }
  }

  private applyChannelRouting() {
    if (!this.splitterNode || !this.mergerNode) return;
    try {
      this.splitterNode.disconnect();
    } catch {
      // Ignore if not yet connected
    }
    if (this.monoPlayback) {
      // Downmix L+R into both output channels
      this.splitterNode.connect(this.mergerNode, 0, 0);
      this.splitterNode.connect(this.mergerNode, 1, 0);
      this.splitterNode.connect(this.mergerNode, 0, 1);
      this.splitterNode.connect(this.mergerNode, 1, 1);
    } else if (this.stereoSwap) {
      this.splitterNode.connect(this.mergerNode, 0, 1);
      this.splitterNode.connect(this.mergerNode, 1, 0);
    } else {
      this.splitterNode.connect(this.mergerNode, 0, 0);
      this.splitterNode.connect(this.mergerNode, 1, 1);
    }
  }

  private applySoxFilter() {
    if (!this.soxFilterNode || !this.audioCtx) return;
    const nyquist = (this.audioCtx.sampleRate || 48000) * 0.5;
    // Map SoX cutoff ratio (1-100%) to transparent anti-aliasing transition above 16 kHz unless dialed low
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

  public updateYtHostLayout() {
    if (typeof document === 'undefined') return;
    const host = document.getElementById('melodic-yt-host');
    if (!host) return;

    host.classList.remove('melodic-yt-cover');
    // Keep host mounted at compliant 320x220 opacity:1 strictly behind #root (z-index: 0)
    // so Chromium/YouTube never throttle or break iframe playback on mode switches
    host.style.display = 'block';
    host.style.position = 'fixed';
    host.style.top = '0';
    host.style.left = '0';
    host.style.bottom = 'auto';
    host.style.right = 'auto';
    host.style.width = '320px';
    host.style.height = '220px';
    host.style.opacity = '1';
    host.style.pointerEvents = 'none';
    host.style.zIndex = '0';
    host.style.overflow = 'hidden';
    host.style.borderRadius = '0';
    host.style.boxShadow = 'none';
  }

  public setYtFullscreenVisible(_visible: boolean) {
    this.updateYtHostLayout();
  }

  public setOverlayHidden(_hidden: boolean) {
    this.updateYtHostLayout();
  }

  private clearYtStallCheck() {
    if (this.ytStallTimer) {
      window.clearTimeout(this.ytStallTimer);
      this.ytStallTimer = null;
    }
  }

  private scheduleYtStallCheck() {
    this.clearYtStallCheck();
    this.ytStallTimer = window.setTimeout(() => {
      if (!this.ytMode || !this.ytWantPlay || this.isPlaying) return;
      try {
        const state = this.ytPlayer?.getPlayerState?.();
        const PLAYING = window.YT?.PlayerState?.PLAYING ?? 1;
        const BUFFERING = window.YT?.PlayerState?.BUFFERING ?? 3;
        if (state !== PLAYING && state !== BUFFERING) {
          this.onYtAutoplayBlocked?.(true);
        }
      } catch {
        this.onYtAutoplayBlocked?.(true);
      }
    }, 5000);
  }

  private mountYouTubePlayer(videoId?: string) {
    if (this.ytPlayerCreating) {
      if (videoId) this.pendingYtId = videoId;
      return;
    }
    if (!window.YT?.Player) {
      if (videoId) this.pendingYtId = videoId;
      this.preloadYouTubeApi();
      return;
    }

    this.ytPlayerCreating = true;
    this.initialYtId = videoId || null;
    if (videoId) this.currentYtId = videoId;

    let host = document.getElementById('melodic-yt-host');
    if (!host) {
      host = document.createElement('div');
      host.id = 'melodic-yt-host';
      document.body.appendChild(host);
    }
    this.updateYtHostLayout();

    const isApkLocalhost =
      isAndroidApkRuntime() &&
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.protocol === 'capacitor:');

    const playerVars: Record<string, string | number> = {
      autoplay: videoId ? 1 : 0,
      playsinline: 1,
      controls: 0,
      disablekb: 1,
      fs: 0,
      iv_load_policy: 3,
      rel: 0,
      modestbranding: 1,
      enablejsapi: 1,
    };
    if (!isApkLocalhost && typeof window !== 'undefined' && window.location.origin.startsWith('http')) {
      playerVars.origin = window.location.origin;
    }

    const playerConfig: {
      height: string | number;
      width: string | number;
      videoId?: string;
      host: string;
      playerVars: Record<string, string | number>;
      events: {
        onReady: () => void;
        onStateChange: (e: { data: number }) => void;
        onError: (e: { data: number }) => void;
      };
    } = {
      height: '100%',
      width: '100%',
      host: 'https://www.youtube.com',
      playerVars,
      events: {
        onReady: () => {
          this.ytPlayerCreating = false;
          this.ytReady = true;
          this.updateYtHostLayout();
          try {
            this.ytPlayer?.unMute?.();
            this.ytPlayer?.setVolume(Math.round(this.volume * 100));
            const targetId = this.pendingYtId || this.initialYtId;
            this.pendingYtId = null;
            if (this.ytMode && targetId && targetId !== this.initialYtId) {
              this.currentYtId = targetId;
              this.ytPlayer?.loadVideoById(targetId);
            }
            if (this.ytMode && this.ytWantPlay) {
              this.ytPlayer?.playVideo();
              this.scheduleYtStallCheck();
            }
          } catch {
            // Ignore transient YT API errors
          }
        },
        onStateChange: (ev) => {
          if (!this.ytMode) return;
          const PLAYING = window.YT?.PlayerState?.PLAYING ?? 1;
          const PAUSED = window.YT?.PlayerState?.PAUSED ?? 2;
          const BUFFERING = window.YT?.PlayerState?.BUFFERING ?? 3;
          const CUED = window.YT?.PlayerState?.CUED ?? 5;
          const ENDED = window.YT?.PlayerState?.ENDED ?? 0;

          if (ev.data === PLAYING) {
            this.clearYtStallCheck();
            this.onYtAutoplayBlocked?.(false);
            try {
              this.ytPlayer?.unMute?.();
              this.ytPlayer?.setVolume(Math.round(this.volume * 100));
            } catch {
              // Ignore
            }
            this.isPlaying = true;
            this.ytDuration = this.ytPlayer?.getDuration() || 0;
            this.onPlayStateChange?.(true);
            this.syncPositionAndNative(true);
            this.startYtProgressLoop();
          } else if (ev.data === BUFFERING) {
            this.onYtAutoplayBlocked?.(false);
          } else if (ev.data === CUED) {
            if (this.ytWantPlay) {
              try {
                this.ytPlayer?.unMute?.();
                this.ytPlayer?.setVolume(Math.round(this.volume * 100));
                this.ytPlayer?.playVideo();
              } catch {
                // Ignore
              }
            }
          } else if (ev.data === PAUSED) {
            this.isPlaying = false;
            this.onPlayStateChange?.(false);
            this.syncPositionAndNative(true);
          } else if (ev.data === ENDED) {
            this.ytWantPlay = false;
            this.clearYtStallCheck();
            this.isPlaying = false;
            this.onPlayStateChange?.(false);
            this.syncPositionAndNative(true);
            this.onTrackEnd?.();
          }
        },
        onError: (ev) => {
          if (this.ytMode) {
            this.clearYtStallCheck();
            this.ytWantPlay = false;
            this.isPlaying = false;
            this.onYtAutoplayBlocked?.(false);
            this.onPlayStateChange?.(false);
            const failedId = this.currentYtId || '';
            if (this.onYtError && failedId) {
              this.onYtError(failedId, ev?.data ?? 150);
            } else {
              this.onError?.('YouTube track unavailable in embed');
            }
          }
        },
      },
    };
    if (videoId) playerConfig.videoId = videoId;
    try {
      this.ytPlayer = new window.YT.Player(host, playerConfig);
    } catch {
      this.ytPlayerCreating = false;
    }
  }

  private ensureYouTubePlayer(videoId: string) {
    this.currentYtId = videoId;
    if (this.ytReady && this.ytPlayer) {
      try {
        this.ytPlayer.unMute?.();
        this.ytPlayer.setVolume(Math.round(this.volume * 100));
        this.ytPlayer.loadVideoById(videoId);
        this.ytPlayer.playVideo();
        this.scheduleYtStallCheck();
      } catch {
        this.ytReady = false;
        this.ytPlayer = null;
        this.mountYouTubePlayer(videoId);
      }
      return;
    }
    this.pendingYtId = videoId;
    if (window.YT?.Player && !this.ytPlayerCreating) {
      this.mountYouTubePlayer(videoId);
    } else {
      this.preloadYouTubeApi();
    }
  }

  private startYtProgressLoop() {
    if (this.ytTimer) window.clearInterval(this.ytTimer);
    this.ytTimer = window.setInterval(() => {
      if (!this.ytMode || !this.ytPlayer || !this.isPlaying) return;
      try {
        const cur = this.ytPlayer.getCurrentTime() || 0;
        const dur = this.ytPlayer.getDuration() || this.ytDuration || 0;
        this.ytDuration = dur;
        this.onTimeUpdate?.(cur, dur);
      } catch {
        // Ignore transient YT state errors
      }
    }, 350);
  }

  private startYouTubeIframe(ytId: string) {
    this.audio.pause();
    this.plainAudio.pause();
    this.ytMode = true;
    this.ytWantPlay = true;
    this.isPlaying = false;
    this.ytDuration = 0;
    this.setCodec('Opus / AAC');
    this.onYtAutoplayBlocked?.(false);
    this.onYtModeChange?.(true);
    this.onPlayStateChange?.(false);
    this.onTimeUpdate?.(0, 0);
    this.updateYtHostLayout();
    this.ensureYouTubePlayer(ytId);
    this.scheduleYtStallCheck();
  }

  private playOnPlainAudio(src: string, seekTime = 0) {
    this.usingPlainAudio = true;
    this.audio.pause();
    this.plainAudio.removeAttribute('crossorigin');
    const normGain = localStorage.getItem('melodic_norm') === '1' ? 0.78 : 1.0;
    const duckGain = this.focusDucked ? 0.35 : 1.0;
    this.plainAudio.volume = this.volume * normGain * duckGain;
    this.plainAudio.src = src;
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
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onYtAutoplayBlocked?.(true);
        return;
      }
      if (this.fallbackYtIdOnStreamError) {
        const ytId = this.fallbackYtIdOnStreamError;
        this.fallbackYtIdOnStreamError = null;
        this.startYouTubeIframe(ytId);
        return;
      }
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
    if (isBackendDown()) return;
    void safeApiFetchJson<{
      contentType?: string;
      bitrateKbps?: number;
      sampleRateHz?: number;
      contentLength?: number;
    }>(`/api/audio-meta?url=${encodeURIComponent(url)}`, { timeoutMs: 2500 })
      .then((info) => {
        if (!info || seq !== this.activeLoadSeq || this.ytMode) return;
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

  private playDirectAudioUrl(src: string, explicitCodec?: string, explicitMime?: string, seq = this.activeLoadSeq) {
    this.ytMode = false;
    this.ytWantPlay = false;
    this.clearYtStallCheck();
    this.onYtAutoplayBlocked?.(false);
    this.onYtModeChange?.(false);
    this.updateYtHostLayout();
    try {
      this.ytPlayer?.pauseVideo();
    } catch {
      // Ignore
    }
    if (this.ytTimer) {
      window.clearInterval(this.ytTimer);
      this.ytTimer = null;
    }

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

    if (this.preferredDriver === 'html5') {
      this.playOnPlainAudio(src);
      return;
    }

    const canDirectCors = !isLocalOrSameOrigin && supportsDirectBrowserCors(src);
    const hasLocalLoopback = isAndroidApkRuntime() && Boolean(getCachedLocalProxyOrigin());

    if (!isLocalOrSameOrigin && !canDirectCors && !hasLocalLoopback && isBackendDown()) {
      this.playOnPlainAudio(src);
      return;
    }

    this.usingPlainAudio = false;
    this.plainAudio.pause();
    this.audio.volume = this.volume * normGain * duckGain;

    if (isLocalOrSameOrigin) {
      this.fallbackDirectUrl = src.startsWith('blob:') || isLoopbackUrl ? src : null;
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
    this.audio.play().catch((err: unknown) => {
      const name = (err as { name?: string })?.name || '';
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError') {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onYtAutoplayBlocked?.(true);
        return;
      }
      if (this.audio.src.includes('/api/audio-proxy')) {
        markBackendDown();
      }
      if (this.fallbackDirectUrl) {
        const directUrl = this.fallbackDirectUrl;
        this.fallbackDirectUrl = null;
        this.playOnPlainAudio(directUrl);
        return;
      }
      if (this.fallbackYtIdOnStreamError) {
        const ytId = this.fallbackYtIdOnStreamError;
        this.fallbackYtIdOnStreamError = null;
        this.startYouTubeIframe(ytId);
        return;
      }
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
    this.fallbackYtIdOnStreamError = null;
    this.fallbackDirectUrl = null;
    this.clearYtStallCheck();
    this.ytWantPlay = false;
    this.audio.pause();
    this.plainAudio.pause();
    try {
      this.ytPlayer?.pauseVideo();
    } catch {
      // Ignore
    }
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
          this.isPlaying = false;
          this.onPlayStateChange?.(false);
          this.onError?.('Archivo local no disponible; vuelve a vincular la carpeta');
          return;
        }
      } else {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onError?.('Archivo local no disponible; vuelve a vincular la carpeta');
        return;
      }
    }

    let resolvedCodec = meta?.codec;
    let resolvedMime = meta?.mime;

    if (targetSrc.startsWith('resolve://')) {
      const q = decodeURIComponent(targetSrc.slice('resolve://'.length));
      const fbParams = new URLSearchParams();
      if (meta?.title) fbParams.set('title', meta.title);
      else fbParams.set('title', q);
      if (meta?.artist) fbParams.set('artist', meta.artist);
      if (meta?.duration) fbParams.set('duration', String(Math.round(meta.duration)));

      const fbData = await safeApiFetchJson<{ url?: string | null }>(
        `/api/fallback-audio?${fbParams.toString()}`,
        { timeoutMs: 2400 }
      );
      if (seq !== this.activeLoadSeq) return;
      if (fbData?.url) {
        targetSrc = fbData.url;
      }

      if (targetSrc.startsWith('resolve://')) {
        const directResolved = await resolveTrackAudioClient({
          title: meta?.title || q,
          artist: meta?.artist,
          durationHint: meta?.duration,
          allowPreviewFallback: true,
        });
        if (seq !== this.activeLoadSeq) return;
        if (directResolved?.url) {
          targetSrc = directResolved.url;
          resolvedCodec = directResolved.codec;
        }
      }

      if (targetSrc.startsWith('resolve://')) {
        const searchData = await safeApiFetchJson<{ tracks?: Array<{ youtubeId?: string; src?: string }> }>(
          `/api/search?q=${encodeURIComponent(q)}`,
          { timeoutMs: 2600 }
        );
        if (seq !== this.activeLoadSeq) return;
        const hit = searchData?.tracks?.[0];
        if (hit?.youtubeId || hit?.src) {
          targetSrc = hit.youtubeId || hit.src || '';
        }
      }

      if (targetSrc.startsWith('resolve://')) {
        const directTracks = await searchMusicDirectClient(q, 5);
        if (seq !== this.activeLoadSeq) return;
        const hit = directTracks[0];
        if (hit?.src) {
          targetSrc = hit.src;
          resolvedCodec = hit.codec;
          resolvedMime = hit.mime;
        }
      }

      if (targetSrc.startsWith('resolve://') || !targetSrc) {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onError?.('Track stream not found');
        return;
      }
    }

    const ytId = extractYouTubeId(targetSrc);
    if (ytId) {
      const proxyHost = (localStorage.getItem('melodic_proxy_host') || '').trim();
      const useProxy = localStorage.getItem('melodic_use_proxy') === '1';
      // Always try direct audio stream first so playback runs in HTML5 Audio / background mode
      // with full 32-band EQ & frequency analyser; fall back to YouTube iframe if unavailable.
      const params = new URLSearchParams({ videoId: ytId });
      if (meta?.title) params.set('title', meta.title);
      if (meta?.artist) params.set('artist', meta.artist);
      if (typeof meta?.duration === 'number' && meta.duration > 0) {
        params.set('duration', String(Math.round(meta.duration)));
      }
      const ytData = await safeApiFetchJson<{ url?: string | null }>(
        `/api/yt-audio?${params.toString()}`,
        {
          headers: useProxy && proxyHost ? { 'x-proxy-host': proxyHost } : undefined,
          timeoutMs: isAndroidApkRuntime() ? 3000 : 2200,
        }
      );
      if (seq !== this.activeLoadSeq) return;
      if (ytData?.url) {
        this.fallbackYtIdOnStreamError = ytId;
        this.playDirectAudioUrl(ytData.url, resolvedCodec, resolvedMime, seq);
        return;
      }

      // Client-side direct resolution fallback when backend is down or unavailable
      const directResolved = await resolveTrackAudioClient({
        videoId: ytId,
        title: meta?.title,
        artist: meta?.artist,
        durationHint: meta?.duration,
        allowPreviewFallback: false,
      });
      if (seq !== this.activeLoadSeq) return;
      if (directResolved?.url) {
        this.fallbackYtIdOnStreamError = ytId;
        this.playDirectAudioUrl(directResolved.url, directResolved.codec, undefined, seq);
        return;
      }

      this.startYouTubeIframe(ytId);
      return;
    }

    this.playDirectAudioUrl(targetSrc, resolvedCodec, resolvedMime, seq);
  }

  public play() {
    this.unlockAudioContext();
    if (this.ytMode) {
      this.ytWantPlay = true;
      this.onYtAutoplayBlocked?.(false);
      this.updateYtHostLayout();
      if (!this.ytReady && this.currentYtId) {
        this.ensureYouTubePlayer(this.currentYtId);
        return;
      }
      try {
        this.ytPlayer?.unMute?.();
        this.ytPlayer?.setVolume(Math.round(this.volume * 100));
        this.ytPlayer?.playVideo();
        this.scheduleYtStallCheck();
      } catch {
        // Ignore
      }
      return;
    }
    this.activeHtmlAudio.play().catch(() => {
      if (!this.usingPlainAudio && this.fallbackDirectUrl) {
        const directUrl = this.fallbackDirectUrl;
        this.fallbackDirectUrl = null;
        this.playOnPlainAudio(directUrl);
      }
    });
  }

  public pause() {
    if (this.ytMode) {
      this.ytWantPlay = false;
      this.clearYtStallCheck();
      this.onYtAutoplayBlocked?.(false);
      try {
        this.ytPlayer?.pauseVideo();
      } catch {
        // Ignore
      }
      this.isPlaying = false;
      this.onPlayStateChange?.(false);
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
    if (this.ytMode) {
      this.ytPlayer?.seekTo(seconds, true);
      this.onTimeUpdate?.(seconds, this.ytDuration);
      return;
    }
    if (Number.isFinite(seconds)) {
      const el = this.activeHtmlAudio;
      el.currentTime = seconds;
      const dur = Number.isFinite(el.duration) ? el.duration : 0;
      this.onTimeUpdate?.(seconds, dur);
    }
  }

  public getCurrentTime(): number {
    if (this.ytMode) {
      try {
        return this.ytPlayer?.getCurrentTime() || 0;
      } catch {
        return 0;
      }
    }
    return this.activeHtmlAudio.currentTime || 0;
  }

  public getDuration(): number {
    if (this.ytMode) {
      return this.ytDuration || 0;
    }
    const el = this.activeHtmlAudio;
    return Number.isFinite(el.duration) ? el.duration : 0;
  }

  public setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    const normGain = localStorage.getItem('melodic_norm') === '1' ? 0.78 : 1.0;
    const duckGain = this.focusDucked ? 0.35 : 1.0;
    this.audio.volume = this.volume * normGain * duckGain;
    this.plainAudio.volume = this.volume * normGain * duckGain;
    try {
      this.ytPlayer?.setVolume(Math.round(this.volume * 100));
    } catch {
      // Ignore
    }
  }

  public getVolume(): number {
    return this.volume;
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
    if (!this.ytMode && !this.usingPlainAudio && this.analyser && this.freqBuffer) {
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
