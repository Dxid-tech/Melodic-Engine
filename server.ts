import express from 'express';
import fs from 'fs';
import path from 'path';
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
  if (url && /proxy\.piped\./i.test(url)) {
    try {
      const parsed = new URL(url);
      const targetHost = parsed.searchParams.get('host');
      if (targetHost && /^[\w.-]+$/i.test(targetHost)) {
        url = `https://${targetHost}${parsed.pathname}`;
      }
    } catch {
      // Ignore malformed proxy URL
    }
  }
  if (url && /^https?:\/\//i.test(url)) {
    if (/googleusercontent\.com|ggpht\.com|proxy\.piped/i.test(url)) {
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

async function searchYouTubeServer(
  query: string,
  apiKey?: string,
  customHost?: string,
  embedFallback = false
): Promise<RemoteTrack[]> {
  const results: RemoteTrack[] = [];

  if (apiKey) {
    try {
      const apiUrl =
        'https://www.googleapis.com/youtube/v3/search?part=snippet&type=video&videoEmbeddable=true&maxResults=25&q=' +
        encodeURIComponent(query) +
        '&key=' +
        encodeURIComponent(apiKey);
      const res = await fetchWithTimeout(apiUrl);
      if (res.ok) {
        const data = (await res.json()) as {
          items?: Array<{
            id?: { videoId?: string };
            snippet?: {
              title?: string;
              channelTitle?: string;
              thumbnails?: {
                maxres?: { url?: string };
                standard?: { url?: string };
                high?: { url?: string };
                medium?: { url?: string };
              };
            };
          }>;
        };
        for (const it of data.items || []) {
          const youtubeId = it.id?.videoId;
          if (!youtubeId) continue;
          const bestThumb =
            it.snippet?.thumbnails?.maxres?.url ||
            it.snippet?.thumbnails?.standard?.url ||
            it.snippet?.thumbnails?.high?.url ||
            it.snippet?.thumbnails?.medium?.url;
          results.push({
            id: `yt_api_${youtubeId}`,
            title: it.snippet?.title || 'Track',
            artist: it.snippet?.channelTitle || 'YouTube',
            album: 'YouTube',
            platform: 'youtube',
            cover: upgradeServerCoverUrl(bestThumb, youtubeId),
            youtubeId,
            src: youtubeId,
            duration: 0,
          });
        }
        if (results.length) return results;
      }
    } catch {
      // Fallback to Piped/InnerTube
    }
  }

  const fetchHostTracks = async (host: string): Promise<RemoteTrack[]> => {
    const isInv = /inv|yewtu/i.test(host);
    const url = isInv
      ? `${host}/api/v1/search?q=${encodeURIComponent(query)}&type=video`
      : `${host}/search?q=${encodeURIComponent(query)}&filter=music_songs`;
    const res = await fetchWithTimeout(url, {}, 3500);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const data = (await res.json()) as unknown;
    const items = Array.isArray(data)
      ? data
      : ((data as { items?: unknown[]; results?: unknown[] }).items ||
        (data as { results?: unknown[] }).results ||
        []);
    const list: RemoteTrack[] = [];
    for (const raw of items.slice(0, 25)) {
      const it = raw as Record<string, unknown>;
      const idMatch = String(it.videoId || it.url || it.id || '').match(/([\w-]{11})/);
      const youtubeId = idMatch ? idMatch[1] : null;
      if (!youtubeId) continue;
      const rawThumb =
        typeof it.thumbnail === 'string'
          ? it.thumbnail
          : pickLargestYtThumb({ thumbnails: it.videoThumbnails }, youtubeId);
      list.push({
        id: `yt_live_${youtubeId}`,
        title: String(it.title || it.name || 'Track'),
        artist: String(it.author || it.uploaderName || it.uploader || it.artist || 'YouTube'),
        album: 'YouTube',
        platform: 'youtube',
        cover: upgradeServerCoverUrl(rawThumb, youtubeId),
        duration: Number(it.lengthSeconds || it.duration || 0) || 0,
        youtubeId,
        src: youtubeId,
      });
    }
    if (!list.length) throw new Error('Empty host results');
    return list;
  };

const DESKTOP_BROWSER_HEADERS = {
  'User-Agent':
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept-Language': 'en-US,en;q=0.9,es;q=0.8',
};

  const fetchInnerTubeTracks = async (): Promise<RemoteTrack[]> => {
    const body = JSON.stringify({
      context: { client: { clientName: 'WEB', clientVersion: '2.20241126.01.00', hl: 'en', gl: 'US' } },
      query,
    });
    const res = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/search?prettyPrint=false',
      {
        method: 'POST',
        headers: { ...DESKTOP_BROWSER_HEADERS, 'Content-Type': 'application/json' },
        body,
      },
      3500
    );
    if (!res.ok) throw new Error(`InnerTube HTTP ${res.status}`);
    const data = (await res.json()) as unknown;
    const list = extractTracksFromYtJson(data, 'yt_live', 'YouTube', 25);
    if (!list.length) throw new Error('Empty InnerTube results');
    return list;
  };

  const fetchHtmlSearchTracks = async (): Promise<RemoteTrack[]> => {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`,
      { headers: DESKTOP_BROWSER_HEADERS },
      3500
    );
    if (!res.ok) throw new Error(`YT HTML HTTP ${res.status}`);
    const html = await res.text();
    const match = html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
    if (!match?.[1]) throw new Error('No ytInitialData');
    const parsed = JSON.parse(match[1]) as unknown;
    const list = extractTracksFromYtJson(parsed, 'yt_live', 'YouTube', 25);
    if (!list.length) throw new Error('Empty YT HTML results');
    return list;
  };

  if (embedFallback) {
    try {
      return await fetchInnerTubeTracks();
    } catch {
      try {
        return await fetchHtmlSearchTracks();
      } catch {
        return results;
      }
    }
  }

  const hosts = [
    ...(customHost && isSafeExternalUrl(customHost) ? [customHost.replace(/\/+$/, '')] : []),
    'https://api.piped.private.coffee',
    'https://pipedapi.kavin.rocks',
    'https://inv.nadeko.net',
  ];

  try {
    return await Promise.any([fetchInnerTubeTracks(), fetchHtmlSearchTracks(), ...hosts.map(fetchHostTracks)]);
  } catch {
    return results;
  }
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

    const vr = (obj.playlistVideoRenderer ||
      obj.playlistPanelVideoRenderer ||
      obj.gridVideoRenderer ||
      obj.videoRenderer ||
      obj.videoWithContextRenderer ||
      obj.compactVideoRenderer) as Record<string, unknown> | undefined;

    if (vr && typeof vr.videoId === 'string' && /^[\w-]{11}$/.test(vr.videoId) && !seen.has(vr.videoId)) {
      seen.add(vr.videoId);
      const title =
        readRuns(vr.title) ||
        readRuns(vr.headline) ||
        String((vr.title as { content?: string })?.content || '').trim() ||
        `Track ${vr.videoId}`;
      const artist =
        readRuns(vr.shortBylineText) ||
        readRuns(vr.longBylineText) ||
        readRuns(vr.ownerText) ||
        'YouTube';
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

    const lvm = obj.lockupViewModel as Record<string, unknown> | undefined;
    if (lvm && typeof lvm.contentId === 'string' && /^[\w-]{11}$/.test(lvm.contentId) && !seen.has(lvm.contentId)) {
      const vid = lvm.contentId;
      seen.add(vid);
      const md = lvm.metadata as { lockupMetadataViewModel?: { title?: { content?: string }; metadata?: { contentMetadataViewModel?: { metadataRows?: Array<{ metadataParts?: Array<{ text?: { content?: string } }> }> } } } } | undefined;
      const lm = md?.lockupMetadataViewModel;
      const lTitle = String(lm?.title?.content || '').trim() || `Track ${vid}`;
      const lArtist =
        String(lm?.metadata?.contentMetadataViewModel?.metadataRows?.[0]?.metadataParts?.[0]?.text?.content || '').trim() ||
        'YouTube';
      tracks.push({
        id: `${idPrefix}_${vid}`,
        title: lTitle,
        artist: lArtist,
        album: fallbackAlbum,
        platform: 'youtube',
        youtubeId: vid,
        src: vid,
        cover: `https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`,
        duration: 0,
      });
    }

    const mr = obj.musicResponsiveListItemRenderer as Record<string, unknown> | undefined;
    if (mr) {
      const playlistItemData = mr.playlistItemData as { videoId?: string } | undefined;
      const vid = playlistItemData?.videoId;
      if (vid && /^[\w-]{11}$/.test(vid) && !seen.has(vid)) {
        seen.add(vid);
        const flexCols = Array.isArray(mr.flexColumns) ? mr.flexColumns : [];
        const col0 = (flexCols[0] as { musicResponsiveListItemFlexColumnRenderer?: { text?: unknown } })
          ?.musicResponsiveListItemFlexColumnRenderer?.text;
        const col1 = (flexCols[1] as { musicResponsiveListItemFlexColumnRenderer?: { text?: unknown } })
          ?.musicResponsiveListItemFlexColumnRenderer?.text;
        const mrThumb = (mr.thumbnail as { musicThumbnailRenderer?: { thumbnail?: unknown } })?.musicThumbnailRenderer
          ?.thumbnail;
        tracks.push({
          id: `${idPrefix}_${vid}`,
          title: readRuns(col0) || `Track ${vid}`,
          artist: readRuns(col1)?.split('•')[0]?.trim() || 'YouTube Music',
          album: fallbackAlbum,
          platform: 'youtube',
          youtubeId: vid,
          src: vid,
          cover: pickLargestYtThumb(mrThumb, vid),
          duration: 0,
        });
      }
    }

    for (const k of Object.keys(obj)) {
      if (
        k !== 'playlistVideoRenderer' &&
        k !== 'playlistPanelVideoRenderer' &&
        k !== 'gridVideoRenderer' &&
        k !== 'videoRenderer' &&
        k !== 'videoWithContextRenderer' &&
        k !== 'compactVideoRenderer' &&
        k !== 'lockupViewModel' &&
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
      const res = await fetchWithTimeout(
        `https://www.youtube.com/youtubei/v1/${endpoint}?prettyPrint=false`,
        {
          method: 'POST',
          headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            context: { client: { clientName: 'WEB', clientVersion: '2.20241126.01.00', hl: 'en', gl: 'US' } },
            continuation: contToken,
          }),
        },
        7000
      );
      if (!res.ok) break;
      const json = (await res.json()) as unknown;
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

async function fetchYouTubePlaylistServer(
  listId: string,
  opts?: { apiKey?: string; authHeader?: string; customHost?: string; seedVideoId?: string }
): Promise<{ title: string; tracks: RemoteTrack[] }> {
  let playlistTitle = 'YouTube Playlist';

  // 1. Official YouTube Data API v3 (OAuth Bearer or API Key) — full pagination
  if (opts?.authHeader || opts?.apiKey) {
    try {
      const headers: Record<string, string> = {};
      const keyParam = opts.apiKey ? `&key=${encodeURIComponent(opts.apiKey)}` : '';
      if (opts.authHeader) headers.Authorization = opts.authHeader;

      const metaRes = await fetchWithTimeout(
        `https://www.googleapis.com/youtube/v3/playlists?part=snippet&id=${encodeURIComponent(listId)}${keyParam}`,
        { headers },
        5000
      );
      if (metaRes.ok) {
        const metaJson = (await metaRes.json()) as {
          items?: Array<{ snippet?: { title?: string } }>;
        };
        playlistTitle = metaJson.items?.[0]?.snippet?.title || playlistTitle;
      }

      const apiTracks: RemoteTrack[] = [];
      const seen = new Set<string>();
      let pageToken = '';

      do {
        const pageParam = pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : '';
        const itemsRes = await fetchWithTimeout(
          `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet&maxResults=50&playlistId=${encodeURIComponent(
            listId
          )}${pageParam}${keyParam}`,
          { headers },
          6500
        );
        if (!itemsRes.ok) break;
        const itemsJson = (await itemsRes.json()) as {
          nextPageToken?: string;
          items?: Array<{
            snippet?: {
              title?: string;
              videoOwnerChannelTitle?: string;
              channelTitle?: string;
              resourceId?: { videoId?: string };
              thumbnails?: {
                maxres?: { url?: string };
                standard?: { url?: string };
                high?: { url?: string };
                medium?: { url?: string };
              };
            };
          }>;
        };
        for (const it of itemsJson.items || []) {
          const vid = it.snippet?.resourceId?.videoId;
          if (!vid || seen.has(vid)) continue;
          const title = it.snippet?.title || `Track ${vid}`;
          if (title === 'Deleted video' || title === 'Private video') continue;
          seen.add(vid);
          const bestThumb =
            it.snippet?.thumbnails?.maxres?.url ||
            it.snippet?.thumbnails?.standard?.url ||
            it.snippet?.thumbnails?.high?.url ||
            it.snippet?.thumbnails?.medium?.url;
          apiTracks.push({
            id: `ytpl_${listId}_${vid}`,
            title,
            artist: it.snippet?.videoOwnerChannelTitle || it.snippet?.channelTitle || 'YouTube',
            album: playlistTitle,
            platform: 'youtube',
            youtubeId: vid,
            src: vid,
            cover: upgradeServerCoverUrl(bestThumb, vid),
            duration: 0,
          });
        }
        pageToken = itemsJson.nextPageToken || '';
      } while (pageToken);

      if (apiTracks.length) return { title: playlistTitle, tracks: apiTracks };
    } catch {
      // Fallback to Piped / InnerTube / HTML / RSS
    }
  }

  // 2. Piped / Invidious public instances — full nextpage pagination
  const hosts = [
    ...(opts?.customHost && isSafeExternalUrl(opts.customHost) ? [opts.customHost.replace(/\/+$/, '')] : []),
    'https://api.piped.private.coffee',
    'https://pipedapi.kavin.rocks',
    'https://inv.nadeko.net',
  ];
  for (const host of hosts) {
    try {
      const isInv = /inv|yewtu/i.test(host);
      const url = isInv ? `${host}/api/v1/playlists/${encodeURIComponent(listId)}` : `${host}/playlists/${encodeURIComponent(listId)}`;
      const res = await fetchWithTimeout(url, { headers: BROWSER_HEADERS }, 5000);
      if (!res.ok) continue;
      const data = (await res.json()) as {
        name?: string;
        title?: string;
        nextpage?: string | null;
        relatedStreams?: Array<Record<string, unknown>>;
        videos?: Array<Record<string, unknown>>;
      };
      playlistTitle = data.name || data.title || playlistTitle;
      const pipedTracks: RemoteTrack[] = [];
      const seen = new Set<string>();
      const pushItems = (items: Array<Record<string, unknown>>) => {
        for (const it of items) {
          const idMatch = String(it.videoId || it.url || it.id || '').match(/([\w-]{11})/);
          const vid = idMatch ? idMatch[1] : null;
          if (!vid || seen.has(vid)) continue;
          seen.add(vid);
          const rawThumb =
            typeof it.thumbnail === 'string'
              ? it.thumbnail
              : pickLargestYtThumb({ thumbnails: it.videoThumbnails }, vid);
          pipedTracks.push({
            id: `ytpl_${listId}_${vid}`,
            title: String(it.title || `Track ${vid}`),
            artist: String(it.uploaderName || it.author || it.uploader || 'YouTube'),
            album: playlistTitle,
            platform: 'youtube',
            youtubeId: vid,
            src: vid,
            cover: upgradeServerCoverUrl(rawThumb, vid),
            duration: Number(it.duration || it.lengthSeconds || 0) || 0,
          });
        }
      };

      pushItems(data.relatedStreams || data.videos || []);

      let nextpage = !isInv ? data.nextpage : null;
      const seenNext = new Set<string>();
      while (nextpage && !seenNext.has(nextpage)) {
        seenNext.add(nextpage);
        try {
          const nextRes = await fetchWithTimeout(
            `${host}/nextpage/playlists/${encodeURIComponent(listId)}?nextpage=${encodeURIComponent(nextpage)}`,
            { headers: BROWSER_HEADERS },
            5000
          );
          if (!nextRes.ok) break;
          const nextJson = (await nextRes.json()) as {
            nextpage?: string | null;
            relatedStreams?: Array<Record<string, unknown>>;
          };
          const before = pipedTracks.length;
          pushItems(nextJson.relatedStreams || []);
          if (pipedTracks.length === before) break;
          nextpage = nextJson.nextpage || null;
        } catch {
          break;
        }
      }

      if (pipedTracks.length) return { title: playlistTitle, tracks: pipedTracks };
    } catch {
      // Try next host
    }
  }

  // 3. YouTube InnerTube browse + next with full continuation loop
  try {
    const isMix = listId.startsWith('RD') || Boolean(opts?.seedVideoId);
    if (isMix) {
      const nextRes = await fetchWithTimeout(
        'https://www.youtube.com/youtubei/v1/next?prettyPrint=false',
        {
          method: 'POST',
          headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            context: { client: { clientName: 'WEB', clientVersion: '2.20241126.01.00', hl: 'en', gl: 'US' } },
            playlistId: listId,
            ...(opts?.seedVideoId ? { videoId: opts.seedVideoId } : {}),
          }),
        },
        6500
      );
      if (nextRes.ok) {
        const nextJson = (await nextRes.json()) as unknown;
        const mixTracks = await collectYtContinuations('next', nextJson, `ytpl_${listId}`, playlistTitle);
        if (mixTracks.length) return { title: playlistTitle, tracks: mixTracks };
      }
    }

    const browseId = listId.startsWith('VL') ? listId : `VL${listId}`;
    const res = await fetchWithTimeout(
      'https://www.youtube.com/youtubei/v1/browse?prettyPrint=false',
      {
        method: 'POST',
        headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          context: { client: { clientName: 'WEB', clientVersion: '2.20241126.01.00', hl: 'en', gl: 'US' } },
          browseId,
        }),
      },
      7000
    );
    if (res.ok) {
      const data = (await res.json()) as {
        metadata?: { playlistMetadataRenderer?: { title?: string } };
      };
      playlistTitle = data?.metadata?.playlistMetadataRenderer?.title || playlistTitle;
      const tracks = await collectYtContinuations('browse', data, `ytpl_${listId}`, playlistTitle);
      if (tracks.length) return { title: playlistTitle, tracks };
    }
  } catch {
    // Fallback to HTML scrape
  }

  // 4. YouTube Playlist HTML page ytInitialData + continuation loop
  try {
    const htmlRes = await fetchWithTimeout(
      `https://www.youtube.com/playlist?list=${encodeURIComponent(listId)}`,
      { headers: BROWSER_HEADERS },
      7000
    );
    if (htmlRes.ok) {
      const html = await htmlRes.text();
      const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
      if (titleMatch?.[1]) {
        playlistTitle = decodeXmlEntities(titleMatch[1].replace(/\s*-\s*YouTube\s*$/i, '').trim()) || playlistTitle;
      }
      const markerMatch = html.match(/var\s+ytInitialData\s*=\s*(\{[\s\S]*?\});\s*<\/script>/);
      if (markerMatch?.[1]) {
        const parsed = JSON.parse(markerMatch[1]) as unknown;
        const tracks = await collectYtContinuations('browse', parsed, `ytpl_${listId}`, playlistTitle);
        if (tracks.length) return { title: playlistTitle, tracks };
      }
    }
  } catch {
    // Fallback to RSS feed
  }

  // 5. YouTube Public Playlist RSS feed fallback
  try {
    const rssRes = await fetchWithTimeout(
      `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(listId)}`,
      { headers: BROWSER_HEADERS },
      6000
    );
    if (rssRes.ok) {
      const xml = await rssRes.text();
      const feedTitleMatch = xml.match(/<feed[\s\S]*?<title>([^<]+)<\/title>/i);
      if (feedTitleMatch?.[1]) {
        playlistTitle = decodeXmlEntities(feedTitleMatch[1].trim()) || playlistTitle;
      }
      const entries = xml.split('<entry>').slice(1);
      const rssTracks: RemoteTrack[] = [];
      for (const entry of entries) {
        const vid = entry.match(/<yt:videoId>([\w-]{11})<\/yt:videoId>/)?.[1];
        if (!vid) continue;
        const title = decodeXmlEntities(entry.match(/<title>([\s\S]*?)<\/title>/)?.[1] || `Track ${vid}`);
        const artist = decodeXmlEntities(entry.match(/<author>\s*<name>([\s\S]*?)<\/name>/)?.[1] || 'YouTube');
        rssTracks.push({
          id: `ytpl_${listId}_${vid}`,
          title,
          artist,
          album: playlistTitle,
          platform: 'youtube',
          youtubeId: vid,
          src: vid,
          cover: `https://i.ytimg.com/vi/${vid}/maxresdefault.jpg`,
          duration: 0,
        });
      }
      if (rssTracks.length) return { title: playlistTitle, tracks: rssTracks };
    }
  } catch {
    // Ignore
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
  opts?: { apiKey?: string; customHost?: string; limit?: number; exclude?: string[]; round?: number }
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
      const nextRes = await fetchWithTimeout(
        'https://www.youtube.com/youtubei/v1/next?prettyPrint=false',
        {
          method: 'POST',
          headers: { ...BROWSER_HEADERS, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            context: { client: { clientName: 'WEB', clientVersion: '2.20241126.01.00', hl: 'en', gl: 'US' } },
            videoId: seed.videoId,
            playlistId: `RD${seed.videoId}`,
          }),
        },
        6000
      );
      if (nextRes.ok) {
        const json = (await nextRes.json()) as unknown;
        pushUnique(extractTracksFromYtJson(json, `radio_${seed.videoId}`, `${seed.title || 'Radio'} Mix`, 50));
      }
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
      queries.map((q) => searchYouTubeServer(q, opts?.apiKey, opts?.customHost).catch(() => [] as RemoteTrack[]))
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
      'Content-Type, Authorization, X-YouTube-Key, X-Proxy-Host, Range'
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
    const embedFallback = req.query.embedFallback === '1';
    const apiKey = String(req.headers['x-youtube-key'] || '').trim() || undefined;
    const customHost = String(req.headers['x-proxy-host'] || '').trim() || undefined;
    if (!q) {
      res.json({ tracks: [] });
      return;
    }
    const tracks = await searchYouTubeServer(q, apiKey, customHost, embedFallback);
    res.json({ tracks });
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
        const tracks = await searchYouTubeServer(primaryQuery);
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
    const apiKey = String(req.headers['x-youtube-key'] || '').trim() || undefined;
    const customHost = String(req.headers['x-proxy-host'] || '').trim() || undefined;
    const tracks = await fetchSongRadioServer(
      { videoId, title, artist, genre },
      { apiKey, customHost, limit, exclude, round }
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
      const resp = await fetchWithTimeout(
        `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`,
        {},
        1500
      );
      if (resp.ok) {
        const json = (await resp.json()) as { title?: string; author_name?: string };
        return {
          title: String(json.title || '').trim(),
          artist: String(json.author_name || '').trim(),
        };
      }
    } catch {
      // Ignore oEmbed errors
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
        'https://www.youtube.com/youtubei/v1/visitor_id?prettyPrint=false',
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
    const customHost = String(req.headers['x-proxy-host'] || '').trim();
    if (!videoId || !/^[\w-]{11}$/.test(videoId)) {
      res.status(400).json({ error: 'Invalid video ID' });
      return;
    }

    const cacheKey = `${videoId}|${title.toLowerCase()}|${artist.toLowerCase()}`;
    const cached = audioResolutionCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now() && !customHost) {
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

    const tryYouTubeExtractors = async (): Promise<{ url: string; source: string } | null> => {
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
          'https://www.youtube.com/youtubei/v1/player?prettyPrint=false',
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

      const hosts = [
        ...(customHost && isSafeExternalUrl(customHost) ? [customHost.replace(/\/+$/, '')] : []),
        'https://api.piped.private.coffee',
        'https://pipedapi.kavin.rocks',
        'https://inv.nadeko.net',
      ];

      const ytClients = [
        {
          name: 'ANDROID_VR',
          version: '1.56.21',
          ua: 'com.google.android.apps.youtube.vr.oculus/1.56.21 (Linux; U; Android 12L) gzip',
          clientId: '28',
          androidSdk: 32,
        },
        {
          name: 'IOS',
          version: '19.29.1',
          ua: 'com.google.ios.youtube/19.29.1 (iPhone16,2; U; CPU iOS 17_5_1 like Mac OS X;)',
          clientId: '5',
        },
      ];

      try {
        const url = await Promise.any([
          ...ytClients.map(tryInnerTubeClient),
          ...hosts.map(async (host) => {
            const isInv = /inv|yewtu/i.test(host);
            const target = isInv ? `${host}/api/v1/videos/${videoId}` : `${host}/streams/${videoId}`;
            const resp = await fetchWithTimeout(target, { headers: BROWSER_HEADERS }, 1000);
            if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
            const data = (await resp.json()) as {
              audioStreams?: Array<{ url?: string; bitrate?: number }>;
              adaptiveFormats?: Array<{ url?: string; type?: string; mimeType?: string; bitrate?: number; audioBitrate?: number }>;
            };
            const best =
              pickAudioFromFormats(data.audioStreams) ||
              pickAudioFromFormats(data.adaptiveFormats);
            if (!best) throw new Error('No audio stream');
            return best;
          }),
        ]);
        return { url, source: 'youtube' };
      } catch {
        return null;
      }
    };

    const [ytDirect, musicDirect] = await Promise.all([
      tryYouTubeExtractors(),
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
    const apiKey = String(req.headers['x-youtube-key'] || '').trim() || undefined;
    const authHeader = String(req.headers['authorization'] || '').trim() || undefined;
    const customHost = String(req.headers['x-proxy-host'] || '').trim() || undefined;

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
    const data = await fetchYouTubePlaylistServer(listId, {
      apiKey,
      authHeader,
      customHost,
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
      const target = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
      const resp = await fetchWithTimeout(target, {}, 5000);
      if (!resp.ok) {
        res.json({ title: `YouTube ${videoId}`, author_name: 'YouTube' });
        return;
      }
      const json = (await resp.json()) as { title?: string; author_name?: string };
      res.json({ title: json.title || `YouTube ${videoId}`, author_name: json.author_name || 'YouTube' });
    } catch {
      res.json({ title: `YouTube ${videoId}`, author_name: 'YouTube' });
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
