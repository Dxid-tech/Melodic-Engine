import type { Track } from '../types';

export interface PluginInfo {
  id: string;
  name: string;
  version?: string;
  loginUrl?: string;
  loginHint?: string;
}

export interface StoredPlugin extends PluginInfo {
  code: string;
  sourceUrl?: string;
  enabled: boolean;
}

interface PluginResponse {
  status: number;
  ok: boolean;
  url: string;
  headers: { get(name: string): string | null };
  text(): Promise<string>;
  json(): Promise<any>;
}

interface PluginContext {
  cookie: string;
  fetch(url: string, init?: { method?: string; headers?: Record<string, string>; body?: string }): Promise<PluginResponse>;
}

interface PluginModule extends PluginInfo {
  search?(query: string, ctx: PluginContext): Promise<any[]> | any[];
  library?(ctx: PluginContext): Promise<any[]> | any[];
  resolve?(track: { id: string; title: string; artist: string }, ctx: PluginContext): Promise<any> | any;
}

const PLUGINS_KEY = 'melodic_plugins';
const COOKIES_KEY = 'melodic_plugin_cookies';

export function loadPlugins(): StoredPlugin[] {
  try {
    const raw = JSON.parse(localStorage.getItem(PLUGINS_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter((p) => p && typeof p.id === 'string' && typeof p.code === 'string') : [];
  } catch {
    return [];
  }
}

function savePlugins(list: StoredPlugin[]) {
  localStorage.setItem(PLUGINS_KEY, JSON.stringify(list));
  moduleCache.clear();
}

function loadCookies(): Record<string, string> {
  try {
    const raw = JSON.parse(localStorage.getItem(COOKIES_KEY) || '{}');
    return raw && typeof raw === 'object' ? raw : {};
  } catch {
    return {};
  }
}

export function getPluginCookie(id: string): string {
  return loadCookies()[id] || '';
}

export function setPluginCookie(id: string, cookie: string) {
  const all = loadCookies();
  const clean = cookie.replace(/^\s*cookie:\s*/i, '').replace(/[\r\n]+/g, '').trim();
  if (clean) all[id] = clean;
  else delete all[id];
  localStorage.setItem(COOKIES_KEY, JSON.stringify(all));
}

const moduleCache = new Map<string, PluginModule>();

function evaluate(code: string): PluginModule {
  const mod = { exports: {} as any };
  // Plugins are user-installed code: they run with the app's privileges
  const body = `"use strict";\nconst module = __m; const exports = __m.exports;\nconst __r = (function(){\n${code}\n})();\nreturn Object.keys(__m.exports).length ? __m.exports : __r;`;
  const result = new Function('__m', body)(mod);
  if (!result || typeof result !== 'object' || !result.id || !result.name) {
    throw new Error('El plugin debe exportar { id, name, search?, resolve? }');
  }
  if (!/^[a-z0-9_-]{2,32}$/i.test(String(result.id))) {
    throw new Error('El id del plugin solo admite letras, números, "-" y "_"');
  }
  return result as PluginModule;
}

function getModule(plugin: StoredPlugin): PluginModule {
  let mod = moduleCache.get(plugin.id);
  if (!mod) {
    mod = evaluate(plugin.code);
    moduleCache.set(plugin.id, mod);
  }
  return mod;
}

export async function pluginRelayFetch(
  url: string,
  init?: { method?: string; headers?: Record<string, string>; body?: string }
): Promise<PluginResponse> {
  const res = await fetch('/api/plugin-fetch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ url, method: init?.method || 'GET', headers: init?.headers || {}, body: init?.body }),
  });
  const data = await res.json().catch(() => null);
  if (!data || data.error) throw new Error(data?.error || `HTTP ${res.status}`);
  const status = Number(data.status) || 0;
  const contentType = String(data.contentType || '');
  return {
    status,
    ok: status >= 200 && status < 300,
    url: String(data.url || url),
    headers: { get: (n: string) => (n.toLowerCase() === 'content-type' ? contentType : null) },
    text: async () => String(data.body ?? ''),
    json: async () => JSON.parse(String(data.body ?? 'null')),
  };
}

function makeContext(pluginId: string): PluginContext {
  const cookie = getPluginCookie(pluginId);
  return {
    cookie,
    fetch: (url, init) => {
      const headers = { ...(init?.headers || {}) };
      if (cookie && !Object.keys(headers).some((k) => k.toLowerCase() === 'cookie')) headers.Cookie = cookie;
      return pluginRelayFetch(url, { ...init, headers });
    },
  };
}

export async function installPlugin(input: { url?: string; code?: string }): Promise<StoredPlugin> {
  let code = String(input.code || '').trim();
  const sourceUrl = input.url?.trim();
  if (!code && sourceUrl) {
    const res = await pluginRelayFetch(sourceUrl);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    code = (await res.text()).trim();
  }
  if (!code) throw new Error('Indica una URL o pega el código del plugin');
  const mod = evaluate(code);
  const stored: StoredPlugin = {
    id: String(mod.id),
    name: String(mod.name),
    version: mod.version ? String(mod.version) : undefined,
    loginUrl: mod.loginUrl ? String(mod.loginUrl) : undefined,
    loginHint: mod.loginHint ? String(mod.loginHint) : undefined,
    code,
    sourceUrl: sourceUrl || undefined,
    enabled: true,
  };
  savePlugins([...loadPlugins().filter((p) => p.id !== stored.id), stored]);
  return stored;
}

export function removePlugin(id: string) {
  savePlugins(loadPlugins().filter((p) => p.id !== id));
  setPluginCookie(id, '');
}

export function setPluginEnabled(id: string, enabled: boolean) {
  savePlugins(loadPlugins().map((p) => (p.id === id ? { ...p, enabled } : p)));
}

function toTrack(plugin: PluginInfo, it: any): Track | null {
  if (!it || it.id == null || !it.title) return null;
  const rawId = String(it.id);
  return {
    id: `plg_${plugin.id}_${rawId}`,
    title: String(it.title),
    artist: String(it.artist || plugin.name),
    album: String(it.album || plugin.name),
    cover: it.cover ? String(it.cover) : undefined,
    duration: Number(it.duration) || 0,
    platform: 'plugin',
    src: it.url ? String(it.url) : `plugin://${plugin.id}/${encodeURIComponent(rawId)}`,
  } as Track;
}

const withTimeout = <T,>(p: Promise<T> | T, ms: number): Promise<T> =>
  Promise.race([
    Promise.resolve(p),
    new Promise<never>((_, rej) => window.setTimeout(() => rej(new Error('timeout')), ms)),
  ]);

export async function searchPlugins(query: string): Promise<{ tracks: Track[]; errors: string[] }> {
  const active = loadPlugins().filter((p) => p.enabled);
  const errors: string[] = [];
  const groups = await Promise.all(
    active.map(async (plugin) => {
      try {
        const mod = getModule(plugin);
        if (!mod.search) return [] as Track[];
        const items = await withTimeout(mod.search(query, makeContext(plugin.id)), 15000);
        return (Array.isArray(items) ? items : [])
          .slice(0, 40)
          .map((it) => toTrack(plugin, it))
          .filter((t): t is Track => Boolean(t));
      } catch (err) {
        errors.push(`${plugin.name}: ${err instanceof Error ? err.message : String(err)}`);
        return [] as Track[];
      }
    })
  );
  return { tracks: groups.flat(), errors };
}

export async function syncPluginLibrary(id: string): Promise<{ plugin: StoredPlugin; tracks: Track[] }> {
  const plugin = loadPlugins().find((p) => p.id === id);
  if (!plugin) throw new Error('Plugin no encontrado');
  const mod = getModule(plugin);
  if (!mod.library) throw new Error('Este plugin no admite sincronizar tu música');
  const items = await withTimeout(mod.library(makeContext(plugin.id)), 120000);
  const seen = new Set<string>();
  const tracks = (Array.isArray(items) ? items : [])
    .map((it) => toTrack(plugin, it))
    .filter((t): t is Track => Boolean(t) && !seen.has(t!.id) && Boolean(seen.add(t!.id)));
  return { plugin, tracks };
}

export async function resolvePluginUrl(
  src: string,
  meta?: { title?: string; artist?: string }
): Promise<string | null> {
  const m = /^plugin:\/\/([^/]+)\/(.*)$/.exec(src);
  if (!m) return null;
  const plugin = loadPlugins().find((p) => p.id === m[1] && p.enabled);
  if (!plugin) return null;
  try {
    const mod = getModule(plugin);
    if (!mod.resolve) return null;
    const out = await mod.resolve(
      { id: decodeURIComponent(m[2]), title: meta?.title || '', artist: meta?.artist || '' },
      makeContext(plugin.id)
    );
    const url = typeof out === 'string' ? out : out?.url;
    return url ? String(url) : null;
  } catch (err) {
    console.warn(`Plugin ${plugin.id} resolve failed`, err);
    return null;
  }
}
