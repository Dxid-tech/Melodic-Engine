import { COVER_ARTWORKS } from '../data/catalog';
import type { Track } from '../types';

export function extractYouTubeId(input: string): string | null {
  const s = String(input || '').trim();
  if (!s) return null;
  if (/^[\w-]{11}$/.test(s)) return s;
  const patterns = [
    /[?&]v=([\w-]{11})/i,
    /youtu\.be\/([\w-]{11})/i,
    /youtube\.com\/embed\/([\w-]{11})/i,
    /youtube\.com\/shorts\/([\w-]{11})/i,
    /music\.youtube\.com\/watch\?v=([\w-]{11})/i,
  ];
  for (const rx of patterns) {
    const m = s.match(rx);
    if (m?.[1]) return m[1];
  }
  return null;
}

export function upgradeCoverUrl(rawUrl?: string): string {
  let url = String(rawUrl || '').trim();
  if (!url) return '';
  if (/proxy\.piped\./i.test(url)) {
    try {
      const parsed = new URL(url);
      const targetHost = parsed.searchParams.get('host');
      if (targetHost && /^[\w.-]+$/i.test(targetHost)) {
        url = `https://${targetHost}${parsed.pathname}`;
      }
    } catch {
      // Keep original url if URL parse fails
    }
  }
  const relMatch = url.match(/^\/vi(?:_webp)?\/([\w-]{11})\//i);
  if (relMatch) {
    return `https://i.ytimg.com/vi/${relMatch[1]}/maxresdefault.jpg`;
  }
  if (/googleusercontent\.com|ggpht\.com|proxy\.piped/i.test(url)) {
    return url
      .replace(/=w\d+-h\d+[^?&]*/gi, '=w1080-h1080-l90-rj')
      .replace(/=s\d+[^?&]*/gi, '=s1080');
  }
  const ytThumb = url.match(/^(https?:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/[\w-]{11}\/)(?:default|mqdefault|hqdefault|sddefault)\.(jpg|webp)(\?.*)?$/i);
  if (ytThumb) {
    return `${ytThumb[1]}maxresdefault.jpg`;
  }
  return url;
}

export function getYouTubeCoverCandidates(youtubeId: string): string[] {
  return [
    `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg`,
    `https://i.ytimg.com/vi/${youtubeId}/sddefault.jpg`,
    `https://i.ytimg.com/vi/${youtubeId}/hqdefault.jpg`,
    `https://i.ytimg.com/vi/${youtubeId}/mqdefault.jpg`,
  ];
}

export function resolveTrackCover(track?: Partial<Track> | null): string {
  if (!track) return COVER_ARTWORKS.velvetEcho;
  const c = track.cover;
  if (c && typeof c === 'string' && c.length > 2 && !c.includes('icon.svg') && !c.includes('undefined')) {
    return upgradeCoverUrl(c);
  }
  const yt = track.youtubeId || extractYouTubeId(track.src || '');
  if (yt) return `https://i.ytimg.com/vi/${yt}/maxresdefault.jpg`;
  if (track.platform === 'radio') return COVER_ARTWORKS.grooveRadio;
  if (track.platform === 'local') return COVER_ARTWORKS.lofiRain;
  return COVER_ARTWORKS.velvetEcho;
}

export function formatTime(secs: number): string {
  const total = Math.max(0, Math.floor(secs || 0));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function parseM3uContent(content: string): Track[] {
  const tracks: Track[] = [];
  const lines = content.split(/\r?\n/);
  let pendingTitle: string | null = null;
  let pendingArtist: string | null = null;

  lines.forEach((rawLine, idx) => {
    const line = rawLine.trim();
    if (!line) return;
    if (line.startsWith('#EXTINF:')) {
      const rest = line.substring(8);
      const comma = rest.indexOf(',');
      const meta = comma >= 0 ? rest.substring(comma + 1).trim() : '';
      if (meta.includes(' - ')) {
        const parts = meta.split(' - ');
        pendingArtist = parts[0].trim();
        pendingTitle = parts.slice(1).join(' - ').trim();
      } else {
        pendingTitle = meta || `Track ${idx + 1}`;
        pendingArtist = 'M3U';
      }
    } else if (!line.startsWith('#')) {
      const youtubeId = extractYouTubeId(line);
      tracks.push({
        id: `m3u_${Date.now()}_${idx}`,
        title: pendingTitle || `Track ${tracks.length + 1}`,
        artist: pendingArtist || 'Import',
        platform: youtubeId ? 'youtube' : 'local',
        cover: youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg` : COVER_ARTWORKS.lofiRain,
        src: youtubeId || line,
        youtubeId,
        duration: 0,
      });
      pendingTitle = null;
      pendingArtist = null;
    }
  });
  return tracks;
}

function stripBom(text: string): string {
  return String(text || '').replace(/^\uFEFF/, '');
}

function detectCsvDelimiter(headerLine: string): string {
  let comma = 0;
  let semi = 0;
  let tab = 0;
  let inQuotes = false;
  for (let i = 0; i < headerLine.length; i++) {
    const c = headerLine[i];
    if (c === '"') {
      inQuotes = !inQuotes;
      continue;
    }
    if (!inQuotes) {
      if (c === ',') comma++;
      else if (c === ';') semi++;
      else if (c === '\t') tab++;
    }
  }
  if (semi > comma && semi >= tab) return ';';
  if (tab > comma && tab > semi) return '\t';
  return ',';
}

function detectCsvContentDelimiter(content: string): string {
  const firstRecordEnd = (() => {
    let inQuotes = false;
    for (let i = 0; i < content.length; i++) {
      if (content[i] === '"') {
        if (inQuotes && content[i + 1] === '"') {
          i++;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (!inQuotes && (content[i] === '\n' || content[i] === '\r')) {
        return i;
      }
    }
    return content.length;
  })();
  return detectCsvDelimiter(content.slice(0, firstRecordEnd));
}

function parseCsvRows(content: string): string[][] {
  const delimiter = detectCsvContentDelimiter(content);
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const char = content[i];
    if (char === '"') {
      if (inQuotes && content[i + 1] === '"') {
        field += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (char === delimiter && !inQuotes) {
      row.push(field.trim());
      field = '';
    } else if ((char === '\n' || char === '\r') && !inQuotes) {
      row.push(field.trim());
      if (row.some((cell) => cell)) rows.push(row);
      row = [];
      field = '';
      if (char === '\r' && content[i + 1] === '\n') i++;
    } else {
      field += char;
    }
  }

  row.push(field.trim());
  if (row.some((cell) => cell)) rows.push(row);
  return rows;
}

export function isArtistOnlyCsv(content: string): boolean {
  const clean = stripBom(content);
  const rows = parseCsvRows(clean);
  if (!rows.length) return false;
  const cols = rows[0].map((c) => c.toLowerCase().trim());

  const hasArtistHeader = cols.some((c) =>
    /^(artist|artista|artists|artistas|artist name|artist name\(s\)|nombre|name|cantante|band|banda)$/.test(c)
  );
  const hasTrackHeader = cols.some((c) =>
    /^(title|titulo|título|track|track name|song|cancion|canción|url|src|source|youtube|youtubeid)$/.test(c)
  );

  if (hasArtistHeader && !hasTrackHeader) return true;
  // Single column without URLs = list of artists
  if (cols.length === 1 && !/https?:\/\/|[\w-]{11}/i.test(rows[0][0])) {
    const sample = rows.slice(0, 5).flat().join('\n');
    if (!/https?:\/\//i.test(sample)) return true;
  }
  return false;
}

export function parseArtistsCsvContent(
  content: string
): Array<{ name: string; genre?: string; cover?: string }> {
  const clean = stripBom(content);
  const rows = parseCsvRows(clean);
  if (!rows.length) return [];

  const firstCols = rows[0].map((c) => c.toLowerCase().trim());

  const findCol = (patterns: RegExp[]): number =>
    firstCols.findIndex((c) => patterns.some((rx) => rx.test(c)));

  let artistIdx = findCol([
    /^artist(s|\s*name(\(s\))?)?$/,
    /^artista(s)?$/,
    /^nombre(\s+del\s+artista)?$/,
    /^name$/,
    /^cantante$/,
    /^band(a)?$/,
  ]);
  const genreIdx = findCol([/^genre$/, /^g[eé]nero$/, /^style$/, /^estilo$/]);
  const coverIdx = findCol([/^cover$/, /^image(n)?$/, /^photo$/, /^foto$/, /^avatar$/, /^artwork$/]);

  const hasHeader = artistIdx >= 0 || genreIdx >= 0 || coverIdx >= 0;
  if (artistIdx < 0) artistIdx = 0;
  const start = hasHeader ? 1 : 0;

  const seen = new Set<string>();
  const artists: Array<{ name: string; genre?: string; cover?: string }> = [];

  for (let i = start; i < rows.length; i++) {
    const cols = rows[i];
    const rawName = String(cols[artistIdx] || '').trim();
    if (!rawName) continue;

    // Handle multi-artist Spotify CSV fields separated by semicolons/pipes if any
    const subNames =
      detectCsvContentDelimiter(clean) === ',' && rawName.includes(';')
        ? rawName.split(';').map((x) => x.trim()).filter(Boolean)
        : [rawName];

    for (const name of subNames) {
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);

      const genre = genreIdx >= 0 ? cols[genreIdx]?.trim() || undefined : undefined;
      const rawCover = coverIdx >= 0 ? cols[coverIdx]?.trim() || undefined : undefined;
      const cover = rawCover && /^https?:\/\//i.test(rawCover) ? upgradeCoverUrl(rawCover) : undefined;
      artists.push({ name, genre, cover });
    }
  }
  return artists;
}

export function parseCsvContent(content: string): Track[] {
  const clean = stripBom(content);
  const rows = parseCsvRows(clean);
  if (!rows.length) return [];
  const firstCols = rows[0].map((c) => c.toLowerCase().trim());
  const headerJoined = rows[0].join(',').toLowerCase();
  const hasHeader =
    headerJoined.includes('title') ||
    headerJoined.includes('titulo') ||
    headerJoined.includes('título') ||
    headerJoined.includes('track') ||
    headerJoined.includes('artist') ||
    headerJoined.includes('artista') ||
    headerJoined.includes('url') ||
    headerJoined.includes('src');
  const start = hasHeader ? 1 : 0;

  const colIndex = (rxs: RegExp[], fallback: number): number => {
    if (!hasHeader) return fallback;
    const found = firstCols.findIndex((c) => rxs.some((rx) => rx.test(c)));
    return found >= 0 ? found : -1;
  };

  const titleCol = colIndex([/^title$/, /^t[ií]tulo$/, /^track(\s*name)?$/, /^song$/, /^canci[oó]n$/], 0);
  const artistCol = colIndex([/^artist(s|\s*name(\(s\))?)?$/, /^artista(s)?$/], 1);
  const platformCol = colIndex([/^platform$/, /^plataforma$/, /^source$/], 2);
  const ytCol = colIndex([/^youtube(id)?$/, /^video(id)?$/], 3);
  const srcCol = colIndex([/^src$/, /^url$/, /^link$/, /^enlace$/], 4);
  const albumCol = colIndex([/^album( name)?$/, /^[aá]lbum$/], 5);
  const yearCol = colIndex([/^year$/, /^a[nñ]o$/], 6);
  const genreCol = colIndex([/^genre$/, /^g[eé]nero$/], 7);

  const tracks: Track[] = [];

  for (let i = start; i < rows.length; i++) {
    const cols = rows[i];
    const title = (titleCol >= 0 ? cols[titleCol] : cols[0])?.trim() || '';
    const artist = (artistCol >= 0 ? cols[artistCol] : cols[1])?.trim() || 'Unknown';
    const rawYt = (ytCol >= 0 ? cols[ytCol] : '')?.trim() || '';
    const rawSrc = (srcCol >= 0 ? cols[srcCol] : '')?.trim() || rawYt;

    if (!title && !rawSrc) continue;

    const youtubeId = extractYouTubeId(rawYt || rawSrc);
    const platRaw = ((platformCol >= 0 ? cols[platformCol] : '') || (youtubeId ? 'youtube' : 'youtube')).toLowerCase();
    const platform: Track['platform'] =
      platRaw === 'youtube' || platRaw === 'vk' || platRaw === 'yandex' || platRaw === 'radio' || platRaw === 'local'
        ? platRaw
        : 'youtube';

    const resolvedSrc =
      youtubeId || rawSrc || `resolve://${encodeURIComponent(`${artist !== 'Unknown' ? artist : ''} ${title}`.trim())}`;

    tracks.push({
      id: `csv_${Date.now()}_${i}`,
      title: title || `Track ${i}`,
      artist,
      platform: youtubeId ? 'youtube' : platform,
      youtubeId,
      src: resolvedSrc,
      cover: youtubeId ? `https://i.ytimg.com/vi/${youtubeId}/maxresdefault.jpg` : COVER_ARTWORKS.velvetEcho,
      album: (albumCol >= 0 ? cols[albumCol] : cols[5])?.trim() || '',
      year: (yearCol >= 0 ? cols[yearCol] : cols[6])?.trim() || '',
      genre: (genreCol >= 0 ? cols[genreCol] : cols[7])?.trim() || '',
      duration: 0,
    });
  }
  return tracks;
}

