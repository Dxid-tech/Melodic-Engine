import type { RemoteCollection, Track } from '../types';

const COOKIE_KEY = 'melodic_ytm_cookie';

export const loadYtmCookie = (): string => {
  try {
    return localStorage.getItem(COOKIE_KEY) || '';
  } catch {
    return '';
  }
};

export const saveYtmCookie = (cookie: string) => {
  try {
    if (cookie) localStorage.setItem(COOKIE_KEY, cookie);
    else localStorage.removeItem(COOKIE_KEY);
  } catch {
    // Ignore storage errors
  }
};

async function call<T>(cookie: string, type: 'playlists' | 'artists' | 'songs'): Promise<T> {
  const res = await Promise.race([
    fetch('/api/ytm-library', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ cookie, type }),
    }),
    new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error('timeout')), type === 'songs' ? 240000 : 45000)),
  ]);
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export interface YtmLibrarySnapshot {
  playlists: RemoteCollection[];
  artists: RemoteCollection[];
  songs: Track[];
  errors: string[];
}

export const normalizeCookie = (raw: string): string =>
  raw
    .replace(/^\s*cookie\s*:\s*/i, '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/^["']|["']$/g, '')
    .trim();

export async function fetchYtmLibrary(rawCookie: string): Promise<YtmLibrarySnapshot> {
  const cookie = normalizeCookie(rawCookie);
  const errors: string[] = [];
  const safe = async <T>(label: string, fn: () => Promise<T>, fallback: T): Promise<T> => {
    try {
      return await fn();
    } catch (err) {
      errors.push(`${label}: ${err instanceof Error ? err.message : 'error'}`);
      return fallback;
    }
  };
  const [playlists, artists, songs] = await Promise.all([
    safe('playlists', async () => (await call<{ items: RemoteCollection[] }>(cookie, 'playlists')).items || [], []),
    safe('artists', async () => (await call<{ items: RemoteCollection[] }>(cookie, 'artists')).items || [], []),
    safe('songs', async () => (await call<{ tracks: Track[] }>(cookie, 'songs')).tracks || [], []),
  ]);
  return { playlists, artists, songs, errors };
}

export const YTM_STATUS_KEY = 'melodic_ytm_status';
