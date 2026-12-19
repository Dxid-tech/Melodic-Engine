import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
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
  ListOrdered,
  MessageSquareText,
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
  VolumeX,
  Waves,
  X,
  XCircle,
  ZoomIn,
  Music2,
  Home,
  LayoutGrid,
  Library,
  List,
  ListMusic,
  Music,
  PanelTop,
  SwatchBook,
} from 'lucide-react';
import {
  DEFAULT_EQ_ADVANCED_PREFS,
  DEFAULT_INTERFACE_PREFS,
  M3BigTitle,
  M3ResetButton,
  M3Row,
  M3Section,
  M3SliderRow,
  M3StepperRow,
  M3StyleGrid,
  M3ToggleRow,
  M3TopBar,
  M3_THEME_SWATCHES,
  OUTPUT_DEVICE_NAMES,
  loadEqAdvancedPrefs,
  loadInterfacePrefs,
  saveEqAdvancedPrefs,
  saveInterfacePrefs,
  type EqAdvancedPrefs,
  type InterfacePrefs,
} from './settings/SettingsExpressiveUI';
import {
  INTERFACE_SUBPAGE_KEYS,
  InterfaceSubpages,
} from './settings/InterfaceSubpages';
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
  const [settingsSearchOpen, setSettingsSearchOpen] = useState(false);
  const [uiPrefs, setUiPrefs] = useState<InterfacePrefs>(() => loadInterfacePrefs());
  const [eqAdv, setEqAdv] = useState<EqAdvancedPrefs>(() => loadEqAdvancedPrefs());
  const updateEqAdv = (patch: Partial<EqAdvancedPrefs>) => {
    setEqAdv((prev) => {
      const next = { ...prev, ...patch };
      saveEqAdvancedPrefs(next);
      return next;
    });
  };
  const toggleBypassDevice = (device: string) => {
    setEqAdv((prev) => {
      const next = {
        ...prev,
        bypassDevices: { ...prev.bypassDevices, [device]: !prev.bypassDevices[device] },
      };
      saveEqAdvancedPrefs(next);
      return next;
    });
  };
  const settingsRootRef = useRef<HTMLDivElement | null>(null);
  const [ytmCookie, setYtmCookie] = useState(() => loadYtmCookie());
  const [ytmBusy, setYtmBusy] = useState(false);
  const [ytmStatus, setYtmStatus] = useState(() => localStorage.getItem(YTM_STATUS_KEY) || '');
  const updateUiPrefs = (patch: Partial<InterfacePrefs>) => {
    setUiPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveInterfacePrefs(next);
      return next;
    });
  };
  const resetUiPrefsKeys = (keys: Array<keyof InterfacePrefs>) => {
    setUiPrefs((prev) => {
      const next = { ...prev };
      keys.forEach((k) => {
        (next as Record<string, unknown>)[k as string] = DEFAULT_INTERFACE_PREFS[k];
      });
      saveInterfacePrefs(next);
      return next;
    });
  };
  const cycleAccentPreset = () => {
    const idx = M3_THEME_SWATCHES.findIndex(
      (c) => c.toLowerCase() === accentColor.toLowerCase()
    );
    const nextColor = M3_THEME_SWATCHES[(idx + 1) % M3_THEME_SWATCHES.length];
    onSetAccentColor(nextColor);
    onToast(resolveLanguage(lang) === 'es' ? `Tema: ${nextColor.toUpperCase()}` : `Theme: ${nextColor.toUpperCase()}`);
  };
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
      themes: es ? 'Temas, iconos, fuentes y colores' : 'Themes, icons, fonts & colors',
      navigation: es ? 'Navegación e inicio de medios' : 'Navigation & media start',
      media_lists: es ? 'Listas de medios' : 'Media lists',
      now_playing: es ? 'Pantallas de reproducción actual' : 'Now playing screens',
      page_home: es ? 'Página de inicio' : 'Home page',
      home_icon: es ? 'Icono de página de inicio' : 'Home page icon',
      page_library: es ? 'Página Biblioteca' : 'Library page',
      page_album: es ? 'Página Álbum' : 'Album page',
      page_artist: es ? 'Página Artista' : 'Artist page',
      page_genre: es ? 'Página Género' : 'Genre page',
      page_playlists: es ? 'Página Listas de reproducción' : 'Playlists page',
      page_search: es ? 'Buscar página' : 'Search page',
      advanced: es ? 'Avanzado' : 'Advanced',
    };

    const pickerModal = picker && (
      <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4">
        <div className="absolute inset-0 bg-black/75 backdrop-blur-sm" onClick={() => setPicker(null)} />
        <div className="relative z-10 w-full sm:max-w-md rounded-t-[28px] sm:rounded-[28px] bg-[#141518] border border-white/10 shadow-2xl overflow-hidden">
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.08]">
            <h3 className="font-display text-base font-bold text-white">{picker.title}</h3>
            <button
              type="button"
              onClick={() => setPicker(null)}
              className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-400"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="divide-y divide-white/[0.05] max-h-[60vh] overflow-y-auto">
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
    );

    if (INTERFACE_SUBPAGE_KEYS.has(subpage)) {
      const parentBack: Partial<Record<SettingsSubpageKey, SettingsSubpageKey>> = {
        home_icon: 'page_home',
      };
      return (
        <div className="settings-view settings-subpage max-w-2xl mx-auto px-1">
          <InterfaceSubpages
            subpage={subpage}
            es={es}
            accentColor={accentColor}
            uiPrefs={uiPrefs}
            onUpdateUiPrefs={updateUiPrefs}
            onResetUiPrefsKeys={resetUiPrefsKeys}
            displaySettings={displaySettings}
            onUpdateDisplaySettings={onUpdateDisplaySettings}
            streamingSettings={streamingSettings}
            platform={platform}
            playerLayout={playerLayout}
            playerBg={playerBg}
            visualizerEnabled={visualizerEnabled}
            showPlatformTag={showPlatformTag}
            continueQueue={continueQueue}
            infinityQueue={infinityQueue}
            restoreMode={restoreMode}
            insertPos={insertPos}
            customBg={customBg}
            homeHeroImage={homeHeroImage}
            homeHeaderImage={homeHeaderImage}
            draftBg={draftBg}
            draftHero={draftHero}
            draftHeader={draftHeader}
            onSetDraftBg={setDraftBg}
            onSetDraftHero={setDraftHero}
            onSetDraftHeader={setDraftHeader}
            onSetAccentColor={onSetAccentColor}
            onSetCustomBg={onSetCustomBg}
            onUploadCustomBg={onUploadCustomBg}
            onSetHomeHeroUrl={onSetHomeHeroUrl}
            onUploadHomeHero={onUploadHomeHero}
            onResetHomeHero={onResetHomeHero}
            onSetHomeHeaderUrl={onSetHomeHeaderUrl}
            onUploadHomeHeader={onUploadHomeHeader}
            onClearHomeHeader={onClearHomeHeader}
            onSetPlayerLayout={onSetPlayerLayout}
            onSetPlayerBg={onSetPlayerBg}
            onSetVisualizer={onSetVisualizer}
            onSetShowPlatformTag={onSetShowPlatformTag}
            onSetContinueQueue={onSetContinueQueue}
            onToggleInfinityQueue={onToggleInfinityQueue}
            onSetRestoreMode={onSetRestoreMode}
            onToggleInsertPos={onToggleInsertPos}
            onOpenLanguage={onOpenLanguage}
            onOpenPlatformPicker={onOpenPlatformPicker}
            onOpenEq={onOpenEq}
            onOpenSub={(k) => openSub(k)}
            onBack={() => setSubpage(parentBack[subpage] || null)}
            onCycleAccent={cycleAccentPreset}
            onExportData={onExportData}
            onTriggerRestoreBackup={onTriggerRestoreBackup}
            onTriggerAudioFolderImport={onTriggerAudioFolderImport}
            onRescanLibrary={onRescanLibrary}
            onCleanupLibrary={onCleanupLibrary}
            openPicker={openPicker}
            onToast={onToast}
            langLabel={langDetailLabel}
            subscriptionsCount={subscriptions.length}
          />
          {pickerModal}
        </div>
      );
    }

    return (
      <div className="settings-view settings-subpage space-y-6 pb-8 max-w-2xl mx-auto">
        <M3TopBar
          title={titles[subpage]}
          compactTitle
          onBack={() => setSubpage(null)}
          onHelp={() => onToast(es ? 'Ajustes de Melodic' : 'Melodic settings')}
        />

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
          <div className="space-y-6 pb-8">
            <M3Section title={es ? 'Controlador de audio' : 'Audio Driver'} accentColor={accentColor}>
              <M3Row
                icon={Speaker}
                label={es ? 'Controlador de audio' : 'Audio Driver'}
                value={audioDriverLabel}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    es ? 'Controlador de audio' : 'Audio Driver',
                    audioSettings.audioDriver,
                    [
                      { value: 'webaudio', label: 'Web Audio API (32/64-bit)' },
                      { value: 'html5', label: 'Direct HTML5 Driver' },
                      { value: 'direct', label: 'Direct PCM Engine' },
                    ],
                    (v) => onUpdateAudioSettings({ audioDriver: v as AudioEngineSettings['audioDriver'] })
                  )
                }
              />
              <M3Row
                icon={SlidersHorizontal}
                label={translate(lang, 'equalizer')}
                value={es ? 'DSP 32 bandas · 20 Hz – 20 kHz' : '32-band DSP · 20 Hz – 20 kHz'}
                accentColor={accentColor}
                onClick={onOpenEq}
              />
              <M3ToggleRow
                icon={Volume2}
                label={es ? 'Normalizar volumen' : 'Volume normalization'}
                active={!!prefs.norm}
                accentColor={accentColor}
                onToggle={() => onTogglePref('norm')}
              />
              <M3ToggleRow
                icon={Headphones}
                label="Fixed 16-bit"
                active={audioSettings.fixed16Bit}
                accentColor={accentColor}
                disabled={audioSettings.btExclusive}
                onToggle={() => onUpdateAudioSettings({ fixed16Bit: !audioSettings.fixed16Bit })}
              />
            </M3Section>

            <M3Section title="USB DAC Exclusive Mode" accentColor={accentColor} defaultOpen={false}>
              <M3ToggleRow
                icon={Usb}
                label="USB DAC Exclusive Mode"
                active={audioSettings.usbDacExclusive}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ usbDacExclusive: !audioSettings.usbDacExclusive })}
              />
              <M3Row
                icon={Gauge}
                label="USB Sample Rate"
                value={audioSettings.usbSampleRate}
                accentColor={accentColor}
                trailing="dropdown"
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
              <M3Row
                icon={Sliders}
                label="USB Bit Depth"
                value={audioSettings.usbBitDepth}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'USB Bit Depth',
                    audioSettings.usbBitDepth,
                    ['16-bit', '24-bit', '32-bit'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ usbBitDepth: v as AudioEngineSettings['usbBitDepth'] })
                  )
                }
              />
              <M3Row
                icon={Cpu}
                label="DSD Mode"
                value={audioSettings.dsdMode}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'DSD Mode',
                    audioSettings.dsdMode,
                    ['PCM Conversion', 'DoP (DSD over PCM)', 'Native DSD'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ dsdMode: v as AudioEngineSettings['dsdMode'] })
                  )
                }
              />
            </M3Section>

            <M3Section title="Bluetooth Exclusive Mode" accentColor={accentColor} defaultOpen={false}>
              <M3ToggleRow
                icon={Bluetooth}
                label="Bluetooth Exclusive Mode"
                active={audioSettings.btExclusive}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ btExclusive: !audioSettings.btExclusive })}
              />
              <M3Row
                icon={Gauge}
                label="BT Output Sample Rate"
                value={audioSettings.btSampleRate}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'BT Output Sample Rate',
                    audioSettings.btSampleRate,
                    ['44100 Hz', '48000 Hz', '88200 Hz', '96000 Hz'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ btSampleRate: v as AudioEngineSettings['btSampleRate'] })
                  )
                }
              />
              <M3Row
                icon={AudioLines}
                label="BT Codec"
                value={audioSettings.btCodec}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'BT Codec',
                    audioSettings.btCodec,
                    ['SBC', 'AAC', 'aptX', 'aptX HD', 'LDAC', 'LHDC'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ btCodec: v as AudioEngineSettings['btCodec'] })
                  )
                }
              />
            </M3Section>

            <M3Section title="SoX Resampler & DSP" accentColor={accentColor} defaultOpen={false}>
              <M3Row
                icon={Cpu}
                label="Quality"
                value={audioSettings.soxQuality}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'SoX Quality',
                    audioSettings.soxQuality,
                    ['Quick', 'Low', 'Medium', 'High', 'Very High (slowest)'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ soxQuality: v as AudioEngineSettings['soxQuality'] })
                  )
                }
              />
              <M3Row
                icon={Waves}
                label="Phase Response"
                value={audioSettings.soxPhase}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    'Phase Response',
                    audioSettings.soxPhase,
                    ['Minimum Phase', 'Intermediate Phase', 'Linear Phase'].map((v) => ({ value: v, label: v })),
                    (v) => onUpdateAudioSettings({ soxPhase: v as AudioEngineSettings['soxPhase'] })
                  )
                }
              />
              <M3Row
                icon={Sparkles}
                label="Dithering"
                value={audioSettings.soxDithering}
                accentColor={accentColor}
                trailing="dropdown"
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
              <M3SliderRow
                label="Cutoff Ratio"
                value={audioSettings.soxCutoffRatio}
                min={1}
                max={100}
                unit="%"
                accentColor={accentColor}
                onChange={(v) => onUpdateAudioSettings({ soxCutoffRatio: v })}
              />
              <M3ToggleRow
                icon={Headphones}
                label="Mono Playback"
                active={audioSettings.monoPlayback}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ monoPlayback: !audioSettings.monoPlayback })}
              />
              <M3ToggleRow
                icon={Shuffle}
                label="Stereo Swap"
                active={audioSettings.stereoSwap}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ stereoSwap: !audioSettings.stereoSwap })}
              />
              <M3ToggleRow
                icon={Cpu}
                label="Enable 64-bit Process"
                active={audioSettings.process64Bit}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ process64Bit: !audioSettings.process64Bit })}
              />
              <M3ToggleRow
                icon={Folder}
                label="Play next folder"
                active={audioSettings.playNextFolder}
                accentColor={accentColor}
                onToggle={() => onUpdateAudioSettings({ playNextFolder: !audioSettings.playNextFolder })}
              />
              <M3Row
                icon={Smartphone}
                label="Audio focus"
                value={audioFocusLabel}
                accentColor={accentColor}
                trailing="dropdown"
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
            </M3Section>

            <M3Section
              title={es ? 'Avanzado · Procesamiento de audio y dispositivos' : 'Advanced · Audio processing & devices'}
              accentColor={accentColor}
            >
              <M3ToggleRow
                icon={Waves}
                label={es ? 'Modo experto del ecualizador' : 'Equalizer expert mode'}
                sub={
                  es
                    ? 'Activa el control total de las bandas del ecualizador (número y frecuencias) y ajustes adicionales para el compresor y el limitador.'
                    : 'Enables full control of equalizer bands (count and frequencies) and extra compressor and limiter settings.'
                }
                active={eqAdv.eqExpertMode}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ eqExpertMode: !eqAdv.eqExpertMode })}
              />
              <M3Row
                icon={SlidersHorizontal}
                label={es ? 'Tamaño de bloque del ecualizador' : 'Equalizer block size'}
                value={String(eqAdv.eqBlockSize)}
                accentColor={accentColor}
                trailing="dropdown"
                onClick={() =>
                  openPicker(
                    es ? 'Tamaño de bloque del ecualizador' : 'Equalizer block size',
                    String(eqAdv.eqBlockSize),
                    ['2048', '4096', '8192', '16384', '32768'].map((v) => ({
                      value: v,
                      label: v,
                    })),
                    (v) => updateEqAdv({ eqBlockSize: Number(v) })
                  )
                }
              />
              <M3Row
                icon={Trash2}
                label={es ? 'Restablecer la base de datos de AutoEQ' : 'Reset AutoEQ database'}
                accentColor={accentColor}
                trailing="none"
                onClick={() =>
                  onToast(
                    es
                      ? 'Base de datos de AutoEQ restablecida'
                      : 'AutoEQ database reset'
                  )
                }
              />
              <M3ToggleRow
                icon={Usb}
                label={es ? 'Administrar conexiones de audio USB' : 'Manage USB audio connections'}
                sub={
                  es
                    ? 'Permite que Melodic gestione directamente dispositivos DAC USB compatibles al conectarlos.'
                    : 'Allows Melodic to directly manage compatible USB DAC devices when connected.'
                }
                active={eqAdv.manageUsbConnections}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ manageUsbConnections: !eqAdv.manageUsbConnections })}
              />
              <M3ToggleRow
                icon={Usb}
                label={es ? 'Pedir siempre permisos USB' : 'Always ask for USB permissions'}
                sub={
                  es
                    ? 'Melodic solicitará confirmación del sistema antes de abrir un dispositivo de audio USB.'
                    : 'Melodic will request system confirmation before opening a USB audio device.'
                }
                active={eqAdv.alwaysAskUsbPerms}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ alwaysAskUsbPerms: !eqAdv.alwaysAskUsbPerms })}
              />
              <M3ToggleRow
                icon={VolumeX}
                label={
                  es
                    ? 'Desactivar la protección de volumen exclusivo por USB'
                    : 'Disable USB exclusive volume protection'
                }
                active={eqAdv.disableUsbVolProtection}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({ disableUsbVolProtection: !eqAdv.disableUsbVolProtection })
                }
              />
              <M3ToggleRow
                icon={Volume2}
                label={
                  es
                    ? 'Permitir volumen del software en exclusivo por USB'
                    : 'Allow software volume in USB exclusive mode'
                }
                active={eqAdv.allowUsbSoftwareVol}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ allowUsbSoftwareVol: !eqAdv.allowUsbSoftwareVol })}
              />
              <M3ToggleRow
                icon={RefreshCw}
                label={
                  es
                    ? 'Reiniciar el reproductor al cambiar de dispositivo'
                    : 'Restart player on output device change'
                }
                active={eqAdv.restartOnDeviceChange}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ restartOnDeviceChange: !eqAdv.restartOnDeviceChange })}
              />
              <M3ToggleRow
                icon={X}
                label={
                  es
                    ? 'No exponer nunca la cola de sesión de medios'
                    : 'Never expose media session queue'
                }
                active={eqAdv.neverExposeMediaQueue}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ neverExposeMediaQueue: !eqAdv.neverExposeMediaQueue })}
              />
              <M3ToggleRow
                icon={ListMusic}
                label={
                  es
                    ? 'Exponer cola de sesión de medios'
                    : 'Expose media session queue'
                }
                active={eqAdv.exposeMediaQueue}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ exposeMediaQueue: !eqAdv.exposeMediaQueue })}
              />
              <M3ToggleRow
                icon={ListOrdered}
                label={
                  es
                    ? 'Número de pista en la sesión de medios'
                    : 'Track number in media session'
                }
                sub={
                  es
                    ? 'Aviso: Podría romper scrobblers externos.'
                    : 'Warning: May break external scrobblers.'
                }
                active={eqAdv.trackNumberInMediaSession}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({ trackNumberInMediaSession: !eqAdv.trackNumberInMediaSession })
                }
              />
              <M3ToggleRow
                icon={Info}
                label={
                  es
                    ? 'Símbolos explícitos en la sesión de medios'
                    : 'Explicit symbols in media session'
                }
                sub={
                  es
                    ? 'Aviso: Podría romper scrobblers externos.'
                    : 'Warning: May break external scrobblers.'
                }
                active={eqAdv.explicitSymbolsInMediaSession}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({
                    explicitSymbolsInMediaSession: !eqAdv.explicitSymbolsInMediaSession,
                  })
                }
              />
              <M3ToggleRow
                icon={RotateCcw}
                label={
                  es
                    ? 'Desactivar la restauración de la sesión de medios'
                    : 'Disable media session restoration'
                }
                active={eqAdv.disableMediaSessionRestore}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({ disableMediaSessionRestore: !eqAdv.disableMediaSessionRestore })
                }
              />
              <M3StepperRow
                label={
                  es
                    ? 'Número máximo predeterminado de pistas que el flujo inteligente puede insertar'
                    : 'Default max tracks smart flow can insert'
                }
                value={eqAdv.maxSmartFlowTracks}
                min={1}
                max={50}
                accentColor={accentColor}
                onChange={(v) => updateEqAdv({ maxSmartFlowTracks: v })}
              />
              <M3ToggleRow
                icon={MessageSquareText}
                label={es ? 'Letras Bluetooth' : 'Bluetooth lyrics'}
                sub={
                  es
                    ? 'Muestra letras sincronizadas en dispositivos Bluetooth remotos.'
                    : 'Shows synchronized lyrics on remote Bluetooth devices.'
                }
                active={eqAdv.bluetoothLyrics}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ bluetoothLyrics: !eqAdv.bluetoothLyrics })}
              />
              <M3ToggleRow
                icon={Globe}
                label={es ? 'Forzar HTTP/1.1' : 'Force HTTP/1.1'}
                sub={
                  es
                    ? 'Fuerza HTTP/1.1 para la reproducción en dispositivo local.'
                    : 'Forces HTTP/1.1 for local device playback.'
                }
                active={eqAdv.forceHttp11}
                accentColor={accentColor}
                onToggle={() => updateEqAdv({ forceHttp11: !eqAdv.forceHttp11 })}
              />
              <M3ToggleRow
                icon={AlertCircle}
                label={
                  es
                    ? 'Ignorar errores del servidor sin conexión'
                    : 'Ignore offline server errors'
                }
                active={eqAdv.ignoreOfflineServerErrors}
                accentColor={accentColor}
                onToggle={() =>
                  updateEqAdv({ ignoreOfflineServerErrors: !eqAdv.ignoreOfflineServerErrors })
                }
              />
              <div className="p-2 bg-black">
                <M3ResetButton
                  label={
                    es ? 'Restaurar los valores predeterminados' : 'Restore default values'
                  }
                  onClick={() => {
                    setEqAdv(DEFAULT_EQ_ADVANCED_PREFS);
                    saveEqAdvancedPrefs(DEFAULT_EQ_ADVANCED_PREFS);
                    onToast(
                      es
                        ? 'Ajustes avanzados de audio restablecidos'
                        : 'Advanced audio settings restored'
                    );
                  }}
                />
              </div>
            </M3Section>

            <M3Section
              title={es ? 'Configuración de salida' : 'Output configuration'}
              accentColor={accentColor}
            >
              {OUTPUT_DEVICE_NAMES.map((device) => (
                <M3ToggleRow
                  key={device}
                  icon={device === 'Teléfono' ? Smartphone : AudioLines}
                  label={es ? 'Evitar procesamiento' : 'Bypass processing'}
                  sub={
                    es
                      ? `Desactiva ReplayGain, EQ, DSP de Android y el sistema ecualizador para esta salida. (${device})`
                      : `Disables ReplayGain, EQ, Android DSP and system equalizer for this output. (${device})`
                  }
                  active={!!eqAdv.bypassDevices[device]}
                  accentColor={accentColor}
                  onToggle={() => toggleBypassDevice(device)}
                />
              ))}
            </M3Section>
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
        {pickerModal}
      </div>
    );
  }

  if (settingsSearchOpen) {
    const normText = (t: string) =>
      t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
    const q = normText(settingsQuery.trim());

    type SearchEntry = {
      id: string;
      group: 'playback' | 'output';
      title: string;
      detail: string;
      breadcrumb: string;
      keywords?: string;
      onSelect: () => void;
    };

    const playbackEntries: SearchEntry[] = [
      {
        id: 'eq_expert',
        group: 'playback',
        title: es ? 'Modo experto del ecualizador' : 'Equalizer expert mode',
        detail: es
          ? 'Activa el control total de las bandas del ecualizador (número y frecuencias) y ajustes adicionales para el compresor y el limitador.'
          : 'Enables full control of equalizer bands and extra compressor/limiter settings.',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'ecualizador equalizer eq experto bandas compresor limitador',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'eq_block',
        group: 'playback',
        title: es ? 'Tamaño de bloque del ecualizador' : 'Equalizer block size',
        detail: String(eqAdv.eqBlockSize),
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'ecualizador equalizer eq bloque block size buffer',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'autoeq_reset',
        group: 'playback',
        title: es ? 'Restablecer la base de datos de AutoEQ' : 'Reset AutoEQ database',
        detail: es ? 'Restaura perfiles AutoEQ integrados' : 'Restores built-in AutoEQ profiles',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'autoeq eq ecualizador base de datos',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'usb_manage',
        group: 'playback',
        title: es ? 'Administrar conexiones de audio USB' : 'Manage USB audio connections',
        detail: es
          ? eqAdv.manageUsbConnections ? 'Activado' : 'Desactivado'
          : eqAdv.manageUsbConnections ? 'Enabled' : 'Disabled',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'usb dac audio conexiones melodic',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'usb_perms',
        group: 'playback',
        title: es ? 'Pedir siempre permisos USB' : 'Always ask for USB permissions',
        detail: es
          ? eqAdv.alwaysAskUsbPerms ? 'Activado' : 'Desactivado'
          : eqAdv.alwaysAskUsbPerms ? 'Enabled' : 'Disabled',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'usb permisos dac melodic',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'usb_vol_prot',
        group: 'playback',
        title: es
          ? 'Desactivar la protección de volumen exclusivo por USB'
          : 'Disable USB exclusive volume protection',
        detail: eqAdv.disableUsbVolProtection
          ? es ? 'Activado' : 'Enabled'
          : es ? 'Desactivado' : 'Disabled',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'usb volumen exclusivo proteccion',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'usb_sw_vol',
        group: 'playback',
        title: es
          ? 'Permitir volumen del software en exclusivo por USB'
          : 'Allow software volume in USB exclusive mode',
        detail: eqAdv.allowUsbSoftwareVol
          ? es ? 'Activado' : 'Enabled'
          : es ? 'Desactivado' : 'Disabled',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'usb volumen software exclusivo',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'restart_device',
        group: 'playback',
        title: es
          ? 'Reiniciar el reproductor al cambiar de dispositivo'
          : 'Restart player on output device change',
        detail: eqAdv.restartOnDeviceChange
          ? es ? 'Activado' : 'Enabled'
          : es ? 'Desactivado' : 'Disabled',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'reiniciar reproductor dispositivo salida',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'never_expose_queue',
        group: 'playback',
        title: es
          ? 'No exponer nunca la cola de sesión de medios'
          : 'Never expose media session queue',
        detail: eqAdv.neverExposeMediaQueue
          ? es ? 'Activado' : 'Enabled'
          : es ? 'Desactivado' : 'Disabled',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'sesion medios cola queue',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'expose_queue',
        group: 'playback',
        title: es ? 'Exponer cola de sesión de medios' : 'Expose media session queue',
        detail: eqAdv.exposeMediaQueue
          ? es ? 'Activado' : 'Enabled'
          : es ? 'Desactivado' : 'Disabled',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'sesion medios cola queue',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'track_num_session',
        group: 'playback',
        title: es
          ? 'Número de pista en la sesión de medios'
          : 'Track number in media session',
        detail: es
          ? 'Aviso: Podría romper scrobblers externos.'
          : 'Warning: May break external scrobblers.',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'numero pista sesion medios scrobbler',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'explicit_session',
        group: 'playback',
        title: es
          ? 'Símbolos explícitos en la sesión de medios'
          : 'Explicit symbols in media session',
        detail: es
          ? 'Aviso: Podría romper scrobblers externos.'
          : 'Warning: May break external scrobblers.',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'explicitos simbolos sesion medios scrobbler',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'disable_restore',
        group: 'playback',
        title: es
          ? 'Desactivar la restauración de la sesión de medios'
          : 'Disable media session restoration',
        detail: eqAdv.disableMediaSessionRestore
          ? es ? 'Activado' : 'Enabled'
          : es ? 'Desactivado' : 'Disabled',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'restauracion sesion medios',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'smart_flow_max',
        group: 'playback',
        title: es
          ? 'Número máximo predeterminado de pistas que el flujo inteligente puede insertar'
          : 'Default max tracks smart flow can insert',
        detail: String(eqAdv.maxSmartFlowTracks),
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'flujo inteligente smart flow pistas maximo',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'bt_lyrics',
        group: 'playback',
        title: es ? 'Letras Bluetooth' : 'Bluetooth lyrics',
        detail: es
          ? 'Muestra letras sincronizadas en dispositivos Bluetooth remotos.'
          : 'Shows synchronized lyrics on remote Bluetooth devices.',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'letras bluetooth lyrics sincronizadas',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'force_http11',
        group: 'playback',
        title: es ? 'Forzar HTTP/1.1' : 'Force HTTP/1.1',
        detail: es
          ? 'Fuerza HTTP/1.1 para la reproducción en dispositivo local.'
          : 'Forces HTTP/1.1 for local device playback.',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'http 1.1 red local reproduccion',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'ignore_offline_err',
        group: 'playback',
        title: es
          ? 'Ignorar errores del servidor sin conexión'
          : 'Ignore offline server errors',
        detail: eqAdv.ignoreOfflineServerErrors
          ? es ? 'Activado' : 'Enabled'
          : es ? 'Desactivado' : 'Disabled',
        breadcrumb: es
          ? 'Ajustes de reproducción • Avanzado • Procesamiento de audio y dispositivos'
          : 'Playback settings • Advanced • Audio processing & devices',
        keywords: 'errores servidor sin conexion offline',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'core_audio',
        group: 'playback',
        title: es ? 'Audio y ecualizador' : 'Audio & equalizer',
        detail: es ? `${audioDriverLabel} · EQ 32 bandas` : `${audioDriverLabel} · 32-band EQ`,
        breadcrumb: es
          ? 'Ajustes de reproducción • Motor de audio y EQ'
          : 'Playback settings • Audio engine & EQ',
        keywords: 'audio ecualizador eq driver dither sox',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('audio');
        },
      },
      {
        id: 'core_themes',
        group: 'playback',
        title: es ? 'Temas, iconos, fuentes y colores' : 'Themes, icons, fonts & colors',
        detail: es ? 'Personalizar apariencia de Melodic' : 'Customize Melodic appearance',
        breadcrumb: es
          ? 'Ajustes de interfaz • General'
          : 'Interface settings • General',
        keywords: 'tema colores fuentes iconos apariencia',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('themes');
        },
      },
      {
        id: 'core_nav',
        group: 'playback',
        title: es ? 'Navegación e inicio de medios' : 'Navigation & media start',
        detail: es ? 'Barra inferior y pantalla inicial' : 'Bottom bar and start screen',
        breadcrumb: es
          ? 'Ajustes de interfaz • General'
          : 'Interface settings • General',
        keywords: 'navegacion inicio barra',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('navigation');
        },
      },
      {
        id: 'core_home',
        group: 'playback',
        title: es ? 'Página de inicio' : 'Home page',
        detail: es ? 'Opciones y secciones de inicio' : 'Home options and sections',
        breadcrumb: es
          ? 'Ajustes de interfaz • Opciones de páginas'
          : 'Interface settings • Page options',
        keywords: 'inicio home pagina',
        onSelect: () => {
          setSettingsSearchOpen(false);
          setSettingsQuery('');
          openSub('page_home');
        },
      },
    ];

    const outputEntries: SearchEntry[] = OUTPUT_DEVICE_NAMES.map((device) => ({
      id: `bypass_${device}`,
      group: 'output',
      title: es ? 'Evitar procesamiento' : 'Bypass processing',
      detail: es
        ? 'Desactiva ReplayGain, EQ, DSP de Android y el sistema ecualizador para esta salida.'
        : 'Disables ReplayGain, EQ, Android DSP and system equalizer for this output.',
      breadcrumb: es
        ? `Ajustes de reproducción • Configuración de salida • ${device} • Procesamiento y decodificación`
        : `Playback settings • Output configuration • ${device} • Processing & decoding`,
      keywords: `ecualizador eq dsp replaygain salida bypass ${device}`,
      onSelect: () => {
        toggleBypassDevice(device);
        const nextVal = !eqAdv.bypassDevices[device];
        onToast(
          es
            ? `${device}: Evitar procesamiento ${nextVal ? 'activado' : 'desactivado'}`
            : `${device}: Bypass processing ${nextVal ? 'enabled' : 'disabled'}`
        );
      },
    }));

    const matches = (entry: SearchEntry) => {
      if (!q) return true;
      return normText(
        `${entry.title} ${entry.detail} ${entry.breadcrumb} ${entry.keywords || ''}`
      ).includes(q);
    };

    const filteredPlayback = playbackEntries.filter(matches);
    const filteredOutput = outputEntries.filter(matches);

    const renderEntryCard = (entry: SearchEntry) => (
      <button
        key={entry.id}
        type="button"
        onClick={entry.onSelect}
        className="w-full text-left bg-[#121316] hover:bg-white/[0.05] active:bg-white/[0.08] rounded-[20px] p-4 transition-colors space-y-1.5"
      >
        <p className="text-[16px] leading-[1.3] font-medium text-zinc-100">{entry.title}</p>
        <p className="text-[13.5px] leading-snug" style={{ color: accentColor }}>
          {entry.detail}
        </p>
        <p className="text-[12px] leading-snug italic text-zinc-300/90 pt-0.5">
          {entry.breadcrumb}
        </p>
      </button>
    );

    return (
      <div className="settings-view space-y-5 pb-10 max-w-2xl mx-auto px-1">
        <div className="sticky top-0 z-20 -mx-1 px-1 pt-1 pb-1 bg-black/95 backdrop-blur-md">
          <button
            type="button"
            onClick={() => {
              setSettingsSearchOpen(false);
              setSettingsQuery('');
            }}
            className="w-11 h-11 rounded-full hover:bg-white/[0.08] active:bg-white/[0.12] flex items-center justify-center text-white transition-colors"
            aria-label={es ? 'Volver' : 'Back'}
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
        </div>

        <M3BigTitle title={es ? 'Buscar ajustes' : 'Search settings'} />

        <div className="relative">
          <Search className="w-5 h-5 text-zinc-300 absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            autoFocus
            value={settingsQuery}
            onChange={(e) => setSettingsQuery(e.target.value)}
            placeholder={es ? 'Buscar ajustes' : 'Search settings'}
            aria-label={es ? 'Buscar ajustes' : 'Search settings'}
            className="w-full h-[52px] rounded-full bg-[#181a1f] pl-12 pr-12 text-[16px] text-white placeholder:text-zinc-500 focus:outline-none focus:ring-1 focus:ring-white/20"
          />
          {settingsQuery && (
            <button
              type="button"
              onClick={() => setSettingsQuery('')}
              className="absolute right-3 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full hover:bg-white/10 flex items-center justify-center text-zinc-300"
              aria-label={es ? 'Limpiar búsqueda' : 'Clear search'}
            >
              <XCircle className="w-5 h-5" />
            </button>
          )}
        </div>

        {filteredPlayback.length === 0 && filteredOutput.length === 0 ? (
          <div className="rounded-[20px] bg-[#121316] px-5 py-10 text-center">
            <p className="text-[15px] font-medium text-zinc-200">
              {es ? 'Sin resultados' : 'No results'}
            </p>
            <p className="text-[13px] text-zinc-400 mt-1">
              {es ? 'Prueba con otro término como ecual, USB o salida.' : 'Try another term like eq, USB or output.'}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {filteredPlayback.length > 0 && (
              <div className="space-y-2.5">
                <h2
                  className="text-[14px] font-semibold px-2 tracking-[-0.005em]"
                  style={{ color: accentColor }}
                >
                  {es ? 'Ajustes de reproducción' : 'Playback settings'}
                </h2>
                <div className="space-y-2.5">{filteredPlayback.map(renderEntryCard)}</div>
              </div>
            )}

            {filteredOutput.length > 0 && (
              <div className="space-y-2.5">
                <h2
                  className="text-[14px] font-semibold px-2 tracking-[-0.005em]"
                  style={{ color: accentColor }}
                >
                  {es ? 'Configuración de salida' : 'Output configuration'}
                </h2>
                <div className="space-y-2.5">{filteredOutput.map(renderEntryCard)}</div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div ref={settingsRootRef} className="settings-view space-y-6 pb-10 max-w-2xl mx-auto px-1">
      <M3TopBar
        onBack={onBack}
        onSearchToggle={() => {
          setSettingsSearchOpen((prev) => {
            if (prev) setSettingsQuery('');
            return !prev;
          });
        }}
        onHelp={() =>
          onToast(
            es
              ? 'Personaliza la interfaz, páginas, temas y motor de audio.'
              : 'Customize the interface, pages, themes, and audio engine.'
          )
        }
      />

      <M3BigTitle title={es ? 'Ajustes de interfaz' : 'Interface settings'} />

      {/* Estilo de aplicación (2x2 M3 Expressive grid) */}
      <M3Section title={es ? 'Estilo de aplicación' : 'Application style'} accentColor={accentColor}>
        <div className="bg-black">
          <M3StyleGrid
            es={es}
            onChange={cycleAccentPreset}
            onCatalog={() => openSub('themes')}
            onImport={onTriggerRestoreBackup}
            onSave={onExportData}
          />
        </div>
      </M3Section>

      {/* General */}
      <M3Section title={es ? 'General' : 'General'} accentColor={accentColor}>
        <M3Row
          icon={Palette}
          label={es ? 'Temas, iconos, fuentes y colores' : 'Themes, icons, fonts & colors'}
          accentColor={accentColor}
          onClick={() => openSub('themes')}
        />
        <M3Row
          icon={PanelTop}
          label={es ? 'Navegación e inicio de medios' : 'Navigation & media start'}
          accentColor={accentColor}
          onClick={() => openSub('navigation')}
        />
        <M3Row
          icon={List}
          label={es ? 'Listas de medios' : 'Media lists'}
          accentColor={accentColor}
          onClick={() => openSub('media_lists')}
        />
      </M3Section>

      {/* Reproducción actual */}
      <M3Section title={es ? 'Reproducción actual' : 'Now playing'} accentColor={accentColor}>
        <M3Row
          icon={Music}
          label={es ? 'Pantallas de reproducción actual' : 'Now playing screens'}
          accentColor={accentColor}
          onClick={() => openSub('now_playing')}
        />
      </M3Section>

      {/* Opciones de páginas */}
      <M3Section title={es ? 'Opciones de páginas' : 'Page options'} accentColor={accentColor}>
        <M3Row
          icon={Home}
          label={es ? 'Página de inicio' : 'Home page'}
          accentColor={accentColor}
          onClick={() => openSub('page_home')}
        />
        <M3Row
          icon={Library}
          label={es ? 'Página Biblioteca' : 'Library page'}
          accentColor={accentColor}
          onClick={() => openSub('page_library')}
        />
        <M3Row
          icon={Disc}
          label={es ? 'Página Álbum' : 'Album page'}
          accentColor={accentColor}
          onClick={() => openSub('page_album')}
        />
        <M3Row
          icon={User}
          label={es ? 'Página Artista' : 'Artist page'}
          accentColor={accentColor}
          onClick={() => openSub('page_artist')}
        />
        <M3Row
          icon={SwatchBook}
          label={es ? 'Página Género' : 'Genre page'}
          accentColor={accentColor}
          onClick={() => openSub('page_genre')}
        />
        <M3Row
          icon={ListMusic}
          label={es ? 'Página Listas de reproducción' : 'Playlists page'}
          accentColor={accentColor}
          onClick={() => openSub('page_playlists')}
        />
        <M3Row
          icon={Search}
          label={es ? 'Buscar página' : 'Search page'}
          accentColor={accentColor}
          onClick={() => openSub('page_search')}
        />
      </M3Section>

      {/* Avanzado */}
      <M3Section title={es ? 'Avanzado' : 'Advanced'} accentColor={accentColor}>
        <M3Row
          icon={SlidersHorizontal}
          label={es ? 'Audio y ecualizador (Avanzado)' : 'Audio & equalizer (Advanced)'}
          value={es ? `${audioDriverLabel} · EQ · USB · Salidas` : `${audioDriverLabel} · EQ · USB · Outputs`}
          accentColor={accentColor}
          onClick={() => openSub('audio')}
        />
        <M3Row
          icon={LayoutGrid}
          label={es ? 'Ajustes avanzados' : 'Advanced settings'}
          accentColor={accentColor}
          onClick={() => openSub('advanced')}
        />
      </M3Section>

      {/* Audio, reproducción y cuentas (preserva todas las funciones existentes de Melodic) */}
      <M3Section
        title={es ? 'Audio, cuentas y respaldo' : 'Audio, accounts & backup'}
        accentColor={accentColor}
        defaultOpen={false}
      >
        <M3Row
          icon={User}
          label={profile.name || translate(lang, 'profile')}
          value={profile.handle}
          accentColor={accentColor}
          onClick={() => openSub('edit_profile')}
        />
        <M3Row
          icon={Radio}
          label={es ? 'Audio y ecualizador' : 'Audio & equalizer'}
          value={es ? `${audioDriverLabel} · EQ 32 bandas` : `${audioDriverLabel} · 32-band EQ`}
          accentColor={accentColor}
          onClick={() => openSub('audio')}
        />
        <M3Row
          icon={Bookmark}
          label={es ? 'Marcador rápido y suscripciones' : 'Speed dial & subscriptions'}
          value={`${subscriptions.length} ${es ? 'suscripciones' : 'subscriptions'}`}
          accentColor={accentColor}
          onClick={() => openSub('speed_dial')}
        />
        <M3Row
          icon={Music2}
          label="YouTube Music"
          value={loadYtmCookie() ? (es ? 'Conectado' : 'Connected') : undefined}
          accentColor={accentColor}
          onClick={() => openSub('ytmusic')}
        />
        <M3Row
          icon={Music2}
          label="Last.fm"
          value={lfm.sessionKey ? lfm.username : undefined}
          accentColor={accentColor}
          onClick={() => openSub('lastfm')}
        />
        <M3Row
          icon={Heart}
          label={translate(lang, 'taste')}
          accentColor={accentColor}
          onClick={() => openSub('taste')}
        />
        <M3Row
          icon={Activity}
          label={translate(lang, 'statistics')}
          accentColor={accentColor}
          onClick={() => openSub('statistics')}
        />
        <M3Row
          icon={Eye}
          label={translate(lang, 'privacy')}
          accentColor={accentColor}
          onClick={() => openSub('privacy')}
        />
        <M3Row
          icon={Bell}
          label={translate(lang, 'notifications')}
          accentColor={accentColor}
          onClick={() => openSub('notifications')}
        />
        <M3Row
          icon={Gem}
          label={translate(lang, 'subscription')}
          accentColor={accentColor}
          onClick={() => openSub('subscription')}
        />
        <M3Row
          icon={Sparkles}
          label={translate(lang, 'yourServices')}
          accentColor={accentColor}
          onClick={onOpenServices}
        />
        <M3Row
          icon={Globe}
          label={translate(lang, 'language')}
          value={langDetailLabel}
          accentColor={accentColor}
          onClick={onOpenLanguage}
        />
        <M3Row
          icon={HardDrive}
          label={translate(lang, 'cache')}
          value={`${getStorageKb()} KB`}
          accentColor={accentColor}
          onClick={() => openSub('cache')}
        />
        <M3Row
          icon={CloudUpload}
          label={es ? 'Respaldar y restaurar' : 'Backup & restore'}
          accentColor={accentColor}
          onClick={onExportData}
        />
        <M3Row
          icon={RotateCcw}
          label={es ? 'Restablecer valores predeterminados' : 'Reset to defaults'}
          accentColor={accentColor}
          onClick={() => setResetDialogOpen(true)}
        />
        <M3Row
          icon={Smartphone}
          label={es ? 'Android APK y servidor' : 'Android APK & server'}
          value={apkRuntime ? 'APK Native' : 'Version 2.0.3'}
          accentColor={accentColor}
          onClick={() => openSub('app_info')}
        />
      </M3Section>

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
