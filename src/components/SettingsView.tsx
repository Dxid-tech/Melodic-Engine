import React, { useState } from 'react';
import {
  Activity,
  Bell,
  ChevronLeft,
  ChevronRight,
  Database,
  Disc,
  Download,
  Eye,
  FileUp,
  Gem,
  Globe,
  HardDrive,
  Heart,
  Layers,
  Palette,
  PlaySquare,
  Radio,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { translate } from '../i18n';
import type {
  Language,
  MiniPlayerStyle,
  PlatformId,
  PlayerBackground,
  PlayerLayout,
  RestoreMode,
  SettingsSubpageKey,
  UserProfile,
} from '../types';

interface SettingsViewProps {
  lang: Language;
  profile: UserProfile;
  platform: PlatformId;
  accentColor: string;
  customBg: string;
  miniStyle: MiniPlayerStyle;
  playerLayout: PlayerLayout;
  playerBg: PlayerBackground;
  visualizerEnabled: boolean;
  showPlatformTag: boolean;
  restoreMode: RestoreMode;
  insertPos: 'start' | 'end';
  continueQueue: boolean;
  proxyHost: string;
  stats: { plays: number; liked: number; playlists: number; downloads: number; catalog: number; recent: number };
  prefs: Record<string, boolean>;
  tasteGenres: string[];
  onTogglePref: (key: string) => void;
  onUpdateProfile: (p: UserProfile) => void;
  onToggleTasteGenre: (g: string) => void;
  onSetMiniStyle: (s: MiniPlayerStyle) => void;
  onSetPlayerLayout: (l: PlayerLayout) => void;
  onSetPlayerBg: (bg: PlayerBackground) => void;
  onSetVisualizer: (v: boolean) => void;
  onSetShowPlatformTag: (v: boolean) => void;
  onSetRestoreMode: (m: RestoreMode) => void;
  onToggleInsertPos: () => void;
  onSetContinueQueue: (v: boolean) => void;
  onSetProxyHost: (h: string) => void;
  onSetAccentColor: (c: string) => void;
  onSetCustomBg: (url: string) => void;
  onOpenLanguage: () => void;
  onOpenPlatformPicker: () => void;
  onOpenServices: () => void;
  onOpenEq: () => void;
  onClearHistory: () => void;
  onClearCache: () => void;
  onFactoryReset: () => void;
  onSignOutAll: () => void;
  onExportData: () => void;
  onTriggerFileImport: () => void;
  onOpenLinkImport: () => void;
  onTriggerAudioImport: () => void;
  onTriggerAudioFolderImport: () => void;
  onToast: (msg: string) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  profile,
  platform,
  accentColor,
  customBg,
  miniStyle,
  playerLayout,
  playerBg,
  visualizerEnabled,
  showPlatformTag,
  restoreMode,
  insertPos,
  continueQueue,
  proxyHost,
  stats,
  prefs,
  tasteGenres,
  onTogglePref,
  onUpdateProfile,
  onToggleTasteGenre,
  onSetMiniStyle,
  onSetPlayerLayout,
  onSetPlayerBg,
  onSetVisualizer,
  onSetShowPlatformTag,
  onSetRestoreMode,
  onToggleInsertPos,
  onSetContinueQueue,
  onSetProxyHost,
  onSetAccentColor,
  onSetCustomBg,
  onOpenLanguage,
  onOpenPlatformPicker,
  onOpenServices,
  onOpenEq,
  onClearHistory,
  onClearCache,
  onFactoryReset,
  onSignOutAll,
  onExportData,
  onTriggerFileImport,
  onOpenLinkImport,
  onTriggerAudioImport,
  onTriggerAudioFolderImport,
  onToast,
}) => {
  const [subpage, setSubpage] = useState<SettingsSubpageKey | null>(null);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftHandle, setDraftHandle] = useState(profile.handle);
  const [draftTags, setDraftTags] = useState(profile.tags);
  const [draftProxy, setDraftProxy] = useState(proxyHost);
  const [draftBg, setDraftBg] = useState(customBg);
  const [resetTapAt, setResetTapAt] = useState(0);

  const es = lang === 'es';

  const getStorageKb = () => {
    let total = 0;
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith('melodic_')) {
        total += (k.length + (localStorage.getItem(k) || '').length) * 2;
      }
    }
    return (total / 1024).toFixed(1);
  };

  const Toggle = ({ active, label, onClick }: { active: boolean; label: string; onClick: () => void }) => (
    <button
      type="button"
      onClick={onClick}
      className={`settings-toggle w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${active ? '' : 'bg-zinc-700'}`}
      style={active ? { backgroundColor: accentColor } : undefined}
      aria-pressed={active}
      role="switch"
      aria-label={label}
    >
      <div
        className={`settings-toggle-thumb w-5 h-5 rounded-full bg-white shadow transition-transform ${
          active ? 'translate-x-5' : 'translate-x-0'
        }`}
      />
    </button>
  );

  const openSub = (k: SettingsSubpageKey) => {
    if (k === 'edit_profile') {
      setDraftName(profile.name);
      setDraftHandle(profile.handle);
      setDraftTags(profile.tags);
    }
    if (k === 'proxy') setDraftProxy(proxyHost);
    if (k === 'customization') setDraftBg(customBg);
    setSubpage(k);
  };

  if (subpage) {
    const titles: Record<SettingsSubpageKey, string> = {
      edit_profile: translate(lang, 'edit'),
      privacy: translate(lang, 'privacy'),
      subscription: translate(lang, 'subscription'),
      taste: translate(lang, 'taste'),
      statistics: translate(lang, 'statistics'),
      notifications: translate(lang, 'notifications'),
      general: translate(lang, 'general'),
      audio: translate(lang, 'audio'),
      cache: translate(lang, 'cache'),
      proxy: translate(lang, 'proxy'),
      view: translate(lang, 'view'),
      player: translate(lang, 'playerSettings'),
      miniplayer: translate(lang, 'miniplayer'),
      customization: translate(lang, 'customization'),
      import_menu: translate(lang, 'import'),
    };

    return (
      <div className="settings-view settings-subpage space-y-6 pb-8 max-w-2xl">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => setSubpage(null)}
            className="min-w-[44px] min-h-[44px] rounded-full bg-zinc-900 border border-white/10 flex items-center justify-center text-white hover:bg-zinc-800"
            aria-label="Back"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h1 className="font-display text-2xl font-bold text-white">{titles[subpage]}</h1>
        </div>

        {subpage === 'edit_profile' && (
          <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">{es ? 'Nombre' : 'Name'}</label>
              <input
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Handle</label>
              <input
                value={draftHandle}
                onChange={(e) => setDraftHandle(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-400 mb-1.5">Tags</label>
              <input
                value={draftTags}
                onChange={(e) => setDraftTags(e.target.value)}
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                onUpdateProfile({
                  name: draftName.trim() || 'Melodic User',
                  handle: draftHandle.trim() || '@melodic_user',
                  tags: draftTags.trim() || '#music',
                });
                setSubpage(null);
              }}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950"
              style={{ backgroundColor: accentColor }}
            >
              {translate(lang, 'save')}
            </button>
          </div>
        )}

        {subpage === 'privacy' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5">
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Modo incógnito' : 'Incognito mode'}</p>
                <p className="text-xs text-zinc-400">{es ? 'No guardar historial reciente' : 'Pause listening history'}</p>
              </div>
              <Toggle
                active={!!prefs.incognito}
                label={es ? 'Modo incógnito' : 'Incognito mode'}
                onClick={() => onTogglePref('incognito')}
              />
            </div>
            <button
              type="button"
              onClick={onClearHistory}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-rose-400">{es ? 'Borrar historial reciente' : 'Clear recent history'}</p>
                <p className="text-xs text-zinc-400">{stats.recent} {translate(lang, 'tracks')}</p>
              </div>
              <Trash2 className="w-4 h-4 text-rose-400" />
            </button>
            <button
              type="button"
              onClick={onSignOutAll}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Cerrar sesiones conectadas' : 'Sign out of connected services'}</p>
                <p className="text-xs text-zinc-400">{es ? 'Desconectar YouTube y otras cuentas' : 'Disconnect YouTube and other accounts'}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
          </div>
        )}

        {subpage === 'subscription' && (
          <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-6 text-center space-y-4">
            <Gem className="w-10 h-10 mx-auto" style={{ color: accentColor }} />
            <div>
              <h3 className="font-display text-lg font-bold text-white">Melodic Open Edition</h3>
              <p className="text-xs text-zinc-400 mt-1">
                {es
                  ? 'Todas las funciones desbloqueadas localmente (EQ 5 bandas, YouTube, M3U/CSV).'
                  : 'All local features unlocked (5-band EQ, YouTube, M3U/CSV import).'}
              </p>
            </div>
            <button
              type="button"
              onClick={onOpenServices}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950"
              style={{ backgroundColor: accentColor }}
            >
              {translate(lang, 'yourServices')}
            </button>
          </div>
        )}

        {subpage === 'taste' && (
          <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4">
            <p className="text-xs font-medium text-zinc-400 mb-3">{es ? 'Géneros favoritos' : 'Favorite genres'}</p>
            <div className="flex flex-wrap gap-2">
              {['Pop', 'Rock', 'Electronic', 'Lo-Fi', 'Hip-Hop', 'Jazz', 'Indie', 'Synthwave', 'Latin', 'Classical'].map((g) => {
                const active = tasteGenres.includes(g);
                return (
                  <button
                    key={g}
                    type="button"
                    onClick={() => onToggleTasteGenre(g)}
                    className={`min-h-[38px] px-4 rounded-lg text-xs font-semibold transition-colors ${
                      active ? 'text-zinc-950' : 'bg-zinc-950 text-zinc-300 border border-white/10'
                    }`}
                    style={active ? { backgroundColor: accentColor } : undefined}
                  >
                    {g}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {subpage === 'statistics' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            {[
              [es ? 'Reproducciones totales' : 'Total plays', stats.plays],
              [translate(lang, 'favorites'), stats.liked],
              [translate(lang, 'playlists'), stats.playlists],
              [translate(lang, 'downloads'), stats.downloads],
              [es ? 'Catálogo total' : 'Total catalog', stats.catalog],
            ].map(([label, val]) => (
              <div key={String(label)} className="flex items-center justify-between px-4 py-3.5">
                <span className="text-sm text-zinc-300">{label}</span>
                <span className="text-sm font-mono-tabular font-semibold text-white">{val}</span>
              </div>
            ))}
          </div>
        )}

        {subpage === 'notifications' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5">
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Controles del reproductor del sistema' : 'System media controls'}</p>
                <p className="text-xs text-zinc-400">
                  {es ? 'Permitir reproducir y pausar desde la pantalla bloqueada' : 'Allow playback controls on the lock screen'}
                </p>
              </div>
              <Toggle
                active={prefs.notif_media !== false}
                label={es ? 'Controles del reproductor del sistema' : 'System media controls'}
                onClick={() => onTogglePref('notif_media')}
              />
            </div>
          </div>
        )}

        {subpage === 'audio' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 px-4 py-3.5">
              <p className="text-sm font-semibold text-white">{es ? 'Calidad de origen' : 'Source quality'}</p>
              <p className="text-xs text-zinc-400 mt-1">
                {es ? 'La calidad disponible depende del archivo o servicio de origen.' : 'Available quality depends on the source file or service.'}
              </p>
            </div>

            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={onOpenEq}
                className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
              >
                <div>
                  <p className="text-sm font-semibold text-white">{translate(lang, 'equalizer')}</p>
                  <p className="text-xs text-zinc-400">5 bands + Preamp</p>
                </div>
                <SlidersHorizontal className="w-4 h-4 text-zinc-400" />
              </button>
              <div className="flex items-center justify-between px-4 py-3.5">
                <p className="text-sm font-semibold text-white">{es ? 'Normalizar volumen' : 'Volume normalization'}</p>
                <Toggle
                  active={!!prefs.norm}
                  label={es ? 'Normalizar volumen' : 'Volume normalization'}
                  onClick={() => onTogglePref('norm')}
                />
              </div>
            </div>
          </div>
        )}

        {subpage === 'cache' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-6 text-center">
              <p className="text-3xl font-mono-tabular font-bold text-white">{getStorageKb()} KB</p>
              <p className="text-xs text-zinc-400 mt-1">{es ? 'Metadatos guardados en el navegador' : 'Metadata stored in this browser'}</p>
            </div>

            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
              <div className="flex items-center justify-between px-4 py-3.5">
                <span className="text-sm text-zinc-300">{translate(lang, 'downloads')}</span>
                <span className="text-sm font-mono-tabular text-white">{stats.downloads}</span>
              </div>
              <div className="flex items-center justify-between px-4 py-3.5">
                <span className="text-sm text-zinc-300">{translate(lang, 'recent')}</span>
                <span className="text-sm font-mono-tabular text-white">{stats.recent}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClearCache}
              className="w-full h-11 rounded-xl bg-zinc-900 border border-white/10 hover:bg-zinc-800 text-sm font-semibold text-white"
            >
              {es ? 'Borrar historial y elementos ocultos' : 'Clear history and hidden items'}
            </button>

            <button
              type="button"
              onClick={() => {
                const now = Date.now();
                if (now - resetTapAt > 4000) {
                  setResetTapAt(now);
                  onToast(es ? 'Pulsa otra vez para confirmar' : 'Tap again to confirm');
                  return;
                }
                setResetTapAt(0);
                onFactoryReset();
                setSubpage(null);
              }}
              className="w-full h-11 rounded-xl bg-rose-500/15 border border-rose-500/30 hover:bg-rose-500/25 text-sm font-semibold text-rose-300"
            >
              {es ? 'Restablecer todos los datos' : 'Reset all local data'}
            </button>
          </div>
        )}

        {subpage === 'proxy' && (
          <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-white">
                {es ? 'Usar instancia Piped propia' : 'Custom Piped / Proxy host'}
              </span>
              <Toggle
                active={!!prefs.use_proxy}
                label={es ? 'Usar instancia Piped propia' : 'Use a custom Piped instance'}
                onClick={() => onTogglePref('use_proxy')}
              />
            </div>
            <div>
              <label className="block text-xs text-zinc-400 mb-1.5">URL</label>
              <input
                value={draftProxy}
                onChange={(e) => setDraftProxy(e.target.value)}
                placeholder="https://pipedapi.kavin.rocks"
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                onSetProxyHost(draftProxy.trim());
                onToast(translate(lang, 'save'));
              }}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950"
              style={{ backgroundColor: accentColor }}
            >
              {translate(lang, 'save')}
            </button>
          </div>
        )}

        {subpage === 'view' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-sm font-semibold text-white">{es ? 'Visualizador de fondo' : 'Audio visualizer'}</span>
              <Toggle
                active={visualizerEnabled}
                label={es ? 'Visualizador de fondo' : 'Background visualizer'}
                onClick={() => onSetVisualizer(!visualizerEnabled)}
              />
            </div>
            <div className="flex items-center justify-between px-4 py-3.5">
              <span className="text-sm font-semibold text-white">{es ? 'Mostrar plataforma en búsqueda' : 'Show platform in search'}</span>
              <Toggle
                active={showPlatformTag}
                label={es ? 'Mostrar plataforma en búsqueda' : 'Show platform in search'}
                onClick={() => onSetShowPlatformTag(!showPlatformTag)}
              />
            </div>
          </div>
        )}

        {subpage === 'miniplayer' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            {(['pill', 'standard', 'minimal', 'deck'] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onSetMiniStyle(s)}
                className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
              >
                <span className="text-sm font-semibold text-white capitalize">{s}</span>
                {miniStyle === s && <span style={{ color: accentColor }}>✓</span>}
              </button>
            ))}
          </div>
        )}

        {subpage === 'player' && (
          <div className="space-y-4">
            <div>
              <p className="text-xs font-medium text-zinc-400 mb-2">Layout</p>
              <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
                {(['standard', 'vinyl', 'big'] as const).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => onSetPlayerLayout(l)}
                    className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
                  >
                    <span className="text-sm font-semibold text-white capitalize">{l}</span>
                    {playerLayout === l && <span style={{ color: accentColor }}>✓</span>}
                  </button>
                ))}
              </div>
            </div>
            <div>
              <p className="text-xs font-medium text-zinc-400 mb-2">Player Background</p>
              <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
                {(['none', 'tint', 'unified', 'cover', 'color'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => onSetPlayerBg(b)}
                    className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
                  >
                    <span className="text-sm font-semibold text-white capitalize">{b}</span>
                    {playerBg === b && <span style={{ color: accentColor }}>✓</span>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {subpage === 'general' && (
          <div className="space-y-4">
            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
              <button
                type="button"
                onClick={onOpenPlatformPicker}
                className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
              >
                <div className="text-left">
                  <p className="text-sm font-semibold text-white">{translate(lang, 'platform')}</p>
                  <p className="text-xs text-zinc-400">{platform.toUpperCase()}</p>
                </div>
                <ChevronRight className="w-4 h-4 text-zinc-500" />
              </button>
              <button
                type="button"
                onClick={onToggleInsertPos}
                className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
              >
                <span className="text-sm font-semibold text-white">{es ? 'Dónde colocar nuevas listas' : 'New playlist position'}</span>
                <span className="text-xs text-zinc-400">
                  {insertPos === 'start' ? (es ? 'Inicio' : 'Start') : es ? 'Final' : 'End'} ›
                </span>
              </button>
              <div className="flex items-center justify-between px-4 py-3.5">
                <span className="text-sm font-semibold text-white">{es ? 'Continuar la cola' : 'Continue queue'}</span>
                <Toggle
                  active={continueQueue}
                  label={es ? 'Continuar la cola' : 'Continue queue'}
                  onClick={() => onSetContinueQueue(!continueQueue)}
                />
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4">
              <p className="text-xs font-medium text-zinc-400 mb-3">{es ? 'Al iniciar, mostrar' : 'On startup, show'}</p>
              <div className="flex flex-wrap gap-2">
                {(['nothing', 'track'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => onSetRestoreMode(m)}
                    className={`min-h-[38px] px-4 rounded-xl text-xs font-semibold ${
                      restoreMode === m ? 'text-zinc-950' : 'bg-zinc-950 text-zinc-300 border border-white/10'
                    }`}
                    style={restoreMode === m ? { backgroundColor: accentColor } : undefined}
                    aria-pressed={restoreMode === m}
                  >
                    {m === 'nothing' ? (es ? 'Nada' : 'Nothing') : es ? 'Última pista' : 'Last track'}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {subpage === 'customization' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4">
              <p className="text-xs font-medium text-zinc-400 mb-3">{es ? 'Color de acento' : 'Accent color'}</p>
              <div className="flex flex-wrap gap-2.5">
                {['#f59e0b', '#ffffff', '#ff4d6d', '#1db954', '#38bdf8', '#a855f7'].map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onSetAccentColor(c)}
                    className={`w-10 h-10 rounded-full border-2 transition-transform ${
                      accentColor === c ? 'scale-110 border-white' : 'border-white/20'
                    }`}
                    style={{ backgroundColor: c }}
                    aria-label={`Select accent color ${c}`}
                    aria-pressed={accentColor === c}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <p className="text-xs font-medium text-zinc-400">
                {es ? 'Fondo personalizado (URL imagen)' : 'Custom background (Image URL)'}
              </p>
              <input
                value={draftBg}
                onChange={(e) => setDraftBg(e.target.value)}
                placeholder="https://..."
                className="w-full h-11 px-3.5 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
              <button
                type="button"
                onClick={() => {
                  onSetCustomBg(draftBg.trim());
                  onToast(translate(lang, 'save'));
                }}
                className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950"
                style={{ backgroundColor: accentColor }}
              >
                {translate(lang, 'save')}
              </button>
            </div>
          </div>
        )}

        {subpage === 'import_menu' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <button
              type="button"
              onClick={onTriggerFileImport}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">JSON / M3U / CSV</p>
                <p className="text-xs text-zinc-400">{es ? 'Importar archivo de playlist' : 'Import playlist file'}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
            <button
              type="button"
              onClick={onOpenLinkImport}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{translate(lang, 'importLink')}</p>
                <p className="text-xs text-zinc-400">{translate(lang, 'importLinkHint')}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
            <button
              type="button"
              onClick={onTriggerAudioImport}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{translate(lang, 'sheetFolder')}</p>
                <p className="text-xs text-zinc-400">MP3, M4A, FLAC, OGG, WAV + JPG/PNG</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
            <button
              type="button"
              onClick={onTriggerAudioFolderImport}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">
                  {es ? 'Carpeta de música y carátulas' : 'Music folder & covers'}
                </p>
                <p className="text-xs text-zinc-400">
                  {es ? 'Carga toda una carpeta de MP3s y portadas' : 'Load an entire folder of MP3s & cover art'}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>
          </div>
        )}
      </div>
    );
  }

  const Row = ({
    icon: Icon,
    label,
    detail,
    onClick,
  }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    detail?: string;
    onClick: () => void;
  }) => (
    <button
      type="button"
      onClick={onClick}
      className="settings-row group w-full min-h-[52px] flex items-center justify-between px-4 py-3 text-left transition-colors"
    >
      <div className="flex items-center gap-3.5 min-w-0">
        <Icon className="settings-row-icon w-5 h-5 shrink-0" />
        <span className="text-sm font-medium text-zinc-100 truncate">{label}</span>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        {detail && <span className="text-xs text-zinc-400">{detail}</span>}
        <ChevronRight className="w-4 h-4 text-zinc-600 transition-transform group-hover:translate-x-0.5" />
      </div>
    </button>
  );

  return (
    <div className="settings-view space-y-8 pb-8 max-w-3xl">
      <header className="settings-hero">
        <div className="min-w-0">
          <p className="settings-kicker">{es ? 'TU ESPACIO MUSICAL' : 'YOUR MUSIC SPACE'}</p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
            {translate(lang, 'settings')}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {es ? 'Ajusta Melodic a tu manera.' : 'Make Melodic feel like yours.'}
          </p>
        </div>
        <div className="settings-hero-mark" aria-hidden="true">
          <Sparkles className="w-6 h-6" />
        </div>
      </header>

      {/* Profile Header Card */}
      <div className="settings-profile-card rounded-2xl bg-zinc-900/70 border border-white/10 p-5 flex items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          <div
            className="w-14 h-14 rounded-full border border-white/10 flex items-center justify-center shrink-0"
            style={{ background: `linear-gradient(145deg, ${accentColor}55, rgba(24,24,27,.95))` }}
          >
            <User className="w-7 h-7 text-white" />
          </div>
          <div className="min-w-0">
            <h2 className="font-display text-lg font-bold text-white truncate">{profile.name}</h2>
            <p className="text-xs text-zinc-400 truncate">
              {profile.handle} ·{' '}
              {new Date().toLocaleDateString(lang === 'es' ? 'es-ES' : 'en-US', {
                year: 'numeric',
                month: 'long',
                day: 'numeric',
              })}
            </p>
            <p className="text-xs text-zinc-300 truncate mt-1">{profile.tags}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => openSub('edit_profile')}
          className="min-h-[40px] px-4 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-xs font-semibold text-white shrink-0"
        >
          {translate(lang, 'edit')}
        </button>
      </div>

      {/* Account & Preferences */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">{translate(lang, 'profile')}</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row icon={Eye} label={translate(lang, 'privacy')} onClick={() => openSub('privacy')} />
          <Row icon={Gem} label={translate(lang, 'subscription')} onClick={() => openSub('subscription')} />
          <Row icon={Heart} label={translate(lang, 'taste')} onClick={() => openSub('taste')} />
          <Row icon={Activity} label={translate(lang, 'statistics')} onClick={() => openSub('statistics')} />
          <Row icon={Bell} label={translate(lang, 'notifications')} onClick={() => openSub('notifications')} />
        </div>
      </div>

      {/* Application */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">{translate(lang, 'application')}</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row icon={Sliders} label={translate(lang, 'general')} detail={platform.toUpperCase()} onClick={() => openSub('general')} />
          <Row icon={Radio} label={translate(lang, 'audio')} detail={es ? 'EQ · 5 bandas' : '5-band EQ'} onClick={() => openSub('audio')} />
          <Row icon={HardDrive} label={translate(lang, 'cache')} detail={`${getStorageKb()} KB`} onClick={() => openSub('cache')} />
          <Row icon={Database} label={translate(lang, 'proxy')} onClick={() => openSub('proxy')} />
          <Row icon={Globe} label={translate(lang, 'language')} detail={lang === 'es' ? 'Español' : 'English'} onClick={onOpenLanguage} />
        </div>
      </div>

      {/* Interface */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">{translate(lang, 'interface')}</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row icon={Eye} label={translate(lang, 'view')} onClick={() => openSub('view')} />
          <Row icon={Disc} label={translate(lang, 'playerSettings')} detail={playerLayout} onClick={() => openSub('player')} />
          <Row icon={PlaySquare} label={translate(lang, 'miniplayer')} detail={miniStyle} onClick={() => openSub('miniplayer')} />
          <Row icon={Palette} label={translate(lang, 'customization')} onClick={() => openSub('customization')} />
          <Row icon={Sparkles} label={translate(lang, 'yourServices')} onClick={onOpenServices} />
        </div>
      </div>

      {/* Data */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">{es ? 'Datos' : 'Data'}</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row icon={FileUp} label={translate(lang, 'import')} onClick={() => openSub('import_menu')} />
          <Row icon={Download} label={translate(lang, 'export')} onClick={onExportData} />
          <Row icon={Layers} label={translate(lang, 'equalizer')} onClick={onOpenEq} />
        </div>
      </div>
    </div>
  );
};
