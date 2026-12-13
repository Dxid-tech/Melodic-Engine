import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import type { Playlist, Track } from '../types';

export const YOUTUBE_SCOPES = ['https://www.googleapis.com/auth/youtube.readonly'] as const;

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
YOUTUBE_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

let isSigningIn = false;
let cachedAccessToken: string | null = null;

export class YouTubeApiError extends Error {
  status: number;
  reason: string;

  constructor(status: number, reason: string, message: string) {
    super(message);
    this.status = status;
    this.reason = reason;
  }
}

async function parseYtApiError(res: Response, fallbackMsg: string): Promise<YouTubeApiError> {
  try {
    const json = (await res.json()) as {
      error?: {
        message?: string;
        errors?: Array<{ reason?: string; message?: string }>;
      };
    };
    const reason = json?.error?.errors?.[0]?.reason || '';
    const msg = json?.error?.message || fallbackMsg;
    return new YouTubeApiError(res.status, reason, msg);
  } catch {
    return new YouTubeApiError(res.status, '', fallbackMsg);
  }
}

export function initYouTubeAuth(
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthCleared?: () => void
) {
  getRedirectResult(auth)
    .then((result) => {
      if (result?.user) {
        const credential = GoogleAuthProvider.credentialFromResult(result);
        if (credential?.accessToken) {
          cachedAccessToken = credential.accessToken;
          onAuthSuccess?.(result.user, cachedAccessToken);
        }
      }
    })
    .catch(() => {
      // Ignore redirect init errors
    });

  return onAuthStateChanged(auth, (user) => {
    if (user && cachedAccessToken) {
      onAuthSuccess?.(user, cachedAccessToken);
    } else if (!user || !isSigningIn) {
      if (!user) cachedAccessToken = null;
      if (!cachedAccessToken) onAuthCleared?.();
    }
  });
}

export async function signInWithYouTubeGoogle(): Promise<{
  user: User;
  accessToken: string;
} | null> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('No access token returned from Google sign-in');
    }
    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code || '';
    const inIframe = typeof window !== 'undefined' && window.self !== window.top;
    if (
      !inIframe &&
      (code === 'auth/popup-blocked' || code === 'auth/operation-not-supported-in-this-environment')
    ) {
      await signInWithRedirect(auth, provider);
      return null;
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
}

export async function signOutYouTubeGoogle(): Promise<void> {
  cachedAccessToken = null;
  await signOut(auth);
}

export function getYouTubeAccessToken(): string | null {
  return cachedAccessToken;
}

export function getCurrentFirebaseUser(): User | null {
  return auth.currentUser;
}

interface YtThumbnailSet {
  maxres?: { url?: string };
  standard?: { url?: string };
  high?: { url?: string };
  medium?: { url?: string };
}

function pickBestYtThumb(thumbnails?: YtThumbnailSet, videoId?: string): string {
  const url =
    thumbnails?.maxres?.url ||
    thumbnails?.standard?.url ||
    thumbnails?.high?.url ||
    thumbnails?.medium?.url;
  if (url) return url;
  return videoId ? `https://i.ytimg.com/vi/${videoId}/maxresdefault.jpg` : '';
}

interface YtApiPlaylist {
  id?: string;
  snippet?: {
    title?: string;
    description?: string;
  };
}

interface YtApiPlaylistItem {
  snippet?: {
    title?: string;
    videoOwnerChannelTitle?: string;
    channelTitle?: string;
    resourceId?: { videoId?: string };
    thumbnails?: YtThumbnailSet;
  };
}

interface YtApiVideo {
  id?: string | { videoId?: string };
  snippet?: {
    title?: string;
    channelTitle?: string;
    thumbnails?: YtThumbnailSet;
  };
}

export async function fetchYouTubePlaylistItemsWithToken(
  playlistId: string,
  token: string,
  playlistTitle = 'YouTube'
): Promise<Track[]> {
  const tracks: Track[] = [];
  const seen = new Set<string>();
  let pageToken = '';

  do {
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const url = `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${encodeURIComponent(
      playlistId
    )}${pageParam}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw await parseYtApiError(res, `YouTube API error ${res.status}`);
    const data = (await res.json()) as { items?: YtApiPlaylistItem[]; nextPageToken?: string };
    for (const item of data.items || []) {
      const videoId = item.snippet?.resourceId?.videoId;
      if (!videoId || seen.has(videoId)) continue;
      const title = item.snippet?.title || `Track ${videoId}`;
      if (title === 'Deleted video' || title === 'Private video') continue;
      seen.add(videoId);
      tracks.push({
        id: `yt_${videoId}`,
        title,
        artist: item.snippet?.videoOwnerChannelTitle || item.snippet?.channelTitle || 'YouTube',
        album: playlistTitle,
        platform: 'youtube',
        youtubeId: videoId,
        src: videoId,
        cover: pickBestYtThumb(item.snippet?.thumbnails, videoId),
        duration: 0,
      });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return tracks;
}

export async function fetchMyYouTubePlaylistsWithToken(token: string): Promise<Playlist[]> {
  const playlists: Playlist[] = [];
  let pageToken = '';

  do {
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/playlists?part=snippet,contentDetails&mine=true&maxResults=50${pageParam}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) throw await parseYtApiError(res, `YouTube playlists error ${res.status}`);
    const data = (await res.json()) as { items?: YtApiPlaylist[]; nextPageToken?: string };

    for (const pl of data.items || []) {
      if (!pl.id) continue;
      const title = pl.snippet?.title || 'YouTube Playlist';
      let tracks: Track[] = [];
      try {
        tracks = await fetchYouTubePlaylistItemsWithToken(pl.id, token, title);
      } catch {
        tracks = [];
      }
      playlists.push({
        id: `yt_mypl_${pl.id}`,
        name: title,
        desc: pl.snippet?.description || '',
        tracks,
        created: Date.now(),
      });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  return playlists;
}

export async function fetchMyYouTubeLikedWithToken(token: string): Promise<Track[]> {
  const tracks: Track[] = [];
  const seen = new Set<string>();
  let pageToken = '';
  let firstResOk = false;
  let firstErrorRes: Response | null = null;

  do {
    const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
    const res = await fetch(
      `https://www.googleapis.com/youtube/v3/videos?part=snippet&myRating=like&maxResults=50${pageParam}`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    if (!res.ok) {
      if (!firstResOk) firstErrorRes = res;
      break;
    }
    firstResOk = true;
    const data = (await res.json()) as { items?: YtApiVideo[]; nextPageToken?: string };
    for (const item of data.items || []) {
      const videoId = typeof item.id === 'string' ? item.id : item.id?.videoId;
      if (!videoId || seen.has(videoId)) continue;
      seen.add(videoId);
      tracks.push({
        id: `yt_${videoId}`,
        title: item.snippet?.title || `Track ${videoId}`,
        artist: item.snippet?.channelTitle || 'YouTube',
        album: 'YouTube Liked',
        platform: 'youtube',
        youtubeId: videoId,
        src: videoId,
        cover: pickBestYtThumb(item.snippet?.thumbnails, videoId),
        duration: 0,
      });
    }
    pageToken = data.nextPageToken || '';
  } while (pageToken);

  if (tracks.length > 0) return tracks;

  // Fallback: inspect channel's relatedPlaylists.likes (LL)
  const chRes = await fetch(
    'https://www.googleapis.com/youtube/v3/channels?part=contentDetails&mine=true',
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!chRes.ok) {
    if (firstErrorRes) throw await parseYtApiError(firstErrorRes, `YouTube liked error ${firstErrorRes.status}`);
    throw await parseYtApiError(chRes, `YouTube channel error ${chRes.status}`);
  }
  const chData = (await chRes.json()) as {
    items?: Array<{ contentDetails?: { relatedPlaylists?: { likes?: string } } }>;
  };
  const likesPlaylistId = chData.items?.[0]?.contentDetails?.relatedPlaylists?.likes;
  if (!likesPlaylistId) return [];
  return fetchYouTubePlaylistItemsWithToken(likesPlaylistId, token, 'YouTube Liked');
}

export async function searchYouTubeWithToken(query: string, token: string): Promise<Track[]> {
  const url = `https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&maxResults=25&q=${encodeURIComponent(
    query
  )}`;
  const res = await fetch(url, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const data = (await res.json()) as { items?: YtApiVideo[] };
  const tracks: Track[] = [];
  for (const item of data.items || []) {
    const videoId = typeof item.id === 'object' ? item.id?.videoId : item.id;
    if (!videoId) continue;
    tracks.push({
      id: `yt_oauth_${videoId}`,
      title: item.snippet?.title || `YouTube ${videoId}`,
      artist: item.snippet?.channelTitle || 'YouTube',
      album: 'YouTube',
      platform: 'youtube',
      youtubeId: videoId,
      src: videoId,
      cover: pickBestYtThumb(item.snippet?.thumbnails, videoId),
      duration: 0,
    });
  }
  return tracks;
}
