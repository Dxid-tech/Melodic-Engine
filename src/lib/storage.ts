import type { Playlist, Track } from '../types';

const DB_NAME = 'melodic_db';
const DB_VERSION = 2;
const STORE_NAME = 'kv';
const DOWNLOADS_STORE = 'downloads';
const PLAYLISTS_KEY = 'playlists';

interface OfflineDownloadRecord {
  id: string;
  track: Track;
  blob: Blob;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
      if (!db.objectStoreNames.contains(DOWNLOADS_STORE)) {
        db.createObjectStore(DOWNLOADS_STORE);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
  });
}

export async function saveOfflineDownload(track: Track, blob: Blob): Promise<Track> {
  const db = await openDb();
  const savedTrack = { ...track, src: `offline://${encodeURIComponent(track.id)}`, mime: blob.type || track.mime };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DOWNLOADS_STORE, 'readwrite');
    tx.objectStore(DOWNLOADS_STORE).put({ id: track.id, track: savedTrack, blob }, track.id);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Offline download save failed'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Offline download save aborted'));
    };
  });
  return { ...savedTrack, src: URL.createObjectURL(blob) };
}

export async function loadOfflineDownloads(): Promise<Track[]> {
  const db = await openDb();
  const records = await new Promise<OfflineDownloadRecord[]>((resolve, reject) => {
    const tx = db.transaction(DOWNLOADS_STORE, 'readonly');
    const request = tx.objectStore(DOWNLOADS_STORE).getAll();
    request.onsuccess = () => {
      db.close();
      resolve(request.result as OfflineDownloadRecord[]);
    };
    request.onerror = () => {
      db.close();
      reject(request.error || new Error('Offline downloads could not be loaded'));
    };
  });
  return records.map(({ track, blob }) => ({ ...track, src: URL.createObjectURL(blob) }));
}

export async function getOfflineDownload(id: string): Promise<Track | null> {
  const db = await openDb();
  return new Promise<Track | null>((resolve, reject) => {
    const tx = db.transaction(DOWNLOADS_STORE, 'readonly');
    const request = tx.objectStore(DOWNLOADS_STORE).get(id);
    request.onsuccess = () => {
      db.close();
      const record = request.result as OfflineDownloadRecord | undefined;
      if (!record?.blob) {
        resolve(null);
        return;
      }
      resolve({ ...record.track, src: URL.createObjectURL(record.blob) });
    };
    request.onerror = () => {
      db.close();
      reject(request.error || new Error('Offline download could not be loaded'));
    };
  });
}

export async function clearOfflineDownloads(): Promise<void> {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(DOWNLOADS_STORE, 'readwrite');
    tx.objectStore(DOWNLOADS_STORE).clear();
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error || new Error('Offline downloads could not be cleared'));
    };
    tx.onabort = () => {
      db.close();
      reject(tx.error || new Error('Offline download clear aborted'));
    };
  });
}

export async function loadPlaylistsFromDb(): Promise<Playlist[] | null> {
  try {
    const db = await openDb();
    return await new Promise<Playlist[] | null>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(PLAYLISTS_KEY);
      req.onsuccess = () => {
        const val = req.result;
        resolve(Array.isArray(val) ? (val as Playlist[]) : null);
      };
      req.onerror = () => resolve(null);
    });
  } catch {
    return null;
  }
}

export async function savePlaylistsToDb(playlists: Playlist[]): Promise<void> {
  try {
    localStorage.setItem('melodic_playlists', JSON.stringify(playlists));
  } catch {
    // Exceeded localStorage quota (e.g. huge unlimited playlist); IndexedDB handles full storage
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(playlists, PLAYLISTS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore IndexedDB errors
  }
}

export async function clearPlaylistsDb(): Promise<void> {
  try {
    localStorage.removeItem('melodic_playlists');
  } catch {
    // Ignore
  }
  try {
    const db = await openDb();
    await new Promise<void>((resolve) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(PLAYLISTS_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  } catch {
    // Ignore
  }
}
