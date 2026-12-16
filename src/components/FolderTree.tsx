import React, { useMemo, useState } from 'react';
import { ChevronRight, Folder, FolderOpen, Home, Trash2 } from 'lucide-react';
import type { CollectionDetailTarget } from './CollectionDetailView';
import type { Track } from '../types';

interface FolderTreeProps {
  tracks: Track[];
  es: boolean;
  accentColor: string;
  onOpenCollection: (target: CollectionDetailTarget) => void;
  onRemoveTracks: (tracks: Track[]) => void;
}

interface Node {
  name: string;
  path: string[];
  children: Map<string, Node>;
  own: Track[];
  total: Track[];
}

const newNode = (name: string, path: string[]): Node => ({
  name,
  path,
  children: new Map(),
  own: [],
  total: [],
});

function dirSegments(t: Track): string[] {
  const rel = String(t.relativePath || '').replace(/\\/g, '/');
  const parts = rel.split('/').filter(Boolean);
  parts.pop(); // file name
  if (parts.length) return parts;
  return t.folder ? [t.folder] : [];
}

export const FolderTree: React.FC<FolderTreeProps> = ({ tracks, es, accentColor, onOpenCollection, onRemoveTracks }) => {
  const [path, setPath] = useState<string[]>([]);

  const root = useMemo(() => {
    const r = newNode('', []);
    for (const t of tracks) {
      if (t.platform !== 'local') continue;
      let node = r;
      node.total.push(t);
      for (const seg of dirSegments(t)) {
        let child = node.children.get(seg);
        if (!child) {
          child = newNode(seg, [...node.path, seg]);
          node.children.set(seg, child);
        }
        node = child;
        node.total.push(t);
      }
      node.own.push(t);
    }
    return r;
  }, [tracks]);

  if (!root.total.length) return null;

  let current = root;
  for (const seg of path) {
    const next = current.children.get(seg);
    if (!next) break;
    current = next;
  }

  const children = [...current.children.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
  );

  return (
    <div className="space-y-3">
      <h3 className="font-display text-base font-bold text-white">
        {es ? 'Carpetas indexadas' : 'Indexed folders'}
      </h3>
      <div className="flex flex-wrap items-center gap-1 text-xs text-zinc-400">
        <button
          type="button"
          onClick={() => setPath([])}
          className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-white/10 text-zinc-100"
        >
          <Home className="w-3 h-3" />
          {es ? 'Raíz' : 'Root'}
        </button>
        {path.map((seg, i) => (
          <React.Fragment key={`${i}_${seg}`}>
            <ChevronRight className="w-3 h-3" />
            <button
              type="button"
              onClick={() => setPath(path.slice(0, i + 1))}
              className="px-2 py-1 rounded-full bg-white/10 text-zinc-100 max-w-[40vw] truncate"
            >
              {seg}
            </button>
          </React.Fragment>
        ))}
      </div>

      <div className="space-y-2">
        {children.map((child) => (
          <div
            key={child.path.join('/')}
            className="rounded-2xl bg-zinc-900/75 border border-white/10 px-4 py-3 flex items-center justify-between gap-3"
          >
            <button
              type="button"
              onClick={() => setPath(child.path)}
              className="flex items-center gap-3 min-w-0 flex-1 text-left"
            >
              <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
                <Folder className="w-5 h-5 text-white fill-white/80" />
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-white truncate">{child.name}</p>
                <p className="text-xs text-zinc-400 truncate">
                  {child.total.length} {es ? 'pistas' : 'tracks'}
                  {child.children.size > 0 &&
                    ` · ${child.children.size} ${es ? 'subcarpetas' : 'subfolders'}`}
                </p>
              </div>
            </button>
            <button
              type="button"
              onClick={() =>
                onOpenCollection({ kind: 'folder', title: child.name, tracks: child.total })
              }
              className="min-h-[34px] px-3 rounded-full text-[11px] font-semibold text-zinc-950 shrink-0"
              style={{ backgroundColor: accentColor }}
            >
              {es ? 'Abrir' : 'Open'}
            </button>
            <button
              type="button"
              aria-label={es ? 'Eliminar de la biblioteca' : 'Remove from library'}
              onClick={() => {
                const msg = es
                  ? `¿Eliminar ${child.total.length} pistas de "${child.name}" de la biblioteca? Los archivos del dispositivo no se borran.`
                  : `Remove ${child.total.length} tracks in "${child.name}" from the library? Device files are not deleted.`;
                if (window.confirm(msg)) {
                  onRemoveTracks(child.total);
                  setPath((p) => (p.join('/').startsWith(child.path.join('/')) ? p.slice(0, child.path.length - 1) : p));
                }
              }}
              className="min-w-[34px] min-h-[34px] rounded-full bg-rose-500/15 text-rose-400 flex items-center justify-center shrink-0"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </div>
        ))}

        {current.own.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onOpenCollection({
                kind: 'folder',
                title: current.name || (es ? 'Biblioteca' : 'Library'),
                tracks: current.own,
              })
            }
            className="w-full rounded-2xl bg-zinc-900/75 border border-white/10 px-4 py-3 flex items-center gap-3 text-left"
          >
            <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0">
              <FolderOpen className="w-5 h-5 text-white" />
            </div>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-white truncate">
                {es ? 'Pistas en esta carpeta' : 'Tracks in this folder'}
              </p>
              <p className="text-xs text-zinc-400">
                {current.own.length} {es ? 'pistas' : 'tracks'}
              </p>
            </div>
          </button>
        )}
      </div>
    </div>
  );
};
