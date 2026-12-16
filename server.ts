import express from 'express';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Readable } from 'stream';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;

interface RemoteTrack {
  id: string;
  title: string;
  artist: string;
  album: string;
  platform: 'youtube' | 'vk' | 'yandex' | 'radio' | 'local';
  cover: string;
  duration: number;
  youtubeId?: string;
  src: string;
}

function isSafeExternalUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return false;
    }
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.startsWith('10.') ||
      host.startsWith('192.168.') ||
      host.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[0-1])\./.test(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 6000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function parseDurationText(text: string): number {
  const parts = String(text || '')
    .trim()
    .split(':')
    .map((n) => parseInt(n, 10));
  if (parts.some((n) => Number.isNaN(n))) return 0;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return 0;
}

function upgradeServerCoverUrl(rawUrl?: string, youtubeId?: string): string {
  let url = String(rawUrl || '').trim();
  if (url && /^https?:\/\//i.test(url)) {
    if (/googleusercontent\.com|ggpht\.com/i.test(url)) {
      return url
        .replace(/=w\d+-h\d+[^?&]*/gi, '=w1080-h1080-l90-rj')
        .replace(/=s\d+[^?&]*/gi, '=s1080');
    }
    const ytThumb = url.match(
      /^(https?:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/[\w-]{11}\/)(?:default|mqdefault|hqdefault|sddefault)\.(jpg|webp)(\?.*)?$/i
    );
    if (ytThumb) {
      return `${ytThumb[1]}maxresdefault.jpg`;
    }
    return url;
  }
  const relMatch = url.match(/\/vi(?:_webp)?\/([\w-]{11})\//i);
  const resolvedId = youtubeId || relMatch?.[1];
  return resolvedId ? `https://i.ytimg.com/vi/${resolvedId}/maxresdefault.jpg` : '';
}

function pickLargestYtThumb(thumbContainer: unknown, youtubeId?: string): string {
  const arr = (thumbContainer as { thumbnails?: Array<{ url?: string; width?: number }> })?.thumbnails;
  if (Array.isArray(arr) && arr.length) {
    const sorted = arr
      .filter((t) => t?.url)
      .slice()
      .sort((a, b) => (b.width || 0) - (a.width || 0));
    if (sorted[0]?.url) return upgradeServerCoverUrl(sorted[0].url, youtubeId);
  }
  return youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg` : '';
}

const YTM_ORIGIN = 'https://music.youtube.com';
const YTM_SONGS_FILTER = 'EgWKAQIIAWoKEAkQBRAKEAMQBA%3D%3D';
const YTM_ARTISTS_FILTER = 'EgWKAQIgAWoMEA4QChADEAQQCRAF';
const YTM_PLAYLIST_FILTERS = ['EgeKAQQoAEABagwQDhAKEAMQBBAJEAU%3D', 'EgeKAQQoADgBagwQDhAKEAMQBBAJEAU%3D'];
const YTM_HEADERS: Record<string, string> = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0',
  'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
  'Content-Type': 'application/json',
  Origin: YTM_ORIGIN,
  Referer: `${YTM_ORIGIN}/`,
  'X-Goog-Api-Format-Version': '1',
};

function ytmContext(): Record<string, unknown> {
  return {
    client: { clientName: 'WEB_REMIX', clientVersion: '1.20241127.01.00', hl: 'en', gl: 'US' },
  };
}

// YouTube Music Innertube request (WEB_REMIX client)
async function ytmPost(endpoint: string, body: Record<string, unknown>, timeoutMs = 6500): Promise<unknown> {
  const res = await fetchWithTimeout(
    `${YTM_ORIGIN}/youtubei/v1/${endpoint}?prettyPrint=false`,
    {
      method: 'POST',
      headers: YTM_HEADERS,
      body: JSON.stringify({ context: ytmContext(), ...body }),
    },
    timeoutMs
  );
  if (!res.ok) throw new Error(`Innertube ${endpoint} HTTP ${res.status}`);
  return res.json();
}

function ytmAuthHeaders(cookie: string): Record<string, string> | null {
  const sapisid =
    /(?:^|;\s*)SAPISID=([^;]+)/.exec(cookie)?.[1] || /(?:^|;\s*)__Secure-3PAPISID=([^;]+)/.exec(cookie)?.[1];
  if (!sapisid) return null;
  const ts = Math.floor(Date.now() / 1000);
  const hash = crypto.createHash('sha1').update(`${ts} ${sapisid} ${YTM_ORIGIN}`).digest('hex');
  return {
    ...YTM_HEADERS,
    Cookie: cookie,
    Authorization: `SAPISIDHASH ${ts}_${hash}`,
    'X-Goog-AuthUser': '0',
    'X-Origin': YTM_ORIGIN,
  };
}

async function ytmPostAuth(endpoint: string, body: Record<string, unknown>, cookie: string): Promise<unknown> {
  const headers = ytmAuthHeaders(cookie);
  if (!headers) throw new Error('Cookie has no SAPISID');
  const res = await fetchWithTimeout(
    `${YTM_ORIGIN}/youtubei/v1/${endpoint}?prettyPrint=false`,
    { method: 'POST', headers, body: JSON.stringify({ context: ytmContext(), ...body }) },
    9000
  );
  if (!res.ok) throw new Error(`Innertube ${endpoint} HTTP ${res.status}`);
  return res.json();
}

async function searchYtMusicServer(query: string): Promise<RemoteTrack[]> {
  const attempt = async (params?: string): Promise<RemoteTrack[]> => {
    const data = await ytmPost('search', { query, ...(params ? { params } : {}) });
    const list = extractTracksFromYtJson(data, 'yt_live', 'YouTube Music', 25);
    if (!list.length) throw new Error('Empty Innertube results');
    return list;
  };
  try {
    return await attempt(YTM_SONGS_FILTER);
  } catch {
    try {
      return await attempt();
    } catch {
      return [];
    }
  }
}

export interface RemoteCollection {
  kind: 'playlist' | 'artist';
  id: string;
  title: string;
  subtitle: string;
  cover: string;
}

function extractCollectionsFromYtJson(data: unknown, kind: 'playlist' | 'artist', maxItems: number): RemoteCollection[] {
  const out: RemoteCollection[] = [];
  const seen = new Set<string>();
  const runsText = (node: unknown): string => {
    const runs = (node as { runs?: Array<{ text?: string }> } | undefined)?.runs;
    return Array.isArray(runs) ? runs.map((r) => r.text || '').join('').trim() : '';
  };
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || out.length >= maxItems) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const mr = obj.musicResponsiveListItemRenderer as Record<string, any> | undefined;
    if (mr && mr.musicItemRendererDisplayPolicy !== 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT') {
      const browseId: string =
        mr.navigationEndpoint?.browseEndpoint?.browseId ||
        mr.flexColumns?.[0]?.musicResponsiveListItemFlexColumnRenderer?.text?.runs?.[0]?.navigationEndpoint
          ?.browseEndpoint?.browseId ||
        '';
      const wanted = kind === 'artist' ? /^UC[\w-]+$/.test(browseId) : /^(VL)?(PL|RDCLAK|OLAK|RDAMPL|LM)[\w-]*$/.test(browseId);
      if (wanted && !seen.has(browseId)) {
        seen.add(browseId);
        const cols = Array.isArray(mr.flexColumns) ? mr.flexColumns : [];
        const title = runsText(cols[0]?.musicResponsiveListItemFlexColumnRenderer?.text);
        const subtitle = runsText(cols[1]?.musicResponsiveListItemFlexColumnRenderer?.text);
        const thumbs: Array<{ url?: string }> =
          mr.thumbnail?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
        const cover = String(thumbs[thumbs.length - 1]?.url || '').replace(/=w\d+-h\d+[^&]*$/, '=w544-h544-l90-rj');
        if (title) {
          out.push({ kind, id: kind === 'playlist' ? browseId.replace(/^VL/, '') : browseId, title, subtitle, cover });
        }
      }
    }
    const mt = obj.musicTwoRowItemRenderer as Record<string, any> | undefined;
    if (mt) {
      const browseId: string = mt.navigationEndpoint?.browseEndpoint?.browseId || '';
      const wanted = kind === 'artist' ? /^UC[\w-]+$/.test(browseId) : /^(VL)?(PL|RDCLAK|OLAK|RDAMPL|LM)[\w-]*$/.test(browseId);
      if (wanted && !seen.has(browseId)) {
        seen.add(browseId);
        const title = runsText(mt.title) || (/^(VL)?LM$/.test(browseId) ? 'Me gusta' : '');
        const subtitle = runsText(mt.subtitle);
        const thumbs: Array<{ url?: string }> =
          mt.thumbnailRenderer?.musicThumbnailRenderer?.thumbnail?.thumbnails || [];
        const cover = String(thumbs[thumbs.length - 1]?.url || '').replace(/=w\d+-h\d+[^&]*$/, '=w544-h544-l90-rj');
        if (title) {
          out.push({ kind, id: kind === 'playlist' ? browseId.replace(/^VL/, '') : browseId, title, subtitle, cover });
        }
      }
    }
    for (const k of Object.keys(obj)) {
      if (k !== 'musicResponsiveListItemRenderer' && k !== 'musicTwoRowItemRenderer') walk(obj[k]);
    }
  };
  walk(data);
  return out;
}

async function searchYtMusicCollectionsServer(query: string, kind: 'playlist' | 'artist'): Promise<RemoteCollection[]> {
  const filters = kind === 'artist' ? [YTM_ARTISTS_FILTER] : YTM_PLAYLIST_FILTERS;
  const results = await Promise.all(
    filters.map(async (params) => {
      try {
        return extractCollectionsFromYtJson(await ytmPost('search', { query, params }), kind, 20);
      } catch {
        return [] as RemoteCollection[];
      }
    })
  );
  const seen = new Set<string>();
  return results.flat().filter((c) => !seen.has(c.id) && seen.add(c.id)).slice(0, 24);
}

const BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
};

function decodeXmlEntities(text: string): string {
  return String(text || '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function extractYtContinuationToken(data: unknown): string | null {
  let token: string | null = null;
  const walk = (node: unknown) => {
    if (token || !node || typeof node !== 'object') return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;
    const cc = obj.continuationCommand as { token?: string } | undefined;
    if (cc?.token) {
      token = cc.token;
      return;
    }
    const nc = obj.nextContinuationData as { continuation?: string } | undefined;
    if (nc?.continuation) {
      token = nc.continuation;
      return;
    }
    for (const k of Object.keys(obj)) {
      walk(obj[k]);
      if (token) return;
    }
  };
  walk(data);
  return token;
}

function extractTracksFromYtJson(
  data: unknown,
  idPrefix: string,
  fallbackAlbum: string,
  maxItems = Infinity
): RemoteTrack[] {
  const tracks: RemoteTrack[] = [];
  const seen = new Set<string>();

  const readRuns = (node: unknown): string => {
    if (!node || typeof node !== 'object') return '';
    const obj = node as { runs?: Array<{ text?: string }>; simpleText?: string };
    if (Array.isArray(obj.runs)) {
      return obj.runs.map((r) => r.text || '').join('').trim();
    }
    return String(obj.simpleText || '').trim();
  };

  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object' || tracks.length >= maxItems) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    const obj = node as Record<string, unknown>;

    const vr = (obj.playlistPanelVideoRenderer || obj.playlistVideoRenderer) as Record<string, unknown> | undefined;

    const vrUnplayable = Boolean(vr && (vr.unplayableText || vr.isPlayable === false));
    if (vr && !vrUnplayable && typeof vr.videoId === 'string' && /^[\w-]{11}$/.test(vr.videoId) && !seen.has(vr.videoId)) {
      seen.add(vr.videoId);
      const title = readRuns(vr.title) || `Track ${vr.videoId}`;
      const artist =
        readRuns(vr.shortBylineText).split('•')[0]?.trim() ||
        readRuns(vr.longBylineText).split('•')[0]?.trim() ||
        'YouTube Music';
      const durSec =
        parseInt(String(vr.lengthSeconds || '0'), 10) ||
        parseDurationText(readRuns(vr.lengthText)) ||
        0;
      tracks.push({
        id: `${idPrefix}_${vr.videoId}`,
        title,
        artist,
        album: fallbackAlbum,
        platform: 'youtube',
        youtubeId: vr.videoId,
        src: vr.videoId,
        cover: pickLargestYtThumb(vr.thumbnail, vr.videoId),
        duration: durSec,
      });
    }

    const mr = obj.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
    if (mr && mr.musicItemRendererDisplayPolicy !== 'MUSIC_ITEM_RENDERER_DISPLAY_POLICY_GREY_OUT') {
      const overlayVid = (
        mr.overlay as {
          musicItemThumbnailOverlayRenderer?: {
            content?: { musicPlayButtonRenderer?: { playNavigationEndpoint?: { watchEndpoint?: { videoId?: string } } } };
          };
        }
      )?.musicItemThumbnailOverlayRenderer?.content?.musicPlayButtonRenderer?.playNavigationEndpoint?.watchEndpoint
        ?.videoId;
      const vid = (mr.playlistItemData as { videoId?: string } | undefined)?.videoId || overlayVid;
      if (vid && /^[\w-]{11}$/.test(vid) && !seen.has(vid)) {
        seen.add(vid);
        type FlexCol = { musicResponsiveListItemFlexColumnRenderer?: { text?: { runs?: Array<{ text?: string }> } } };
        const flexCols = (Array.isArray(mr.flexColumns) ? mr.flexColumns : []) as FlexCol[];
        const fixedCols = (Array.isArray(mr.fixedColumns) ? mr.fixedColumns : []) as Array<{
          musicResponsiveListItemFixedColumnRenderer?: { text?: { runs?: Array<{ text?: string }> } };
        }>;
        const col0 = flexCols[0]?.musicResponsiveListItemFlexColumnRenderer?.text;
        const col1 = flexCols[1]?.musicResponsiveListItemFlexColumnRenderer?.text;
        const col2 = flexCols[2]?.musicResponsiveListItemFlexColumnRenderer?.text;
        const fixedText = readRuns(fixedCols[0]?.musicResponsiveListItemFixedColumnRenderer?.text);
        const parts = readRuns(col1)
          .split('•')
          .map((x) => x.trim())
          .filter(Boolean);
        if (parts.length && /^(song|video|canci[oó]n|v[ií]deo)$/i.test(parts[0])) parts.shift();
        const durText = [...parts].reverse().find((x) => /^\d{1,2}(:\d{2}){1,2}$/.test(x)) || fixedText;
        const nonDur = parts.filter((x) => !/^\d{1,2}(:\d{2}){1,2}$/.test(x));
        const colAlbum = readRuns(col2);
        const mrThumb = (mr.thumbnail as { musicThumbnailRenderer?: { thumbnail?: unknown } })?.musicThumbnailRenderer
          ?.thumbnail;
        tracks.push({
          id: `${idPrefix}_${vid}`,
          title: readRuns(col0) || `Track ${vid}`,
          artist: nonDur[0] || 'YouTube Music',
          album: colAlbum || nonDur[1] || fallbackAlbum,
          platform: 'youtube',
          youtubeId: vid,
          src: vid,
          cover: pickLargestYtThumb(mrThumb, vid),
          duration: parseDurationText(durText),
        });
      }
    }

    for (const k of Object.keys(obj)) {
      if (
        k !== 'playlistVideoRenderer' &&
        k !== 'playlistPanelVideoRenderer' &&
        k !== 'musicResponsiveListItemRenderer'
      ) {
        walk(obj[k]);
      }
    }
  };

  walk(data);
  return tracks;
}

async function collectYtContinuations(
  endpoint: 'browse' | 'next',
  initialData: unknown,
  idPrefix: string,
  playlistTitle: string
): Promise<RemoteTrack[]> {
  const allTracks: RemoteTrack[] = [];
  const seenIds = new Set<string>();
  const appendUnique = (items: RemoteTrack[]) => {
    for (const t of items) {
      const k = t.youtubeId || t.id;
      if (seenIds.has(k)) continue;
      seenIds.add(k);
      allTracks.push(t);
    }
  };

  appendUnique(extractTracksFromYtJson(initialData, idPrefix, playlistTitle, Infinity));
  let contToken = extractYtContinuationToken(initialData);
  const visitedTokens = new Set<string>();

  while (contToken && !visitedTokens.has(contToken)) {
    visitedTokens.add(contToken);
    try {
      const json = await ytmPost(endpoint, { continuation: contToken }, 7000);
      const beforeCount = allTracks.length;
      appendUnique(extractTracksFromYtJson(json, idPrefix, playlistTitle, Infinity));
      if (allTracks.length === beforeCount) break;
      contToken = extractYtContinuationToken(json);
    } catch {
      break;
    }
  }

  return allTracks;
}

async function fetchYtMusicPlaylistServer(
  listId: string,
  opts?: { seedVideoId?: string }
): Promise<{ title: string; tracks: RemoteTrack[] }> {
  let playlistTitle = 'YouTube Music Playlist';

  const readTitle = (data: unknown): string | null => {
    const d = data as {
      header?: Record<string, { title?: { runs?: Array<{ text?: string }> } }>;
      contents?: {
        twoColumnBrowseResultsRenderer?: {
          tabs?: Array<{
            tabRenderer?: {
              content?: {
                sectionListRenderer?: {
                  contents?: Array<{
                    musicResponsiveHeaderRenderer?: { title?: { runs?: Array<{ text?: string }> } };
                    musicEditablePlaylistDetailHeaderRenderer?: {
                      header?: { musicResponsiveHeaderRenderer?: { title?: { runs?: Array<{ text?: string }> } } };
                    };
                  }>;
                };
              };
            };
          }>;
        };
      };
    };
    const first = d?.contents?.twoColumnBrowseResultsRenderer?.tabs?.[0]?.tabRenderer?.content?.sectionListRenderer
      ?.contents?.[0];
    const runs =
      first?.musicResponsiveHeaderRenderer?.title?.runs ||
      first?.musicEditablePlaylistDetailHeaderRenderer?.header?.musicResponsiveHeaderRenderer?.title?.runs ||
      Object.values(d?.header || {})[0]?.title?.runs;
    const t = runs?.map((r) => r.text || '').join('').trim();
    return t || null;
  };

  try {
    const isMix = listId.startsWith('RD') || Boolean(opts?.seedVideoId);
    if (isMix) {
      const nextJson = await ytmPost('next', {
        playlistId: listId,
        ...(opts?.seedVideoId ? { videoId: opts.seedVideoId } : {}),
        isAudioOnly: true,
      });
      const mixTracks = await collectYtContinuations('next', nextJson, `ytpl_${listId}`, playlistTitle);
      if (mixTracks.length) return { title: playlistTitle, tracks: mixTracks };
    }

    const browseId = listId.startsWith('VL') ? listId : `VL${listId}`;
    const data = await ytmPost('browse', { browseId }, 7000);
    playlistTitle = readTitle(data) || playlistTitle;
    const tracks = await collectYtContinuations('browse', data, `ytpl_${listId}`, playlistTitle);
    if (tracks.length) return { title: playlistTitle, tracks };
  } catch {
    // Return empty playlist below
  }

  return { title: playlistTitle, tracks: [] };
}

async function fetchSpotifyPublicPlaylistServer(
  spotifyType: 'playlist' | 'album',
  spotifyId: string
): Promise<{ title: string; tracks: RemoteTrack[] }> {
  let title = spotifyType === 'album' ? 'Spotify Album' : 'Spotify Playlist';
  const tracks: RemoteTrack[] = [];
  try {
    const embedUrl = `https://open.spotify.com/embed/${spotifyType}/${encodeURIComponent(spotifyId)}`;
    const res = await fetchWithTimeout(embedUrl, { headers: BROWSER_HEADERS }, 7000);
    if (!res.ok) return { title, tracks };
    const html = await res.text();
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);
    if (!nextDataMatch?.[1]) return { title, tracks };

    const json = JSON.parse(nextDataMatch[1]) as {
      props?: {
        pageProps?: {
          state?: {
            data?: {
              entity?: {
                name?: string;
                title?: string;
                coverArt?: { sources?: Array<{ url?: string; width?: number; height?: number }> };
                trackList?: Array<{
                  uid?: string;
                  uri?: string;
                  title?: string;
                  subtitle?: string;
                  duration?: number;
                }>;
              };
            };
          };
        };
      };
    };

    const entity = json?.props?.pageProps?.state?.data?.entity;
    title = entity?.name || entity?.title || title;
    const sortedSources = (entity?.coverArt?.sources || [])
      .filter((s) => s?.url)
      .slice()
      .sort((a, b) => (b.width || b.height || 0) - (a.width || a.height || 0));
    const cover = sortedSources[0]?.url || '';
    const list = entity?.trackList || [];
    list.forEach((item, idx) => {
      const trackTitle = String(item.title || '').trim();
      const artist = String(item.subtitle || 'Spotify').replace(/\u00a0/g, ' ').trim();
      if (!trackTitle) return;
      const uriId = item.uri?.split(':').pop() || item.uid || `${idx}`;
      tracks.push({
        id: `sp_${spotifyId}_${uriId}`,
        title: trackTitle,
        artist,
        album: title,
        platform: 'youtube',
        cover,
        duration: item.duration ? Math.round(item.duration / 1000) : 0,
        src: `resolve://${encodeURIComponent(`${artist} ${trackTitle}`)}`,
      });
    });
  } catch {
    // Return empty if blocked
  }
  return { title, tracks };
}

async function fetchSongRadioServer(
  seed: { videoId?: string; title?: string; artist?: string; genre?: string },
  opts?: { limit?: number; exclude?: string[]; round?: number }
): Promise<RemoteTrack[]> {
  const limit = Math.max(12, Math.min(48, opts?.limit ?? 36));
  const round = Math.max(0, opts?.round ?? 0);
  const seen = new Set<string>();
  if (seed.videoId) seen.add(seed.videoId);
  if (opts?.exclude) {
    for (const id of opts.exclude) {
      if (id) seen.add(id);
    }
  }
  const collected: RemoteTrack[] = [];

  const pushUnique = (list: RemoteTrack[]) => {
    for (const t of list) {
      const ytKey = t.youtubeId || '';
      const fullKey = t.id || '';
      const metaKey = `${t.title.toLowerCase()}::${t.artist.toLowerCase()}`;
      if ((ytKey && seen.has(ytKey)) || (fullKey && seen.has(fullKey)) || seen.has(metaKey)) continue;
      if (ytKey) seen.add(ytKey);
      if (fullKey) seen.add(fullKey);
      seen.add(metaKey);
      collected.push(t);
      if (collected.length >= limit) break;
    }
  };

  if (seed.videoId && /^[\w-]{11}$/.test(seed.videoId)) {
    try {
      const json = await ytmPost(
        'next',
        { videoId: seed.videoId, playlistId: `RD${seed.videoId}`, isAudioOnly: true },
        6000
      );
      pushUnique(extractTracksFromYtJson(json, `radio_${seed.videoId}`, `${seed.title || 'Radio'} Mix`, 50));
    } catch {
      // Continue to search fallback
    }
  }

  if (collected.length < limit && (seed.artist || seed.title || seed.genre)) {
    const cleanArtist = (seed.artist || '').split(',')[0].trim();
    const roundModifiers = [
      ['similar songs', 'radio mix', 'playlist'],
      ['essential tracks', 'like', 'top mix'],
      ['deep cuts', 'vibes mix', 'sessions'],
      ['discover mix', 'afterhours playlist', 'radio'],
    ];
    const mods = roundModifiers[round % roundModifiers.length];

    const queries = [
      [cleanArtist, seed.title, mods[0]].filter(Boolean).join(' ').trim(),
      cleanArtist ? `${cleanArtist} ${mods[1]}`.trim() : `${seed.title || ''} ${mods[1]}`.trim(),
      seed.genre
        ? `${seed.genre} ${cleanArtist || seed.title || ''} ${mods[2]}`.trim()
        : [cleanArtist || seed.title, mods[2]].filter(Boolean).join(' ').trim(),
    ].filter((q, idx, arr) => q.length > 0 && arr.indexOf(q) === idx);

    const results = await Promise.all(
      queries.map((q) => searchYtMusicServer(q).catch(() => [] as RemoteTrack[]))
    );
    for (const batch of results) {
      pushUnique(batch);
      if (collected.length >= limit) break;
    }
  }

  return collected;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  app.use('/api', (req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader(
      'Access-Control-Allow-Headers',
      'Content-Type, Authorization, Range'
    );
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/search', async (req, res) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.json({ tracks: [] });
      return;
    }
    const tracks = await searchYtMusicServer(q);
    res.json({ tracks });
  });

  // Generic HTTP relay for user-installed plugins (bypasses WebView CORS, allows Cookie headers)
  app.post('/api/plugin-fetch', async (req, res) => {
    try {
      const target = new URL(String(req.body?.url || ''));
      if (!/^https?:$/.test(target.protocol) || /^(localhost|127\.|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/i.test(target.hostname)) {
        res.status(400).json({ error: 'URL no permitida' });
        return;
      }
      const method = String(req.body?.method || 'GET').toUpperCase();
      const headers: Record<string, string> = {};
      for (const [k, v] of Object.entries(req.body?.headers || {})) headers[k] = String(v);
      if (!Object.keys(headers).some((k) => k.toLowerCase() === 'user-agent')) {
        headers['User-Agent'] = 'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36';
      }
      const upstream = await fetch(target.href, {
        method,
        headers,
        body: method === 'GET' || method === 'HEAD' ? undefined : String(req.body?.body ?? ''),
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
      });
      const text = await upstream.text();
      res.json({
        status: upstream.status,
        url: upstream.url,
        contentType: upstream.headers.get('content-type') || '',
        body: text.slice(0, 8 * 1024 * 1024),
      });
    } catch (e) {
      res.status(502).json({ error: e instanceof Error ? e.message : String(e) });
    }
  });

  // Signed-in YouTube Music library (cookie provided by the user, never stored server-side)
  app.post('/api/ytm-library', async (req, res) => {
    const cookie = String(req.body?.cookie || '').trim();
    const type = String(req.body?.type || '');
    if (!cookie || !ytmAuthHeaders(cookie)) {
      res.status(400).json({ error: 'Cookie inválida: falta SAPISID' });
      return;
    }
    try {
      if (type === 'songs') {
        const tracks: RemoteTrack[] = [];
        let data = await ytmPostAuth('browse', { browseId: 'VLLM' }, cookie);
        const seenToken = new Set<string>();
        for (let page = 0; page < 100; page++) {
          tracks.push(...extractTracksFromYtJson(data, 'ytliked', 'YouTube Music', Infinity));
          const token = extractYtContinuationToken(data);
          if (!token || seenToken.has(token)) break;
          seenToken.add(token);
          data = await ytmPostAuth('browse', { continuation: token }, cookie);
        }
        const seen = new Set<string>();
        res.json({ tracks: tracks.filter((t) => !seen.has(t.id) && seen.add(t.id)) });
        return;
      }
      const kind = type === 'artists' ? 'artist' : 'playlist';
      const browseId = kind === 'artist' ? 'FEmusic_library_corpus_artists' : 'FEmusic_liked_playlists';
      const data = await ytmPostAuth('browse', { browseId }, cookie);
      res.json({ items: extractCollectionsFromYtJson(data, kind, 300) });
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'YouTube Music error' });
    }
  });

  app.get('/api/search-collections', async (req, res) => {
    const q = String(req.query.q || '').trim();
    const kind = req.query.type === 'artists' ? 'artist' : 'playlist';
    if (!q) {
      res.json({ items: [] });
      return;
    }
    res.json({ items: await searchYtMusicCollectionsServer(q, kind) });
  });

  const artworkCache = new Map<
    string,
    { cover: string | null; album?: string; artist?: string; title?: string }
  >();

  const cleanArtworkToken = (val: string): string =>
    val
      .replace(/\.(mp3|flac|m4a|aac|ogg|opus|wav|webm|wma)$/i, '')
      .replace(/^\s*\d{1,3}[\s._-]+/, '')
      .replace(/\[(official|lyrics?|audio|hd|4k|320\s*kbps|explicit|clean|music\s*video)[^\]]*\]/gi, ' ')
      .replace(/\((official|lyrics?|audio|hd|4k|explicit|clean|visualizer|remaster(?:ed)?(?:\s*\d{4})?|music\s*video)[^)]*\)/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const isGenericAlbumOrArtist = (v: string, kind: 'artist' | 'album' | 'title'): boolean => {
    const s = v.trim();
    if (!s || s.length < 2) return true;
    if (/^(archivo local|local file|archivos locales|local files|unknown|desconocido|stream|various artists|varios artistas|m3u|csv|import)$/i.test(s)) {
      return true;
    }
    if (kind === 'artist' && /^(youtube|soundcloud|spotify|deezer|vk|yandex|radio)$/i.test(s)) {
      return true;
    }
    if (
      kind === 'album' &&
      /^(youtube|soundcloud|spotify|deezer|vk|yandex|radio|downloads?|descargas?|m[úu]sica|music|audio|tracks?|songs?|singles?|imported playlist|m3u import|csv import|spotify playlist|links?|enlaces?)$/i.test(
        s
      )
    ) {
      return true;
    }
    return false;
  };

  const normMatchWords = (val: string): string[] =>
    val
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !/^(feat|ft|the|and|los|las|del|con|remaster|remastered)$/.test(w));

  const scoreArtworkHit = (
    candTitle: string,
    candArtist: string,
    candAlbum: string,
    wantTitle: string,
    wantArtist: string,
    wantAlbum: string
  ): number => {
    const ct = candTitle.toLowerCase();
    const ca = candArtist.toLowerCase();
    const cal = candAlbum.toLowerCase();
    const wt = wantTitle.toLowerCase();
    const wa = wantArtist.toLowerCase();
    const wal = wantAlbum.toLowerCase();
    let score = 0;

    if (wa && ca) {
      if (ca === wa) score += 8;
      else if (ca.includes(wa) || wa.includes(ca)) score += 5;
      const waWords = normMatchWords(wa);
      const caWords = new Set(normMatchWords(ca));
      for (const w of waWords) {
        if (caWords.has(w)) score += 2.5;
      }
    }

    if (wt && ct) {
      if (ct === wt) score += 9;
      else if (ct.includes(wt) || wt.includes(ct)) score += 5;
      const wtWords = normMatchWords(wt);
      const ctWords = new Set(normMatchWords(ct));
      for (const w of wtWords) {
        if (ctWords.has(w)) score += 2.5;
      }
    }

    if (wal && cal) {
      if (cal === wal) score += 5;
      else if (cal.includes(wal) || wal.includes(cal)) score += 3;
    }

    const noiseTerms = ['karaoke', 'tribute', 'made famous', 'ringtone', '8-bit', 'lullaby', 'cover band', 'piano cover'];
    for (const term of noiseTerms) {
      const inCand = ct.includes(term) || ca.includes(term) || cal.includes(term);
      const inWant = wt.includes(term) || wa.includes(term) || wal.includes(term);
      if (inCand && !inWant) score -= 12;
    }

    return score;
  };

  app.get('/api/artwork', async (req, res) => {
    let artist = cleanArtworkToken(String(req.query.artist || ''));
    let title = cleanArtworkToken(String(req.query.title || ''));
    let album = cleanArtworkToken(String(req.query.album || ''));

    if (isGenericAlbumOrArtist(artist, 'artist')) artist = '';
    if (isGenericAlbumOrArtist(title, 'title')) title = '';
    if (isGenericAlbumOrArtist(album, 'album')) album = '';

    // Split "Artist - Title" when artist is missing or generic
    if (!artist && title.includes(' - ')) {
      const dashIdx = title.indexOf(' - ');
      const left = title.slice(0, dashIdx).trim();
      const right = title.slice(dashIdx + 3).trim();
      if (left && right) {
        artist = left;
        title = right;
      }
    }

    const primaryQuery = [artist, title].filter(Boolean).join(' ').trim() || [artist, album].filter(Boolean).join(' ').trim();
    if (!primaryQuery || primaryQuery.length < 2) {
      res.json({ cover: null });
      return;
    }

    const cacheKey = `${artist.toLowerCase()}|${title.toLowerCase()}|${album.toLowerCase()}`;
    if (artworkCache.has(cacheKey)) {
      res.json(artworkCache.get(cacheKey) || { cover: null });
      return;
    }

    interface ScoredArtwork {
      cover: string;
      album?: string;
      artist?: string;
      title?: string;
      score: number;
    }

    const candidates: ScoredArtwork[] = [];

    const searchItunes = async (term: string, entity: 'song' | 'album') => {
      try {
        const itunesUrl = `https://itunes.apple.com/search?term=${encodeURIComponent(term)}&media=music&entity=${entity}&limit=10`;
        const resp = await fetchWithTimeout(itunesUrl, { headers: BROWSER_HEADERS }, 3500);
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          results?: Array<{
            artworkUrl100?: string;
            artworkUrl60?: string;
            artistName?: string;
            trackName?: string;
            collectionName?: string;
          }>;
        };
        for (const r of data.results || []) {
          const rawArt = r.artworkUrl100 || r.artworkUrl60;
          if (!rawArt) continue;
          const cover = rawArt.replace(/\/\d+x\d+bb\./i, '/1000x1000bb.');
          const candTitle = r.trackName || r.collectionName || '';
          const candArtist = r.artistName || '';
          const candAlbum = r.collectionName || '';
          const score = scoreArtworkHit(candTitle, candArtist, candAlbum, title, artist, album);
          candidates.push({ cover, album: candAlbum || undefined, artist: candArtist || undefined, title: candTitle || undefined, score });
        }
      } catch {
        // Ignore transient iTunes failures
      }
    };

    const searchDeezer = async (term: string) => {
      try {
        const dzUrl = `https://api.deezer.com/search?q=${encodeURIComponent(term)}&limit=8`;
        const resp = await fetchWithTimeout(dzUrl, { headers: BROWSER_HEADERS }, 3500);
        if (!resp.ok) return;
        const data = (await resp.json()) as {
          data?: Array<{
            title?: string;
            artist?: { name?: string };
            album?: { title?: string; cover_xl?: string; cover_big?: string; cover_medium?: string };
          }>;
        };
        for (const r of data.data || []) {
          const cover = r.album?.cover_xl || r.album?.cover_big || r.album?.cover_medium;
          if (!cover) continue;
          const candTitle = r.title || '';
          const candArtist = r.artist?.name || '';
          const candAlbum = r.album?.title || '';
          const score = scoreArtworkHit(candTitle, candArtist, candAlbum, title, artist, album);
          candidates.push({ cover, album: candAlbum || undefined, artist: candArtist || undefined, title: candTitle || undefined, score });
        }
      } catch {
        // Ignore transient Deezer failures
      }
    };

    await Promise.all([
      searchItunes(primaryQuery, 'song'),
      searchDeezer(primaryQuery),
      album && title ? searchItunes(`${artist} ${album}`.trim(), 'album') : Promise.resolve(),
    ]);

    candidates.sort((a, b) => b.score - a.score);
    let best = candidates[0] && candidates[0].score >= 2 ? candidates[0] : candidates[0];

    if (!best?.cover) {
      try {
        const tracks = await searchYtMusicServer(primaryQuery);
        if (tracks[0]?.cover) {
          best = { cover: tracks[0].cover, score: 1 };
        }
      } catch {
        // No fallback available
      }
    }

    const payload = best?.cover
      ? {
          cover: best.cover,
          album: best.album,
          artist: best.artist,
          title: best.title,
        }
      : { cover: null };

    if (artworkCache.size >= 800) {
      const firstKey = artworkCache.keys().next().value;
      if (firstKey !== undefined) artworkCache.delete(firstKey);
    }
    artworkCache.set(cacheKey, payload);
    res.json(payload);
  });

  app.get('/api/radio', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim() || undefined;
    const title = String(req.query.title || '').trim() || undefined;
    const artist = String(req.query.artist || '').trim() || undefined;
    const genre = String(req.query.genre || '').trim() || undefined;
    const limitRaw = Number(req.query.limit || 36);
    const limit = Number.isFinite(limitRaw) ? limitRaw : 36;
    const roundRaw = Number(req.query.round || 0);
    const round = Number.isFinite(roundRaw) ? roundRaw : 0;
    const excludeRaw = String(req.query.exclude || '').trim();
    const exclude = excludeRaw
      ? excludeRaw
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 200)
      : [];
    const tracks = await fetchSongRadioServer(
      { videoId, title, artist, genre },
      { limit, exclude, round }
    );
    res.json({ tracks });
  });

  const decodeHtmlEntities = (text: string): string =>
    String(text || '')
      .replace(/&quot;/g, '"')
      .replace(/&#0*39;|&apos;/g, "'")
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>');

  const cleanStreamSearchQuery = (val: string): string =>
    decodeHtmlEntities(val)
      .replace(/\[(official|lyrics?|audio|hd|4k|video|visualizer|explicit|clean|sub\s*espa[nñ]ol)[^\]]*\]/gi, ' ')
      .replace(/\((official|lyrics?|audio|hd|4k|video|visualizer|explicit|clean|music\s*video)[^)]*\)/gi, ' ')
      .replace(/\[[\w-]{11}\]/g, ' ')
      .replace(/\b(official\s*(music\s*)?(video|audio)|lyric\s*video|visualizer)\b/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();

  const normalizeAudioTokens = (val: string): string[] =>
    decodeHtmlEntities(val)
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9\s]/g, ' ')
      .split(/\s+/)
      .filter((w) => w.length >= 2 && !/^(feat|ft|the|and|with|official|video|audio|lyrics|music|hd|4k|vevo|topic)$/.test(w));

  const scoreAudioCandidate = (params: {
    candTitle: string;
    candArtist: string;
    candDur: number;
    wantTitle: string;
    wantArtist: string;
    wantDur: number;
    videoId?: string;
    sourceKind: 'saavn' | 'audius' | 'deezer' | 'itunes';
  }): number => {
    const ctRaw = decodeHtmlEntities(params.candTitle);
    const caRaw = decodeHtmlEntities(params.candArtist);
    const ct = ctRaw.toLowerCase();
    const ca = caRaw.toLowerCase();
    const wt = cleanStreamSearchQuery(params.wantTitle).toLowerCase();
    const wa = cleanStreamSearchQuery(params.wantArtist).toLowerCase();

    const wantTokensTitle = normalizeAudioTokens(wt);
    const wantTokensArtist = normalizeAudioTokens(wa);
    const candTokensTitle = normalizeAudioTokens(ct);
    const candTokensArtist = normalizeAudioTokens(ca);
    const candTitleSet = new Set(candTokensTitle);
    const candAllSet = new Set([...candTokensTitle, ...candTokensArtist]);

    let score = 0;

    if (params.videoId && ctRaw.includes(params.videoId)) {
      score += 18;
    }

    if (wt && ct) {
      const cleanCandTitle = cleanStreamSearchQuery(ct).toLowerCase();
      if (cleanCandTitle === wt) score += 14;
      else if (cleanCandTitle.includes(wt) || wt.includes(cleanCandTitle)) score += 7;
    }

    let titleHits = 0;
    for (const tok of wantTokensTitle) {
      if (candTitleSet.has(tok) || candAllSet.has(tok)) {
        titleHits++;
        score += 3.5;
      }
    }
    if (wantTokensTitle.length > 0 && titleHits === 0) {
      score -= 10;
    }

    let artistHits = 0;
    const compactCandAll = [...candTokensTitle, ...candTokensArtist].join('');
    const compactWantArtist = wantTokensArtist.join('');
    if (compactWantArtist.length >= 4 && compactCandAll.includes(compactWantArtist)) {
      artistHits++;
      score += 8;
    }
    for (const tok of wantTokensArtist) {
      if (candAllSet.has(tok)) {
        artistHits++;
        score += 3;
      }
    }
    if (wantTokensArtist.length > 0 && artistHits === 0 && !wt.includes(' - ')) {
      score -= 4;
    }

    if (params.wantDur > 20 && params.candDur > 20) {
      const diff = Math.abs(params.wantDur - params.candDur);
      if (diff <= 15) score += 4;
      else if (diff <= 40) score += 1.5;
      else if (diff > 100) score -= 6;
    }

    const noiseTerms = [
      'karaoke',
      'instrumental',
      'tribute',
      'made famous',
      'ringtone',
      '8-bit',
      'lullaby',
      'piano cover',
      'acoustic cover',
      'cover by',
      'remix',
      'slowed',
      'reverb',
      'nightcore',
      'sped up',
      'mashup',
      'bootleg',
    ];
    for (const term of noiseTerms) {
      const inCand = ct.includes(term) || ca.includes(term);
      const inWant = wt.includes(term) || wa.includes(term);
      if (inCand && !inWant) score -= 18;
    }

    if (params.sourceKind === 'saavn') score += 3;
    return score;
  };

  const audioResolutionCache = new Map<string, { url: string | null; source?: string; expiresAt: number }>();

  const fetchYtOEmbedMeta = async (videoId: string): Promise<{ title: string; artist: string }> => {
    try {
      const data = await ytmPost('next', { videoId, isAudioOnly: true }, 2500);
      const hit = extractTracksFromYtJson(data, 'meta', 'YouTube Music', 5).find((t) => t.youtubeId === videoId);
      if (hit) return { title: hit.title, artist: hit.artist };
    } catch {
      // Ignore metadata errors
    }
    return { title: '', artist: '' };
  };

  const resolveDirectMusicStream = async (opts: {
    videoId?: string;
    title?: string;
    artist?: string;
    durationHint?: number;
    allowPreviewFallback?: boolean;
  }): Promise<{ url: string; source: string } | null> => {
    let wantTitle = String(opts.title || '').trim();
    let wantArtist = String(opts.artist || '').trim();
    const wantDur = Number(opts.durationHint || 0) || 0;

    if (!wantTitle && opts.videoId && /^[\w-]{11}$/.test(opts.videoId)) {
      const oembed = await fetchYtOEmbedMeta(opts.videoId);
      wantTitle = oembed.title;
      if (!wantArtist) wantArtist = oembed.artist;
    }

    if (!wantTitle && !wantArtist) return null;

    // Preserve live 24/7 radio streams on YouTube embed unless preview/fallback was explicitly requested
    const combinedRaw = `${wantTitle} ${wantArtist}`.toLowerCase();
    if (
      !opts.allowPreviewFallback &&
      (/24\/7|live\s*stream|beats\s+to\s+relax\/study/i.test(combinedRaw) ||
        (opts.durationHint === 0 && /\bradio\b/i.test(wantTitle) && /lofi\s*girl/i.test(wantArtist)))
    ) {
      return null;
    }

    let searchTitle = cleanStreamSearchQuery(wantTitle);
    let searchArtist = cleanStreamSearchQuery(wantArtist).replace(/\s*-\s*topic$/i, '').trim();

    if (searchTitle.includes(' - ')) {
      const parts = searchTitle.split(' - ');
      const left = parts[0].trim();
      const right = parts.slice(1).join(' - ').trim();
      if (left && right) {
        if (!searchArtist || /vevo|official|youtube|records|music/i.test(searchArtist)) {
          searchArtist = left;
        }
        searchTitle = right;
      }
    }

    const query = [searchArtist, searchTitle]
      .filter((s) => s && !/^youtube$/i.test(s))
      .join(' ')
      .trim() || searchTitle || searchArtist;

    if (!query || query.length < 2) return null;

    const candidates: Array<{ url: string; score: number; source: string }> = [];

    const searchSaavn = async () => {
      try {
        const resp = await fetchWithTimeout(
          `https://jiosaavn-api-privatecvc2.vercel.app/search/songs?query=${encodeURIComponent(query)}&limit=6`,
          { headers: BROWSER_HEADERS },
          2300
        );
        if (!resp.ok) return;
        const json = (await resp.json()) as {
          data?: {
            results?: Array<{
              name?: string;
              primaryArtists?: string;
              duration?: string | number;
              downloadUrl?: Array<{ quality?: string; link?: string; url?: string }>;
            }>;
          };
        };
        for (const item of json.data?.results || []) {
          const urls = item.downloadUrl || [];
          const bestDl =
            urls.find((u) => /320kbps/i.test(String(u.quality || ''))) ||
            urls.find((u) => /160kbps/i.test(String(u.quality || ''))) ||
            urls[urls.length - 1];
          const streamUrl = String(bestDl?.link || bestDl?.url || '').trim();
          if (!streamUrl || !isSafeExternalUrl(streamUrl)) continue;
          const score = scoreAudioCandidate({
            candTitle: item.name || '',
            candArtist: item.primaryArtists || '',
            candDur: Number(item.duration) || 0,
            wantTitle: searchTitle || wantTitle,
            wantArtist: searchArtist || wantArtist,
            wantDur,
            videoId: opts.videoId,
            sourceKind: 'saavn',
          });
          candidates.push({ url: streamUrl, score, source: 'saavn' });
        }
      } catch {
        // Ignore transient Saavn errors
      }
    };

    const searchAudius = async () => {
      try {
        const resp = await fetchWithTimeout(
          `https://discoveryprovider.audius.co/v1/tracks/search?query=${encodeURIComponent(query)}&app_name=Melodic&limit=6`,
          { headers: BROWSER_HEADERS },
          2300
        );
        if (!resp.ok) return;
        const json = (await resp.json()) as {
          data?: Array<{
            id?: string;
            title?: string;
            duration?: number;
            is_streamable?: boolean;
            user?: { name?: string };
          }>;
        };
        for (const item of json.data || []) {
          if (!item.id || item.is_streamable === false) continue;
          const streamUrl = `https://discoveryprovider.audius.co/v1/tracks/${encodeURIComponent(item.id)}/stream?app_name=Melodic`;
          const score = scoreAudioCandidate({
            candTitle: item.title || '',
            candArtist: item.user?.name || '',
            candDur: Number(item.duration) || 0,
            wantTitle: searchTitle || wantTitle,
            wantArtist: searchArtist || wantArtist,
            wantDur,
            videoId: opts.videoId,
            sourceKind: 'audius',
          });
          candidates.push({ url: streamUrl, score, source: 'audius' });
        }
      } catch {
        // Ignore transient Audius errors
      }
    };

    await Promise.all([searchSaavn(), searchAudius()]);
    candidates.sort((a, b) => b.score - a.score);

    const bestFull = candidates[0];
    if (bestFull && bestFull.score >= (opts.allowPreviewFallback ? 5 : 9)) {
      return { url: bestFull.url, source: bestFull.source };
    }

    if (!opts.allowPreviewFallback) return null;

    // Preview fallback via Deezer & iTunes when full-length streams and YouTube embeds are unavailable
    const previewCandidates: Array<{ url: string; score: number; source: string }> = [];
    await Promise.all([
      (async () => {
        try {
          const resp = await fetchWithTimeout(
            `https://api.deezer.com/search?q=${encodeURIComponent(query)}&limit=5`,
            { headers: BROWSER_HEADERS },
            2200
          );
          if (!resp.ok) return;
          const json = (await resp.json()) as {
            data?: Array<{ title?: string; artist?: { name?: string }; duration?: number; preview?: string }>;
          };
          for (const item of json.data || []) {
            if (!item.preview || !isSafeExternalUrl(item.preview)) continue;
            const score = scoreAudioCandidate({
              candTitle: item.title || '',
              candArtist: item.artist?.name || '',
              candDur: Number(item.duration) || 0,
              wantTitle: searchTitle || wantTitle,
              wantArtist: searchArtist || wantArtist,
              wantDur,
              sourceKind: 'deezer',
            });
            previewCandidates.push({ url: item.preview, score, source: 'deezer' });
          }
        } catch {
          // Ignore Deezer errors
        }
      })(),
      (async () => {
        try {
          const resp = await fetchWithTimeout(
            `https://itunes.apple.com/search?term=${encodeURIComponent(query)}&media=music&entity=song&limit=5`,
            { headers: BROWSER_HEADERS },
            2200
          );
          if (!resp.ok) return;
          const json = (await resp.json()) as {
            results?: Array<{ trackName?: string; artistName?: string; trackTimeMillis?: number; previewUrl?: string }>;
          };
          for (const item of json.results || []) {
            if (!item.previewUrl || !isSafeExternalUrl(item.previewUrl)) continue;
            const score = scoreAudioCandidate({
              candTitle: item.trackName || '',
              candArtist: item.artistName || '',
              candDur: item.trackTimeMillis ? Math.round(item.trackTimeMillis / 1000) : 0,
              wantTitle: searchTitle || wantTitle,
              wantArtist: searchArtist || wantArtist,
              wantDur,
              sourceKind: 'itunes',
            });
            previewCandidates.push({ url: item.previewUrl, score, source: 'itunes' });
          }
        } catch {
          // Ignore iTunes errors
        }
      })(),
    ]);

    previewCandidates.sort((a, b) => b.score - a.score);
    const bestPreview = previewCandidates[0];
    if (bestPreview && bestPreview.score >= 3) {
      return { url: bestPreview.url, source: bestPreview.source };
    }
    return bestFull && bestFull.score >= 3 ? { url: bestFull.url, source: bestFull.source } : null;
  };

  let cachedVisitorData = '';
  let visitorDataExpiresAt = 0;

  const getYtVisitorData = async (): Promise<string> => {
    if (cachedVisitorData && Date.now() < visitorDataExpiresAt) return cachedVisitorData;
    try {
      const resp = await fetchWithTimeout(
        'https://music.youtube.com/youtubei/v1/visitor_id?prettyPrint=false',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'User-Agent': 'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip' },
          body: JSON.stringify({ context: { client: { clientName: 'ANDROID_VR', clientVersion: '1.56.21', hl: 'en', gl: 'US' } } }),
        },
        900
      );
      if (resp.ok) {
        const json = (await resp.json()) as { responseContext?: { visitorData?: string } };
        const vd = String(json?.responseContext?.visitorData || '').trim();
        if (vd) {
          cachedVisitorData = vd;
          visitorDataExpiresAt = Date.now() + 10 * 60_000;
          return vd;
        }
      }
    } catch {
      // Ignore visitor id fetch failure
    }
    return '';
  };

  app.get('/api/yt-audio', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim();
    const title = String(req.query.title || '').trim();
    const artist = String(req.query.artist || '').trim();
    const durationHintRaw = Number(req.query.duration || 0);
    const durationHint = Number.isFinite(durationHintRaw) ? durationHintRaw : 0;
    if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid video ID' });
      return;
    }

    const cacheKey = `${videoId}|${title.toLowerCase()}|${artist.toLowerCase()}`;
    const cached = audioResolutionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      res.json({ url: cached.url, source: cached.source });
      return;
    }

    const pickAudioFromFormats = (
      formats?: Array<{ url?: string; mimeType?: string; type?: string; bitrate?: number; audioBitrate?: number }>
    ): string | null => {
      if (!Array.isArray(formats)) return null;
      const audioOnly = formats.filter((f) => {
        const mime = String(f?.mimeType || f?.type || '').toLowerCase();
        return Boolean(f?.url && isSafeExternalUrl(f.url) && (!mime || mime.includes('audio')));
      });
      audioOnly.sort((a, b) => {
        const aMime = String(a.mimeType || a.type || '').toLowerCase();
        const bMime = String(b.mimeType || b.type || '').toLowerCase();
        const aScore = (a.bitrate || a.audioBitrate || 0) + (aMime.includes('audio/mp4') ? 10000 : 0);
        const bScore = (b.bitrate || b.audioBitrate || 0) + (bMime.includes('audio/mp4') ? 10000 : 0);
        return bScore - aScore;
      });
      return audioOnly[0]?.url || null;
    };

    const tryYtMusicExtractors = async (): Promise<{ url: string; source: string } | null> => {
      const visitorData = await getYtVisitorData();

      const tryInnerTubeClient = async (client: {
        name: string;
        version: string;
        ua: string;
        clientId: string;
        androidSdk?: number;
      }): Promise<string> => {
        const clientObj: Record<string, unknown> = {
          clientName: client.name,
          clientVersion: client.version,
          hl: 'en',
          gl: 'US',
        };
        if (client.androidSdk) clientObj.androidSdkVersion = client.androidSdk;
        const headers: Record<string, string> = {
          'Content-Type': 'application/json',
          'User-Agent': client.ua,
          'X-YouTube-Client-Name': client.clientId,
          'X-YouTube-Client-Version': client.version,
        };
        if (visitorData) headers['X-Goog-Visitor-Id'] = visitorData;
        const resp = await fetchWithTimeout(
          'https://music.youtube.com/youtubei/v1/player?prettyPrint=false',
          {
            method: 'POST',
            headers,
            body: JSON.stringify({
              videoId,
              context: { client: clientObj },
              contentCheckOk: true,
              racyCheckOk: true,
            }),
          },
          1000
        );
        if (!resp.ok) throw new Error(`InnerTube HTTP ${resp.status}`);
        const data = (await resp.json()) as {
          streamingData?: {
            adaptiveFormats?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
            formats?: Array<{ url?: string; mimeType?: string; bitrate?: number }>;
          };
        };
        const picked =
          pickAudioFromFormats(data.streamingData?.adaptiveFormats) ||
          pickAudioFromFormats(data.streamingData?.formats);
        if (!picked) throw new Error('No InnerTube stream');
        return picked;
      };

      const ytClients = [
        {
          name: 'ANDROID_MUSIC',
          version: '7.27.52',
          ua: 'com.google.android.apps.youtube.music/7.27.52 (Linux; U; Android 14; en_US) gzip',
          clientId: '21',
          androidSdk: 34,
        },
        {
          name: 'ANDROID_VR',
          version: '1.56.21',
          ua: 'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip',
          clientId: '28',
          androidSdk: 32,
        },
        {
          name: 'IOS_MUSIC',
          version: '7.27.0',
          ua: 'com.google.ios.youtubemusic/7.27.0 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)',
          clientId: '26',
        },
      ];

      try {
        const url = await Promise.any(ytClients.map(tryInnerTubeClient));
        return { url, source: 'ytmusic' };
      } catch {
        return null;
      }
    };

    const [ytDirect, musicDirect] = await Promise.all([
      tryYtMusicExtractors(),
      resolveDirectMusicStream({
        videoId,
        title,
        artist,
        durationHint,
        allowPreviewFallback: false,
      }),
    ]);

    const picked = ytDirect || musicDirect;
    if (audioResolutionCache.size >= 400) {
      const oldestKey = audioResolutionCache.keys().next().value;
      if (oldestKey !== undefined) audioResolutionCache.delete(oldestKey);
    }
    audioResolutionCache.set(cacheKey, {
      url: picked?.url || null,
      source: picked?.source,
      expiresAt: Date.now() + (picked ? 12 * 60_000 : 45_000),
    });

    res.json({ url: picked?.url || null, source: picked?.source || null });
  });

  app.get('/api/fallback-audio', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim() || undefined;
    const title = String(req.query.title || '').trim() || undefined;
    const artist = String(req.query.artist || '').trim() || undefined;
    const durationHintRaw = Number(req.query.duration || 0);
    const durationHint = Number.isFinite(durationHintRaw) ? durationHintRaw : 0;

    if (!title && !artist && !videoId) {
      res.json({ url: null, source: null });
      return;
    }

    const picked = await resolveDirectMusicStream({
      videoId,
      title,
      artist,
      durationHint,
      allowPreviewFallback: true,
    });
    res.json({ url: picked?.url || null, source: picked?.source || null });
  });

  app.get('/api/playlist', async (req, res) => {
    const listId = String(req.query.listId || '').trim();
    const rawUrl = String(req.query.url || '').trim();
    const seedVideoId = String(req.query.videoId || '').trim() || undefined;

    const spotifyMatch = rawUrl.match(/open\.spotify\.com\/(?:intl-[a-z-]+\/)?(playlist|album)\/([a-zA-Z0-9]+)/i);
    if (spotifyMatch) {
      const data = await fetchSpotifyPublicPlaylistServer(
        spotifyMatch[1].toLowerCase() as 'playlist' | 'album',
        spotifyMatch[2]
      );
      res.json(data);
      return;
    }

    if (!listId || !/^[\w-]+$/.test(listId)) {
      res.status(400).json({ error: 'Invalid playlist ID' });
      return;
    }
    const data = await fetchYtMusicPlaylistServer(listId, {
      seedVideoId: seedVideoId && /^[\w-]{11}$/.test(seedVideoId) ? seedVideoId : undefined,
    });
    res.json(data);
  });

  app.get('/api/oembed', async (req, res) => {
    const videoId = String(req.query.videoId || '').trim();
    if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid video ID' });
      return;
    }
    try {
      const data = await ytmPost('next', { videoId, isAudioOnly: true }, 5000);
      const hit = extractTracksFromYtJson(data, 'meta', 'YouTube Music', 5).find((t) => t.youtubeId === videoId);
      res.json({ title: hit?.title || `YouTube Music ${videoId}`, author_name: hit?.artist || 'YouTube Music' });
    } catch {
      res.json({ title: `YouTube Music ${videoId}`, author_name: 'YouTube Music' });
    }
  });

  app.get('/api/audio-proxy', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || !isSafeExternalUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid or unsafe audio URL' });
      return;
    }

    const controller = new AbortController();
    let timedOut = false;
    const connectTimer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, 8000);
    res.on('close', () => {
      clearTimeout(connectTimer);
      if (!res.writableEnded) controller.abort();
    });

    try {
      const forwardHeaders: Record<string, string> = {
        'User-Agent': BROWSER_HEADERS['User-Agent'],
      };
      if (typeof req.headers.range === 'string') {
        forwardHeaders.Range = req.headers.range;
      }
      const upstream = await fetch(rawUrl, {
        headers: forwardHeaders,
        redirect: 'follow',
        signal: controller.signal,
      });
      clearTimeout(connectTimer);

      if (!upstream.ok && upstream.status !== 206) {
        res.status(upstream.status).end();
        return;
      }

      res.status(upstream.status);
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
      const passHeaders = ['content-type', 'content-length', 'content-range', 'accept-ranges'];
      for (const h of passHeaders) {
        const val = upstream.headers.get(h);
        if (val) res.setHeader(h, val);
      }

      if (!upstream.body) {
        res.end();
        return;
      }

      const nodeStream = Readable.fromWeb(upstream.body as unknown as Parameters<typeof Readable.fromWeb>[0]);
      nodeStream.on('error', () => {
        if (!res.headersSent) res.status(502).end();
        else res.end();
      });
      nodeStream.pipe(res);
    } catch {
      clearTimeout(connectTimer);
      if (!res.headersSent) {
        res.status(timedOut ? 504 : 502).json({ error: timedOut ? 'Audio stream timeout' : 'Audio stream unavailable' });
      } else {
        res.end();
      }
    }
  });

  app.get('/api/audio-meta', async (req, res) => {
    const rawUrl = String(req.query.url || '').trim();
    if (!rawUrl || !isSafeExternalUrl(rawUrl)) {
      res.status(400).json({ error: 'Invalid or unsafe audio URL' });
      return;
    }

    const probe = async (method: 'HEAD' | 'GET') => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3200);
      try {
        const resp = await fetch(rawUrl, {
          method,
          headers: { 'User-Agent': BROWSER_HEADERS['User-Agent'], 'Icy-MetaData': '1' },
          signal: controller.signal,
        });
        clearTimeout(timer);
        const contentType = resp.headers.get('content-type') || '';
        const icyBr = resp.headers.get('icy-br') || '';
        const icySr = resp.headers.get('icy-sr') || '';
        const contentLength = resp.headers.get('content-length') || '';
        await resp.body?.cancel().catch(() => {});
        return { ok: resp.ok, status: resp.status, contentType, icyBr, icySr, contentLength };
      } catch (err) {
        clearTimeout(timer);
        throw err;
      }
    };

    try {
      let info = await probe('HEAD').catch(() => null);
      if (!info || (!info.ok && info.status !== 206) || !info.contentType) {
        info = await probe('GET').catch(() => null);
      }
      if (!info) {
        res.json({ contentType: '', bitrateKbps: 0, sampleRateHz: 0, contentLength: 0 });
        return;
      }
      const bitrateKbps = parseInt(String(info.icyBr || '').split(',')[0].trim(), 10) || 0;
      const sampleRateHz = parseInt(String(info.icySr || '').trim(), 10) || 0;
      const contentLength = parseInt(String(info.contentLength || '').trim(), 10) || 0;
      res.json({
        contentType: info.contentType.split(';')[0].trim().toLowerCase(),
        bitrateKbps,
        sampleRateHz,
        contentLength,
      });
    } catch {
      res.json({ contentType: '', bitrateKbps: 0, sampleRateHz: 0, contentLength: 0 });
    }
  });

  app.post('/api/fetch-text', async (req, res) => {
    const url = String((req.body as { url?: string })?.url || '').trim();
    if (!url || !isSafeExternalUrl(url)) {
      res.status(400).json({ error: 'Invalid or unsafe URL' });
      return;
    }
    try {
      const resp = await fetchWithTimeout(url, {}, 7000);
      if (!resp.ok) {
        res.status(resp.status).json({ error: 'Failed to fetch resource' });
        return;
      }
      const text = await resp.text();
      res.json({ text: text.slice(0, 500_000) });
    } catch {
      res.status(502).json({ error: 'Remote request failed' });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Not built');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Melodic server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
