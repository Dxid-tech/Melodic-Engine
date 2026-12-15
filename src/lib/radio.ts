import type { Track } from '../types';

const artistKey = (track: Track): string =>
  (track.artist || '').split(',')[0].trim().toLowerCase();

export function hasCompatibleRadioGenre(seed: Track, track: Track): boolean {
  const seedGenre = (seed.genre || '').trim().toLowerCase();
  const trackGenre = (track.genre || '').trim().toLowerCase();
  return !seedGenre || !trackGenre || seedGenre === trackGenre;
}

export function diversifyRadioTracks(tracks: Track[], seed: Track): Track[] {
  const remaining = tracks.slice();
  const result: Track[] = [];
  let previousArtist = artistKey(seed);
  while (remaining.length) {
    let index = remaining.findIndex((track) => {
      const artist = artistKey(track);
      return artist && artist !== previousArtist;
    });
    if (index < 0) index = 0;
    const [track] = remaining.splice(index, 1);
    result.push(track);
    previousArtist = artistKey(track);
  }
  return result;
}
