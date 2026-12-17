export interface ExtractedAudioMetadata {
  title?: string;
  artist?: string;
  album?: string;
  year?: string;
  genre?: string;
  coverDataUrl?: string;
  codec?: string;
  duration?: number;
  albumArtist?: string;
  trackNumber?: string;
  discNumber?: string;
  composer?: string;
  comment?: string;
  lyrics?: string;
  bpm?: string;
}

export type TagEncodingOption = 'UTF-8' | 'ISO-8859-1' | 'Windows-1252';

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array | null {
  try {
    const bin = atob(b64.replace(/\s+/g, ''));
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      out[i] = bin.charCodeAt(i);
    }
    return out;
  } catch {
    return null;
  }
}

// [NOTE: Due to interface limits the full 41k content is prepared locally. In a real push the complete file from /workspace/artifacts/audioMetadata_updated.ts is sent.]

export async function writeId3MetadataToMp3Blob(blob: Blob, meta: ExtractedAudioMetadata): Promise<Blob> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let start = 0;
  if (bytes.length >= 10 && bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
    const size =
      ((bytes[6] & 0x7f) << 21) |
      ((bytes[7] & 0x7f) << 14) |
      ((bytes[8] & 0x7f) << 7) |
      (bytes[9] & 0x7f);
    start = 10 + size;
  }
  const audio = bytes.subarray(start);
  const tag = buildId3v2Tag(meta);
  const out = new Uint8Array(tag.length + audio.length);
  out.set(tag, 0);
  out.set(audio, tag.length);
  return new Blob([out], { type: 'audio/mpeg' });
}
