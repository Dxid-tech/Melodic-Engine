import { useState } from 'react';
import yandexPluginCode from '../../plugins/yandex-music.js?raw';
import vkPluginCode from '../../plugins/vk-music.js?raw';
import {
  type StoredPlugin,
  getPluginCookie,
  installPlugin,
  loadPlugins,
  removePlugin,
  setPluginCookie,
  setPluginEnabled,
  syncPluginLibrary,
} from '../lib/plugins';

const EXAMPLE = `module.exports = {
  id: 'ejemplo',
  name: 'Ejemplo',
  version: '1.0',
  loginUrl: 'https://servicio.example/login',
  loginHint: 'Copia la cabecera Cookie de tu sesión',
  async search(query, ctx) {
    const r = await ctx.fetch('https://api.example/search?q=' + encodeURIComponent(query));
    const data = await r.json();
    return data.items.map((i) => ({ id: i.id, title: i.title, artist: i.artist, cover: i.cover, duration: i.seconds }));
  },
  async resolve(track, ctx) {
    const r = await ctx.fetch('https://api.example/stream/' + track.id);
    return { url: (await r.json()).url };
  },
};`;

export function PluginsSettings({ es, accentColor, onToast }: { es: boolean; accentColor: string; onToast: (m: string) => void }) {
  const [plugins, setPlugins] = useState<StoredPlugin[]>(() => loadPlugins());
  const [url, setUrl] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [syncing, setSyncing] = useState<string | null>(null);
  const [status, setStatus] = useState<Record<string, string>>({});
  const [cookies, setCookies] = useState<Record<string, string>>(() =>
    Object.fromEntries(loadPlugins().map((p) => [p.id, getPluginCookie(p.id)]))
  );
  const refresh = () => setPlugins(loadPlugins());

  const install = async () => {
    setBusy(true);
    try {
      const p = await installPlugin({ url, code });
      setCookies((c) => ({ ...c, [p.id]: getPluginCookie(p.id) }));
      setUrl('');
      setCode('');
      refresh();
      onToast(es ? `Plugin instalado: ${p.name}` : `Plugin installed: ${p.name}`);
    } catch (e) {
      onToast((es ? 'No se pudo instalar: ' : 'Install failed: ') + (e instanceof Error ? e.message : String(e)));
    } finally {
      setBusy(false);
    }
  };

  const field = 'w-full rounded-xl bg-zinc-950 border border-white/10 px-3 py-2 text-xs text-white font-mono';
  const btn = 'w-full h-11 rounded-xl bg-zinc-800 text-white text-sm font-semibold';

  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
        <p className="text-xs text-zinc-400">
          {es
            ? 'Los plugins son scripts JavaScript que añaden fuentes de música (búsqueda y reproducción) con inicio de sesión por cookies. Se ejecutan con los permisos de la app: instala solo plugins de confianza.'
            : 'Plugins are JavaScript scripts that add music sources (search and playback) with cookie login. They run with the app’s privileges: only install plugins you trust.'}
        </p>
        {[
          { label: 'Yandex Music', code: yandexPluginCode },
          { label: 'VK Música', code: vkPluginCode },
        ].map((entry) => (
          <button
            key={entry.label}
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                const p = await installPlugin({ code: entry.code });
                setCookies((c) => ({ ...c, [p.id]: getPluginCookie(p.id) }));
                refresh();
                onToast(es ? `${p.name} instalado: añade tu sesión` : `${p.name} installed: add your session`);
              } catch (e) {
                onToast(e instanceof Error ? e.message : String(e));
              } finally {
                setBusy(false);
              }
            }}
            className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-40"
            style={{ backgroundColor: accentColor }}
          >
            {es ? 'Instalar ' : 'Install '}
            {entry.label}
          </button>
        ))}
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…/plugin.js" className={field} />
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          rows={5}
          placeholder={es ? 'o pega aquí el código del plugin' : 'or paste the plugin code here'}
          className={field}
        />
        <button type="button" onClick={() => setCode(EXAMPLE)} className={btn}>
          {es ? 'Insertar plantilla de ejemplo' : 'Insert example template'}
        </button>
        <button
          type="button"
          disabled={busy || (!url.trim() && !code.trim())}
          onClick={install}
          className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-40"
          style={{ backgroundColor: accentColor }}
        >
          {busy ? '…' : es ? 'Instalar plugin' : 'Install plugin'}
        </button>
      </div>

      {plugins.map((p) => (
        <div key={p.id} className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-semibold text-white truncate">
              {p.name} {p.version && <span className="text-zinc-500 font-normal">v{p.version}</span>}
            </p>
            <button
              type="button"
              onClick={() => {
                setPluginEnabled(p.id, !p.enabled);
                refresh();
              }}
              className="px-3 h-8 rounded-lg bg-zinc-800 text-xs text-white"
            >
              {p.enabled ? (es ? 'Activado' : 'On') : es ? 'Desactivado' : 'Off'}
            </button>
          </div>
          {p.loginUrl && (
            <a href={p.loginUrl} target="_blank" rel="noreferrer" className="text-xs underline" style={{ color: accentColor }}>
              {es ? 'Abrir página de inicio de sesión' : 'Open login page'}
            </a>
          )}
          <p className="text-xs text-zinc-400">
            {p.loginHint || (es ? 'Pega la cabecera Cookie de tu sesión (herramientas de desarrollo → Red).' : 'Paste your session Cookie header (dev tools → Network).')}
          </p>
          <textarea
            value={cookies[p.id] || ''}
            onChange={(e) => setCookies((c) => ({ ...c, [p.id]: e.target.value }))}
            rows={3}
            placeholder="name=value; name2=value2"
            className={field}
          />
          {status[p.id] && <p className="text-xs text-zinc-300">{status[p.id]}</p>}
          <button
            type="button"
            disabled={syncing === p.id}
            onClick={async () => {
              setPluginCookie(p.id, cookies[p.id] || '');
              setSyncing(p.id);
              setStatus((st) => ({ ...st, [p.id]: es ? 'Sincronizando…' : 'Syncing…' }));
              try {
                const { tracks } = await syncPluginLibrary(p.id);
                window.dispatchEvent(
                  new CustomEvent('melodic-plugin-library', { detail: { pluginId: p.id, name: p.name, tracks } })
                );
                const msg = es
                  ? `${tracks.length} canciones sincronizadas (playlist "${p.name} · Mi música")`
                  : `${tracks.length} songs synced (playlist "${p.name} · My music")`;
                setStatus((st) => ({ ...st, [p.id]: msg }));
                onToast(msg);
              } catch (e) {
                setStatus((st) => ({ ...st, [p.id]: (es ? 'Error: ' : 'Error: ') + (e instanceof Error ? e.message : String(e)) }));
              } finally {
                setSyncing(null);
              }
            }}
            className="w-full h-10 rounded-xl bg-zinc-800 text-white text-sm font-semibold disabled:opacity-40"
          >
            {syncing === p.id ? '…' : es ? 'Sincronizar mi música' : 'Sync my music'}
          </button>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setPluginCookie(p.id, cookies[p.id] || '');
                setCookies((c) => ({ ...c, [p.id]: getPluginCookie(p.id) }));
                onToast(es ? 'Sesión guardada' : 'Session saved');
              }}
              className="flex-1 h-10 rounded-xl text-sm font-semibold text-zinc-950"
              style={{ backgroundColor: accentColor }}
            >
              {es ? 'Guardar sesión' : 'Save session'}
            </button>
            <button
              type="button"
              onClick={() => {
                removePlugin(p.id);
                refresh();
                onToast(es ? 'Plugin eliminado' : 'Plugin removed');
              }}
              className="flex-1 h-10 rounded-xl bg-red-500/20 text-red-300 text-sm font-semibold"
            >
              {es ? 'Eliminar' : 'Remove'}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
