import type { Playlist } from '../types';

const DB_NAME = 'melodic_db';
const DB_VERSION = 1;
const STORE_NAME = 'kv';
const PLAYLISTS_KEY = 'playlists';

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
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('IndexedDB open failed'));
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
