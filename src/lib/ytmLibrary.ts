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
  const res = await fetch('/api/ytm-library', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ cookie, type }),
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

export interface YtmLibrarySnapshot {
  playlists: RemoteCollection[];
  artists: RemoteCollection[];
  songs: Track[];
}

export async function fetchYtmLibrary(cookie: string): Promise<YtmLibrarySnapshot> {
  const [playlists, artists, songs] = await Promise.all([
    call<{ items: RemoteCollection[] }>(cookie, 'playlists'),
    call<{ items: RemoteCollection[] }>(cookie, 'artists'),
    call<{ tracks: Track[] }>(cookie, 'songs').catch(() => ({ tracks: [] as Track[] })),
  ]);
  return { playlists: playlists.items || [], artists: artists.items || [], songs: songs.tracks || [] };
}
