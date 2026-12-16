import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  Bot,
  Check,
  Copy,
  Gamepad2,
  LogOut,
  Music,
  Palette,
  ShoppingBag,
  Upload,
  User,
} from 'lucide-react';
import { getEntranceBannerEnabled, setEntranceBannerEnabled } from '../../services/shopService';
import {
  DEFAULT_APP_CONFIG,
  DEFAULT_CUSTOM_THEME_COLORS,
  DEFAULT_GAMES_COL_ORDER,
  DEFAULT_MUSIC_RIGHT_ORDER,
  DEFAULT_NAV_ORDER,
  FONT_CATALOG,
  applyFont,
  applySquareUi,
  applyUiStyle,
  applyUiTheme,
  getAppConfig,
  saveAppConfig,
  type AppUserConfig,
  type CustomThemeColors,
  type FontId,
  type UiStyleMode,
  type UiThemeMode,
} from '../../lib/appConfig';
import {
  getNotificationSettings,
  saveNotificationSettings,
  type NotificationSettings,
  type NotificationSoundPresetId,
} from '../../lib/notificationSounds';
import {
  SOUND_EVENTS,
  SOUND_PRESETS,
  playSoundEvent,
  type SoundEventId,
  type SoundPresetId,
} from '../../lib/soundSystem';
import { requireSupabase } from '../../lib/supabase';
import { VISUALIZER_PRESETS } from '../../lib/visualizerCatalog';
import { avatarService, getAvatarDaysLeft } from '../../services/avatarService';
import type { AvatarHistoryItem, Profile } from '../../types/domain';

export interface SettingsViewProps {
  profile: Profile;
  disableVisualAttacks: boolean;
  audioDucking: boolean;
  streamerMode?: boolean;
  onToggleDisableVisualAttacks: (v: boolean) => void;
  onToggleAudioDucking: (v: boolean) => void;
  onUpdateProfile: (patch: Partial<Profile>) => Promise<void>;
  onSyncSteam: (steamId: string) => Promise<void>;
  onAddManualGame: (title: string) => Promise<void>;
  onLogout: () => Promise<void>;
  onOpenShop?: () => void;
}

type SettingsCategoryId = 'account' | 'appearance' | 'games' | 'audio' | 'ai';

const CATEGORIES: Array<{
  id: SettingsCategoryId;
  label: string;
  icon: typeof User;
}> = [
  { id: 'account', label: 'Аккаунт и ID друга', icon: User },
  { id: 'appearance', label: 'Оформление профиля', icon: Palette },
  { id: 'games', label: 'Игры и библиотеки', icon: Gamepad2 },
  { id: 'audio', label: 'Музыка и звук', icon: Music },
  { id: 'ai', label: 'ИИ и уведомления', icon: Bot },
];

const THEMES = [
  { id: 'retro-tactile', label: 'РЕТРО-ТАКТИКА' },
  { id: 'cyber-lime', label: 'КИБЕР-ЛАЙМ' },
  { id: 'amber-ops', label: 'ЯНТАРНЫЙ ШТАБ' },
];

const AI_ALERTS_STORAGE_KEY = 'squadnet_ai_alerts';

function readStoredAiAlerts(): boolean {
  try {
    const val = localStorage.getItem(AI_ALERTS_STORAGE_KEY);
    if (val === null) return true;
    return val === 'true';
  } catch {
    return true;
  }
}

export function SettingsView({
  profile,
  disableVisualAttacks,
  audioDucking,
  streamerMode = false,
  onToggleDisableVisualAttacks,
  onToggleAudioDucking,
  onUpdateProfile,
  onSyncSteam,
  onAddManualGame,
  onLogout,
  onOpenShop,
}: SettingsViewProps) {
  const [activeCategory, setActiveCategory] = useState<SettingsCategoryId>('account');
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [customStatus, setCustomStatus] = useState(profile.custom_status ?? '');
  const [bio, setBio] = useState(profile.bio ?? '');
  const [activeTheme, setActiveTheme] = useState(profile.active_theme || 'retro-tactile');
  const [fontId, setFontId] = useState<FontId>(() => getAppConfig().fontId);
  const [steamId, setSteamId] = useState(profile.steam_id ?? '');
  const [manualGame, setManualGame] = useState('');
  const [aiAlerts, setAiAlerts] = useState<boolean>(() => readStoredAiAlerts());
  const [notifSettings, setNotifSettings] = useState<NotificationSettings>(() =>
    getNotificationSettings(),
  );
  const [soundConfig, setSoundConfig] = useState<AppUserConfig>(() => getAppConfig());
  const [entranceBannerEnabled, setEntranceBannerState] = useState<boolean>(() =>
    getEntranceBannerEnabled(),
  );
  const [copiedFriendId, setCopiedFriendId] = useState(false);
  const [avatarHistory, setAvatarHistory] = useState<AvatarHistoryItem[]>([]);
  const [audioInputs, setAudioInputs] = useState<MediaDeviceInfo[]>([]);
  const [audioOutputs, setAudioOutputs] = useState<MediaDeviceInfo[]>([]);

  const loadAvatarHistory = () => {
    void avatarService
      .listAvatarHistory(profile.id)
      .then(setAvatarHistory)
      .catch(() => {});
  };

  useEffect(() => {
    loadAvatarHistory();
  }, [profile.id]);

  useEffect(() => {
    if (activeCategory !== 'audio' || !navigator.mediaDevices?.enumerateDevices) return;
    void navigator.mediaDevices
      .enumerateDevices()
      .then((devices) => {
        setAudioInputs(devices.filter((d) => d.kind === 'audioinput'));
        setAudioOutputs(devices.filter((d) => d.kind === 'audiooutput'));
      })
      .catch(() => {});
  }, [activeCategory]);

  const updateAppCfg = (patch: Partial<AppUserConfig>) => {
    setSoundConfig((prev) => ({ ...prev, ...patch }));
    void saveAppConfig(patch);
  };

  const [checkingUpdates, setCheckingUpdates] = useState(false);
  const [updateCheckText, setUpdateCheckText] = useState<string | null>(null);
  const [updateAvailableVer, setUpdateAvailableVer] = useState<string | null>(null);
  const [updateDownloadUrl, setUpdateDownloadUrl] = useState<string | null>(null);
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [syncingSteam, setSyncingSteam] = useState(false);
  const [addingGame, setAddingGame] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setUploadingAvatar(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const client = requireSupabase();
      const ext = file.name.split('.').pop()?.toLowerCase() || 'png';
      const path = `${profile.id}/avatar-${Date.now()}.${ext}`;
      const { error: uploadError } = await client.storage
        .from('avatars')
        .upload(path, file, { upsert: true, contentType: file.type || 'image/png' });
      if (uploadError) {
        throw new Error(uploadError.message);
      }
      const { data: pub } = client.storage.from('avatars').getPublicUrl(path);
      await onUpdateProfile({ avatar_url: pub.publicUrl });
      await avatarService.recordAvatarChange(profile.id, pub.publicUrl).catch(() => {});
      loadAvatarHistory();
      setStatusMessage('Фото профиля обновлено');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Не удалось загрузить фото профиля',
      );
    } finally {
      setUploadingAvatar(false);
    }
  };

  const friendCode = `SQD-${profile.id.slice(0, 6).toUpperCase()}`;

  const handleCopyFriendId = () => {
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(`@${profile.handle}`).catch(() => {});
    }
    setCopiedFriendId(true);
    setTimeout(() => setCopiedFriendId(false), 1800);
  };

  const autoSaveAccountFields = async (patch: Partial<{
    display_name: string;
    custom_status: string | null;
    bio: string | null;
    active_theme: string;
  }>) => {
    setErrorMessage(null);
    try {
      await onUpdateProfile(patch);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Не удалось сохранить настройки');
    }
  };

  const handleSteamSync = async (e: FormEvent) => {
    e.preventDefault();
    if (!steamId.trim()) return;
    setSyncingSteam(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onSyncSteam(steamId.trim());
      setStatusMessage('Библиотека Steam синхронизирована');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка синхронизации Steam');
    } finally {
      setSyncingSteam(false);
    }
  };

  const handleManualGameSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualGame.trim()) return;
    setAddingGame(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await onAddManualGame(manualGame.trim());
      setManualGame('');
      setStatusMessage('Игра добавлена в библиотеку');
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Не удалось добавить игру');
    } finally {
      setAddingGame(false);
    }
  };

  const updateSoundPatch = (patch: Partial<AppUserConfig>) => {
    setSoundConfig((prev) => ({ ...prev, ...patch }));
    void saveAppConfig(patch);
  };

  const handlePickAudioFile = async (eventId: SoundEventId) => {
    const meta = SOUND_EVENTS.find((e) => e.id === eventId);
    if (!meta) return;
    if (!window.squadElectron?.pickAudioFile) {
      setErrorMessage('Выбор локального файла доступен в десктоп-версии SQUAD_NET');
      return;
    }
    try {
      const picked = await window.squadElectron.pickAudioFile();
      if (picked.canceled) return;
      const resolvedUrl = picked.fileUrl || picked.filePath;
      if (!resolvedUrl) return;
      const patch: Partial<AppUserConfig> = {
        [meta.presetKey]: 'custom',
        [meta.customUrlKey]: resolvedUrl,
      };
      updateSoundPatch(patch);
      if (eventId === 'notification') {
        const next = saveNotificationSettings({
          notificationSoundPreset: 'custom',
          notificationCustomSoundUrl: resolvedUrl,
        });
        setNotifSettings(next);
      }
      setStatusMessage(`Звук для «${meta.label}» обновлён`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Не удалось выбрать аудиофайл');
    }
  };

  const handleCheckUpdates = async () => {
    const updater = window.squadElectron?.updater;
    if (!updater) {
      setUpdateCheckText('Доступно только в установленном приложении (.exe / .AppImage)');
      return;
    }
    setCheckingUpdates(true);
    setUpdateCheckText('Проверка обновлений...');
    setUpdateAvailableVer(null);
    setUpdateDownloadUrl(null);
    try {
      const res = await updater.check();
      if (res.available && res.version) {
        setUpdateAvailableVer(res.version);
        setUpdateDownloadUrl(res.downloadUrl ?? null);
        setUpdateCheckText(`Найдена новая версия v${res.version}!`);
      } else if (res.error) {
        setUpdateCheckText(`Ошибка проверки: ${res.error}`);
      } else {
        setUpdateCheckText('Установлена последняя версия');
      }
    } catch (err) {
      setUpdateCheckText(
        err instanceof Error ? err.message : 'Не удалось проверить обновления',
      );
    } finally {
      setCheckingUpdates(false);
    }
  };

  const cardHighlight = (id: SettingsCategoryId) =>
    activeCategory === id ? 'border-[#84CC16]/70' : 'border-[#2E2E34]';

  return (
    <div className="h-full w-full overflow-y-auto bg-[#141417] p-4 lg:p-6">
      <div
        className={`mx-auto grid max-w-6xl grid-cols-1 gap-4 ${
          soundConfig.enableDragLayout && soundConfig.settingsSidebarDock === 'right'
            ? 'md:grid-cols-[1fr_220px] lg:grid-cols-[1fr_260px]'
            : 'md:grid-cols-[220px_1fr] lg:grid-cols-[260px_1fr]'
        }`}
      >
        {/* Left/Right category sidebar */}
        <aside
          draggable={soundConfig.enableDragLayout}
          title={
            soundConfig.enableDragLayout
              ? 'Перетащите меню настроек влево/вправо'
              : undefined
          }
          onDragEnd={(e) => {
            if (!soundConfig.enableDragLayout) return;
            const mid = window.innerWidth / 2;
            const nextDock = e.clientX > mid ? 'right' : 'left';
            updateAppCfg({ settingsSidebarDock: nextDock });
          }}
          className={`flex min-w-0 flex-col self-start border border-[#2E2E34] bg-[#18181B] p-3 ${
            soundConfig.enableDragLayout && soundConfig.settingsSidebarDock === 'right'
              ? 'md:order-2'
              : 'md:order-1'
          }`}
        >
          <div>
            <div className="mb-3 flex items-center justify-between border-b border-[#2E2E34] px-2 pb-2">
              <span className="font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                {soundConfig.uiStyle === 'minimal' ? 'Настройки' : '[ НАСТРОЙКИ ]'}
              </span>
              {soundConfig.uiStyle !== 'minimal' && (
                <span className="font-mono text-[11px] text-[#71717A]">[05]</span>
              )}
            </div>

            <nav className="space-y-1">
              {CATEGORIES.map((cat) => {
                const Icon = cat.icon;
                const active = activeCategory === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setActiveCategory(cat.id)}
                    className={`flex w-full items-center justify-between border px-3 py-2.5 text-left font-mono text-xs transition-colors ${
                      active
                        ? 'border-[#FB923C]/60 bg-[#242429] text-[#F4F4F5]'
                        : 'border-transparent text-[#A1A1AA] hover:bg-[#1E1E22] hover:text-[#F4F4F5]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Icon
                        className={`h-4 w-4 ${active ? 'text-[#FB923C]' : 'text-[#71717A]'}`}
                      />
                      <span>{cat.label}</span>
                    </span>
                    {active && <span className="text-[#84CC16]">&gt;</span>}
                  </button>
                );
              })}
            </nav>
          </div>

          <div className="mt-3 space-y-2 border-t border-[#2E2E34] pt-3">
            <button
              type="button"
              disabled={checkingUpdates}
              onClick={() => void handleCheckUpdates()}
              className="flex w-full items-center justify-center gap-2 border border-[#84CC16]/50 bg-[#84CC16]/10 px-3 py-2 font-mono text-xs font-bold text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417] disabled:opacity-50"
            >
              {checkingUpdates
                ? soundConfig.uiStyle === 'minimal'
                  ? 'Проверка...'
                  : '[ ПРОВЕРКА... ]'
                : soundConfig.uiStyle === 'minimal'
                  ? 'Проверить обновления'
                  : '[ ПРОВЕРИТЬ ОБНОВЛЕНИЯ ]'}
            </button>
            {updateCheckText && (
              <div className="border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-[10px] text-[#A1A1AA]">
                <div>{updateCheckText}</div>
                {updateAvailableVer && (
                  <button
                    type="button"
                    onClick={() => {
                      if (updateDownloadUrl) {
                        void window.squadElectron?.openExternal?.(updateDownloadUrl);
                      } else {
                        void window.squadElectron?.updater?.download();
                      }
                    }}
                    className="mt-1.5 w-full border border-[#FB923C] bg-[#FB923C]/15 px-2 py-1 font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417]"
                  >
                    [ СКАЧАТЬ v{updateAvailableVer} ]
                  </button>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={() => void onLogout()}
              className="flex w-full items-center justify-center gap-2 border border-red-500/40 bg-red-500/10 px-3 py-2 font-mono text-xs text-red-400 transition-colors hover:bg-red-500/20"
            >
            <LogOut className="h-3.5 w-3.5" />
            {soundConfig.uiStyle === 'minimal' ? 'Выйти из аккаунта' : '[ ВЫЙТИ ИЗ АККАУНТА ]'}
          </button>
          </div>
        </aside>

        {/* Right settings grid */}
        <section
          className={`flex flex-col gap-4 ${
            soundConfig.enableDragLayout && soundConfig.settingsSidebarDock === 'right'
              ? 'md:order-1'
              : 'md:order-2'
          }`}
        >
          {statusMessage && (
            <div className="border border-[#84CC16]/50 bg-[#84CC16]/10 px-4 py-2 font-mono text-xs text-[#84CC16]">
              {statusMessage}
            </div>
          )}
          {errorMessage && (
            <div className="border border-red-500/50 bg-red-500/10 px-4 py-2 font-mono text-xs text-red-400">
              {errorMessage}
            </div>
          )}

          <div className="space-y-4">
            {/* [01] Account & Friend ID */}
            {activeCategory === 'account' && (
            <div className={`border bg-[#1E1E22] p-4 ${cardHighlight('account')}`}>
              <h2 className="mb-3 border-b border-[#2E2E34] pb-2 font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                [01] АККАУНТ И ID ДРУГА
              </h2>

              <div className="space-y-3">
                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2">
                  <div>
                    <div className="font-mono text-[10px] text-[#71717A]">УНИКАЛЬНЫЙ @ID</div>
                    <div className="font-mono text-sm font-bold text-[#84CC16]">
                      {streamerMode ? '@***' : `@${profile.handle.toUpperCase()}`}
                    </div>
                  </div>
                  <span className="border border-[#84CC16]/40 bg-[#84CC16]/10 px-2 py-0.5 font-mono text-[10px] text-[#84CC16]">
                    ● В СЕТИ
                  </span>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#18181B] px-3 py-2">
                  <div className="font-mono text-xs text-[#A1A1AA]">
                    КОД ДРУГА:{' '}
                    <span className="text-[#F4F4F5]">{streamerMode ? '***' : friendCode}</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyFriendId}
                    className="inline-flex items-center gap-1 border border-[#2E2E34] bg-[#242429] px-2.5 py-1 font-mono text-[10px] text-[#F4F4F5] hover:border-[#84CC16]"
                  >
                    {copiedFriendId ? <Check className="h-3 w-3 text-[#84CC16]" /> : <Copy className="h-3 w-3" />}
                    [ КОПИРОВАТЬ ]
                  </button>
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#A1A1AA]">
                    Отображаемое имя
                  </label>
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    onBlur={() =>
                      void autoSaveAccountFields({
                        display_name: displayName.trim() || profile.display_name,
                      })
                    }
                    className="w-full border border-[#2E2E34] bg-[#242429] px-3 py-1.5 font-mono text-xs text-[#F4F4F5] focus:border-[#84CC16] focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#A1A1AA]">
                    Статус / Био
                  </label>
                  <input
                    type="text"
                    value={customStatus}
                    onChange={(e) => setCustomStatus(e.target.value)}
                    onBlur={() =>
                      void autoSaveAccountFields({
                        custom_status: customStatus.trim() || null,
                      })
                    }
                    placeholder="Например: В рейде до 23:00"
                    className="mb-2 w-full border border-[#2E2E34] bg-[#242429] px-3 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                  />
                  <input
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    onBlur={() =>
                      void autoSaveAccountFields({
                        bio: bio.trim() || null,
                      })
                    }
                    placeholder="Короткое описание профиля"
                    className="w-full border border-[#2E2E34] bg-[#242429] px-3 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                  />
                </div>
              </div>
            </div>
            )}

            {/* [02] Profile Customization */}
            {activeCategory === 'appearance' && (
            <div className={`border bg-[#1E1E22] p-4 ${cardHighlight('appearance')}`}>
              <div className="mb-3 flex items-center justify-between border-b border-[#2E2E34] pb-2">
                <h2 className="font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                  [02] ОФОРМЛЕНИЕ ПРОФИЛЯ
                </h2>
                {onOpenShop && (
                  <button
                    type="button"
                    onClick={onOpenShop}
                    className="inline-flex items-center gap-1 border border-[#84CC16]/50 bg-[#84CC16]/10 px-2 py-0.5 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417]"
                  >
                    <ShoppingBag className="h-3 w-3" />
                    МАГАЗИН
                  </button>
                )}
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between gap-3 border border-[#2E2E34] bg-[#242429] p-2.5">
                  <div className="flex items-center gap-3">
                    {profile.avatar_url ? (
                      <img
                        src={profile.avatar_url}
                        alt={profile.display_name}
                        className="h-11 w-11 border border-[#84CC16] object-cover"
                      />
                    ) : (
                      <div className="flex h-11 w-11 items-center justify-center border border-[#2E2E34] bg-[#18181B] font-mono text-xs font-bold text-[#84CC16]">
                        {(profile.display_name || profile.handle).slice(0, 2).toUpperCase()}
                      </div>
                    )}
                    <div>
                      <div className="font-mono text-xs text-[#F4F4F5]">АВАТАР ПРОФИЛЯ</div>
                      <div className="font-mono text-[10px] text-[#71717A]">PNG, JPG, GIF или WEBP</div>
                    </div>
                  </div>
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    onChange={(e) => void handleAvatarUpload(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploadingAvatar}
                    onClick={() => avatarInputRef.current?.click()}
                    className="inline-flex items-center gap-1.5 border border-[#84CC16] bg-[#18181B] px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417] disabled:opacity-50"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {uploadingAvatar ? 'ЗАГРУЗКА...' : '[ ЗАГРУЗИТЬ ФОТО ]'}
                  </button>
                </div>

                {avatarHistory.length > 0 && (
                  <div className="space-y-2 border border-[#2E2E34] bg-[#242429] p-3">
                    <div className="flex items-center justify-between font-mono text-[10px] font-bold uppercase text-[#A1A1AA]">
                      <span>ИСТОРИЯ АВАТАРОК</span>
                      <span className="text-[#71717A]">АВТОУДАЛЕНИЕ: 30 ДН.</span>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      {avatarHistory.map((item) => {
                        const daysLeft = getAvatarDaysLeft(item);
                        return (
                          <div
                            key={item.id}
                            className="flex flex-col gap-2 border border-[#2E2E34] bg-[#18181B] p-2.5"
                          >
                            <div className="flex items-center gap-2.5">
                              <img
                                src={item.avatar_url}
                                alt="Аватар"
                                className="h-10 w-10 shrink-0 border border-[#2E2E34] object-cover"
                              />
                              <div className="min-w-0 flex-1 font-mono text-[10px] leading-snug">
                                {item.is_current ? (
                                  <span className="font-bold text-[#84CC16]">[ ТЕКУЩАЯ ]</span>
                                ) : (
                                  <span className="text-[#FB923C]">
                                    Удалится через {daysLeft ?? 30} дн.
                                  </span>
                                )}
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              {!item.is_current && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    void (async () => {
                                      await onUpdateProfile({ avatar_url: item.avatar_url });
                                      await avatarService
                                        .recordAvatarChange(profile.id, item.avatar_url)
                                        .catch(() => {});
                                      loadAvatarHistory();
                                      setStatusMessage('Старая аватарка возвращена');
                                    })();
                                  }}
                                  className="border border-[#84CC16]/60 bg-[#84CC16]/10 px-2 py-1 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417]"
                                >
                                  ВЕРНУТЬ
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  void avatarService
                                    .deleteAvatarHistoryItem(profile.id, item)
                                    .then(() => {
                                      setAvatarHistory((prev) =>
                                        prev.filter((h) => h.id !== item.id),
                                      );
                                      setStatusMessage('Аватарка удалена из истории');
                                    })
                                    .catch((err) =>
                                      setErrorMessage(
                                        err instanceof Error ? err.message : 'Ошибка удаления',
                                      ),
                                    );
                                }}
                                className="border border-red-500/50 bg-red-500/10 px-2 py-1 font-mono text-[10px] font-bold text-red-400 hover:bg-red-500 hover:text-[#141417]"
                              >
                                УДАЛИТЬ
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  <div className="mb-1.5 font-mono text-[10px] uppercase text-[#A1A1AA]">
                    Стиль интерфейса (дополнительный)
                  </div>
                  <div className="mb-3 grid grid-cols-2 gap-2">
                    {(
                      [
                        { id: 'classic', label: 'Классика (Ретро-тактика)' },
                        { id: 'minimal', label: 'Минимальный стиль' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          const nextStyle = opt.id as UiStyleMode;
                          applyUiStyle(nextStyle);
                          updateAppCfg({ uiStyle: nextStyle });
                        }}
                        className={`border px-2.5 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                          soundConfig.uiStyle === opt.id
                            ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                            : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:text-[#F4F4F5]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 font-mono text-[10px] uppercase text-[#A1A1AA]">
                    Тема оформления приложения
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {(
                      [
                        { id: 'dark', label: 'Стандартная' },
                        { id: 'light', label: 'Светлая' },
                        { id: 'custom', label: 'Настраиваемая' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          applyUiTheme(opt.id as UiThemeMode, soundConfig.customThemeColors);
                          updateAppCfg({ uiThemeMode: opt.id as UiThemeMode });
                        }}
                        className={`border px-2 py-2 font-mono text-[10px] font-bold transition-colors ${
                          soundConfig.uiThemeMode === opt.id
                            ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                            : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:text-[#F4F4F5]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>

                  {soundConfig.uiThemeMode === 'custom' && (
                    <div className="mt-2 space-y-2 border border-[#2E2E34] bg-[#18181B] p-3">
                      <div className="flex items-center justify-between">
                        <span className="font-mono text-[10px] font-bold uppercase text-[#84CC16]">
                          Цвета каждого блока
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            const reset = { ...DEFAULT_CUSTOM_THEME_COLORS };
                            applyUiTheme('custom', reset);
                            updateAppCfg({ customThemeColors: reset });
                          }}
                          className="border border-[#2E2E34] bg-[#242429] px-2 py-0.5 font-mono text-[10px] text-[#A1A1AA] hover:text-[#F4F4F5]"
                        >
                          [ Сбросить цвета ]
                        </button>
                      </div>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        {(
                          [
                            { key: 'bgDeep', label: 'Основной фон' },
                            { key: 'bgSurface', label: 'Боковые панели и шапка' },
                            { key: 'bgElevated', label: 'Карточки и поля' },
                            { key: 'border', label: 'Границы блоков' },
                            { key: 'textPrimary', label: 'Основной текст' },
                            { key: 'accent', label: 'Главный акцент' },
                            { key: 'accentSecondary', label: 'Второй акцент' },
                          ] as Array<{ key: keyof CustomThemeColors; label: string }>
                        ).map((field) => (
                          <label
                            key={field.key}
                            className="flex items-center justify-between gap-2 border border-[#2E2E34] bg-[#242429] px-2.5 py-1.5 font-mono text-[10px] text-[#F4F4F5]"
                          >
                            <span>{field.label}</span>
                            <input
                              type="color"
                              value={soundConfig.customThemeColors[field.key]}
                              onChange={(e) => {
                                const nextColors = {
                                  ...soundConfig.customThemeColors,
                                  [field.key]: e.target.value,
                                };
                                applyUiTheme('custom', nextColors);
                                updateAppCfg({ customThemeColors: nextColors });
                              }}
                              className="h-6 w-8 cursor-pointer border border-[#2E2E34] bg-[#141417]"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                <div>
                  <div className="mb-1.5 font-mono text-[10px] uppercase text-[#A1A1AA]">
                    Цветовая тема терминала
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {THEMES.map((theme) => (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => {
                          setActiveTheme(theme.id);
                          void autoSaveAccountFields({ active_theme: theme.id });
                        }}
                        className={`border px-2 py-2 font-mono text-[10px] transition-colors ${
                          activeTheme === theme.id
                            ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                            : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:text-[#F4F4F5]'
                        }`}
                      >
                        {theme.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 font-mono text-[10px] uppercase text-[#A1A1AA]">
                    Шрифт интерфейса
                  </div>
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {FONT_CATALOG.map((font) => (
                      <button
                        key={font.id}
                        type="button"
                        onClick={() => {
                          setFontId(font.id);
                          applyFont(font.id);
                          void saveAppConfig({ fontId: font.id });
                        }}
                        style={{ fontFamily: font.cssFamily }}
                        className={`border px-2.5 py-2 text-left text-[11px] transition-colors ${
                          fontId === font.id
                            ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                            : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:text-[#F4F4F5]'
                        }`}
                      >
                        {font.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Лёгкий градиент верхней панели
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Включает или выключает градиент в шапке SQUAD_NET
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Градиент верхней панели"
                    aria-checked={soundConfig.titlebarGradient}
                    onClick={() => {
                      updateAppCfg({ titlebarGradient: !soundConfig.titlebarGradient });
                    }}
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      soundConfig.titlebarGradient
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        soundConfig.titlebarGradient
                          ? 'translate-x-5 bg-[#84CC16]'
                          : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Перетаскивание блоков и кнопок
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Если выключено — все панели и кнопки возвращаются на стандартные места
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Перетаскивание блоков и кнопок"
                    aria-checked={soundConfig.enableDragLayout}
                    onClick={() =>
                      updateAppCfg({ enableDragLayout: !soundConfig.enableDragLayout })
                    }
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      soundConfig.enableDragLayout
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        soundConfig.enableDragLayout
                          ? 'translate-x-5 bg-[#84CC16]'
                          : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Изменение размеров панелей
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Если выключено — применяются стандартные размеры всех окон и панелей
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Изменение размеров панелей"
                    aria-checked={soundConfig.enableResizeLayout}
                    onClick={() =>
                      updateAppCfg({ enableResizeLayout: !soundConfig.enableResizeLayout })
                    }
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      soundConfig.enableResizeLayout
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        soundConfig.enableResizeLayout
                          ? 'translate-x-5 bg-[#84CC16]'
                          : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Раскладка и размеры панелей
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Кнопки меню слева можно перетаскивать мышкой, а ширину панелей менять за край
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      updateAppCfg({
                        navOrder: [...DEFAULT_NAV_ORDER],
                        navDock: DEFAULT_APP_CONFIG.navDock,
                        playerDock: DEFAULT_APP_CONFIG.playerDock,
                        chatSidebarDock: DEFAULT_APP_CONFIG.chatSidebarDock,
                        musicSidebarDock: DEFAULT_APP_CONFIG.musicSidebarDock,
                        settingsSidebarDock: DEFAULT_APP_CONFIG.settingsSidebarDock,
                        gamesColOrder: [...DEFAULT_GAMES_COL_ORDER],
                        musicRightOrder: [...DEFAULT_MUSIC_RIGHT_ORDER],
                        chatSidebarWidth: DEFAULT_APP_CONFIG.chatSidebarWidth,
                        musicLibraryWidth: DEFAULT_APP_CONFIG.musicLibraryWidth,
                        playerHeight: DEFAULT_APP_CONFIG.playerHeight,
                      });
                      setStatusMessage('Вся раскладка, доки и размеры панелей сброшены');
                    }}
                    className="shrink-0 border border-[#FB923C]/60 bg-[#FB923C]/10 px-2.5 py-1.5 font-mono text-[10px] font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417]"
                  >
                    [ СБРОСИТЬ РАСКЛАДКУ ]
                  </button>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Квадратный интерфейс (без скруглений)
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Убирает скругления у кнопок, бейджей, ползунков громкости и перемотки
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Квадратный интерфейс"
                    aria-checked={soundConfig.squareUi}
                    onClick={() => {
                      const next = !soundConfig.squareUi;
                      applySquareUi(next);
                      updateAppCfg({ squareUi: next });
                    }}
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      soundConfig.squareUi
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        soundConfig.squareUi
                          ? 'translate-x-5 bg-[#84CC16]'
                          : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Отключить визуальные атаки в чате
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Блокирует тряску, глитч и конфетти от других игроков
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Отключить визуальные атаки в чате"
                    aria-checked={disableVisualAttacks}
                    onClick={() => onToggleDisableVisualAttacks(!disableVisualAttacks)}
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      disableVisualAttacks
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        disableVisualAttacks
                          ? 'translate-x-5 bg-[#84CC16]'
                          : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Показывать баннер входа в комнату
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Транслирует ваш купленный баннер при входе в комнату
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Показывать баннер входа в комнату"
                    aria-checked={entranceBannerEnabled}
                    onClick={() => {
                      const next = !entranceBannerEnabled;
                      setEntranceBannerState(next);
                      setEntranceBannerEnabled(next);
                      void saveAppConfig({ enableEntranceBanner: next });
                    }}
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      entranceBannerEnabled
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        entranceBannerEnabled
                          ? 'translate-x-5 bg-[#84CC16]'
                          : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
            )}

            {/* [03] Connected Game Libraries */}
            {activeCategory === 'games' && (
            <div className={`border bg-[#1E1E22] p-4 ${cardHighlight('games')}`}>
              <h2 className="mb-3 border-b border-[#2E2E34] pb-2 font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                [03] ИГРЫ И БИБЛИОТЕКИ
              </h2>

              <div className="space-y-3">
                <form onSubmit={handleSteamSync} className="flex gap-2">
                  <input
                    type="text"
                    value={steamId}
                    onChange={(e) => setSteamId(e.target.value)}
                    placeholder="17-значный SteamID64 (например: 76561198...)"
                    className="flex-1 border border-[#2E2E34] bg-[#242429] px-3 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={syncingSteam || !steamId.trim()}
                    className="border border-[#FB923C]/60 bg-[#FB923C]/15 px-3 py-1.5 font-mono text-[11px] text-[#FB923C] hover:bg-[#FB923C]/25 disabled:opacity-50"
                  >
                    {syncingSteam ? '...' : 'СИНХР. STEAM'}
                  </button>
                </form>

                <form onSubmit={handleManualGameSubmit} className="flex gap-2">
                  <input
                    type="text"
                    value={manualGame}
                    onChange={(e) => setManualGame(e.target.value)}
                    placeholder="Добавить игру вручную (напр. Lethal Company)"
                    className="flex-1 border border-[#2E2E34] bg-[#242429] px-3 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={addingGame || !manualGame.trim()}
                    className="border border-[#2E2E34] bg-[#242429] px-3 py-1.5 font-mono text-[11px] text-[#F4F4F5] hover:border-[#84CC16] disabled:opacity-50"
                  >
                    {addingGame ? '...' : '+ ДОБАВИТЬ'}
                  </button>
                </form>
              </div>
            </div>
            )}

            {/* [04] Audio & Player Sources */}
            {activeCategory === 'audio' && (
            <div className={`border bg-[#1E1E22] p-4 ${cardHighlight('audio')}`}>
              <h2 className="mb-3 border-b border-[#2E2E34] pb-2 font-mono text-xs font-semibold tracking-wider text-[#F4F4F5]">
                [04] МУЗЫКА И ЗВУК
              </h2>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Приглушать музыку при голосе
                    </div>
                    <div className="font-mono text-[10px] text-[#71717A]">
                      ПРИГЛУШЕНИЕ [АВТО 80%]
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Приглушать музыку при голосе"
                    aria-checked={audioDucking}
                    onClick={() => onToggleAudioDucking(!audioDucking)}
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      audioDucking
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        audioDucking
                          ? 'translate-x-5 bg-[#84CC16]'
                          : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>

                <div className="space-y-2 border border-[#2E2E34] bg-[#242429] p-3">
                  <div className="font-mono text-xs font-bold uppercase text-[#84CC16]">
                    УСТРОЙСТВА ВВОДА И ВЫВОДА ВОЙСА
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="font-mono text-[10px] text-[#A1A1AA]">
                        МИКРОФОН (ВВОД)
                      </span>
                      <select
                        value={soundConfig.voiceInputDeviceId}
                        onChange={(e) =>
                          updateAppCfg({ voiceInputDeviceId: e.target.value })
                        }
                        className="w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] focus:border-[#84CC16] focus:outline-none"
                      >
                        <option value="">По умолчанию системы</option>
                        {audioInputs.map((d, idx) => (
                          <option key={d.deviceId || idx} value={d.deviceId}>
                            {d.label || `Микрофон ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1 sm:col-span-2">
                      <div className="flex items-center justify-between font-mono text-[10px] text-[#A1A1AA]">
                        <span>ГРОМКОСТЬ / УСИЛЕНИЕ МИКРОФОНА</span>
                        <span className="font-bold text-[#84CC16]">
                          {Math.round(soundConfig.voiceInputGain * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={300}
                        step={5}
                        value={Math.round(soundConfig.voiceInputGain * 100)}
                        onChange={(e) =>
                          updateAppCfg({ voiceInputGain: Number(e.target.value) / 100 })
                        }
                        className="w-full accent-[#84CC16]"
                      />
                    </label>
                    <label className="block space-y-1">
                      <span className="font-mono text-[10px] text-[#A1A1AA]">
                        НАУШНИКИ / ДИНАМИКИ (ВЫВОД)
                      </span>
                      <select
                        value={soundConfig.voiceOutputDeviceId}
                        onChange={(e) =>
                          updateAppCfg({ voiceOutputDeviceId: e.target.value })
                        }
                        className="w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] focus:border-[#84CC16] focus:outline-none"
                      >
                        <option value="">По умолчанию системы</option>
                        {audioOutputs.map((d, idx) => (
                          <option key={d.deviceId || idx} value={d.deviceId}>
                            {d.label || `Динамики ${idx + 1}`}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </div>

                <div className="space-y-3 border border-[#2E2E34] bg-[#242429] p-3">
                  <div className="font-mono text-xs font-bold uppercase text-[#84CC16]">
                    ВИЗУАЛИЗАТОР ПЛЕЕРА И МЕДИА-КЛАВИШИ
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="font-mono text-[10px] text-[#A1A1AA]">
                        РАСЦВЕТКА ЭКВАЛАЙЗЕРА
                      </span>
                      <select
                        value={soundConfig.visualizerPresetId}
                        onChange={(e) =>
                          updateAppCfg({ visualizerPresetId: e.target.value })
                        }
                        className="w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] focus:border-[#84CC16] focus:outline-none"
                      >
                        {VISUALIZER_PRESETS.map((preset) => (
                          <option key={preset.id} value={preset.id}>
                            {preset.name} {preset.free ? '(Бесплатно)' : '(Магазин)'}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="flex items-center justify-between font-mono text-[10px] text-[#A1A1AA]">
                        <span>ПРОЗРАЧНОСТЬ HUD ТРЕКА</span>
                        <span className="text-[#84CC16]">
                          {Math.round(soundConfig.mediaOsdOpacity * 100)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={Math.round(soundConfig.mediaOsdOpacity * 100)}
                        onChange={(e) => {
                          const op = Number(e.target.value) / 100;
                          updateAppCfg({ mediaOsdOpacity: op });
                          void window.squadElectron?.setMediaKeysConfig?.({
                            enabled: soundConfig.mediaKeysEnabled,
                            osdOpacity: op,
                          });
                        }}
                        className="w-full accent-[#84CC16]"
                      />
                    </label>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateAppCfg({ visualizerGlow: !soundConfig.visualizerGlow })
                      }
                      className={`border px-2.5 py-1 font-mono text-[10px] font-bold ${
                        soundConfig.visualizerGlow
                          ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                          : 'border-[#2E2E34] bg-[#18181B] text-[#71717A]'
                      }`}
                    >
                      {soundConfig.visualizerGlow ? '[✓] ПОДСВЕТКА (GLOW)' : '[ ] ПОДСВЕТКА (GLOW)'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const next = !soundConfig.mediaKeysEnabled;
                        updateAppCfg({ mediaKeysEnabled: next });
                        void window.squadElectron?.setMediaKeysConfig?.({
                          enabled: next,
                          osdOpacity: soundConfig.mediaOsdOpacity,
                        });
                      }}
                      className={`border px-2.5 py-1 font-mono text-[10px] font-bold ${
                        soundConfig.mediaKeysEnabled
                          ? 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C]'
                          : 'border-[#2E2E34] bg-[#18181B] text-[#71717A]'
                      }`}
                    >
                      {soundConfig.mediaKeysEnabled
                        ? '[✓] ГЛОБАЛЬНЫЕ МЕДИА-КЛАВИШИ'
                        : '[ ] МЕДИА-КЛАВИШИ ВЫКЛ'}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#18181B] px-3 py-2 font-mono text-xs">
                  <span className="text-[#A1A1AA]">ПРЯМЫЕ АУДИОПОТОКИ / HITMO</span>
                  <span className="text-[#84CC16]">[ ВКЛЮЧЕНО ]</span>
                </div>
              </div>
            </div>
            )}
          </div>

          {/* [05] AI & Notifications + Save Bar */}
          {activeCategory === 'ai' && (
          <div className={`border bg-[#1E1E22] p-4 ${cardHighlight('ai')}`}>
            <div className="mb-3 flex flex-col gap-3 border-b border-[#2E2E34] pb-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-3">
                <Bot className="h-5 w-5 shrink-0 text-[#84CC16]" />
                <div>
                  <div className="font-mono text-xs font-semibold text-[#F4F4F5]">
                    [05] ИИ И УВЕДОМЛЕНИЯ
                  </div>
                  <div className="text-[11px] text-[#71717A]">
                    Звуки событий, системные уведомления Windows и поведение трея
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 xl:grid-cols-2">
              {/* Киберпанк / Глитч звуковая система */}
              <div className="space-y-3 border border-[#2E2E34] bg-[#242429] p-3">
                <div className="border-b border-[#2E2E34] pb-2">
                  <div className="font-mono text-xs font-semibold text-[#F4F4F5]">
                    Звуковая система (Киберпанк / Глитч)
                  </div>
                  <div className="mt-1.5">
                    <div className="mb-1 flex items-center justify-between font-mono text-[11px]">
                      <span className="text-[#A1A1AA]">Общая громкость эффектов</span>
                      <span className="text-[#84CC16]">
                        {Math.round(soundConfig.soundMasterVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      value={Math.round(soundConfig.soundMasterVolume * 100)}
                      aria-label="Общая громкость эффектов"
                      onChange={(e) => {
                        const vol = Number(e.target.value) / 100;
                        updateSoundPatch({ soundMasterVolume: vol });
                      }}
                      className="w-full accent-[#84CC16]"
                    />
                  </div>
                </div>

                {SOUND_EVENTS.map((evt) => {
                  const activePreset = soundConfig[evt.presetKey] as SoundPresetId;
                  const customUrl = soundConfig[evt.customUrlKey] as string;
                  return (
                    <div
                      key={evt.id}
                      className="space-y-2 border border-[#2E2E34] bg-[#18181B] p-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="font-mono text-xs text-[#F4F4F5]">{evt.label}</div>
                          <div className="text-[10px] text-[#71717A]">{evt.description}</div>
                        </div>
                        <button
                          type="button"
                          data-no-click-sound="true"
                          onClick={() => playSoundEvent(evt.id, soundConfig)}
                          className="shrink-0 border border-[#84CC16] bg-[#242429] px-2.5 py-1 font-mono text-[10px] font-bold text-[#84CC16] transition-colors hover:bg-[#84CC16] hover:text-[#141417]"
                        >
                          [ ТЕСТ ]
                        </button>
                      </div>

                      <div className="grid grid-cols-3 gap-1">
                        {SOUND_PRESETS.map((preset) => {
                          const active = activePreset === preset.id;
                          return (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={() => {
                                updateSoundPatch({ [evt.presetKey]: preset.id });
                                if (evt.id === 'notification') {
                                  const next = saveNotificationSettings({
                                    notificationSoundPreset:
                                      preset.id as NotificationSoundPresetId,
                                  });
                                  setNotifSettings(next);
                                }
                              }}
                              className={`border px-1.5 py-1 font-mono text-[10px] transition-colors ${
                                active
                                  ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                                  : 'border-[#2E2E34] bg-[#242429] text-[#A1A1AA] hover:text-[#F4F4F5]'
                              }`}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>

                      {activePreset === 'custom' && (
                        <div className="flex flex-col gap-1.5 sm:flex-row">
                          <input
                            type="text"
                            value={customUrl}
                            onChange={(e) => {
                              const val = e.target.value;
                              updateSoundPatch({ [evt.customUrlKey]: val });
                              if (evt.id === 'notification') {
                                const next = saveNotificationSettings({
                                  notificationCustomSoundUrl: val,
                                });
                                setNotifSettings(next);
                              }
                            }}
                            placeholder="https://... или локальный файл (.mp3 / .wav / .ogg)"
                            className="min-w-0 flex-1 border border-[#2E2E34] bg-[#141417] px-2.5 py-1 font-mono text-[11px] text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={() => void handlePickAudioFile(evt.id)}
                            className="shrink-0 border border-[#2E2E34] bg-[#242429] px-2.5 py-1 font-mono text-[10px] font-bold text-[#F4F4F5] transition-colors hover:border-[#84CC16] hover:text-[#84CC16]"
                          >
                            [ ВЫБРАТЬ ФАЙЛ ]
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Системные уведомления, трей и ИИ-советник */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Системные уведомления Windows
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Показывать нативные уведомления, когда окно не в фокусе
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Системные уведомления Windows"
                    aria-checked={notifSettings.desktopNotificationsEnabled}
                    onClick={() => {
                      const next = saveNotificationSettings({
                        desktopNotificationsEnabled: !notifSettings.desktopNotificationsEnabled,
                      });
                      setNotifSettings(next);
                      void saveAppConfig({
                        desktopNotificationsEnabled: next.desktopNotificationsEnabled,
                      });
                    }}
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      notifSettings.desktopNotificationsEnabled
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        notifSettings.desktopNotificationsEnabled
                          ? 'translate-x-5 bg-[#84CC16]'
                          : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Сворачивать в трей при закрытии
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Кнопка [X] скрывает приложение в системный трей вместо выхода
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Сворачивать в трей при закрытии"
                    aria-checked={notifSettings.minimizeToTray}
                    onClick={() => {
                      const next = saveNotificationSettings({
                        minimizeToTray: !notifSettings.minimizeToTray,
                      });
                      setNotifSettings(next);
                      void saveAppConfig({ minimizeToTray: next.minimizeToTray });
                      window.squadElectron?.setMinimizeToTray?.(next.minimizeToTray);
                    }}
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      notifSettings.minimizeToTray
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        notifSettings.minimizeToTray
                          ? 'translate-x-5 bg-[#84CC16]'
                          : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>

                {/* Оверлей поверх игр и авто-статус игры */}
                <div className="space-y-3 border border-[#2E2E34] bg-[#242429] p-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <div className="font-mono text-xs font-bold text-[#84CC16]">
                        ОВЕРЛЕЙ ВОЙСА ПОВЕРХ ИГР (СПРАВА ВНИЗУ)
                      </div>
                      <div className="text-[11px] text-[#71717A]">
                        Список участников звонка поверх всех окон и игр
                      </div>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-label="Оверлей поверх игр"
                      aria-checked={soundConfig.overlayEnabled}
                      onClick={() =>
                        updateAppCfg({ overlayEnabled: !soundConfig.overlayEnabled })
                      }
                      className={`relative h-6 w-11 shrink-0 border transition-colors ${
                        soundConfig.overlayEnabled
                          ? 'border-[#84CC16] bg-[#84CC16]/30'
                          : 'border-[#3F3F46] bg-[#18181B]'
                      }`}
                    >
                      <span
                        className={`block h-4 w-4 transition-transform ${
                          soundConfig.overlayEnabled
                            ? 'translate-x-5 bg-[#84CC16]'
                            : 'translate-x-1 bg-[#71717A]'
                        }`}
                      />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="flex items-center justify-between font-mono text-[10px] text-[#A1A1AA]">
                        <span>ПРОЗРАЧНОСТЬ ОВЕРЛЕЯ</span>
                        <span className="text-[#84CC16]">
                          {Math.round(soundConfig.overlayOpacity * 100)}%
                        </span>
                      </span>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        value={Math.round(soundConfig.overlayOpacity * 100)}
                        onChange={(e) =>
                          updateAppCfg({
                            overlayOpacity: Number(e.target.value) / 100,
                          })
                        }
                        className="w-full accent-[#84CC16]"
                      />
                    </label>

                    <div className="space-y-1">
                      <span className="block font-mono text-[10px] text-[#A1A1AA]">
                        ВИД ОВЕРЛЕЯ
                      </span>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => updateAppCfg({ overlayStyle: 'messenger' })}
                          className={`flex-1 border px-2 py-1 font-mono text-[10px] font-bold ${
                            soundConfig.overlayStyle === 'messenger'
                              ? 'border-[#84CC16] bg-[#84CC16]/20 text-[#84CC16]'
                              : 'border-[#2E2E34] bg-[#18181B] text-[#A1A1AA]'
                          }`}
                        >
                          МЕССЕНДЖЕР
                        </button>
                        <button
                          type="button"
                          onClick={() => updateAppCfg({ overlayStyle: 'compact' })}
                          className={`flex-1 border px-2 py-1 font-mono text-[10px] font-bold ${
                            soundConfig.overlayStyle === 'compact'
                              ? 'border-[#84CC16] bg-[#84CC16]/20 text-[#84CC16]'
                              : 'border-[#2E2E34] bg-[#18181B] text-[#A1A1AA]'
                          }`}
                        >
                          МИНИАТЮРА
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        updateAppCfg({
                          overlayShowAvatars: !soundConfig.overlayShowAvatars,
                        })
                      }
                      className={`border px-2.5 py-1 font-mono text-[10px] font-bold ${
                        soundConfig.overlayShowAvatars
                          ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                          : 'border-[#2E2E34] bg-[#18181B] text-[#71717A]'
                      }`}
                    >
                      {soundConfig.overlayShowAvatars ? '[✓] С АВАТАРКАМИ' : '[ ] БЕЗ АВАТАРОК'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateAppCfg({
                          overlayShowEffects: !soundConfig.overlayShowEffects,
                        })
                      }
                      className={`border px-2.5 py-1 font-mono text-[10px] font-bold ${
                        soundConfig.overlayShowEffects
                          ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                          : 'border-[#2E2E34] bg-[#18181B] text-[#71717A]'
                      }`}
                    >
                      {soundConfig.overlayShowEffects ? '[✓] С ЭФФЕКТАМИ' : '[ ] БЕЗ ЭФФЕКТОВ'}
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        updateAppCfg({
                          autoDetectGame: !soundConfig.autoDetectGame,
                        })
                      }
                      className={`border px-2.5 py-1 font-mono text-[10px] font-bold ${
                        soundConfig.autoDetectGame
                          ? 'border-[#FB923C] bg-[#FB923C]/15 text-[#FB923C]'
                          : 'border-[#2E2E34] bg-[#18181B] text-[#71717A]'
                      }`}
                    >
                      {soundConfig.autoDetectGame
                        ? '[✓] АВТО-СТАТУС «ИГРАЕТ В...»'
                        : '[ ] РУЧНОЙ СТАТУС ИГРЫ'}
                    </button>
                  </div>
                </div>

                <div className="flex items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2.5">
                  <div>
                    <div className="font-mono text-xs text-[#F4F4F5]">
                      Уведомления от <span className="font-black text-[#FACC15]">👑 Гаусса</span> о миссиях
                    </div>
                    <div className="text-[11px] text-[#71717A]">
                      Ежедневные кооп-ивенты и уведомления о челленджах отряда
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-label="Уведомления от Гаусса"
                    aria-checked={aiAlerts}
                    onClick={() =>
                      setAiAlerts((prev) => {
                        const next = !prev;
                        try {
                          localStorage.setItem(AI_ALERTS_STORAGE_KEY, String(next));
                        } catch {
                          // Ignore storage errors
                        }
                        return next;
                      })
                    }
                    className={`relative h-6 w-11 shrink-0 border transition-colors ${
                      aiAlerts
                        ? 'border-[#84CC16] bg-[#84CC16]/30'
                        : 'border-[#3F3F46] bg-[#18181B]'
                    }`}
                  >
                    <span
                      className={`block h-4 w-4 transition-transform ${
                        aiAlerts ? 'translate-x-5 bg-[#84CC16]' : 'translate-x-1 bg-[#71717A]'
                      }`}
                    />
                  </button>
                </div>
              </div>
            </div>
          </div>
          )}
        </section>
      </div>
    </div>
  );
}
