import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import type { Track } from '../types';

export const DEFAULT_APK_API_ORIGIN =
  'https://ais-pre-5iiq3hy7meto7mln3q3zhw-1041445951080.europe-west2.run.app';

const API_ORIGIN_KEY = 'melodic_api_origin';
let bridgeInitialized = false;
let notifPermissionRequested = false;
let cachedLoopbackOrigin = '';
let loopbackOriginPromise: Promise<string> | null = null;
let remoteApiBackoffUntil = 0;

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

export interface AndroidScannedTrack {
  id: string;
  mediaStoreId?: number;
  title: string;
  artist: string;
  album: string;
  duration: number;
  mime: string;
  fileSize?: number;
  fileName?: string;
  folder?: string;
  relativePath?: string;
  year?: string;
  storageUri: string;
  src: string;
  cover?: string;
}

interface MelodicAudioNativePlugin {
  openYouTube(options: { videoId: string }): Promise<void>;
  ensureNotificationPermission(): Promise<{ granted?: boolean }>;
  checkAudioPermission(): Promise<{ granted?: boolean }>;
  ensureAudioPermission(): Promise<{ granted?: boolean }>;
  getLocalProxyOrigin(): Promise<{ origin?: string }>;
  scanDeviceAudio(options?: { requestPermission?: boolean }): Promise<{
    granted?: boolean;
    proxyOrigin?: string;
    tracks?: AndroidScannedTrack[];
  }>;
  apiRequest(options: {
    path: string;
    method?: string;
    headers?: Record<string, string>;
    body?: string;
  }): Promise<{ status: number; body: string }>;
  updatePlayback(options: NativePlaybackPayload): Promise<void>;
  stopPlayback(): Promise<void>;
  addListener(
    eventName: 'mediaAction',
    listenerFunc: (event: NativeMediaActionEvent) => void
  ): Promise<PluginListenerHandle>;
}

const MelodicAudio = registerPlugin<MelodicAudioNativePlugin>('MelodicAudio');

export async function openYouTubeVideo(videoId: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{11}$/.test(videoId)) throw new Error('Invalid YouTube video ID');
  if (isAndroidApkRuntime()) {
    await MelodicAudio.openYouTube({ videoId });
  } else {
    const opened = window.open(`https://www.youtube.com/watch?v=${videoId}`, '_blank');
    if (!opened) throw new Error('YouTube window was blocked');
    opened.opener = null;
  }
}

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

export function hasCustomAndroidApiOrigin(): boolean {
  try {
    return Boolean(localStorage.getItem(API_ORIGIN_KEY)?.trim());
  } catch {
    return false;
  }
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
  remoteApiBackoffUntil = 0;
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

export function getCachedLocalProxyOrigin(): string {
  return cachedLoopbackOrigin;
}

export async function ensureLocalProxyOrigin(): Promise<string> {
  if (!isAndroidApkRuntime()) return '';
  if (cachedLoopbackOrigin) return cachedLoopbackOrigin;
  if (!loopbackOriginPromise) {
    loopbackOriginPromise = MelodicAudio.getLocalProxyOrigin()
      .then((res) => {
        const origin = String(res?.origin || '').trim().replace(/\/+$/, '');
        if (origin) cachedLoopbackOrigin = origin;
        return cachedLoopbackOrigin;
      })
      .catch(() => '')
      .finally(() => {
        loopbackOriginPromise = null;
      });
  }
  return loopbackOriginPromise;
}

export async function resolveAndroidMediaStoreUrl(uri: string): Promise<string | null> {
  if (!isAndroidApkRuntime() || !uri.startsWith('mediastore://')) return null;
  const mediaId = decodeURIComponent(uri.slice('mediastore://'.length)).trim();
  if (!mediaId) return null;
  const origin = await ensureLocalProxyOrigin();
  if (!origin) return null;
  return `${origin}/local-media?id=${encodeURIComponent(mediaId)}`;
}

export function resolveBackendUrl(path: string): string {
  if (!path.startsWith('/api/')) return path;
  if (!isAndroidApkRuntime()) return path;
  if (cachedLoopbackOrigin && path.startsWith('/api/audio-proxy?')) {
    return `${cachedLoopbackOrigin}/proxy?${path.slice('/api/audio-proxy?'.length)}`;
  }
  return `${getAndroidApiOrigin()}${path}`;
}

export function hasConfiguredRemoteApiOrigin(): boolean {
  if (hasCustomAndroidApiOrigin()) return true;
  try {
    const envOrigin =
      typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_ORIGIN
        ? normalizeOriginUrl(String(import.meta.env.VITE_API_ORIGIN))
        : '';
    return Boolean(envOrigin && envOrigin !== DEFAULT_APK_API_ORIGIN);
  } catch {
    return false;
  }
}

export async function resolveProxyAudioUrl(rawAudioUrl: string): Promise<string> {
  if (!isAndroidApkRuntime()) {
    return `/api/audio-proxy?url=${encodeURIComponent(rawAudioUrl)}`;
  }
  const localOrigin = await ensureLocalProxyOrigin();
  if (localOrigin) {
    return `${localOrigin}/proxy?url=${encodeURIComponent(rawAudioUrl)}`;
  }
  return `${getAndroidApiOrigin()}/api/audio-proxy?url=${encodeURIComponent(rawAudioUrl)}`;
}

export async function checkAndroidAudioPermission(): Promise<boolean> {
  if (!isAndroidApkRuntime()) return false;
  try {
    const res = await MelodicAudio.checkAudioPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function ensureAndroidAudioPermission(): Promise<boolean> {
  if (!isAndroidApkRuntime()) return false;
  try {
    const res = await MelodicAudio.ensureAudioPermission();
    return Boolean(res?.granted);
  } catch {
    return false;
  }
}

export async function scanAndroidDeviceAudio(opts?: {
  requestPermission?: boolean;
}): Promise<{ granted: boolean; tracks: Track[]; proxyOrigin: string }> {
  if (!isAndroidApkRuntime()) {
    return { granted: false, tracks: [], proxyOrigin: '' };
  }
  try {
    const res = await MelodicAudio.scanDeviceAudio({
      requestPermission: opts?.requestPermission ?? true,
    });
    const proxyOrigin = String(res?.proxyOrigin || '').trim().replace(/\/+$/, '');
    if (proxyOrigin) cachedLoopbackOrigin = proxyOrigin;
    const rawTracks = Array.isArray(res?.tracks) ? res.tracks : [];
    const tracks: Track[] = rawTracks.map((item) => ({
      id: item.id,
      title: item.title || item.fileName || 'Audio',
      artist: item.artist || 'Archivo local',
      album: item.album || item.folder || 'Music',
      folder: item.folder || 'Music',
      relativePath: item.relativePath || item.fileName || '',
      fileName: item.fileName || '',
      fileSize: item.fileSize || 0,
      year: item.year,
      platform: 'local',
      src: item.src || item.storageUri,
      storageUri: item.storageUri,
      mime: item.mime || 'audio/*',
      cover: item.cover || undefined,
      duration: Number(item.duration) || 0,
      addedAt: Date.now(),
    }));
    return {
      granted: Boolean(res?.granted),
      tracks,
      proxyOrigin,
    };
  } catch {
    return { granted: false, tracks: [], proxyOrigin: cachedLoopbackOrigin };
  }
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

function normalizeHeadersRecord(raw?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!raw) return out;
  if (raw instanceof Headers) {
    raw.forEach((v, k) => {
      out[k] = v;
    });
    return out;
  }
  if (Array.isArray(raw)) {
    raw.forEach(([k, v]) => {
      out[k] = v;
    });
    return out;
  }
  Object.entries(raw).forEach(([k, v]) => {
    if (v !== undefined) out[k] = String(v);
  });
  return out;
}

async function callNativeApiFallback(
  pathWithQuery: string,
  init?: RequestInit
): Promise<Response | null> {
  try {
    if (init?.signal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }
    const method = (init?.method || 'GET').toUpperCase();
    const headers = normalizeHeadersRecord(init?.headers);
    const body = typeof init?.body === 'string' ? init.body : '';
    const request = MelodicAudio.apiRequest({
      path: pathWithQuery,
      method,
      headers,
      body,
    });
    const signal = init?.signal;
    const res = signal
      ? await new Promise<Awaited<typeof request>>((resolve, reject) => {
          const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
          signal.addEventListener('abort', onAbort, { once: true });
          if (signal.aborted) onAbort();
          request.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
        })
      : await request;
    return new Response(res.body || '{}', {
      status: res.status || 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    if ((err as { name?: string })?.name === 'AbortError') {
      throw err;
    }
    return null;
  }
}

export function initAndroidBridge(): void {
  if (typeof window === 'undefined' || bridgeInitialized) return;
  bridgeInitialized = true;

  const isApk = isAndroidApkRuntime();
  document.documentElement.dataset.runtime = isApk ? 'android-apk' : 'web';

  if (!isApk) return;

  void ensureLocalProxyOrigin();

  const nativeFetch = window.fetch.bind(window);
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    let apiPath = '';
    if (typeof input === 'string' && input.startsWith('/api/')) {
      apiPath = input;
    } else if (
      input instanceof URL &&
      input.origin === window.location.origin &&
      input.pathname.startsWith('/api/')
    ) {
      apiPath = `${input.pathname}${input.search}`;
    } else if (input instanceof Request) {
      try {
        const parsed = new URL(input.url);
        if (parsed.origin === window.location.origin && parsed.pathname.startsWith('/api/')) {
          apiPath = `${parsed.pathname}${parsed.search}`;
        }
      } catch {
        // Fallback to native fetch
      }
    }

    if (!apiPath) {
      return nativeFetch(input, init);
    }

    // Route binary streaming proxy through the local Android loopback server
    if (apiPath.startsWith('/api/audio-proxy')) {
      const localOrigin = cachedLoopbackOrigin || (await ensureLocalProxyOrigin());
      if (localOrigin && apiPath.startsWith('/api/audio-proxy?')) {
        return nativeFetch(`${localOrigin}/proxy?${apiPath.slice('/api/audio-proxy?'.length)}`, init);
      }
      return nativeFetch(resolveBackendUrl(apiPath), init);
    }

    // Only attempt remote server when the user explicitly configured a custom backend URL
    const useConfiguredRemote = hasConfiguredRemoteApiOrigin();
    if (useConfiguredRemote && Date.now() >= remoteApiBackoffUntil) {
      const targetUrl = `${getAndroidApiOrigin()}${apiPath}`;
      const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
      const timer = controller ? window.setTimeout(() => controller.abort(), 4500) : null;
      try {
        const mergedSignal = init?.signal || controller?.signal;
        const remoteResp = await nativeFetch(targetUrl, {
          ...(init || {}),
          signal: mergedSignal,
        });
        const contentType = remoteResp.headers.get('content-type') || '';
        if (remoteResp.ok && contentType.toLowerCase().includes('application/json')) {
          return remoteResp;
        }
        remoteApiBackoffUntil = Date.now() + 30_000;
      } catch {
        if (init?.signal?.aborted) {
          throw new DOMException('Aborted', 'AbortError');
        }
        remoteApiBackoffUntil = Date.now() + 30_000;
      } finally {
        if (timer) window.clearTimeout(timer);
      }
    }

    const nativeResp = await callNativeApiFallback(apiPath, init);
    if (nativeResp) return nativeResp;

    return new Response(JSON.stringify({ tracks: [], url: null, cover: null }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  };
}
