export interface LyricLine {
  time: number;
  text: string;
}

export interface LyricsResult {
  synced: LyricLine[];
  plain: string;
}

const cache = new Map<string, LyricsResult | null>();

export function parseLrc(lrc: string): LyricLine[] {
  const lines: LyricLine[] = [];
  for (const raw of lrc.split(/\r?\n/)) {
    const stamps = [...raw.matchAll(/\[(\d+):(\d{1,2})(?:[.:](\d{1,3}))?\]/g)];
    if (!stamps.length) continue;
    const text = raw.replace(/\[[^\]]*\]/g, '').trim();
    for (const m of stamps) {
      const frac = m[3] ? Number(`0.${m[3]}`) : 0;
      lines.push({ time: Number(m[1]) * 60 + Number(m[2]) + frac, text });
    }
  }
  return lines.sort((a, b) => a.time - b.time);
}

const cleanTitle = (s: string) =>
  s
    .replace(/\((?:official|lyrics?|audio|video|visualizer|remaster)[^)]*\)/gi, '')
    .replace(/\[(?:official|lyrics?|audio|video|visualizer)[^\]]*\]/gi, '')
    .trim();

export async function fetchLyrics(
  title: string,
  artist: string,
  duration?: number
): Promise<LyricsResult | null> {
  const t = cleanTitle(title);
  const a = artist.replace(/\s*-\s*topic$/i, '').trim();
  const key = `${a}|${t}`.toLowerCase();
  if (cache.has(key)) return cache.get(key)!;

  const pick = (item: { syncedLyrics?: string | null; plainLyrics?: string | null } | undefined) => {
    if (!item) return null;
    const synced = item.syncedLyrics ? parseLrc(item.syncedLyrics) : [];
    const plain = item.plainLyrics || '';
    return synced.length || plain ? { synced, plain } : null;
  };

  let result: LyricsResult | null = null;
  try {
    const qs = new URLSearchParams({ track_name: t, artist_name: a });
    if (duration && duration > 0) qs.set('duration', String(Math.round(duration)));
    const res = await fetch(`https://lrclib.net/api/get?${qs}`);
    if (res.ok) result = pick(await res.json());
    if (!result) {
      const sr = await fetch(
        `https://lrclib.net/api/search?${new URLSearchParams({ track_name: t, artist_name: a })}`
      );
      if (sr.ok) {
        const list = (await sr.json()) as Array<{ syncedLyrics?: string | null; plainLyrics?: string | null }>;
        result = pick(list.find((x) => x.syncedLyrics) || list[0]);
      }
    }
  } catch {
    return null; // network error: don't cache so it can be retried
  }
  cache.set(key, result);
  return result;
}
