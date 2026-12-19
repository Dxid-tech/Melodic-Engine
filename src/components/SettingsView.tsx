import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AudioLines,
  BatteryCharging,
  Bell,
  Bluetooth,
  Bookmark,
  Brush,
  ChevronLeft,
  ChevronRight,
  Cloud,
  CloudUpload,
  Cpu,
  Database,
  Disc,
  Download,
  Eraser,
  Eye,
  FileUp,
  Folder,
  Gauge,
  Gem,
  Globe,
  HardDrive,
  Headphones,
  Heart,
  History,
  Image as ImageIcon,
  ImagePlus,
  Info,
  Layers,
  MoreVertical,
  Palette,
  Radio,
  RefreshCw,
  RotateCcw,
  Scissors,
  Search,
  Shuffle,
  Sliders,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Speaker,
  Trash2,
  Usb,
  User,
  Volume2,
  Waves,
  X,
  ZoomIn,
  Music2,
} from 'lucide-react';
import { resolveLanguage, translate } from '../i18n';
import { YTM_STATUS_KEY, normalizeCookie, loadYtmCookie, saveYtmCookie } from '../lib/ytmLibrary';
import {
  flushLastFmQueue,
  lastFmLogin,
  lastFmLogout,
  loadLastFmConfig,
  saveLastFmConfig,
} from '../lib/lastfm';
import {
  DEFAULT_APK_API_ORIGIN,
  getAndroidApiOrigin,
  isAndroidApkRuntime,
  setAndroidApiOrigin,
} from '../lib/androidBridge';
import type {
  AudioEngineSettings,
  DisplaySettings,
  Language,
  PlatformId,
  PlayerBackground,
  PlayerLayout,
  Playlist,
  RemoteCollection,
  RestoreMode,
  SettingsSubpageKey,
  SpeedDialItem,
  StreamingSettings,
  Track,
  UserProfile,
} from '../types';

interface OptionItem<T extends string> {
  value: T;
  label: string;
  desc?: string;
}

const ACCENT_COLOR_SWATCHES = [
  '#f59e0b',
  '#eab308',
  '#f97316',
  '#fb7185',
  '#ff4d6d',
  '#ef4444',
  '#ec4899',
  '#d946ef',
  '#a855f7',
  '#818cf8',
  '#3b82f6',
  '#38bdf8',
  '#06b6d4',
  '#2dd4bf',
  '#10b981',
  '#1db954',
  '#84cc16',
  '#ffffff',
] as const;

interface PickerState {
  title: string;
  value: string;
  options: Array<OptionItem<string>>;
  onSelect: (val: string) => void;
}

interface SettingsViewProps {
  lang: Language;
  profile: UserProfile;
  platform: PlatformId;
  accentColor: string;
  customBg: string;
  homeHeroImage: string;
  homeHeaderImage?: string;
  playerLayout: PlayerLayout;
  playerBg: PlayerBackground;
  visualizerEnabled: boolean;
  showPlatformTag: boolean;
  restoreMode: RestoreMode;
  insertPos: 'start' | 'end';
  continueQueue: boolean;
  stats: { plays: number; liked: number; playlists: number; downloads: number; catalog: number; recent: number; hidden?: number };
  prefs: Record<string, boolean>;
  tasteGenres: string[];
  audioSettings: AudioEngineSettings;
  displaySettings: DisplaySettings;
  streamingSettings: StreamingSettings;
  onUpdateAudioSettings: (patch: Partial<AudioEngineSettings>) => void;
  onUpdateDisplaySettings: (patch: Partial<DisplaySettings>) => void;
  onUpdateStreamingSettings: (patch: Partial<StreamingSettings>) => void;
  onTogglePref: (key: string) => void;
  onUpdateProfile: (p: UserProfile) => void;
  onToggleTasteGenre: (g: string) => void;
  onSetPlayerLayout: (l: PlayerLayout) => void;
  onSetPlayerBg: (bg: PlayerBackground) => void;
  onSetVisualizer: (v: boolean) => void;
  onSetShowPlatformTag: (v: boolean) => void;
  onSetRestoreMode: (m: RestoreMode) => void;
  onToggleInsertPos: () => void;
  onSetContinueQueue: (v: boolean) => void;
  infinityQueue?: boolean;
  onToggleInfinityQueue?: () => void;
  onSetAccentColor: (c: string) => void;
  onSetCustomBg: (url: string) => void;
  onUploadCustomBg: (file: File) => void;
  onSetHomeHeroUrl: (url: string) => void;
  onUploadHomeHero: (file: File) => void;
  onResetHomeHero: () => void;
  onSetHomeHeaderUrl?: (url: string) => void;
  onUploadHomeHeader?: (file: File) => void;
  onClearHomeHeader?: () => void;
  onOpenLanguage: () => void;
  onOpenPlatformPicker: () => void;
  onOpenServices: () => void;
  onOpenEq: () => void;
  onClearHistory: () => void;
  onRestoreHidden?: () => void;
  onClearCache: () => void;
  onFactoryReset: () => void;
  onResetSelectedDefaults: (categories: {
    audio: boolean;
    display: boolean;
    playback: boolean;
    library: boolean;
  }) => void;
  onRescanLibrary: () => void;
  onCleanupLibrary: () => void;
  onSignOutAll: () => void;
  onExportData: () => void;
  onTriggerRestoreBackup: () => void;
  onTriggerFileImport: () => void;
  onOpenLinkImport: () => void;
  onTriggerAudioImport: () => void;
  onTriggerAudioFolderImport: () => void;
  onBack?: () => void;
  onToast: (msg: string) => void;
  initialSubpage?: SettingsSubpageKey | null;
  onConsumeInitialSubpage?: () => void;
  speedDialItems?: SpeedDialItem[];
  onToggleSpeedDialItem?: (item: SpeedDialItem) => void;
  onClearSpeedDial?: () => void;
  playlists?: Playlist[];
  allTracks?: Track[];
  subscriptions?: RemoteCollection[];
  onRemoveSubscription?: (sub: RemoteCollection) => void;
  onClearSubscriptions?: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  lang,
  profile,
  platform,
  accentColor,
  customBg,
  homeHeroImage,
  homeHeaderImage = '',
  playerLayout,
  playerBg,
  visualizerEnabled,
  showPlatformTag,
  restoreMode,
  insertPos,
  continueQueue,
  stats,
  prefs,
  tasteGenres,
  audioSettings,
  displaySettings,
  streamingSettings,
  onUpdateAudioSettings,
  onUpdateDisplaySettings,
  onUpdateStreamingSettings,
  onTogglePref,
  onUpdateProfile,
  onToggleTasteGenre,
  onSetPlayerLayout,
  onSetPlayerBg,
  onSetVisualizer,
  onSetShowPlatformTag,
  onSetRestoreMode,
  onToggleInsertPos,
  onSetContinueQueue,
  infinityQueue = true,
  onToggleInfinityQueue,
  onSetAccentColor,
  onSetCustomBg,
  onUploadCustomBg,
  onSetHomeHeroUrl,
  onUploadHomeHero,
  onResetHomeHero,
  onSetHomeHeaderUrl,
  onUploadHomeHeader,
  onClearHomeHeader,
  onOpenLanguage,
  onOpenPlatformPicker,
  onOpenServices,
  onOpenEq,
  onClearHistory,
  onRestoreHidden,
  onClearCache,
  onFactoryReset,
  onResetSelectedDefaults,
  onRescanLibrary,
  onCleanupLibrary,
  onSignOutAll,
  onExportData,
  onTriggerRestoreBackup,
  onTriggerFileImport,
  onOpenLinkImport,
  onTriggerAudioImport,
  onTriggerAudioFolderImport,
  onBack,
  onToast,
  initialSubpage = null,
  onConsumeInitialSubpage,
  speedDialItems = [],
  onToggleSpeedDialItem,
  onClearSpeedDial,
  playlists = [],
  allTracks = [],
  subscriptions = [],
  onRemoveSubscription,
  onClearSubscriptions,
}) => {
  const [subpage, setSubpage] = useState<SettingsSubpageKey | null>(initialSubpage);
  const [confirmClearSubs, setConfirmClearSubs] = useState(false);
  const [openSubMenuKey, setOpenSubMenuKey] = useState<string | null>(null);
  const [settingsQuery, setSettingsQuery] = useState('');
  const settingsRootRef = useRef<HTMLDivElement | null>(null);
  const [ytmCookie, setYtmCookie] = useState(() => loadYtmCookie());
  const [ytmBusy, setYtmBusy] = useState(false);
  const [ytmStatus, setYtmStatus] = useState(() => localStorage.getItem(YTM_STATUS_KEY) || '');
  useEffect(() => {
    if (initialSubpage) {
      setSubpage(initialSubpage);
      onConsumeInitialSubpage?.();
    }
  }, [initialSubpage, onConsumeInitialSubpage]);
  // Filter the settings list by text: hides non-matching rows and empty groups
  useEffect(() => {
    const root = settingsRootRef.current;
    if (!root) return;
    const norm = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = norm(settingsQuery.trim());
    root.querySelectorAll<HTMLElement>('.settings-group').forEach((group) => {
      const title = group.querySelector('.settings-group-title');
      const card = title?.nextElementSibling as HTMLElement | null;
      if (!card) return;
      const titleHit = !!q && norm(title?.textContent || '').includes(q);
      let visible = 0;
      Array.from(card.children).forEach((item) => {
        const el = item as HTMLElement;
        const hit = !q || titleHit || norm(el.textContent || '').includes(q);
        el.style.display = hit ? '' : 'none';
        if (hit) visible++;
      });
      group.style.display = visible ? '' : 'none';
    });
  });

  useEffect(() => {
    const onStatus = (e: Event) => {
      setYtmStatus((e as CustomEvent<string>).detail);
      setYtmBusy(false);
    };
    window.addEventListener('melodic-ytm-status', onStatus);
    return () => window.removeEventListener('melodic-ytm-status', onStatus);
  }, []);
  const [lfm, setLfm] = useState(() => loadLastFmConfig());
  const [lfmUser, setLfmUser] = useState('');
  const [lfmPass, setLfmPass] = useState('');
  const [lfmBusy, setLfmBusy] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftHandle, setDraftHandle] = useState(profile.handle);
  const [draftTags, setDraftTags] = useState(profile.tags);
  const [draftApiOrigin, setDraftApiOrigin] = useState(() => getAndroidApiOrigin());
  const [draftBg, setDraftBg] = useState(() => (customBg.startsWith('http') ? customBg : ''));
  const [draftHero, setDraftHero] = useState(() => (homeHeroImage.startsWith('http') ? homeHeroImage : ''));
  const [draftHeader, setDraftHeader] = useState(() => (homeHeaderImage.startsWith('http') ? homeHeaderImage : ''));
  const [newNetFolder, setNewNetFolder] = useState('');
  const [resetTapAt, setResetTapAt] = useState(0);
  const [picker, setPicker] = useState<PickerState | null>(null);
  const apkRuntime = isAndroidApkRuntime();
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetCats, setResetCats] = useState({
    audio: true,
    display: true,
    playback: true,
    library: false,
  });

  const es = resolveLanguage(lang) === 'es';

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

  const Toggle = ({
    active,
    label,
    disabled = false,
    onClick,
  }: {
    active: boolean;
    label: string;
    disabled?: boolean;
    onClick: () => void;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`settings-toggle w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 ${
        active ? '' : 'bg-zinc-700'
      } ${disabled ? 'opacity-40 cursor-not-allowed' : ''}`}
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
    if (k === 'customization') {
      setDraftBg(customBg.startsWith('http') ? customBg : '');
      setDraftHero(homeHeroImage.startsWith('http') ? homeHeroImage : '');
      setDraftHeader(homeHeaderImage.startsWith('http') ? homeHeaderImage : '');
    }
    setSubpage(k);
  };

  const openPicker = (
    title: string,
    value: string,
    options: Array<OptionItem<string>>,
    onSelect: (v: string) => void
  ) => {
    setPicker({ title, value, options, onSelect });
  };

  const audioDriverLabel =
    audioSettings.audioDriver === 'webaudio'
      ? 'Web Audio API (32/64-bit)'
      : audioSettings.audioDriver === 'html5'
      ? 'Direct HTML5 Driver'
      : 'Direct PCM Engine';

  const audioFocusLabel =
    audioSettings.audioFocus === 'duck'
      ? es
        ? 'Atenuar y reanudar'
        : 'Duck & resume'
      : audioSettings.audioFocus === 'pause'
      ? es
        ? 'Pausar y reanudar'
        : 'Pause & resume'
      : es
      ? 'Ignorar foco'
      : 'Ignore focus';

  const langDetailLabel =
    lang === 'system'
      ? translate(lang, 'systemDefault')
      : lang === 'es'
      ? 'Español'
      : 'English';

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
      view: translate(lang, 'view'),
      player: translate(lang, 'playerSettings'),
      customization: translate(lang, 'customization'),
      import_menu: translate(lang, 'import'),
      network_folders: es ? 'Carpetas indexadas de red' : 'Network indexing folders',
      other_library: es ? 'Otros ajustes de biblioteca' : 'Other library settings',
      lastfm: 'Last.fm',
      ytmusic: 'YouTube Music',
      speed_dial: es ? 'Marcador rápido y suscripciones' : 'Speed dial & subscriptions',
      app_info: es ? 'Información de la app' : 'App Info',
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
            {onRestoreHidden && (
              <button
                type="button"
                disabled={!stats.hidden}
                onClick={onRestoreHidden}
                className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04] disabled:opacity-45"
              >
                <div>
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Restaurar canciones retiradas' : 'Restore hidden songs'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {stats.hidden || 0} {translate(lang, 'tracks')}
                  </p>
                </div>
                <RotateCcw className="w-4 h-4 text-zinc-400" />
              </button>
            )}
            <button
              type="button"
              onClick={onSignOutAll}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Cerrar sesiones conectadas' : 'Sign out of connected services'}</p>
                <p className="text-xs text-zinc-400">{es ? 'Desconectar Google y otras cuentas' : 'Disconnect Google and other accounts'}</p>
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
                  ? 'Todas las funciones desbloqueadas localmente (EQ 32 bandas, YouTube Music, M3U/CSV).'
                  : 'All local features unlocked (32-band EQ, YouTube Music, M3U/CSV import).'}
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

        {subpage === 'ytmusic' && (
          <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
            <p className="text-xs text-zinc-400">
              {es
                ? 'Abre music.youtube.com con tu sesión, copia el valor de la cabecera "Cookie" de cualquier petición (herramientas de desarrollo → Red) y pégalo aquí. Debe incluir SAPISID. Solo se guarda en este dispositivo.'
                : 'Open music.youtube.com signed in, copy the "Cookie" request header value (dev tools → Network) and paste it here. It must include SAPISID. It is stored on this device only.'}
            </p>
            <textarea
              value={ytmCookie}
              onChange={(e) => setYtmCookie(e.target.value)}
              rows={4}
              placeholder="SID=...; SAPISID=...; __Secure-3PAPISID=..."
              className="w-full rounded-xl bg-zinc-950 border border-white/10 px-3 py-2 text-xs text-white font-mono"
            />
            {ytmStatus && <p className="text-xs text-zinc-300">{ytmStatus}</p>}
            <button
              type="button"
              disabled={ytmBusy || !ytmCookie.trim()}
              onClick={() => {
                const cookie = normalizeCookie(ytmCookie);
                saveYtmCookie(cookie);
                setYtmBusy(true);
                setYtmStatus(es ? 'Sincronizando… puedes salir de esta pantalla' : 'Syncing… you can leave this screen');
                window.dispatchEvent(new CustomEvent('melodic-ytm-sync-request'));
              }}
              className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-40"
              style={{ backgroundColor: accentColor }}
            >
              {ytmBusy ? '…' : es ? 'Conectar y sincronizar' : 'Connect & sync'}
            </button>
            {loadYtmCookie() && (
              <button
                type="button"
                onClick={() => {
                  saveYtmCookie('');
                  setYtmCookie('');
                  setYtmStatus(es ? 'Sesión eliminada' : 'Session removed');
                }}
                className="w-full h-11 rounded-xl bg-zinc-800 text-white text-sm font-semibold"
              >
                {es ? 'Cerrar sesión' : 'Sign out'}
              </button>
            )}
          </div>
        )}

        {subpage === 'lastfm' && (
          <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
            {lfm.sessionKey ? (
              <>
                <p className="text-sm text-white">
                  {es ? 'Conectado como' : 'Connected as'} <span className="font-semibold">{lfm.username}</span>
                </p>
                <button
                  type="button"
                  onClick={() => {
                    const next = { ...lfm, enabled: !lfm.enabled };
                    saveLastFmConfig(next);
                    setLfm(next);
                  }}
                  className="w-full h-11 rounded-xl bg-zinc-800 text-white text-sm font-semibold"
                >
                  {lfm.enabled
                    ? (es ? 'Scrobbling: activado' : 'Scrobbling: on')
                    : (es ? 'Scrobbling: desactivado' : 'Scrobbling: off')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    lastFmLogout();
                    setLfm(loadLastFmConfig());
                    onToast(es ? 'Last.fm desconectado' : 'Last.fm disconnected');
                  }}
                  className="w-full h-11 rounded-xl bg-zinc-800 text-white text-sm font-semibold"
                >
                  {es ? 'Desconectar' : 'Disconnect'}
                </button>
              </>
            ) : (
              <>
                <p className="text-xs text-zinc-400">
                  {es
                    ? 'Crea una API key en last.fm/api/account/create y usa tu usuario y contraseña de Last.fm. La contraseña no se guarda.'
                    : 'Create an API key at last.fm/api/account/create and use your Last.fm username and password. The password is not stored.'}
                </p>
                {[
                  { k: 'apiKey', ph: 'API key', type: 'text' },
                  { k: 'secret', ph: 'Shared secret', type: 'password' },
                ].map((f) => (
                  <input
                    key={f.k}
                    type={f.type}
                    placeholder={f.ph}
                    value={lfm[f.k as 'apiKey' | 'secret']}
                    onChange={(e) => setLfm({ ...lfm, [f.k]: e.target.value })}
                    className="w-full h-11 rounded-xl bg-zinc-950 border border-white/10 px-3 text-sm text-white"
                  />
                ))}
                <input
                  type="text"
                  placeholder={es ? 'Usuario' : 'Username'}
                  value={lfmUser}
                  onChange={(e) => setLfmUser(e.target.value)}
                  autoCapitalize="none"
                  className="w-full h-11 rounded-xl bg-zinc-950 border border-white/10 px-3 text-sm text-white"
                />
                <input
                  type="password"
                  placeholder={es ? 'Contraseña' : 'Password'}
                  value={lfmPass}
                  onChange={(e) => setLfmPass(e.target.value)}
                  className="w-full h-11 rounded-xl bg-zinc-950 border border-white/10 px-3 text-sm text-white"
                />
                <button
                  type="button"
                  disabled={lfmBusy || !lfm.apiKey || !lfm.secret || !lfmUser || !lfmPass}
                  onClick={async () => {
                    setLfmBusy(true);
                    try {
                      const cfg = await lastFmLogin(lfm.apiKey, lfm.secret, lfmUser, lfmPass);
                      setLfm(cfg);
                      setLfmPass('');
                      void flushLastFmQueue();
                      onToast(es ? 'Last.fm conectado' : 'Last.fm connected');
                    } catch (err) {
                      onToast(err instanceof Error ? err.message : 'Last.fm error');
                    } finally {
                      setLfmBusy(false);
                    }
                  }}
                  className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 disabled:opacity-40"
                  style={{ backgroundColor: accentColor }}
                >
                  {lfmBusy ? '…' : es ? 'Conectar' : 'Connect'}
                </button>
              </>
            )}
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
                  <p className="text-xs text-zinc-400">
                    {es ? 'DSP 32 bandas · 20 Hz – 20 kHz' : '32-band DSP · 20 Hz – 20 kHz'}
                  </p>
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
            <div>
              <p className="text-xs font-medium text-zinc-400 mb-2">
                {es ? 'Forma del minirreproductor' : 'Mini-player shape'}
              </p>
              <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
                {(
                  [
                    ['capsule', es ? 'Cápsula (semitransparente)' : 'Capsule (translucent)'],
                    ['rectangular', es ? 'Rectangular (semitransparente)' : 'Rectangular (translucent)'],
                  ] as const
                ).map(([shape, label]) => {
                  const active = (displaySettings.miniPlayerShape || 'capsule') === shape;
                  return (
                    <button
                      key={shape}
                      type="button"
                      onClick={() => onUpdateDisplaySettings({ miniPlayerShape: shape })}
                      className="w-full flex items-center justify-between px-4 py-3.5 hover:bg-white/[0.04]"
                    >
                      <span className="text-sm font-semibold text-white">{label}</span>
                      {active && <span style={{ color: accentColor }}>✓</span>}
                    </button>
                  );
                })}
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
            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-medium text-zinc-400">
                  {es ? 'Color de acento' : 'Accent color'}
                </p>
                <span className="text-[11px] font-mono-tabular uppercase text-zinc-300 px-2 py-0.5 rounded-md bg-zinc-950 border border-white/10">
                  {accentColor}
                </span>
              </div>
              <div className="flex flex-wrap gap-2.5">
                {ACCENT_COLOR_SWATCHES.map((c) => {
                  const selected = accentColor.toLowerCase() === c.toLowerCase();
                  return (
                    <button
                      key={c}
                      type="button"
                      onClick={() => onSetAccentColor(c)}
                      className={`w-9 h-9 rounded-full border-2 transition-transform ${
                        selected ? 'scale-110 border-white ring-2 ring-white/30' : 'border-white/20 hover:scale-105'
                      }`}
                      style={{ backgroundColor: c }}
                      aria-label={`Select accent color ${c}`}
                      aria-pressed={selected}
                    />
                  );
                })}
                <label
                  className="relative w-9 h-9 rounded-full border-2 border-dashed border-white/35 hover:border-white/75 bg-zinc-950 flex items-center justify-center cursor-pointer transition-colors overflow-hidden"
                  title={es ? 'Elegir cualquier color' : 'Pick custom color'}
                >
                  <Palette className="w-4 h-4 text-zinc-200 pointer-events-none" />
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(accentColor) ? accentColor : '#f59e0b'}
                    onChange={(e) => onSetAccentColor(e.target.value)}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                    aria-label={es ? 'Elegir color personalizado' : 'Choose custom color'}
                  />
                </label>
              </div>
            </div>

            {(onUploadHomeHeader || onSetHomeHeaderUrl) && (
              <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-white">
                      {es ? 'Cabecera superior de Inicio (Imagen o GIF)' : 'Home top header (Image or GIF)'}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {es
                        ? 'Cubre desde el borde superior hasta debajo de los filtros de género'
                        : 'Covers from the very top edge down to the genre filter chips'}
                    </p>
                  </div>
                  {homeHeaderImage && onClearHomeHeader && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearHomeHeader();
                        setDraftHeader('');
                      }}
                      className="min-h-[34px] px-3 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5 shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>{es ? 'Quitar' : 'Remove'}</span>
                    </button>
                  )}
                </div>

                {homeHeaderImage && (
                  <div className="h-28 rounded-2xl overflow-hidden border border-white/10 bg-zinc-950">
                    <img
                      src={homeHeaderImage}
                      alt=""
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                )}

                {onUploadHomeHeader && (
                  <label
                    className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 inline-flex items-center justify-center gap-2 cursor-pointer"
                    style={{ backgroundColor: accentColor }}
                  >
                    <ImagePlus className="w-4 h-4" />
                    <span>{es ? 'Subir imagen o GIF (Cabecera)' : 'Upload image or GIF (Header)'}</span>
                    <input
                      type="file"
                      accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) onUploadHomeHeader(file);
                      }}
                    />
                  </label>
                )}

                {onSetHomeHeaderUrl && (
                  <div className="flex items-center gap-2">
                    <input
                      value={draftHeader}
                      onChange={(e) => setDraftHeader(e.target.value)}
                      placeholder={es ? 'O pega una URL (opcional)...' : 'Or paste image/GIF URL (optional)...'}
                      className="flex-1 h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        onSetHomeHeaderUrl(draftHeader.trim());
                        onToast(translate(lang, 'save'));
                      }}
                      className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white shrink-0"
                    >
                      {translate(lang, 'save')}
                    </button>
                  </div>
                )}
              </div>
            )}

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Imagen o GIF de pantalla principal' : 'Home screen image or GIF'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {es
                      ? 'Sube una imagen o GIF animado desde tu galería sin usar URL'
                      : 'Upload an image or animated GIF directly from your device'}
                  </p>
                </div>
                {homeHeroImage && (
                  <button
                    type="button"
                    onClick={() => {
                      onResetHomeHero();
                      setDraftHero('');
                    }}
                    className="min-h-[34px] px-3 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-zinc-200 inline-flex items-center gap-1.5 shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{es ? 'Restaurar' : 'Reset'}</span>
                  </button>
                )}
              </div>

              {homeHeroImage && (
                <div className="h-36 rounded-2xl overflow-hidden border border-white/10 bg-zinc-950">
                  <img
                    src={homeHeroImage}
                    alt=""
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}

              <label
                className="w-full h-11 rounded-xl font-semibold text-sm text-zinc-950 inline-flex items-center justify-center gap-2 cursor-pointer"
                style={{ backgroundColor: accentColor }}
              >
                <ImagePlus className="w-4 h-4" />
                <span>{es ? 'Subir imagen o GIF (Inicio)' : 'Upload image or GIF (Home)'}</span>
                <input
                  type="file"
                  accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) onUploadHomeHero(file);
                  }}
                />
              </label>

              <div className="flex items-center gap-2">
                <input
                  value={draftHero}
                  onChange={(e) => setDraftHero(e.target.value)}
                  placeholder={es ? 'O pega una URL (opcional)...' : 'Or paste image/GIF URL (optional)...'}
                  className="flex-1 h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSetHomeHeroUrl(draftHero.trim());
                    onToast(translate(lang, 'save'));
                  }}
                  className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white shrink-0"
                >
                  {translate(lang, 'save')}
                </button>
              </div>
            </div>

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Fondo personalizado (toda la app)' : 'Custom background (full app)'}
                  </p>
                  <p className="text-xs text-zinc-400">
                    {es ? 'Sube una imagen o GIF de fondo o usa un enlace' : 'Upload a background image/GIF or paste a link'}
                  </p>
                </div>
                {customBg && (
                  <button
                    type="button"
                    onClick={() => {
                      onSetCustomBg('');
                      setDraftBg('');
                      onToast(es ? 'Fondo quitado' : 'Background cleared');
                    }}
                    className="min-h-[34px] px-3 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-xs font-semibold text-rose-300 inline-flex items-center gap-1.5 shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>{es ? 'Quitar' : 'Remove'}</span>
                  </button>
                )}
              </div>

              {customBg && (
                <div className="h-28 rounded-2xl overflow-hidden border border-white/10 bg-zinc-950">
                  <img
                    src={customBg}
                    alt=""
                    className="w-full h-full object-cover opacity-80"
                    referrerPolicy="no-referrer"
                  />
                </div>
              )}

              <label className="w-full h-11 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 font-semibold text-sm text-white inline-flex items-center justify-center gap-2 cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                <span>{es ? 'Subir fondo desde galería (Img / GIF)' : 'Upload background (Img / GIF)'}</span>
                <input
                  type="file"
                  accept="image/*,.gif,.webp,.png,.jpg,.jpeg"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) onUploadCustomBg(file);
                  }}
                />
              </label>

              <div className="flex items-center gap-2">
                <input
                  value={draftBg}
                  onChange={(e) => setDraftBg(e.target.value)}
                  placeholder="https://... (opcional)"
                  className="flex-1 h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-xs text-white"
                />
                <button
                  type="button"
                  onClick={() => {
                    onSetCustomBg(draftBg.trim());
                    onToast(translate(lang, 'save'));
                  }}
                  className="h-10 px-3.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-semibold text-white shrink-0"
                >
                  {translate(lang, 'save')}
                </button>
              </div>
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

        {subpage === 'network_folders' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 flex gap-2">
              <input
                value={newNetFolder}
                onChange={(e) => setNewNetFolder(e.target.value)}
                placeholder="smb://192.168.1.50/Music"
                className="flex-1 h-10 px-3 rounded-xl bg-zinc-950 border border-white/10 text-sm text-white"
              />
              <button
                type="button"
                onClick={() => {
                  const v = newNetFolder.trim();
                  if (!v) return;
                  onUpdateStreamingSettings({
                    networkIndexingFolders: Array.from(new Set([v, ...streamingSettings.networkIndexingFolders])),
                  });
                  setNewNetFolder('');
                  onToast(es ? 'Carpeta añadida' : 'Folder added');
                }}
                className="px-4 h-10 rounded-xl font-semibold text-xs text-zinc-950"
                style={{ backgroundColor: accentColor }}
              >
                {es ? 'Añadir' : 'Add'}
              </button>
            </div>
            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
              {streamingSettings.networkIndexingFolders.length === 0 ? (
                <p className="p-6 text-center text-xs text-zinc-400">
                  {es ? 'No hay carpetas de red indexadas aún' : 'No network indexing folders yet'}
                </p>
              ) : (
                streamingSettings.networkIndexingFolders.map((folder) => (
                  <div key={folder} className="flex items-center justify-between px-4 py-3">
                    <span className="text-sm text-zinc-200 truncate">{folder}</span>
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateStreamingSettings({
                          networkIndexingFolders: streamingSettings.networkIndexingFolders.filter((f) => f !== folder),
                        })
                      }
                      className="text-zinc-400 hover:text-rose-400 p-1"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {subpage === 'other_library' && (
          <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3.5">
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Escaneo automático' : 'Auto-scan library'}</p>
                <p className="text-xs text-zinc-400">
                  {es ? 'Detectar cambios al iniciar' : 'Detect new local or network tracks on startup'}
                </p>
              </div>
              <Toggle
                active={streamingSettings.autoScanLibrary}
                label={es ? 'Escaneo automático' : 'Auto-scan library'}
                onClick={() => onUpdateStreamingSettings({ autoScanLibrary: !streamingSettings.autoScanLibrary })}
              />
            </div>

            <button
              type="button"
              onClick={() =>
                openPicker(
                  es ? 'Codificación de etiquetas' : 'Tag encoding',
                  streamingSettings.tagEncoding,
                  [
                    { value: 'UTF-8', label: 'UTF-8' },
                    { value: 'ISO-8859-1', label: 'ISO-8859-1 (Latin-1)' },
                    { value: 'Windows-1252', label: 'Windows-1252' },
                  ],
                  (val) =>
                    onUpdateStreamingSettings({
                      tagEncoding: val as StreamingSettings['tagEncoding'],
                    })
                )
              }
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-white">{es ? 'Codificación de etiquetas' : 'Tag encoding'}</p>
                <p className="text-xs text-zinc-400">{streamingSettings.tagEncoding}</p>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-500" />
            </button>

            <button
              type="button"
              onClick={onCleanupLibrary}
              className="w-full flex items-center justify-between px-4 py-3.5 text-left hover:bg-white/[0.04]"
            >
              <div>
                <p className="text-sm font-semibold text-rose-400">{es ? 'Reiniciar índice de biblioteca' : 'Reset library index'}</p>
                <p className="text-xs text-zinc-400">{es ? 'Limpia entradas inválidas y ocultas' : 'Purges invalid and hidden entries'}</p>
              </div>
              <RotateCcw className="w-4 h-4 text-rose-400" />
            </button>
          </div>
        )}

        {subpage === 'speed_dial' && (() => {
          const speedDialVisible = displaySettings.showSpeedDial !== false;
          const speedDialLimit = displaySettings.speedDialLimit || 9;
          const pinnedKeys = new Set(
            speedDialItems.map((it) => `${it.kind}:${String(it.id || it.title).toLowerCase()}`)
          );
          const artistSuggestions = Array.from(
            new Set(
              allTracks
                .map((t) => String(t.artist || '').trim())
                .filter((a) => a && a.length > 1)
            )
          ).slice(0, 20);

          return (
            <div className="space-y-5">
              {/* Show/Hide & Count */}
              <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden">
                <div className="px-4 py-3.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-white">
                      {es ? 'Mostrar Marcador rápido en Inicio' : 'Show Speed dial on Home'}
                    </p>
                    <p className="text-xs text-zinc-400">
                      {es
                        ? 'Reemplaza la lista de selección rápida con accesos fijados en cuadrícula'
                        : 'Replaces quick picks with pinned grid shortcuts'}
                    </p>
                  </div>
                  <Toggle
                    active={speedDialVisible}
                    onClick={() =>
                      onUpdateDisplaySettings({ showSpeedDial: !speedDialVisible })
                    }
                    label={es ? 'Mostrar Marcador rápido' : 'Show Speed dial'}
                  />
                </div>

                <div className="px-4 py-3.5 space-y-2.5">
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Cantidad de accesos' : 'Number of shortcuts'}
                  </p>
                  <div className="grid grid-cols-3 gap-2">
                    {([6, 9, 12] as const).map((cnt) => {
                      const active = speedDialLimit === cnt;
                      return (
                        <button
                          key={cnt}
                          type="button"
                          onClick={() => onUpdateDisplaySettings({ speedDialLimit: cnt })}
                          className={`min-h-[38px] rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'text-black border-transparent'
                              : 'bg-zinc-950/70 text-zinc-300 border-white/10 hover:text-white'
                          }`}
                          style={active ? { backgroundColor: accentColor } : undefined}
                        >
                          {cnt} {es ? 'cuadros' : 'tiles'}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Pinned items */}
              <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">
                    {es ? `Fijados (${speedDialItems.length})` : `Pinned (${speedDialItems.length})`}
                  </p>
                  {speedDialItems.length > 0 && onClearSpeedDial && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearSpeedDial();
                        onToast(es ? 'Marcador rápido limpiado' : 'Speed dial cleared');
                      }}
                      className="text-xs font-semibold text-rose-400 hover:text-rose-300"
                    >
                      {es ? 'Limpiar todos' : 'Clear all'}
                    </button>
                  )}
                </div>

                {speedDialItems.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    {es
                      ? 'Sin elementos fijados manualmente: se muestran tus playlists y canciones recientes automáticamente.'
                      : 'No manually pinned items: your playlists and recent songs fill the grid automatically.'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {speedDialItems.map((it) => (
                      <div
                        key={`${it.kind}_${it.id}_${it.title}`}
                        className="flex items-center justify-between gap-2 rounded-xl bg-zinc-950/70 border border-white/5 px-3 py-2"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-white truncate">{it.title}</p>
                          <p className="text-[11px] text-zinc-400 capitalize">{it.kind}</p>
                        </div>
                        {onToggleSpeedDialItem && (
                          <button
                            type="button"
                            onClick={() => onToggleSpeedDialItem(it)}
                            className="w-8 h-8 rounded-full bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 flex items-center justify-center shrink-0"
                            aria-label={es ? `Quitar ${it.title}` : `Remove ${it.title}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Pin playlists */}
              {onToggleSpeedDialItem && playlists.length > 0 && (
                <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-2.5">
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Fijar playlists en Marcador rápido' : 'Pin playlists to Speed dial'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {playlists.map((pl) => {
                      const active = pinnedKeys.has(`playlist:${pl.id.toLowerCase()}`);
                      return (
                        <button
                          key={pl.id}
                          type="button"
                          onClick={() =>
                            onToggleSpeedDialItem({
                              id: pl.id,
                              kind: 'playlist',
                              title: pl.name,
                              subtitle: `${pl.tracks.length} ${es ? 'pistas' : 'tracks'}`,
                              cover: pl.tracks[0]?.cover,
                            })
                          }
                          className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'text-black border-transparent'
                              : 'bg-zinc-950/70 text-zinc-200 border-white/10 hover:border-white/25'
                          }`}
                          style={active ? { backgroundColor: accentColor } : undefined}
                        >
                          {pl.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Pin artists */}
              {onToggleSpeedDialItem && artistSuggestions.length > 0 && (
                <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-2.5">
                  <p className="text-sm font-semibold text-white">
                    {es ? 'Fijar artistas en Marcador rápido' : 'Pin artists to Speed dial'}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {artistSuggestions.map((artist) => {
                      const active = pinnedKeys.has(`artist:${artist.toLowerCase()}`);
                      return (
                        <button
                          key={artist}
                          type="button"
                          onClick={() =>
                            onToggleSpeedDialItem({
                              id: artist,
                              kind: 'artist',
                              title: artist,
                            })
                          }
                          className={`min-h-[34px] px-3 rounded-xl text-xs font-semibold border transition-colors ${
                            active
                              ? 'text-black border-transparent'
                              : 'bg-zinc-950/70 text-zinc-200 border-white/10 hover:border-white/25'
                          }`}
                          style={active ? { backgroundColor: accentColor } : undefined}
                        >
                          {artist}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Subscriptions management (delete individual or all) */}
              <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-white">
                    {es ? `Suscripciones (${subscriptions.length})` : `Subscriptions (${subscriptions.length})`}
                  </p>
                  {subscriptions.length > 0 && (onClearSubscriptions || onRemoveSubscription) && (
                    confirmClearSubs ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (onClearSubscriptions) {
                              onClearSubscriptions();
                            } else if (onRemoveSubscription) {
                              subscriptions.forEach((s) => onRemoveSubscription(s));
                            }
                            setConfirmClearSubs(false);
                          }}
                          className="min-h-[30px] px-3 rounded-full bg-rose-500 text-[11px] font-bold text-white"
                        >
                          {es ? 'Sí, eliminar todas' : 'Yes, delete all'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmClearSubs(false)}
                          className="min-h-[30px] px-3 rounded-full bg-white/10 text-[11px] font-semibold text-zinc-200"
                        >
                          {es ? 'Cancelar' : 'Cancel'}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmClearSubs(true)}
                        className="text-xs font-semibold text-rose-400 hover:text-rose-300"
                      >
                        {es ? 'Eliminar todas' : 'Delete all'}
                      </button>
                    )
                  )}
                </div>

                {subscriptions.length === 0 ? (
                  <p className="text-xs text-zinc-400">
                    {es ? 'No tienes suscripciones activas.' : 'You have no active subscriptions.'}
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {subscriptions.map((sub) => {
                      const subKey = `${sub.kind}_${sub.id}`;
                      const menuOpen = openSubMenuKey === subKey;
                      return (
                        <div
                          key={subKey}
                          className="relative flex items-center justify-between gap-2 rounded-xl bg-zinc-950/70 border border-white/5 px-3 py-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-white truncate">{sub.title}</p>
                            <p className="text-[11px] text-zinc-400">
                              {sub.kind === 'artist' ? (es ? 'Artista' : 'Artist') : 'Playlist'}
                            </p>
                          </div>
                          {onRemoveSubscription && (
                            <div className="relative shrink-0">
                              <button
                                type="button"
                                onClick={() => setOpenSubMenuKey((prev) => (prev === subKey ? null : subKey))}
                                className="w-8 h-8 rounded-full hover:bg-white/10 text-zinc-300 hover:text-white flex items-center justify-center transition-colors"
                                aria-label={es ? `Opciones de ${sub.title}` : `Options for ${sub.title}`}
                              >
                                <MoreVertical className="w-4 h-4" />
                              </button>
                              {menuOpen && (
                                <div className="absolute right-0 mt-1 w-44 rounded-2xl bg-[#141715]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-1.5 z-30">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setOpenSubMenuKey(null);
                                      onRemoveSubscription(sub);
                                    }}
                                    className="w-full px-3 py-2 rounded-xl hover:bg-rose-500/15 text-xs font-medium text-rose-300 flex items-center gap-2 text-left transition-colors"
                                  >
                                    <Bell className="w-3.5 h-3.5 shrink-0" />
                                    <span>{es ? 'Quitar suscripción' : 'Unsubscribe'}</span>
                                  </button>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          );
        })()}

        {subpage === 'app_info' && (
          <div className="space-y-4">
            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-5 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <p className="font-display text-lg font-bold text-white">Melodic Android APK</p>
                <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-amber-500/15 text-amber-300 border border-amber-500/30">
                  {apkRuntime ? 'Android APK' : 'Web Preview'}
                </span>
              </div>
              <p className="text-xs text-zinc-400">app.melodic.player · Version 2.0.1 · SDK 24–35</p>
              <p className="text-xs text-zinc-400 leading-relaxed pt-2">
                {es
                  ? 'Arquitectura nativa Capacitor para Android APK con acceso a almacenamiento de audio local, servicio de reproducción en primer plano, ecualizador DSP de 32 bandas, filtrado SoX y bóveda offline.'
                  : 'Native Capacitor Android APK shell with local media storage permissions, foreground playback service, 32-band DSP equalizer, SoX filtering, and offline vault.'}
              </p>
            </div>

            <div className="rounded-2xl bg-zinc-900/70 border border-white/10 p-4 space-y-3">
              <div>
                <p className="text-sm font-semibold text-white">
                  {es ? 'Servidor API para APK compilado' : 'API Server for compiled APK'}
                </p>
                <p className="text-xs text-zinc-400 mt-0.5">
                  {es
                    ? 'Dentro del APK instalado en Android, las búsquedas, emisoras y proxy de streaming se conectan a este servidor.'
                    : 'Inside the installed Android APK, search, radio, and stream proxy requests route to this host.'}
                </p>
              </div>
              <input
                type="url"
                value={draftApiOrigin}
                onChange={(e) => setDraftApiOrigin(e.target.value)}
                placeholder={DEFAULT_APK_API_ORIGIN}
                className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-xs text-white focus:outline-none focus:border-amber-500"
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const saved = setAndroidApiOrigin(draftApiOrigin);
                    setDraftApiOrigin(saved);
                    onToast(es ? 'Servidor API del APK actualizado' : 'APK API server updated');
                  }}
                  className="px-4 py-2 rounded-xl bg-amber-500 text-black text-xs font-bold hover:bg-amber-400 transition"
                >
                  {es ? 'Guardar URL' : 'Save URL'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const reset = setAndroidApiOrigin('');
                    setDraftApiOrigin(reset);
                    onToast(es ? 'URL por defecto restaurada' : 'Default URL restored');
                  }}
                  className="px-4 py-2 rounded-xl bg-white/10 text-zinc-200 text-xs font-semibold hover:bg-white/15 transition"
                >
                  {es ? 'Restaurar' : 'Reset'}
                </button>
              </div>
            </div>

            <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/70 border border-white/10 overflow-hidden text-xs text-zinc-300">
              <div className="px-4 py-3 flex justify-between gap-3">
                <span>Capacitor Android</span>
                <span className="text-zinc-500">app.melodic.player</span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-3">
                <span>{es ? 'Permisos nativos' : 'Native permissions'}</span>
                <span className="text-zinc-500 text-right">READ_MEDIA_AUDIO · FOREGROUND_SERVICE</span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-3">
                <span>{es ? 'Compilación APK' : 'APK build'}</span>
                <span className="text-zinc-500 text-right">npm run cap:sync · Android Studio / CI</span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-3">
                <span>Web Audio DSP + React</span>
                <span className="text-zinc-500">32-Band EQ · MIT</span>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  const Row = ({
    icon: Icon,
    label,
    detail,
    sub,
    disabled = false,
    onClick,
  }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    detail?: string;
    sub?: string;
    disabled?: boolean;
    onClick: () => void;
  }) => (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`settings-row group w-full min-h-[54px] flex items-center justify-between gap-3 px-4 py-3 text-left transition-colors ${
        disabled ? 'opacity-45 cursor-not-allowed' : ''
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <Icon className="settings-row-icon w-5 h-5 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-100 truncate">{label}</p>
          {(sub || detail) && <p className="text-xs text-zinc-400 leading-snug mt-0.5">{sub || detail}</p>}
        </div>
      </div>
      <ChevronRight className="w-4 h-4 text-zinc-600 transition-transform group-hover:translate-x-0.5 shrink-0" />
    </button>
  );

  const ToggleRow = ({
    icon: Icon,
    label,
    sub,
    active,
    disabled = false,
    onToggle,
  }: {
    icon: React.ComponentType<{ className?: string }>;
    label: string;
    sub?: string;
    active: boolean;
    disabled?: boolean;
    onToggle: () => void;
  }) => (
    <div
      className={`flex items-center justify-between gap-3 px-4 py-3.5 ${
        disabled ? 'opacity-45' : ''
      }`}
    >
      <div className="flex items-center gap-3.5 min-w-0 flex-1">
        <Icon className="settings-row-icon w-5 h-5 shrink-0" />
        <div className="min-w-0">
          <p className="text-sm font-medium text-zinc-100">{label}</p>
          {sub && <p className="text-xs text-zinc-400 leading-snug mt-0.5">{sub}</p>}
        </div>
      </div>
      <Toggle active={active} label={label} disabled={disabled} onClick={onToggle} />
    </div>
  );

  return (
    <div ref={settingsRootRef} className="settings-view space-y-7 pb-8 max-w-3xl">
      {onBack && (
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="min-h-[40px] px-3 rounded-full bg-zinc-900/90 hover:bg-zinc-800 border border-white/10 inline-flex items-center gap-1.5 text-xs font-semibold text-zinc-200"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>{translate(lang, 'home')}</span>
          </button>
        </div>
      )}
      <header className="settings-hero">
        <div className="min-w-0">
          <p className="settings-kicker">{es ? 'TU ESPACIO MUSICAL' : 'YOUR MUSIC SPACE'}</p>
          <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white mt-1">
            {translate(lang, 'settings')}
          </h1>
          <p className="text-sm text-zinc-400 mt-1">
            {es ? 'Ajusta Melodic y el motor de audio a tu manera.' : 'Make Melodic & its audio engine feel like yours.'}
          </p>
        </div>
        <div className="settings-hero-mark" aria-hidden="true">
          <Sparkles className="w-6 h-6" />
        </div>
      </header>

      <div className="relative">
        <Search className="w-4 h-4 text-zinc-400 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={settingsQuery}
          onChange={(e) => setSettingsQuery(e.target.value)}
          placeholder={es ? 'Buscar ajustes' : 'Search settings'}
          aria-label={es ? 'Buscar ajustes' : 'Search settings'}
          className="w-full h-11 rounded-full bg-zinc-900/80 border border-white/10 pl-10 pr-4 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-white/30"
        />
      </div>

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
              {new Date().toLocaleDateString(es ? 'es-ES' : 'en-US', {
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

      {/* Home & Autoplay Quick Section (shown first instead of Library settings) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          {es ? 'Inicio y reproducción' : 'Home & playback'}
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          {onToggleInfinityQueue && (
            <ToggleRow
              icon={Radio}
              label={es ? 'Reproducción automática al tocar canción' : 'Autoplay when tapping a song'}
              sub={
                es
                  ? 'Encadena canciones similares automáticamente sin detenerse'
                  : 'Automatically queues similar songs without stopping'
              }
              active={infinityQueue}
              onToggle={onToggleInfinityQueue}
            />
          )}
          <ToggleRow
            icon={Shuffle}
            label={es ? 'Continuar cola automáticamente' : 'Continue queue automatically'}
            sub={
              es
                ? 'Sigue reproduciendo al terminar la lista actual'
                : 'Keep playing continuously when the current queue ends'
            }
            active={continueQueue}
            onToggle={() => onSetContinueQueue(!continueQueue)}
          />
          <Row
            icon={Bookmark}
            label={es ? 'Marcador rápido y suscripciones' : 'Speed dial & subscriptions'}
            sub={
              es
                ? `${displaySettings.showSpeedDial !== false ? 'Visible' : 'Oculto'} · ${displaySettings.speedDialLimit || 9} cuadros · ${subscriptions.length} suscripciones`
                : `${displaySettings.showSpeedDial !== false ? 'Visible' : 'Hidden'} · ${displaySettings.speedDialLimit || 9} tiles · ${subscriptions.length} subscriptions`
            }
            onClick={() => openSub('speed_dial')}
          />
          {onBack && (
            <Row
              icon={ChevronLeft}
              label={es ? 'Volver a Inicio' : 'Back to Home'}
              sub={es ? 'Ir directamente a la pantalla de Inicio' : 'Return directly to the Home screen'}
              onClick={onBack}
            />
          )}
        </div>
      </div>

      {/* Audio Driver (Screenshot 1) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          {es ? 'Controlador de audio' : 'Audio Driver'}
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row
            icon={Speaker}
            label={es ? 'Controlador de audio' : 'Audio Driver'}
            sub={audioDriverLabel}
            onClick={() =>
              openPicker(
                es ? 'Controlador de audio' : 'Audio Driver',
                audioSettings.audioDriver,
                [
                  { value: 'webaudio', label: 'Web Audio API (32/64-bit)', desc: 'Full EQ, Mono/Stereo DSP & SoX filter' },
                  { value: 'html5', label: 'Direct HTML5 Driver', desc: 'Low-overhead native browser media element' },
                  { value: 'direct', label: 'Direct PCM Engine', desc: 'High-precision audio context path' },
                ],
                (v) => onUpdateAudioSettings({ audioDriver: v as AudioEngineSettings['audioDriver'] })
              )
            }
          />
          <ToggleRow
            icon={Headphones}
            label="Fixed 16-bit"
            sub={
              audioSettings.btExclusive
                ? es
                  ? 'Desactivado mientras el modo exclusivo Bluetooth está conectado'
                  : 'Disabled while Bluetooth exclusive mode is connected'
                : es
                ? 'Fijar salida PCM a 16-bit para máxima compatibilidad'
                : 'Lock PCM output to 16-bit for broad DAC compatibility'
            }
            active={audioSettings.fixed16Bit}
            disabled={audioSettings.btExclusive}
            onToggle={() => onUpdateAudioSettings({ fixed16Bit: !audioSettings.fixed16Bit })}
          />
        </div>
      </div>

      {/* USB DAC Exclusive Mode (Screenshot 1) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">USB DAC Exclusive Mode</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <ToggleRow
            icon={Usb}
            label="USB DAC Exclusive Mode"
            sub={
              es
                ? 'Evita el mezclador del sistema y envía el audio directamente al DAC USB'
                : 'Bypass the system mixer and output directly to the USB DAC'
            }
            active={audioSettings.usbDacExclusive}
            onToggle={() => onUpdateAudioSettings({ usbDacExclusive: !audioSettings.usbDacExclusive })}
          />
          <Row
            icon={Gauge}
            label="USB Sample Rate"
            sub={audioSettings.usbSampleRate}
            onClick={() =>
              openPicker(
                'USB Sample Rate',
                audioSettings.usbSampleRate,
                ['44.1 kHz', '48 kHz', '88.2 kHz', '96 kHz', '176.4 kHz', '192 kHz', '384 kHz'].map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) => onUpdateAudioSettings({ usbSampleRate: v as AudioEngineSettings['usbSampleRate'] })
              )
            }
          />
          <Row
            icon={Sliders}
            label="USB Bit Depth"
            sub={audioSettings.usbBitDepth}
            onClick={() =>
              openPicker(
                'USB Bit Depth',
                audioSettings.usbBitDepth,
                ['16-bit', '24-bit', '32-bit'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateAudioSettings({ usbBitDepth: v as AudioEngineSettings['usbBitDepth'] })
              )
            }
          />
          <Row
            icon={SlidersHorizontal}
            label="USB Packet Size"
            sub={audioSettings.usbPacketSize}
            onClick={() =>
              openPicker(
                'USB Packet Size',
                audioSettings.usbPacketSize,
                ['32 packets/URB', '64 packets/URB', '128 packets/URB', '256 packets/URB'].map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) => onUpdateAudioSettings({ usbPacketSize: v as AudioEngineSettings['usbPacketSize'] })
              )
            }
          />
          <Row
            icon={Cpu}
            label="DSD Mode"
            sub={audioSettings.dsdMode}
            onClick={() =>
              openPicker(
                'DSD Mode',
                audioSettings.dsdMode,
                ['PCM Conversion', 'DoP (DSD over PCM)', 'Native DSD'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateAudioSettings({ dsdMode: v as AudioEngineSettings['dsdMode'] })
              )
            }
          />
        </div>
      </div>

      {/* Bluetooth Exclusive Mode (Screenshot 3) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">Bluetooth Exclusive Mode</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <ToggleRow
            icon={Bluetooth}
            label="Bluetooth Exclusive Mode"
            sub={
              es
                ? `Salida directa a ${audioSettings.btDeviceName || 'dispositivo Bluetooth'}`
                : `Direct output to ${audioSettings.btDeviceName || 'Bluetooth device'}`
            }
            active={audioSettings.btExclusive}
            onToggle={() => onUpdateAudioSettings({ btExclusive: !audioSettings.btExclusive })}
          />
          <Row
            icon={Gauge}
            label="BT Output Sample Rate"
            sub={audioSettings.btSampleRate}
            onClick={() =>
              openPicker(
                'BT Output Sample Rate',
                audioSettings.btSampleRate,
                ['44100 Hz', '48000 Hz', '88200 Hz', '96000 Hz'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateAudioSettings({ btSampleRate: v as AudioEngineSettings['btSampleRate'] })
              )
            }
          />
          <Row
            icon={Sliders}
            label="BT Output Bit Depth"
            sub={`${audioSettings.btBitDepth} · link ${audioSettings.btBitDepth}`}
            onClick={() =>
              openPicker(
                'BT Output Bit Depth',
                audioSettings.btBitDepth,
                ['16-bit', '24-bit', '32-bit'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateAudioSettings({ btBitDepth: v as AudioEngineSettings['btBitDepth'] })
              )
            }
          />
          <Row
            icon={AudioLines}
            label="BT Codec"
            sub={audioSettings.btCodec}
            onClick={() =>
              openPicker(
                'BT Codec',
                audioSettings.btCodec,
                ['SBC', 'AAC', 'aptX', 'aptX HD', 'LDAC', 'LHDC'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateAudioSettings({ btCodec: v as AudioEngineSettings['btCodec'] })
              )
            }
          />
        </div>
      </div>

      {/* SoX Resampler (Screenshot 3) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">SoX Resampler</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row
            icon={Cpu}
            label="Quality"
            sub={audioSettings.soxQuality}
            onClick={() =>
              openPicker(
                'SoX Quality',
                audioSettings.soxQuality,
                ['Quick', 'Low', 'Medium', 'High', 'Very High (slowest)'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateAudioSettings({ soxQuality: v as AudioEngineSettings['soxQuality'] })
              )
            }
          />
          <Row
            icon={Waves}
            label="Phase Response"
            sub={audioSettings.soxPhase}
            onClick={() =>
              openPicker(
                'Phase Response',
                audioSettings.soxPhase,
                ['Minimum Phase', 'Intermediate Phase', 'Linear Phase'].map((v) => ({ value: v, label: v })),
                (v) => onUpdateAudioSettings({ soxPhase: v as AudioEngineSettings['soxPhase'] })
              )
            }
          />
          <Row
            icon={Sparkles}
            label="Dithering"
            sub={audioSettings.soxDithering}
            onClick={() =>
              openPicker(
                'Dithering',
                audioSettings.soxDithering,
                ['None', 'Rectangular', 'Triangular', 'Triangular (High-Pass)', 'Shibata'].map((v) => ({
                  value: v,
                  label: v,
                })),
                (v) => onUpdateAudioSettings({ soxDithering: v as AudioEngineSettings['soxDithering'] })
              )
            }
          />
          <div className="px-4 py-3.5 space-y-2.5">
            <div className="flex items-center gap-3.5">
              <Scissors className="settings-row-icon w-5 h-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-zinc-100">Cutoff Ratio</p>
                <p className="text-xs text-zinc-400 font-mono-tabular">{audioSettings.soxCutoffRatio}%</p>
              </div>
            </div>
            <input
              type="range"
              min={1}
              max={100}
              value={audioSettings.soxCutoffRatio}
              onChange={(e) => onUpdateAudioSettings({ soxCutoffRatio: Number(e.target.value) })}
              className="melodic-range w-full"
              style={{ accentColor }}
              aria-label="SoX Cutoff Ratio"
            />
            <div className="flex justify-between text-[11px] font-mono-tabular text-zinc-500">
              <span>1%</span>
              <span>100%</span>
            </div>
          </div>
        </div>
      </div>

      {/* Playback (Screenshot 5 + EQ & Normalization) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          {es ? 'Reproducción' : 'Playback'}
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <ToggleRow
            icon={Headphones}
            label="Mono Playback"
            sub={es ? 'Mezcla estéreo a mono (L+R)' : 'Downmix stereo to mono (L+R)'}
            active={audioSettings.monoPlayback}
            onToggle={() => onUpdateAudioSettings({ monoPlayback: !audioSettings.monoPlayback })}
          />
          <ToggleRow
            icon={Shuffle}
            label="Stereo Swap"
            sub={es ? 'Intercambia los canales izquierdo y derecho (L/R)' : 'Swap left/right channels (L/R)'}
            active={audioSettings.stereoSwap}
            onToggle={() => onUpdateAudioSettings({ stereoSwap: !audioSettings.stereoSwap })}
          />
          <ToggleRow
            icon={Cpu}
            label="Enable 64-bit Process"
            sub={
              es
                ? 'Procesa el audio en doble precisión (64-bit) activo o float (32-bit) desactivado'
                : 'Process audio in double (64-bit) when on, float (32-bit) when off'
            }
            active={audioSettings.process64Bit}
            onToggle={() => onUpdateAudioSettings({ process64Bit: !audioSettings.process64Bit })}
          />
          <ToggleRow
            icon={AudioLines}
            label="Use extended flags"
            sub={
              es
                ? 'Usa banderas de salida de mayor precisión según soporte del dispositivo. Desactívalo si el audio falla.'
                : 'Uses a more precise output flag for the audio output stage, as far as the device supports it.'
            }
            active={audioSettings.extendedFlags}
            onToggle={() => onUpdateAudioSettings({ extendedFlags: !audioSettings.extendedFlags })}
          />
          <ToggleRow
            icon={Folder}
            label="Play next folder"
            sub={
              es
                ? 'Añade automáticamente la siguiente carpeta a la cola al llegar al final'
                : 'Automatically add the next folder to the queue when the end of the queue is reached.'
            }
            active={audioSettings.playNextFolder}
            onToggle={() => onUpdateAudioSettings({ playNextFolder: !audioSettings.playNextFolder })}
          />
          <Row
            icon={Smartphone}
            label="Audio focus"
            sub={
              es
                ? `${audioFocusLabel} · Configura cómo se reanuda tras llamadas o notificaciones`
                : `${audioFocusLabel} · Configure how playback resumes after calls, notifications, etc.`
            }
            onClick={() =>
              openPicker(
                'Audio focus',
                audioSettings.audioFocus,
                [
                  { value: 'duck', label: es ? 'Atenuar y reanudar' : 'Duck & resume' },
                  { value: 'pause', label: es ? 'Pausar y reanudar' : 'Pause & resume' },
                  { value: 'ignore', label: es ? 'Ignorar foco' : 'Ignore focus' },
                ],
                (v) => onUpdateAudioSettings({ audioFocus: v as AudioEngineSettings['audioFocus'] })
              )
            }
          />
          <Row
            icon={Layers}
            label={translate(lang, 'equalizer')}
            sub={es ? 'DSP 32 bandas · 20 Hz – 20 kHz' : '32-band DSP · 20 Hz – 20 kHz'}
            onClick={onOpenEq}
          />
          <ToggleRow
            icon={Volume2}
            label={es ? 'Normalizar volumen' : 'Volume normalization'}
            active={!!prefs.norm}
            onToggle={() => onTogglePref('norm')}
          />
        </div>
      </div>

      {/* Library Maintenance (Screenshot 7) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          {translate(lang, 'library')}
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row
            icon={Cloud}
            label={es ? 'Carpetas indexadas de red' : 'Network indexing folders'}
            sub={
              streamingSettings.networkIndexingFolders.length
                ? `${streamingSettings.networkIndexingFolders.length} ${es ? 'carpetas' : 'folders'}`
                : es
                ? 'Carpetas indexadas en la biblioteca de red'
                : 'Folders indexed into the network library'
            }
            onClick={() => openSub('network_folders')}
          />
          <Row
            icon={Search}
            label={es ? 'Buscar nuevas canciones' : 'Find new songs'}
            sub={
              es
                ? 'Añade rápidamente archivos nuevos o modificados (incluyendo FLAC/DSD)'
                : 'Quickly add only new or changed files (including DSD)'
            }
            onClick={onTriggerAudioFolderImport}
          />
          <Row
            icon={RefreshCw}
            label={es ? 'Reescanear biblioteca' : 'Rescan Library'}
            sub={
              es
                ? 'Releer etiquetas de todos los archivos y actualizar portadas'
                : "Re-read every file's tags and refresh the library"
            }
            onClick={onRescanLibrary}
          />
          <Row
            icon={Eraser}
            label={es ? 'Limpieza de biblioteca' : 'Library Cleanup'}
            sub={
              es
                ? 'Limpia el índice de archivos eliminados o movidos'
                : 'Cleans up the index of deleted or moved files'
            }
            onClick={onCleanupLibrary}
          />
          <Row
            icon={SlidersHorizontal}
            label={es ? 'Otros ajustes de biblioteca' : 'Other library settings'}
            sub={
              es
                ? 'Reinicio de índice, auto-escaneo, codificación, playlists'
                : 'Index reset, auto-scan, tag encoding, playlists'
            }
            onClick={() => openSub('other_library')}
          />
        </div>
      </div>

      {/* Network (Screenshot 7 + Proxy) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          {translate(lang, 'network')}
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <ToggleRow
            icon={ImageIcon}
            label="Show Album Art"
            sub={
              es
                ? 'Mostrar carátulas en listas de almacenamiento en red (aumenta uso de datos)'
                : 'Show album art in network storage file lists (increases data usage)'
            }
            active={displaySettings.showNetworkAlbumArt}
            onToggle={() =>
              onUpdateDisplaySettings({ showNetworkAlbumArt: !displaySettings.showNetworkAlbumArt })
            }
          />
        </div>
      </div>

      {/* Display (Screenshot 4) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          {es ? 'Pantalla e interfaz' : 'Display'}
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <div className="px-4 py-3.5 space-y-2.5">
            <div className="flex items-center gap-3.5">
              <ZoomIn className="settings-row-icon w-5 h-5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium text-zinc-100">UI Scale</p>
                <p className="text-xs text-zinc-400 font-mono-tabular">{displaySettings.uiScale}%</p>
              </div>
            </div>
            <input
              type="range"
              min={80}
              max={140}
              step={1}
              value={displaySettings.uiScale}
              onChange={(e) => onUpdateDisplaySettings({ uiScale: Number(e.target.value) })}
              className="melodic-range w-full"
              style={{ accentColor }}
              aria-label="UI Scale"
            />
            <div className="flex justify-between text-[11px] font-mono-tabular text-zinc-500">
              <span>80%</span>
              <span>140%</span>
            </div>
          </div>

          <ToggleRow
            icon={Smartphone}
            label="Disable tablet/foldable layout"
            sub={
              es
                ? 'Usar el diseño de teléfono en pantallas anchas y plegables'
                : 'Use the phone layout on landscape tablets and unfolded foldables'
            }
            active={displaySettings.disableTabletLayout}
            onToggle={() =>
              onUpdateDisplaySettings({ disableTabletLayout: !displaySettings.disableTabletLayout })
            }
          />
          <ToggleRow
            icon={History}
            label="Use previous UI"
            sub={
              es
                ? 'Desactivar la vista Hero moderna y mostrar las listas clásicas'
                : 'Turn off the new design and show the previous screens'
            }
            active={displaySettings.usePreviousUi}
            onToggle={() =>
              onUpdateDisplaySettings({ usePreviousUi: !displaySettings.usePreviousUi })
            }
          />
          <ToggleRow
            icon={BatteryCharging}
            label="Reduce effects for low-end devices"
            sub={
              es
                ? 'Reemplaza desenfoques con superficies planas y desactiva brillos y shaders'
                : 'New UI: replace blur with flat translucent surfaces and turn off glow, noise and shader effects'
            }
            active={displaySettings.reduceEffects}
            onToggle={() =>
              onUpdateDisplaySettings({ reduceEffects: !displaySettings.reduceEffects })
            }
          />
          <Row
            icon={Brush}
            label={es ? 'Tema, colores y acento' : 'Theme, colors & accent'}
            sub={
              es
                ? `Acento actual ${accentColor.toUpperCase()} · fondos y apariencia`
                : `Current accent ${accentColor.toUpperCase()} · backgrounds & appearance`
            }
            onClick={() => openSub('customization')}
          />
          <Row
            icon={Bookmark}
            label={es ? 'Marcador rápido y suscripciones' : 'Speed dial & subscriptions'}
            sub={
              es
                ? `${displaySettings.showSpeedDial !== false ? 'Visible' : 'Oculto'} · ${displaySettings.speedDialLimit || 9} cuadros · ${subscriptions.length} suscripciones`
                : `${displaySettings.showSpeedDial !== false ? 'Visible' : 'Hidden'} · ${displaySettings.speedDialLimit || 9} tiles · ${subscriptions.length} subscriptions`
            }
            onClick={() => openSub('speed_dial')}
          />
          <Row
            icon={Disc}
            label={es ? 'Forma del reproductor' : 'Mini-player shape'}
            detail={(displaySettings.miniPlayerShape || 'capsule') === 'capsule' ? (es ? 'Cápsula' : 'Capsule') : (es ? 'Rectangular' : 'Rectangular')}
            onClick={() =>
              openPicker(
                es ? 'Forma del minirreproductor' : 'Mini-player shape',
                displaySettings.miniPlayerShape || 'capsule',
                [
                  {
                    value: 'capsule',
                    label: es ? 'Cápsula' : 'Capsule',
                    desc: es ? 'Bordes redondeados flotantes y semitransparente' : 'Floating pill shape with translucent glass',
                  },
                  {
                    value: 'rectangular',
                    label: es ? 'Rectangular' : 'Rectangular',
                    desc: es ? 'Esquinas suaves estilo barra semitransparente' : 'Soft rounded rectangle with translucent glass',
                  },
                ],
                (v) =>
                  onUpdateDisplaySettings({
                    miniPlayerShape: v as 'capsule' | 'rectangular',
                  })
              )
            }
          />
          <Row icon={Eye} label={translate(lang, 'view')} onClick={() => openSub('view')} />
          <Row icon={Disc} label={translate(lang, 'playerSettings')} detail={playerLayout} onClick={() => openSub('player')} />
          <Row icon={Sparkles} label={translate(lang, 'yourServices')} onClick={onOpenServices} />
        </div>
      </div>

      {/* Browser (Screenshot 4) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          {es ? 'Navegador' : 'Browser'}
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row
            icon={AudioLines}
            label="Browser capture rate"
            sub={`${audioSettings.browserCaptureRate} — ${
              es
                ? 'Frecuencia usada para capturar audio del navegador integrado (48 kHz es la del sistema).'
                : "Sample rate used to capture the built-in browser's audio. 48 kHz is the system default."
            }`}
            onClick={() =>
              openPicker(
                'Browser capture rate',
                audioSettings.browserCaptureRate,
                [
                  { value: '44.1 kHz', label: '44.1 kHz (CD Quality)' },
                  { value: '48 kHz', label: '48 kHz (System Default)' },
                ],
                (v) =>
                  onUpdateAudioSettings({
                    browserCaptureRate: v as AudioEngineSettings['browserCaptureRate'],
                  })
              )
            }
          />
        </div>
      </div>

      {/* Backup / Restore / Reset (Screenshot 8) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          Backup/Restore/Reset
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row
            icon={CloudUpload}
            label={es ? 'Crear archivo de respaldo' : 'Create Backup File'}
            sub={es ? 'Ajustes, presets, favoritos, playlists' : 'Settings, presets, favorites, playlists'}
            onClick={onExportData}
          />
          <Row
            icon={History}
            label={es ? 'Restaurar desde respaldo' : 'Restore from Backup'}
            sub={es ? 'Los datos de índice local no se restauran' : 'Index data is not restored'}
            onClick={onTriggerRestoreBackup}
          />
          <Row
            icon={RotateCcw}
            label={es ? 'Restablecer valores predeterminados' : 'Reset to Defaults'}
            sub={
              es
                ? 'Restaura los elementos seleccionados a sus ajustes de fábrica'
                : 'Restore the selected items to their default settings'
            }
            onClick={() => setResetDialogOpen(true)}
          />
        </div>
      </div>

      {/* Language (Screenshot 8) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          {translate(lang, 'language')}
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row
            icon={Globe}
            label={translate(lang, 'language')}
            sub={langDetailLabel}
            onClick={onOpenLanguage}
          />
        </div>
      </div>

      {/* Account, Application & Data (Preserved Melodic groups) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">{translate(lang, 'profile')}</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row icon={Eye} label={translate(lang, 'privacy')} onClick={() => openSub('privacy')} />
          <Row icon={Gem} label={translate(lang, 'subscription')} onClick={() => openSub('subscription')} />
          <Row icon={Heart} label={translate(lang, 'taste')} onClick={() => openSub('taste')} />
          <Row icon={Activity} label={translate(lang, 'statistics')} onClick={() => openSub('statistics')} />
          <Row icon={Bell} label={translate(lang, 'notifications')} onClick={() => openSub('notifications')} />
          <Row icon={Music2} label="YouTube Music" detail={loadYtmCookie() ? (es ? 'Conectado' : 'Connected') : undefined} onClick={() => openSub('ytmusic')} />
          <Row icon={Music2} label="Last.fm" detail={lfm.sessionKey ? lfm.username : undefined} onClick={() => openSub('lastfm')} />
        </div>
      </div>

      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">{translate(lang, 'application')}</p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <Row icon={Sliders} label={translate(lang, 'general')} detail={platform.toUpperCase()} onClick={() => openSub('general')} />
          <Row icon={Radio} label={translate(lang, 'audio')} detail={es ? 'EQ · 32 bandas' : '32-band EQ'} onClick={() => openSub('audio')} />
          <Row icon={HardDrive} label={translate(lang, 'cache')} detail={`${getStorageKb()} KB`} onClick={() => openSub('cache')} />
          <Row
            icon={Bookmark}
            label={es ? 'Marcador rápido' : 'Speed dial'}
            detail={`${displaySettings.speedDialLimit || 9}`}
            onClick={() => openSub('speed_dial')}
          />
          <Row icon={FileUp} label={translate(lang, 'import')} onClick={() => openSub('import_menu')} />
          <Row icon={Download} label={translate(lang, 'export')} onClick={onExportData} />
        </div>
      </div>

      {/* About (Android APK) */}
      <div className="settings-group space-y-2">
        <p className="settings-group-title text-xs font-semibold text-zinc-400 px-1">
          {es ? 'Acerca de' : 'About'}
        </p>
        <div className="divide-y divide-white/5 rounded-2xl bg-zinc-900/60 border border-white/5 overflow-hidden">
          <div className="px-4 py-4 space-y-1">
            <div className="flex items-center justify-between gap-2">
              <p className="font-display text-base font-bold text-white">Melodic Android APK</p>
              <span className="text-[11px] font-medium" style={{ color: accentColor }}>
                {apkRuntime ? 'APK Native' : 'Capacitor Ready'}
              </span>
            </div>
            <p className="text-xs text-zinc-300">Version 2.0.3 · app.melodic.player</p>
            <p className="text-xs text-zinc-500">Android Capacitor Shell · 32-Band DSP</p>
          </div>
          <Row
            icon={Smartphone}
            label={es ? 'Android APK y servidor' : 'Android APK & Server'}
            sub={es ? 'Paquete, permisos nativos y URL API' : 'Package ID, native permissions & API host'}
            onClick={() => openSub('app_info')}
          />
        </div>
      </div>

      {/* Reusable Option Picker Modal */}
      {picker && (
        <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setPicker(null)} />
          <div className="relative z-10 w-full sm:max-w-md rounded-t-3xl sm:rounded-2xl bg-[#18181b] border border-white/15 shadow-2xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
              <h3 className="font-display text-base font-bold text-white">{picker.title}</h3>
              <button
                type="button"
                onClick={() => setPicker(null)}
                className="w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="divide-y divide-white/5 max-h-[60vh] overflow-y-auto">
              {picker.options.map((opt) => {
                const selected = picker.value === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => {
                      picker.onSelect(opt.value);
                      setPicker(null);
                    }}
                    className="w-full flex items-center justify-between px-5 py-3.5 text-left hover:bg-white/[0.04]"
                  >
                    <div>
                      <p className="text-sm font-medium text-white">{opt.label}</p>
                      {opt.desc && <p className="text-xs text-zinc-400 mt-0.5">{opt.desc}</p>}
                    </div>
                    {selected && <span style={{ color: accentColor }}>✓</span>}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Selective Reset to Defaults Modal (Screenshot 8) */}
      {resetDialogOpen && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setResetDialogOpen(false)} />
          <div className="relative z-10 w-full max-w-sm rounded-3xl bg-[#1f1f23] border border-white/10 p-6 shadow-2xl space-y-4">
            <h3 className="font-display text-lg font-bold text-white">
              {es ? 'Restablecer valores predeterminados' : 'Reset to Defaults'}
            </h3>
            <p className="text-xs text-zinc-400">
              {es
                ? 'Selecciona qué categorías restaurar a sus valores iniciales:'
                : 'Select the items to restore to their default settings:'}
            </p>
            <div className="space-y-2">
              {(
                [
                  ['audio', es ? 'Controlador, USB DAC, Bluetooth y SoX' : 'Audio Driver, USB DAC, BT & SoX'],
                  ['display', es ? 'Pantalla, escala y tema' : 'Display, UI Scale & Theme'],
                  ['playback', es ? 'Reproducción y Ecualizador' : 'Playback & Equalizer'],
                  ['library', es ? 'Historial y caché de biblioteca' : 'Library History & Cache'],
                ] as const
              ).map(([key, label]) => (
                <label
                  key={key}
                  className="flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-zinc-900/70 border border-white/10 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={resetCats[key]}
                    onChange={(e) => setResetCats((prev) => ({ ...prev, [key]: e.target.checked }))}
                    className="w-4 h-4"
                    style={{ accentColor }}
                  />
                  <span className="text-xs font-medium text-white">{label}</span>
                </label>
              ))}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setResetDialogOpen(false)}
                className="px-4 py-2 text-xs font-semibold text-zinc-300 hover:bg-white/10 rounded-xl"
              >
                {translate(lang, 'cancel')}
              </button>
              <button
                type="button"
                onClick={() => {
                  onResetSelectedDefaults(resetCats);
                  setResetDialogOpen(false);
                }}
                className="px-4 py-2 text-xs font-semibold text-zinc-950 rounded-xl"
                style={{ backgroundColor: accentColor }}
              >
                {es ? 'Restablecer' : 'Reset'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
