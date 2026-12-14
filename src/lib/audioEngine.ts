import type { EqPresetId } from '../types';
import { extractYouTubeId } from './importers';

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

export const EQ_FREQUENCIES = [60, 230, 910, 3600, 14000] as const;

export const EQ_PRESETS: Record<EqPresetId, number[]> = {
  flat: [0, 0, 0, 0, 0],
  bass: [6, 4, 1, 0, -2],
  pop: [-1, 2, 4, 2, -1],
  rock: [5, 3, -1, 3, 5],
  electronic: [5, 3, 0, 2, 4],
  vocal: [-2, 0, 5, 3, 0],
  jazz: [3, 2, 0, 2, 3],
  custom: [0, 0, 0, 0, 0],
};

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
  private analyser: AnalyserNode | null = null;
  private freqBuffer: Uint8Array | null = null;
  private webAudioFailed = false;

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
  private fallbackYtIdOnStreamError: string | null = null;
  private remoteContentLength = 0;

  public onPlayStateChange?: (playing: boolean) => void;
  public onTimeUpdate?: (current: number, duration: number) => void;
  public onTrackEnd?: () => void;
  public onNextTrackAction?: () => void;
  public onPrevTrackAction?: () => void;
  public onError?: (msg: string) => void;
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
      this.customGains =
        Array.isArray(savedGains) && savedGains.length === 5 ? savedGains : [...EQ_PRESETS[this.currentPreset]];
    } catch {
      this.customGains = [0, 0, 0, 0, 0];
    }

    this.bindHtmlAudioEvents();
    this.setupMediaSessionHandlers();
    this.preloadYouTubeApi();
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
        if (!isPlain && this.audioCtx?.state === 'suspended') {
          const playSeq = this.activeLoadSeq;
          this.audioCtx.resume().catch(() => {});
          window.setTimeout(() => {
            if (
              playSeq === this.activeLoadSeq &&
              !this.ytMode &&
              !this.usingPlainAudio &&
              !el.paused &&
              this.audioCtx?.state === 'suspended'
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
      if (!this.ytMode && this.usingPlainAudio === isPlain && this.remoteContentLength > 0) {
        const dur = Number.isFinite(el.duration) ? el.duration : 0;
        if (dur > 1 && this.currentCodec && !this.currentCodec.includes('kbps')) {
          const kbps = Math.round((this.remoteContentLength * 8) / 1000 / dur);
          if (kbps >= 32 && kbps <= 2000) {
            this.setCodec(`${this.currentCodec} · ${kbps} kbps`);
          }
        }
      }
    });
    el.addEventListener('pause', () => {
      if (!this.ytMode && this.usingPlainAudio === isPlain) {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
      }
    });
    el.addEventListener('ended', () => {
      if (!this.ytMode && this.usingPlainAudio === isPlain) {
        this.isPlaying = false;
        this.onPlayStateChange?.(false);
        this.onTrackEnd?.();
      }
    });
    el.addEventListener('timeupdate', () => {
      if (!this.ytMode && this.usingPlainAudio === isPlain) {
        const dur = Number.isFinite(el.duration) ? el.duration : 0;
        this.onTimeUpdate?.(el.currentTime || 0, dur);
      }
    });
    el.addEventListener('error', () => {
      if (this.ytMode || this.usingPlainAudio !== isPlain || !el.src) return;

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

      this.isPlaying = false;
      this.onPlayStateChange?.(false);
      if (el.src.startsWith('blob:')) {
        this.onError?.('Archivo local expirado; vuelve a importarlo');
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
      try {
        navigator.mediaSession.setActionHandler('play', () => this.play());
        navigator.mediaSession.setActionHandler('pause', () => this.pause());
        navigator.mediaSession.setActionHandler('nexttrack', () => this.onNextTrackAction?.());
        navigator.mediaSession.setActionHandler('previoustrack', () => this.onPrevTrackAction?.());
      } catch {
        // Ignore unsupported actions
      }
    }
  }

  public setMediaSessionEnabled(enabled: boolean) {
    this.mediaSessionEnabled = enabled;
    if (enabled) {
      this.setupMediaSessionHandlers();
      return;
    }
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    try {
      for (const action of ['play', 'pause', 'nexttrack', 'previoustrack'] as const) {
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
      this.sourceNode = this.audioCtx.createMediaElementSource(this.audio);
      this.preampNode = this.audioCtx.createGain();
      this.preampNode.gain.value = Math.pow(10, this.preampDb / 20);

      this.filters = EQ_FREQUENCIES.map((freq, idx) => {
        const f = this.audioCtx!.createBiquadFilter();
        f.type = idx === 0 ? 'lowshelf' : idx === EQ_FREQUENCIES.length - 1 ? 'highshelf' : 'peaking';
        f.frequency.value = freq;
        f.Q.value = 1.1;
        f.gain.value = this.eqEnabled ? this.customGains[idx] || 0 : 0;
        return f;
      });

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
      prev.connect(this.analyser);
      this.analyser.connect(this.audioCtx.destination);
    } catch {
      this.webAudioFailed = true;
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
    }, 1800);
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
      playerVars: {
        autoplay: videoId ? 1 : 0,
        playsinline: 1,
        controls: 0,
        disablekb: 1,
        fs: 0,
        iv_load_policy: 3,
        rel: 0,
        modestbranding: 1,
        enablejsapi: 1,
        origin: window.location.origin,
      },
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
          } else if (ev.data === ENDED) {
            this.ytWantPlay = false;
            this.clearYtStallCheck();
            this.isPlaying = false;
            this.onPlayStateChange?.(false);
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
    this.ytPlayer = new window.YT.Player(host, playerConfig);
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
    const normGain = localStorage.getItem('melodic_norm') === '1' ? 0.78 : 1.0;
    this.plainAudio.volume = this.volume * normGain;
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
    fetch(`/api/audio-meta?url=${encodeURIComponent(url)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((info: { contentType?: string; bitrateKbps?: number; sampleRateHz?: number; contentLength?: number } | null) => {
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

    const isLocalOrSameOrigin =
      src.startsWith('blob:') ||
      src.startsWith('data:') ||
      src.startsWith('/') ||
      (typeof window !== 'undefined' && src.startsWith(window.location.origin));

    const normGain = localStorage.getItem('melodic_norm') === '1' ? 0.78 : 1.0;
    this.usingPlainAudio = false;
    this.plainAudio.pause();
    this.audio.volume = this.volume * normGain;

    if (isLocalOrSameOrigin) {
      this.fallbackDirectUrl = null;
      this.audio.crossOrigin = null;
      this.audio.src = src;
    } else {
      this.fallbackDirectUrl = src;
      this.audio.crossOrigin = 'anonymous';
      this.audio.src = `/api/audio-proxy?url=${encodeURIComponent(src)}`;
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
    meta?: { title?: string; artist?: string; cover?: string; album?: string; codec?: string; mime?: string }
  ) {
    const seq = ++this.activeLoadSeq;
    this.fallbackYtIdOnStreamError = null;
    this.fallbackDirectUrl = null;
    this.unlockAudioContext();

    if (typeof navigator !== 'undefined' && 'mediaSession' in navigator && meta) {
      try {
        navigator.mediaSession.metadata = new MediaMetadata({
          title: meta.title || 'Melodic',
          artist: meta.artist || '',
          album: meta.album || '',
          artwork: meta.cover ? [{ src: meta.cover, sizes: '1080x1080', type: 'image/jpeg' }] : [],
        });
      } catch {
        // Ignore MediaMetadata errors
      }
    }

    let targetSrc = srcOrId;
    if (targetSrc.startsWith('resolve://')) {
      const q = decodeURIComponent(targetSrc.slice('resolve://'.length));
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(q)}`);
        if (seq !== this.activeLoadSeq) return;
        if (res.ok) {
          const data = (await res.json()) as { tracks?: Array<{ youtubeId?: string; src?: string }> };
          const hit = data.tracks?.[0];
          if (hit?.youtubeId || hit?.src) {
            targetSrc = hit.youtubeId || hit.src || '';
          }
        }
      } catch {
        if (seq !== this.activeLoadSeq) return;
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
      if (useProxy && proxyHost) {
        try {
          const res = await fetch(`/api/yt-audio?videoId=${encodeURIComponent(ytId)}`, {
            headers: { 'x-proxy-host': proxyHost },
          });
          if (seq !== this.activeLoadSeq) return;
          if (res.ok) {
            const data = (await res.json()) as { url?: string | null };
            if (data.url) {
              this.fallbackYtIdOnStreamError = ytId;
              this.playDirectAudioUrl(data.url, undefined, undefined, seq);
              return;
            }
          }
        } catch {
          if (seq !== this.activeLoadSeq) return;
        }
      }

      this.startYouTubeIframe(ytId);
      return;
    }

    this.playDirectAudioUrl(targetSrc, meta?.codec, meta?.mime, seq);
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
    this.audio.volume = this.volume * normGain;
    this.plainAudio.volume = this.volume * normGain;
    try {
      this.ytPlayer?.setVolume(Math.round(this.volume * 100));
    } catch {
      // Ignore
    }
  }

  public getVolume(): number {
    return this.volume;
  }

  public setEqEnabled(enabled: boolean) {
    this.eqEnabled = enabled;
    localStorage.setItem('melodic_eq_enabled', enabled ? '1' : '0');
    this.filters.forEach((f, idx) => {
      f.gain.value = enabled ? this.customGains[idx] || 0 : 0;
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
      f.gain.value = this.eqEnabled ? this.customGains[idx] || 0 : 0;
    });
  }

  public setBandGain(bandIndex: number, db: number) {
    this.customGains[bandIndex] = db;
    this.currentPreset = 'custom';
    localStorage.setItem('melodic_eq_preset', 'custom');
    localStorage.setItem('melodic_eq_gains', JSON.stringify(this.customGains));
    if (this.filters[bandIndex]) {
      this.filters[bandIndex].gain.value = this.eqEnabled ? db : 0;
    }
  }

  public setPreampDb(db: number) {
    this.preampDb = db;
    localStorage.setItem('melodic_eq_preamp', String(db));
    if (this.preampNode) {
      this.preampNode.gain.value = Math.pow(10, db / 20);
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
