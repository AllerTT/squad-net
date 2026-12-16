import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AuthModal } from './components/auth/AuthModal';
import { ChatsView } from './components/chats/ChatsView';
import { IncomingVoiceInviteBanner } from './components/chats/VoiceChannelPanel';
import { GamesAiView } from './components/games/GamesAiView';
import { AppShell } from './components/layout/AppShell';
import { BootScreen } from './components/layout/BootScreen';
import { MusicView } from './components/music/MusicView';
import { ProfileView } from './components/profile/ProfileView';
import { SettingsView } from './components/settings/SettingsView';
import { ShopModal } from './components/shop/ShopModal';
import { useAudioPlayer } from './hooks/useAudioPlayer';
import { useVoiceChannel, type VoiceInvitePayload } from './hooks/useVoiceChannel';
import {
  applyFont,
  applySquareUi,
  applyUiStyle,
  applyUiTheme,
  clearAuthSession,
  getAppConfig,
  getSavedSession,
  loadAppConfig,
  saveAppConfig,
  saveAuthSession,
} from './lib/appConfig';
import { installGlobalButtonClickSound } from './lib/soundSystem';
import { toggleDisabledEffectId } from './lib/shopCatalog';
import { VISUALIZER_PRESETS } from './lib/visualizerCatalog';
import {
  INITIAL_UPDATER_STATE,
  reduceUpdaterState,
  type UpdaterBannerState,
} from './lib/updaterState';
import {
  getNotificationSettings,
  saveNotificationSettings,
  triggerSquadNotification,
  type NotificationSoundPresetId,
} from './lib/notificationSounds';
import { isSupabaseConfigured, supabase } from './lib/supabase';
import { mapSupabaseErrorToRussian } from './lib/supabaseErrors';
import { authService } from './services/authService';
import { chatService } from './services/chatService';
import { friendsService } from './services/friendsService';
import { gamesAiService } from './services/gamesAiService';
import { memeService } from './services/memeService';
import { musicService, trackToPlayerTrack } from './services/musicService';
import { shopService } from './services/shopService';
import type {
  Friendship,
  Profile,
  StickerOrMeme,
  Track,
  UserPenalty,
  UserPurchase,
  UserStatus,
} from './types/domain';
import type { TabId } from './types/navigation';

const VISUAL_ATTACKS_STORAGE_KEY = 'squad_net_disable_visual_attacks';
const AUDIO_DUCKING_STORAGE_KEY = 'squad_net_audio_ducking';

function readBoolPref(key: string, fallback: boolean): boolean {
  try {
    const val = localStorage.getItem(key);
    if (val === null) return fallback;
    return val === 'true';
  } catch {
    return fallback;
  }
}

interface ProfileQuoteItem {
  id: string;
  text: string;
  author_handle: string;
}

export function App() {
  const [activeTab, setActiveTab] = useState<TabId>('chats');
  const [currentUser, setCurrentUser] = useState<Profile | null>(null);
  const [localStatus, setLocalStatus] = useState<UserStatus | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [showBootScreen, setShowBootScreen] = useState(true);
  const [unreadCount, setUnreadCount] = useState(0);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [lobbyStats, setLobbyStats] = useState({ onlineCount: 1, lobbyCapacity: 1 });

  // Preferences persisted in localStorage
  const [disableVisualAttacks, setDisableVisualAttacks] = useState<boolean>(() =>
    readBoolPref(VISUAL_ATTACKS_STORAGE_KEY, false),
  );
  const [audioDucking, setAudioDucking] = useState<boolean>(() =>
    readBoolPref(AUDIO_DUCKING_STORAGE_KEY, true),
  );
  const [streamerMode, setStreamerMode] = useState<boolean>(() => getAppConfig().streamerMode);
  const [disabledEffectIds, setDisabledEffectIds] = useState<string[]>(
    () => getAppConfig().disabledEffectIds,
  );
  const [appConfigVersion, setAppConfigVersion] = useState(0);

  useEffect(() => {
    const onConfigChanged = () => setAppConfigVersion((v) => v + 1);
    window.addEventListener('squad:app-config-changed', onConfigChanged);
    return () => window.removeEventListener('squad:app-config-changed', onConfigChanged);
  }, []);

  // Profile View data
  const [profileStats, setProfileStats] = useState({ wins: 0, losses: 0, streak: 0 });
  const [profileQuotes, setProfileQuotes] = useState<ProfileQuoteItem[]>([]);
  const [profileMemes, setProfileMemes] = useState<StickerOrMeme[]>([]);
  const [profileTrack, setProfileTrack] = useState<Track | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [myPurchases, setMyPurchases] = useState<UserPurchase[]>([]);
  const [myPenalties, setMyPenalties] = useState<UserPenalty[]>([]);
  const [isShopModalOpen, setIsShopModalOpen] = useState(false);
  const [purchasesRefreshKey, setPurchasesRefreshKey] = useState(0);
  const [pendingFriendRequests, setPendingFriendRequests] = useState<Friendship[]>([]);
  const [openAddFriendKey, setOpenAddFriendKey] = useState(0);
  const [friendsRefreshKey, setFriendsRefreshKey] = useState(0);
  const [openVoicePanelKey, setOpenVoicePanelKey] = useState(0);
  const [requestedActiveRoomId, setRequestedActiveRoomId] = useState<string | null>(null);
  const [externalVoiceInvite, setExternalVoiceInvite] = useState<VoiceInvitePayload | null>(null);
  const [updaterState, setUpdaterState] = useState<UpdaterBannerState>(INITIAL_UPDATER_STATE);
  const [updaterDownloadUrl, setUpdaterDownloadUrl] = useState<string | null>(null);
  const [sessionExpiredReason, setSessionExpiredReason] = useState<string | null>(null);
  const explicitLogoutRef = useRef(false);

  const voice = useVoiceChannel({
    userId: currentUser?.id ?? '',
    handle: currentUser?.handle ?? '',
    displayName: currentUser?.display_name ?? '',
    avatarUrl: currentUser?.avatar_url ?? null,
  });

  const activeIncomingInvite = voice.incomingVoiceInvite ?? externalVoiceInvite;

  useEffect(() => {
    if (!activeIncomingInvite) return;
    const sender = streamerMode ? '@***' : `@${activeIncomingInvite.fromHandle}`;
    triggerSquadNotification({
      title: 'Вызов в войс-чат',
      body: `${sender} приглашает вас в голосовой канал`,
    });
  }, [activeIncomingInvite, streamerMode]);

  const {
    playerProps: rawPlayerProps,
    currentTrack,
    listenTogetherMode,
    listenerPaused,
    startListenTogether,
    joinListenTogether,
    stopListenTogether,
    resyncListener,
    playTrack,
    audioError,
    clearAudioError,
  } = useAudioPlayer(currentUser?.id ?? null, activeRoomId);

  const playerProps = useMemo(() => {
    const cfg = getAppConfig();
    const activeVisPurchases = myPurchases.filter(
      (p) => !disabledEffectIds.includes(p.id) && Date.parse(p.expires_at) > Date.now(),
    );
    const glowPurchase = activeVisPurchases.find((p) => p.item_id === 'vis_glow');
    const bassPulsePurchase = activeVisPurchases.find((p) => p.item_id === 'vis_bass_pulse');
    const activePresetPurchase = activeVisPurchases.find((p) =>
      VISUALIZER_PRESETS.some((vp) => vp.shopItemId === p.item_id),
    );
    const purchasedPreset = activePresetPurchase
      ? VISUALIZER_PRESETS.find((vp) => vp.shopItemId === activePresetPurchase.item_id)
      : undefined;
    const configuredPreset = VISUALIZER_PRESETS.find((vp) => vp.id === cfg.visualizerPresetId);
    const isConfiguredUnlocked = configuredPreset
      ? configuredPreset.free ||
        activeVisPurchases.some((p) => p.item_id === configuredPreset.shopItemId)
      : false;
    const resolvedPresetId =
      isConfiguredUnlocked && configuredPreset
        ? configuredPreset.id
        : (purchasedPreset?.id ?? 'multi_spectrum');

    return {
      ...rawPlayerProps,
      visualizerPresetId: resolvedPresetId,
      visualizerGlow: Boolean(glowPurchase) && cfg.visualizerGlow,
      visualizerGlowColor:
        typeof glowPurchase?.payload?.color === 'string' ? glowPurchase.payload.color : undefined,
      bassPulseEnabled: Boolean(bassPulsePurchase),
      bassPulseColor:
        typeof bassPulsePurchase?.payload?.color === 'string'
          ? bassPulsePurchase.payload.color
          : '#FB923C',
    };
  }, [rawPlayerProps, myPurchases, disabledEffectIds, appConfigVersion]);

  // Smart tray track tooltip + global media keys listener
  useEffect(() => {
    const api = window.squadElectron;
    if (!api?.updateTrayTrack) return;
    if (!playerProps.track) {
      void api.updateTrayTrack(null);
      return;
    }
    void api.updateTrayTrack({
      title: playerProps.track.title,
      artist: playerProps.track.artist,
      isPlaying: playerProps.isPlaying,
    });
  }, [playerProps.track, playerProps.isPlaying]);

  useEffect(() => {
    const api = window.squadElectron;
    if (!api?.onPlayerCommand) return;
    return api.onPlayerCommand((cmd) => {
      if (cmd === 'toggle') playerProps.onTogglePlay();
      else if (cmd === 'next') playerProps.onNext?.();
      else if (cmd === 'prev') playerProps.onPrev?.();
    });
  }, [playerProps]);

  const handleToggleDisableVisualAttacks = useCallback((value: boolean) => {
    setDisableVisualAttacks(value);
    void saveAppConfig({ disableVisualAttacks: value });
    try {
      localStorage.setItem(VISUAL_ATTACKS_STORAGE_KEY, String(value));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleToggleAudioDucking = useCallback((value: boolean) => {
    setAudioDucking(value);
    void saveAppConfig({ audioDucking: value });
    try {
      localStorage.setItem(AUDIO_DUCKING_STORAGE_KEY, String(value));
    } catch {
      // Ignore storage errors
    }
  }, []);

  const handleToggleStreamerMode = useCallback(() => {
    setStreamerMode((prev) => {
      const next = !prev;
      void saveAppConfig({ streamerMode: next });
      return next;
    });
  }, []);

  const handleToggleEffectDisabled = useCallback((purchaseId: string) => {
    setDisabledEffectIds((prev) => {
      const next = toggleDisabledEffectId(prev, purchaseId);
      void saveAppConfig({ disabledEffectIds: next });
      return next;
    });
  }, []);

  const handleUpdateCustomTitle = useCallback(
    async (purchaseId: string, newTitle: string) => {
      const updated = await shopService.updateCustomTitleText(purchaseId, newTitle);
      setMyPurchases((prev) =>
        prev.map((p) => (p.id === updated.id ? updated : p)),
      );
      setPurchasesRefreshKey((k) => k + 1);
    },
    [],
  );

  const handlePurchaseUpdated = useCallback((updated: UserPurchase) => {
    setMyPurchases((prev) =>
      prev.map((p) => (p.id === updated.id ? updated : p)),
    );
    setPurchasesRefreshKey((k) => k + 1);
  }, []);

  const handlePurchaseDeactivated = useCallback((purchaseId: string) => {
    setMyPurchases((prev) => prev.filter((p) => p.id !== purchaseId));
    setPurchasesRefreshKey((k) => k + 1);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!isSupabaseConfigured()) return;
    const prof = await authService.getCurrentProfile();
    if (prof) {
      setCurrentUser(prof);
    }
  }, []);

  const loadProfileExtras = useCallback(async (user: Profile) => {
    if (!isSupabaseConfigured() || !supabase) return;

    try {
      const [bets, memes, myTracks, rooms, purchases, penalties, friendships] = await Promise.all([
        gamesAiService.listBets().catch(() => []),
        memeService.listStickersAndMemes().catch(() => []),
        musicService.listMyTracks(user.id).catch(() => []),
        chatService.listRooms(user.id).catch(() => []),
        shopService.listMyActivePurchases(user.id).catch(() => []),
        shopService.listActivePenalties({ targetUserId: user.id }).catch(() => []),
        friendsService.listFriends(user.id).catch(() => []),
      ]);
      setMyPurchases(purchases);
      setMyPenalties(penalties);
      setPendingFriendRequests(
        friendships.filter((f) => f.status === 'pending' && f.addressee_id === user.id),
      );

      if (rooms.length > 0) {
        setActiveRoomId((prev) => prev ?? rooms[0].id);
        setUnreadCount(rooms.reduce((sum, r) => sum + (r.unread_count || 0), 0));
        const firstRoom = rooms[0];
        const firstOnline = firstRoom.members.filter(
          (m) => m.profile?.status === 'online' || m.profile?.status === 'playing',
        ).length;
        setLobbyStats({
          onlineCount: firstOnline || 1,
          lobbyCapacity: firstRoom.members.length || 1,
        });
      }

      // Compute bet stats in chronological order (oldest -> newest)
      const settled = bets
        .filter(
          (b) =>
            b.status === 'settled' &&
            (b.creator_id === user.id || b.opponent_id === user.id),
        )
        .sort((a, b) => {
          const ta = Date.parse(a.settled_at ?? a.created_at) || 0;
          const tb = Date.parse(b.settled_at ?? b.created_at) || 0;
          return ta - tb;
        });
      let wins = 0;
      let losses = 0;
      let streak = 0;
      for (const b of settled) {
        if (b.winner_id === user.id) {
          wins += 1;
          streak += 1;
        } else if (b.winner_id) {
          losses += 1;
          streak = 0;
        }
      }
      setProfileStats({ wins, losses, streak });

      setProfileMemes(
        memes.filter((m) => m.owner_id === user.id || m.is_shared).slice(0, 12),
      );

      const matchedTrack =
        (user.profile_track_id
          ? myTracks.find((t) => t.id === user.profile_track_id)
          : null) ??
        myTracks[0] ??
        null;
      setProfileTrack(matchedTrack);

      // Load pinned quotes
      const { data: quoteRows } = await supabase
        .from('profile_quotes')
        .select('id, quote_text, author:profiles!author_id(handle)')
        .eq('profile_id', user.id)
        .order('created_at', { ascending: false });

      if (quoteRows) {
        setProfileQuotes(
          quoteRows.map((row) => {
            const authorField = row.author as unknown as
              | { handle?: string }
              | Array<{ handle?: string }>
              | null;
            const handle = Array.isArray(authorField)
              ? authorField[0]?.handle
              : authorField?.handle;
            return {
              id: String(row.id),
              text: String(row.quote_text),
              author_handle: handle || user.handle,
            };
          }),
        );
      }
    } catch {
      // Non-fatal background enrichment
    }
  }, []);

  const claimDailyOnLogin = useCallback(async (user: Profile) => {
    try {
      const res = await authService.claimDailyPts();
      if (res && typeof res.pts_balance === 'number') {
        setCurrentUser((prev) =>
          prev && prev.id === user.id
            ? {
                ...prev,
                pts_balance: res.pts_balance,
                points_balance: res.pts_balance,
                last_daily_claim_at: res.last_daily_claim_at ?? prev.last_daily_claim_at,
                daily_streak_days: res.daily_streak_days ?? prev.daily_streak_days,
                streak_week_start: res.streak_week_start ?? prev.streak_week_start,
                last_claim_date: res.last_claim_date ?? prev.last_claim_date,
              }
            : prev,
        );
      }
    } catch {
      // Already claimed today or RPC unavailable
    }
  }, []);

  // Sync minimizeToTray preference to Electron main process on mount & wire global button click sound
  useEffect(() => {
    const settings = getNotificationSettings();
    window.squadElectron?.setMinimizeToTray?.(settings.minimizeToTray);
    return installGlobalButtonClickSound();
  }, []);

  // Silent auto-update check on startup & status listener
  useEffect(() => {
    const updater = window.squadElectron?.updater;
    if (!updater) return;

    const unsubscribe = updater.onStatus((event) => {
      setUpdaterState((prev) => reduceUpdaterState(prev, event));
    });

    void updater
      .check()
      .then((res) => {
        if (res.available) {
          setUpdaterDownloadUrl(res.downloadUrl ?? null);
          setUpdaterState({ status: 'available', version: res.version });
        }
      })
      .catch(() => {
        // Ignore silent startup update check failure
      });

    return () => {
      unsubscribe();
    };
  }, []);

  const handleUpdaterClick = useCallback(() => {
    const updater = window.squadElectron?.updater;
    if (!updater) return;

    if (updaterState.status === 'available') {
      if (updaterDownloadUrl) {
        void window.squadElectron?.openExternal?.(updaterDownloadUrl);
        return;
      }
      setUpdaterState((prev) => ({ ...prev, status: 'downloading', progress: 0 }));
      void updater.download();
    } else if (updaterState.status === 'downloaded') {
      void updater.install();
    }
  }, [updaterState.status, updaterDownloadUrl]);

  // Bootstrap local config, font, and auth session on mount
  useEffect(() => {
    let active = true;

    async function init() {
      try {
        const config = await loadAppConfig();
        if (!active) return;
        applyFont(config.fontId);
        applySquareUi(config.squareUi);
        applyUiStyle(config.uiStyle);
        applyUiTheme(config.uiThemeMode, config.customThemeColors);
        setDisableVisualAttacks(config.disableVisualAttacks);
        setAudioDucking(config.audioDucking);
        setStreamerMode(config.streamerMode);
        setDisabledEffectIds(config.disabledEffectIds);
        window.squadElectron?.setMinimizeToTray?.(config.minimizeToTray);
        saveNotificationSettings({
          notificationSoundPreset: config.notificationSoundPreset as NotificationSoundPresetId,
          notificationSoundVolume: config.notificationSoundVolume,
          notificationCustomSoundUrl: config.notificationCustomSoundUrl,
          desktopNotificationsEnabled: config.desktopNotificationsEnabled,
          minimizeToTray: config.minimizeToTray,
        });

        if (!isSupabaseConfigured() || !supabase) {
          return;
        }

        const { data: sessionData } = await supabase.auth.getSession();
        if (
          sessionData.session?.access_token &&
          sessionData.session?.refresh_token &&
          config.rememberMe
        ) {
          void saveAuthSession({
            access_token: sessionData.session.access_token,
            refresh_token: sessionData.session.refresh_token,
          });
        } else if (!sessionData.session && config.rememberMe) {
          const savedSession = config.savedSession ?? (await getSavedSession());
          if (savedSession?.access_token && savedSession?.refresh_token) {
            const { data: restored, error: setSessionError } = await supabase.auth.setSession({
              access_token: savedSession.access_token,
              refresh_token: savedSession.refresh_token,
            });
            if (restored.session?.access_token && restored.session?.refresh_token) {
              void saveAuthSession({
                access_token: restored.session.access_token,
                refresh_token: restored.session.refresh_token,
              });
            } else if (setSessionError && !/network|fetch|timeout/i.test(setSessionError.message)) {
              void clearAuthSession();
            }
          }
        }

        let profile = await authService.getCurrentProfile();
        if (!active) return;
        if (profile) {
          if (profile.status === 'offline') {
            try {
              await authService.updateStatus('online', profile.id);
              profile = { ...profile, status: 'online' };
            } catch {
              // Non-fatal status restore error
            }
          }
          if (!active) return;
          setCurrentUser(profile);
          void claimDailyOnLogin(profile);
          void loadProfileExtras(profile);
        }
      } catch {
        // Ignore initial auth check error, show AuthModal
      } finally {
        if (active) setAuthLoading(false);
      }
    }

    void init();

    const sub = supabase?.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        if (explicitLogoutRef.current) {
          explicitLogoutRef.current = false;
          setCurrentUser(null);
          return;
        }
        // Never call setSession() inside onAuthStateChange — it triggers a /token refresh loop on 429!
        setSessionExpiredReason('Сессия Supabase была сброшена — войдите заново');
      } else if (
        (event === 'TOKEN_REFRESHED' || event === 'SIGNED_IN') &&
        session?.access_token &&
        session?.refresh_token &&
        getAppConfig().rememberMe
      ) {
        explicitLogoutRef.current = false;
        setSessionExpiredReason(null);
        void saveAuthSession({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
        });
      }
    });

    return () => {
      active = false;
      sub?.data.subscription.unsubscribe();
    };
  }, [claimDailyOnLogin, loadProfileExtras]);

  const handleAuthenticated = useCallback(
    (profile: Profile) => {
      setCurrentUser(profile);
      void claimDailyOnLogin(profile);
      void loadProfileExtras(profile);
    },
    [claimDailyOnLogin, loadProfileExtras],
  );

  const handleUpdateProfile = useCallback(
    async (patch: Partial<Profile>) => {
      if (!currentUser || !supabase) return;
      setProfileError(null);
      const { data, error } = await supabase
        .from('profiles')
        .update({
          ...patch,
          updated_at: new Date().toISOString(),
        })
        .eq('id', currentUser.id)
        .select('*')
        .single();

      if (error || !data) {
        const msg = error ? mapSupabaseErrorToRussian(error) : 'Не удалось обновить профиль';
        setProfileError(msg);
        throw new Error(msg);
      }
      setCurrentUser(data as Profile);
    },
    [currentUser],
  );

  const handleUnpinQuote = useCallback(
    async (quoteId: string) => {
      setProfileError(null);
      let snapshot: ProfileQuoteItem[] = [];
      setProfileQuotes((prev) => {
        snapshot = prev;
        return prev.filter((q) => q.id !== quoteId);
      });

      if (!supabase) return;
      const { error } = await supabase.from('profile_quotes').delete().eq('id', quoteId);
      if (error) {
        setProfileQuotes(snapshot);
        setProfileError(mapSupabaseErrorToRussian(error));
      }
    },
    [],
  );

  const handleSyncSteam = useCallback(
    async (steamId: string) => {
      if (!currentUser) return;
      await gamesAiService.syncSteamGames(currentUser.id, steamId);
      await handleUpdateProfile({ steam_id: steamId });
    },
    [currentUser, handleUpdateProfile],
  );

  const handleAddManualGame = useCallback(
    async (title: string) => {
      if (!currentUser) return;
      await gamesAiService.addManualGame(currentUser.id, title);
    },
    [currentUser],
  );

  const handleLogout = useCallback(async () => {
    explicitLogoutRef.current = true;
    await authService.logout();
    setLocalStatus(null);
    setCurrentUser(null);
    setActiveTab('chats');
  }, []);

  const handleStatusChange = useCallback(
    async (nextStatus: UserStatus) => {
      if (!currentUser) return;
      setLocalStatus(nextStatus);
      const dbStatus: UserStatus = nextStatus === 'invisible' ? 'offline' : nextStatus;
      setCurrentUser((prev) => (prev ? { ...prev, status: dbStatus } : prev));
      try {
        await authService.updateStatus(nextStatus, currentUser.id);
      } catch {
        // Non-fatal status update failure
      }
    },
    [currentUser],
  );

  const handlePlayingGameChange = useCallback(
    async (gameName: string | null) => {
      if (!currentUser) return;
      const clean = gameName?.trim() || null;
      setCurrentUser((prev) =>
        prev
          ? {
              ...prev,
              playing_game: clean,
              status: clean ? 'playing' : prev.status === 'playing' ? 'online' : prev.status,
            }
          : prev,
      );
      if (clean) {
        setLocalStatus('playing');
      } else if (localStatus === 'playing') {
        setLocalStatus('online');
      }
      try {
        await authService.updatePlayingGame(clean, currentUser.id);
        if (!clean && localStatus === 'playing') {
          await authService.updateStatus('online', currentUser.id);
        }
      } catch {
        // Non-fatal
      }
    },
    [currentUser, localStatus],
  );

  // Presence heartbeat (45s), online/offline network sync, and offline on app close
  useEffect(() => {
    if (!currentUser?.id) return;
    const userId = currentUser.id;
    let accessToken: string | null = null;

    if (supabase) {
      void supabase.auth.getSession().then(({ data }) => {
        accessToken = data.session?.access_token ?? null;
      });
    }

    const syncStatusToDb = () => {
      if (!navigator.onLine) return;
      const effectiveLocal: UserStatus = localStatus ?? 'online';
      const target: UserStatus =
        effectiveLocal === 'invisible' || effectiveLocal === 'offline' ? 'offline' : effectiveLocal;
      void authService.updateStatus(target, userId).catch(() => {});
    };

    const handleOnline = () => {
      const effectiveLocal: UserStatus = localStatus ?? 'online';
      const restored: UserStatus =
        effectiveLocal === 'offline' ? 'online' : effectiveLocal;
      setLocalStatus(restored);
      setCurrentUser((prev) =>
        prev ? { ...prev, status: restored === 'invisible' ? 'offline' : restored } : prev,
      );
      void authService
        .updateStatus(restored === 'invisible' ? 'offline' : restored, userId)
        .catch(() => {});
    };

    const handleOffline = () => {
      setCurrentUser((prev) => (prev ? { ...prev, status: 'offline' } : prev));
    };

    const handleBeforeUnload = () => {
      authService.markOfflineKeepalive(userId, accessToken);
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('beforeunload', handleBeforeUnload);
    window.addEventListener('pagehide', handleBeforeUnload);

    const heartbeat = setInterval(syncStatusToDb, 45_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('beforeunload', handleBeforeUnload);
      window.removeEventListener('pagehide', handleBeforeUnload);
      clearInterval(heartbeat);
    };
  }, [currentUser?.id, localStatus]);

  // Auto-detect running games via Electron every 15s when enabled
  useEffect(() => {
    const detectFn = window.squadElectron?.detectRunningGame;
    if (!currentUser || !detectFn) return;

    let cancelled = false;
    let lastAutoGame: string | null = null;

    const scan = async () => {
      const cfg = getAppConfig();
      if (!cfg.autoDetectGame || cancelled) return;
      try {
        const res = await detectFn();
        if (cancelled) return;
        const detected = res?.gameName ?? null;
        if (detected && detected !== lastAutoGame) {
          lastAutoGame = detected;
          await handlePlayingGameChange(detected);
        } else if (!detected && lastAutoGame) {
          lastAutoGame = null;
          await handlePlayingGameChange(null);
        }
      } catch {
        // Ignore scan error
      }
    };

    void scan();
    const interval = setInterval(() => {
      void scan();
    }, 15_000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [currentUser?.id, handlePlayingGameChange]);

  // Global Always-On-Top Electron Game Overlay sync (runs across all tabs and hides strictly on disconnect)
  const [overlayUiStyle, setOverlayUiStyle] = useState<'classic' | 'minimal'>(
    () => getAppConfig().uiStyle,
  );
  useEffect(() => {
    const sync = () => setOverlayUiStyle(getAppConfig().uiStyle);
    window.addEventListener('squad:app-config-changed', sync);
    return () => window.removeEventListener('squad:app-config-changed', sync);
  }, []);

  useEffect(() => {
    const api = window.squadElectron;
    if (!api?.updateOverlay || !api?.hideOverlay) return;

    if (!voice.isConnected || !voice.activeVoiceRoomId || voice.participants.length === 0) {
      void api.hideOverlay();
      return;
    }

    const cfg = getAppConfig();
    if (!cfg.overlayEnabled) {
      void api.hideOverlay();
      return;
    }

    void api.updateOverlay({
      roomName: voice.activeVoiceRoomId.slice(0, 6).toUpperCase(),
      uiStyle: overlayUiStyle,
      members: voice.participants.map((p) => ({
        userId: p.userId,
        handle: streamerMode ? '***' : p.handle,
        avatarUrl: p.avatarUrl ?? null,
        isSpeaking: p.isSpeaking,
        isMuted: p.isMuted,
        isDeafened: p.isDeafened,
        isScreenSharing: p.isScreenSharing,
      })),
      config: {
        enabled: cfg.overlayEnabled,
        opacity: cfg.overlayOpacity,
        style: cfg.overlayStyle,
        showAvatars: cfg.overlayShowAvatars,
        showEffects: cfg.overlayShowEffects,
      },
    });
  }, [voice.isConnected, voice.activeVoiceRoomId, voice.participants, streamerMode, overlayUiStyle]);

  const handleLobbyStatsChange = useCallback(
    (onlineCount: number, lobbyCapacity: number) => {
      setLobbyStats({
        onlineCount: lobbyCapacity > 0 ? onlineCount : 1,
        lobbyCapacity: lobbyCapacity > 0 ? lobbyCapacity : 1,
      });
    },
    [],
  );

  const handleRespondFriendRequest = useCallback(
    async (friendshipId: string, accept: boolean) => {
      await friendsService.respondToRequest(friendshipId, accept);
      setPendingFriendRequests((prev) => prev.filter((f) => f.id !== friendshipId));
      setFriendsRefreshKey((k) => k + 1);
    },
    [],
  );

  const handleOpenAddFriendFromBell = useCallback(() => {
    setActiveTab('chats');
    setOpenAddFriendKey((k) => k + 1);
  }, []);

  if (showBootScreen) {
    return <BootScreen onComplete={() => setShowBootScreen(false)} />;
  }

  if (authLoading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-[#141417] font-mono text-xs text-[#84CC16]">
        [ ИНИЦИАЛИЗАЦИЯ SQUAD_NET... ]
      </div>
    );
  }

  if (!currentUser) {
    return <AuthModal onAuthenticated={handleAuthenticated} />;
  }

  const effectiveStatus: UserStatus = localStatus ?? currentUser.status;
  const statusLabel =
    effectiveStatus === 'online'
      ? 'В СЕТИ'
      : effectiveStatus === 'playing'
        ? 'В ИГРЕ'
        : effectiveStatus === 'dnd'
          ? 'НЕ БЕСПОКОИТЬ'
          : effectiveStatus === 'away'
            ? 'ПРОПАЛ / УСНУЛ'
            : effectiveStatus === 'invisible'
              ? 'НЕВИДИМКА'
              : 'НЕ В СЕТИ';

  return (
    <AppShell
      activeTab={activeTab}
      onTabChange={setActiveTab}
      unreadCount={unreadCount}
      userHandle={currentUser.display_name || `@${currentUser.handle}`}
      userStatus={statusLabel}
      userStatusId={effectiveStatus}
      onStatusChange={(nextStatus) => void handleStatusChange(nextStatus)}
      userPlayingGame={currentUser.playing_game ?? null}
      onPlayingGameChange={(gameName) => void handlePlayingGameChange(gameName)}
      isVoiceConnected={voice.isConnected}
      isVoiceMuted={voice.isMuted}
      isVoiceDeafened={voice.isDeafened}
      onToggleVoiceMute={voice.toggleMute}
      onToggleVoiceDeafen={voice.toggleDeafen}
      userAvatarUrl={currentUser.avatar_url}
      onlineCount={lobbyStats.onlineCount}
      lobbyCapacity={lobbyStats.lobbyCapacity}
      streamerMode={streamerMode}
      onToggleStreamerMode={handleToggleStreamerMode}
      pendingFriendRequests={pendingFriendRequests}
      onRespondFriendRequest={handleRespondFriendRequest}
      onOpenAddFriend={handleOpenAddFriendFromBell}
      updaterState={updaterState}
      onUpdaterClick={handleUpdaterClick}
      player={playerProps}
    >
      <div className={activeTab === 'chats' ? 'h-full animate-tab-enter' : 'hidden'}>
        {sessionExpiredReason && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-red-500/60 bg-red-500/15 px-4 py-2 font-mono text-xs text-red-300">
            <span>
              [ СЕССИЯ ИСТЕКЛА: {sessionExpiredReason} ] — переписка и музыка недоступны до повторного входа.
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="border border-red-400 bg-red-500 px-2.5 py-1 text-[10px] font-bold text-[#141417] hover:bg-red-400"
            >
              [ ВОЙТИ ЗАНОВО ]
            </button>
          </div>
        )}
        <ChatsView
          currentUser={currentUser}
          disableVisualAttacks={disableVisualAttacks}
          streamerMode={streamerMode}
          disabledEffectIds={disabledEffectIds}
          purchasesRefreshKey={purchasesRefreshKey}
          openAddFriendKey={openAddFriendKey}
          friendsRefreshKey={friendsRefreshKey}
          voice={voice}
          openVoicePanelKey={openVoicePanelKey}
          requestedActiveRoomId={requestedActiveRoomId}
          onRequestedRoomHandled={() => setRequestedActiveRoomId(null)}
          onIncomingVoiceInvite={setExternalVoiceInvite}
          onPendingRequestsChange={setPendingFriendRequests}
          onToggleEffectDisabled={handleToggleEffectDisabled}
          onPurchaseUpdated={handlePurchaseUpdated}
          onPurchaseDeactivated={handlePurchaseDeactivated}
          onBalanceChange={(pts) =>
            setCurrentUser((prev) =>
              prev ? { ...prev, pts_balance: pts, points_balance: pts } : prev,
            )
          }
          onPurchaseSync={() => {
            setPurchasesRefreshKey((k) => k + 1);
            void shopService
              .listMyActivePurchases(currentUser.id)
              .then(setMyPurchases)
              .catch(() => {});
          }}
          onUnreadChange={setUnreadCount}
          onActiveRoomChange={setActiveRoomId}
          onQuotePinned={() => void loadProfileExtras(currentUser)}
          onMemeSaved={() => void loadProfileExtras(currentUser)}
          onLobbyStatsChange={handleLobbyStatsChange}
        />
      </div>

        {activeTab === 'games' && (
          <div className="h-full animate-tab-enter">
            <GamesAiView
              currentUserId={currentUser.id}
              currentUserProfile={currentUser}
              activeRoomId={activeRoomId}
              purchasesRefreshKey={purchasesRefreshKey}
              onBalanceChange={() => void refreshProfile()}
            />
          </div>
        )}

        {activeTab === 'music' && (
          <div className="h-full animate-tab-enter">
            <MusicView
              userId={currentUser.id}
              activeRoomId={activeRoomId}
              currentTrack={currentTrack}
              isPlaying={playerProps.isPlaying}
              listenTogetherMode={listenTogetherMode}
              listenerPaused={listenerPaused}
              audioError={audioError}
              onPlayTrack={playTrack}
              onStartListenTogether={startListenTogether}
              onJoinListenTogether={joinListenTogether}
              onStopListenTogether={stopListenTogether}
              onResyncListener={resyncListener}
              onClearError={clearAudioError}
            />
          </div>
        )}

        {activeTab === 'profile' && (
          <div className="flex h-full flex-col overflow-hidden animate-tab-enter">
            {profileError && (
              <div className="flex items-center justify-between border-b border-red-500/40 bg-red-500/10 px-4 py-2 font-mono text-xs text-red-400">
                <span>{profileError}</span>
                <button
                  type="button"
                  onClick={() => setProfileError(null)}
                  className="ml-3 text-[11px] underline hover:text-red-300"
                >
                  Закрыть
                </button>
              </div>
            )}
            <div className="min-h-0 flex-1 overflow-hidden">
              <ProfileView
                isOwnProfile={true}
                profile={{
                  ...currentUser,
                  points_balance: currentUser.points_balance ?? currentUser.pts_balance,
                  active_title: currentUser.active_title ?? null,
                  active_frame: currentUser.active_frame ?? null,
                }}
                stats={profileStats}
                quotes={profileQuotes}
                memes={profileMemes}
                profileTrack={profileTrack}
                activePurchases={myPurchases}
                activePenalties={myPenalties}
                disabledEffectIds={disabledEffectIds}
                streamerMode={streamerMode}
                onUnpinQuote={(quoteId) => void handleUnpinQuote(quoteId)}
                onSelectFrame={(frameId) => void handleUpdateProfile({ active_frame: frameId })}
                onSelectTitle={(title) => void handleUpdateProfile({ active_title: title })}
                onUpdateCustomTitle={handleUpdateCustomTitle}
                onToggleEffectDisabled={handleToggleEffectDisabled}
                onPlayProfileTrack={
                  profileTrack
                    ? () => playTrack(trackToPlayerTrack(profileTrack))
                    : undefined
                }
                onOpenShop={() => setIsShopModalOpen(true)}
              />
            </div>
          </div>
        )}

        {activeTab === 'settings' && (
          <div className="h-full animate-tab-enter">
            <SettingsView
              profile={currentUser}
              disableVisualAttacks={disableVisualAttacks}
              audioDucking={audioDucking}
              streamerMode={streamerMode}
              onToggleDisableVisualAttacks={handleToggleDisableVisualAttacks}
              onToggleAudioDucking={handleToggleAudioDucking}
              onUpdateProfile={handleUpdateProfile}
              onSyncSteam={handleSyncSteam}
              onAddManualGame={handleAddManualGame}
              onLogout={handleLogout}
              onOpenShop={() => setIsShopModalOpen(true)}
            />
          </div>
        )}

        <ShopModal
          isOpen={isShopModalOpen}
          onClose={() => setIsShopModalOpen(false)}
          currentUserId={currentUser.id}
          ptsBalance={currentUser.pts_balance}
          activeRoomId={activeRoomId}
          roomMembers={[]}
          myPurchases={myPurchases}
          disabledEffectIds={disabledEffectIds}
          streamerMode={streamerMode}
          onBalanceChange={(newBal) =>
            setCurrentUser((prev) =>
              prev ? { ...prev, pts_balance: newBal, points_balance: newBal } : prev,
            )
          }
          onPurchaseCreated={(purchase) => {
            setMyPurchases((prev) => [purchase, ...prev]);
            setPurchasesRefreshKey((k) => k + 1);
            const matchedPreset = VISUALIZER_PRESETS.find(
              (vp) => vp.shopItemId === purchase.item_id,
            );
            if (matchedPreset) {
              void saveAppConfig({ visualizerPresetId: matchedPreset.id });
            }
          }}
          onPurchaseUpdated={handlePurchaseUpdated}
          onPurchaseDeactivated={handlePurchaseDeactivated}
          onToggleEffectDisabled={handleToggleEffectDisabled}
        />

        {activeIncomingInvite && (
          <IncomingVoiceInviteBanner
            invite={activeIncomingInvite}
            streamerMode={streamerMode}
            onAccept={() => {
              const roomId = activeIncomingInvite.roomId;
              const isDirectCall = Boolean(voice.incomingVoiceInvite);
              setExternalVoiceInvite(null);
              if (isDirectCall) {
                void voice.acceptIncomingCall(getAppConfig().voiceInputDeviceId);
              } else if (roomId) {
                void voice.joinVoice(roomId, getAppConfig().voiceInputDeviceId);
              }
              if (roomId) {
                setRequestedActiveRoomId(roomId);
                setActiveRoomId(roomId);
              }
              setActiveTab('chats');
              setOpenVoicePanelKey((k) => k + 1);
            }}
            onDecline={() => {
              void voice.declineIncomingCall();
              setExternalVoiceInvite(null);
            }}
          />
        )}
    </AppShell>
  );
}

export default App;
