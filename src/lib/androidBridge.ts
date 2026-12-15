import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';

export const DEFAULT_APK_API_ORIGIN =
  'https://ais-pre-2bkxcxwe4i64hgith5f5mc-585583281521.europe-west2.run.app';

const API_ORIGIN_KEY = 'melodic_api_origin';
let bridgeInitialized = false;
let notifPermissionRequested = false;

export type NativeMediaActionType = 'play' | 'pause' | 'next' | 'prev' | 'seek' | 'duck' | 'unduck';

export interface NativeMediaActionEvent {
  action: NativeMediaActionType;
  position?: number;
}

export interface NativePlaybackPayload {
  title: string;
  artist: string;
  album: string;
  cover: string;
  isPlaying: boolean;
  duration: number;
  position: number;
}

interface MelodicAudioNativePlugin {
  ensureNotificationPermission(): Promise<{ granted?: boolean }>;
  updatePlayback(options: NativePlaybackPayload): Promise<void>;
  stopPlayback(): Promise<void>;
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (event: NativeMediaActionEvent) => void
  ): Promise<PluginListenerHandle>;
}

const MelodicAudio = registerPlugin<MelodicAudioNativePlugin>('MelodicAudio');

export function isAndroidApkRuntime(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (Capacitor.isNativePlatform() || Capacitor.getPlatform() === 'android') {
      return true;
    }
  } catch {
    // Ignore Capacitor detection fallback errors in plain browser
  }
  const { protocol, hostname, port } = window.location;
  if (protocol === 'capacitor:' || protocol === 'file:') return true;
  if (hostname === 'localhost' && !port && protocol === 'https:') return true;
  return false;
}

export function normalizeOriginUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

export function getAndroidApiOrigin(): string {
  try {
    const saved = localStorage.getItem(API_ORIGIN_KEY);
    if (saved) {
      const normalized = normalizeOriginUrl(saved);
      if (normalized) return normalized;
    }
  } catch {
    // Ignore storage read errors
  }
  const envOrigin =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_ORIGIN
      ? normalizeOriginUrl(String(import.meta.env.VITE_API_ORIGIN))
      : '';
  return envOrigin || DEFAULT_APK_API_ORIGIN;
}

export function setAndroidApiOrigin(url: string): string {
  const normalized = normalizeOriginUrl(url);
  try {
    if (normalized) {
      localStorage.setItem(API_ORIGIN_KEY, normalized);
    } else {
      localStorage.removeItem(API_ORIGIN_KEY);
    }
  } catch {
    // Ignore storage write errors
  }
  return getAndroidApiOrigin();
}

export function resolveBackendUrl(path: string): string {
  if (!path.startsWith('/api/')) return path;
  if (!isAndroidApkRuntime()) return path;
  return `${getAndroidApiOrigin()}${path}`;
}

export function requestNativeNotificationPermission(): void {
  if (notifPermissionRequested || !isAndroidApkRuntime()) return;
  notifPermissionRequested = true;
  try {
    void MelodicAudio.ensureNotificationPermission().catch(() => {});
  } catch {
    // Ignore when plugin is unavailable
  }
}

export function syncNativeBackgroundPlayback(payload: NativePlaybackPayload): void {
  if (!isAndroidApkRuntime()) return;
  try {
    void MelodicAudio.updatePlayback(payload).catch(() => {});
  } catch {
    // Ignore when native plugin is unavailable
  }
}

export function stopNativeBackgroundPlayback(): void {
  if (!isAndroidApkRuntime()) return;
  try {
    void MelodicAudio.stopPlayback().catch(() => {});
  } catch {
    // Ignore when native plugin is unavailable
  }
}

export function onNativeMediaAction(listener: (event: NativeMediaActionEvent) => void): () => void {
  if (!isAndroidApkRuntime()) return () => {};
  let handle: PluginListenerHandle | null = null;
  let cancelled = false;
  try {
    void MelodicAudio.addListener('mediaAction', (ev) => {
      if (!cancelled) listener(ev);
    })
      .then((h) => {
        if (cancelled) {
          void h.remove();
        } else {
          handle = h;
        }
      })
      .catch(() => {});
  } catch {
    // Ignore on web
  }
  return () => {
    cancelled = true;
    if (handle) {
      void handle.remove().catch(() => {});
      handle = null;
    }
  };
}

export function initAndroidBridge(): void {
  if (typeof window === 'undefined' || bridgeInitialized) return;
  bridgeInitialized = true;

  const isApk = isAndroidApkRuntime();
  document.documentElement.dataset.runtime = isApk ? 'android-apk' : 'web';

  if (!isApk) return;

  const nativeFetch = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === 'string' && input.startsWith('/api/')) {
      return nativeFetch(resolveBackendUrl(input), init);
    }
    if (input instanceof URL && input.origin === window.location.origin && input.pathname.startsWith('/api/')) {
      const rewritten = `${getAndroidApiOrigin()}${input.pathname}${input.search}`;
      return nativeFetch(rewritten, init);
    }
    if (input instanceof Request) {
      try {
        const parsed = new URL(input.url);
        if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
          const rewritten = `${getAndroidApiOrigin()}${parsed.pathname}${parsed.search}`;
          return nativeFetch(new Request(rewritten, input), init);
        }
      } catch {
        // Fallback to native fetch
      }
    }
    return nativeFetch(input, init);
  };
}
