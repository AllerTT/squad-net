import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Bot,
  Check,
  Gamepad2,
  Plus,
  RefreshCw,
  Send,
  Sparkles,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { DEFAULT_GAMES_COL_ORDER, getAppConfig, saveAppConfig } from '../../lib/appConfig';
import { computeSharedGames } from '../../lib/sharedGames';
import { renderAiRichText } from '../../lib/aiMarkup';
import { supabase } from '../../lib/supabase';
import {
  canCreateManualChallenge,
  getActivePurchaseByCategory,
} from '../../lib/shopCatalog';
import { chatService } from '../../services/chatService';
import { friendsService } from '../../services/friendsService';
import {
  gamesAiService,
  type GeneratedChallenge,
} from '../../services/gamesAiService';
import { shopService } from '../../services/shopService';
import type {
  Bet,
  DailyCoopGame,
  Mission,
  Profile,
  RoomWithMeta,
  UserGame,
} from '../../types/domain';
import { CreateBetModal } from './CreateBetModal';
import { GaussBadge } from '../common/GaussBadge';

export interface GamesAiViewProps {
  currentUserId: string;
  currentUserProfile?: Profile | null;
  activeRoomId?: string | null;
  purchasesRefreshKey?: number;
  onBalanceChange?: () => void;
}

interface AdvisorMessage {
  id: string;
  role: 'user' | 'ai';
  text: string;
}

type RecipientPickerAction =
  | { kind: 'game_invite'; gameTitle: string }
  | { kind: 'daily_coop'; gameTitle: string }
  | { kind: 'challenge'; challenge: GeneratedChallenge; gameTitle: string }
  | { kind: 'ai_event' };

const FALLBACK_DAILY_COOP_COVER_URL =
  'https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/1966720/header.jpg';

export function GamesAiView({
  currentUserId,
  currentUserProfile,
  activeRoomId = null,
  purchasesRefreshKey = 0,
  onBalanceChange,
}: GamesAiViewProps) {
  const [profiles, setProfiles] = useState<Profile[]>([]);
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [companyGames, setCompanyGames] = useState<UserGame[]>([]);
  const [dailyCoop, setDailyCoop] = useState<DailyCoopGame | null>(null);
  const [coopVoted, setCoopVoted] = useState(false);
  const [missions, setMissions] = useState<Mission[]>([]);
  const [bets, setBets] = useState<Bet[]>([]);
  const [rooms, setRooms] = useState<RoomWithMeta[]>([]);
  const [friends, setFriends] = useState<Profile[]>([]);
  const [recipientPicker, setRecipientPicker] =
    useState<RecipientPickerAction | null>(null);

  const [manualGameTitle, setManualGameTitle] = useState('');
  const [steamIdInput, setSteamIdInput] = useState(
    currentUserProfile?.steam_id ?? '',
  );
  const [showAddGame, setShowAddGame] = useState(false);

  // Challenge generator state
  const [challengeGame, setChallengeGame] = useState('Lethal Company');
  const [challengePlayers, setChallengePlayers] = useState(4);
  const [challengeConditions, setChallengeConditions] = useState(
    'Без фонариков, квота 600+',
  );
  const [generatedChallenge, setGeneratedChallenge] =
    useState<GeneratedChallenge | null>(null);
  const [hasSelfChallengePass, setHasSelfChallengePass] = useState(false);
  const [showManualChallenge, setShowManualChallenge] = useState(false);
  const [manualChallengeTitle, setManualChallengeTitle] = useState('');
  const [manualChallengeDesc, setManualChallengeDesc] = useState('');
  const [lastManualChallengeAtMs, setLastManualChallengeAtMs] = useState<number | null>(() => {
    try {
      const raw = localStorage.getItem(`squad_net_manual_challenge_${currentUserId}`);
      const parsed = raw ? Number(raw) : NaN;
      return Number.isFinite(parsed) ? parsed : null;
    } catch {
      return null;
    }
  });

  // Advisor chat state
  const [advisorPrompt, setAdvisorPrompt] = useState('');
  const [advisorMessages, setAdvisorMessages] = useState<AdvisorMessage[]>([
    {
      id: 'init-1',
      role: 'ai',
      text: 'Готов подобрать кооп-игру на вечер или придумать тактику под ваш отряд. Спрашивай!',
    },
  ]);

  // Loading & feedback states
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isBetModalOpen, setIsBetModalOpen] = useState(false);
  const [gamesColOrder, setGamesColOrder] = useState<string[]>(
    () => getAppConfig().gamesColOrder,
  );
  const [enableDragLayout, setEnableDragLayout] = useState<boolean>(
    () => getAppConfig().enableDragLayout,
  );
  const [draggedGamesCol, setDraggedGamesCol] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => {
      const cfg = getAppConfig();
      setGamesColOrder(cfg.gamesColOrder);
      setEnableDragLayout(cfg.enableDragLayout);
    };
    window.addEventListener('squad:app-config-changed', sync);
    return () => window.removeEventListener('squad:app-config-changed', sync);
  }, []);

  const effectiveGamesOrder = enableDragLayout
    ? gamesColOrder
    : [...DEFAULT_GAMES_COL_ORDER];

  const reorderGamesCol = (targetId: string) => {
    if (!draggedGamesCol || draggedGamesCol === targetId) return;
    const next = [...gamesColOrder];
    const fromIdx = next.indexOf(draggedGamesCol);
    const toIdx = next.indexOf(targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    next.splice(fromIdx, 1);
    next.splice(toIdx, 0, draggedGamesCol);
    setGamesColOrder(next);
    setDraggedGamesCol(null);
    void saveAppConfig({ gamesColOrder: next });
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setErrorMessage(null);
    try {
      const [profs, games, coop, miss, betList, roomList, friendships, myPurchases] =
        await Promise.all([
          gamesAiService.listSquadProfiles(),
          gamesAiService.listCompanyGames(),
          gamesAiService.getDailyCoopGame(),
          gamesAiService.listMissions(),
          gamesAiService.listBets(),
          chatService.listRooms(currentUserId).catch(() => []),
          friendsService.listFriends(currentUserId).catch(() => []),
          shopService.listMyActivePurchases(currentUserId).catch(() => []),
        ]);
      setHasSelfChallengePass(
        Boolean(getActivePurchaseByCategory(myPurchases, 'self_challenge_pass')),
      );
      const acceptedFriends = friendships
        .filter((f) => f.status === 'accepted')
        .map((f) =>
          f.requester_id === currentUserId ? f.addressee : f.requester,
        )
        .filter((p): p is Profile => Boolean(p));
      const allowedFilterIds = new Set([
        currentUserId,
        ...acceptedFriends.map((f) => f.id),
      ]);

      setProfiles(profs);
      setFriends(acceptedFriends);
      setSelectedUserIds((prev) => {
        const filteredPrev = prev.filter((id) => allowedFilterIds.has(id));
        return filteredPrev.length > 0
          ? filteredPrev
          : Array.from(allowedFilterIds);
      });
      setCompanyGames(games);
      setDailyCoop(coop);
      setMissions(miss);
      setBets(betList);
      setRooms(roomList);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Не удалось загрузить данные Игр и ИИ',
      );
    } finally {
      setLoading(false);
    }
  }, [currentUserId]);

  useEffect(() => {
    void loadAll();
  }, [loadAll, purchasesRefreshKey]);

  useEffect(() => {
    if (!supabase || !currentUserId) return;
    const channel = supabase
      .channel(`games-ai-sync:${currentUserId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'friendships' },
        () => {
          void loadAll();
        },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'user_games' },
        () => {
          void loadAll();
        },
      )
      .subscribe();

    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [currentUserId, loadAll]);

  const sharedGames = useMemo(
    () => computeSharedGames(companyGames, selectedUserIds),
    [companyGames, selectedUserIds],
  );

  useEffect(() => {
    if (sharedGames.length > 0 && challengeGame === 'Lethal Company') {
      setChallengeGame(sharedGames[0].title);
    }
  }, [sharedGames, challengeGame]);

  const toggleUserFilter = (uid: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid],
    );
  };

  const handleAddManualGame = async (e: FormEvent) => {
    e.preventDefault();
    if (!manualGameTitle.trim()) return;
    setBusyAction('add-game');
    setErrorMessage(null);
    try {
      const added = await gamesAiService.addManualGame(
        currentUserId,
        manualGameTitle,
      );
      setCompanyGames((prev) => [added, ...prev]);
      setManualGameTitle('');
      setStatusMessage(`Игра «${added.title}» добавлена в библиотеку`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка добавления');
    } finally {
      setBusyAction(null);
    }
  };

  const handleRemoveGame = async (gameId: string, title: string) => {
    setBusyAction(`remove-game-${gameId}`);
    setErrorMessage(null);
    try {
      await gamesAiService.removeGame(gameId);
      setCompanyGames((prev) => prev.filter((g) => g.id !== gameId));
      setStatusMessage(`Игра «${title}» удалена из библиотеки`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Ошибка удаления');
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncSteam = async () => {
    if (!steamIdInput.trim()) {
      setErrorMessage('Введите 17-значный SteamID64');
      return;
    }
    setBusyAction('sync-steam');
    setErrorMessage(null);
    try {
      const synced = await gamesAiService.syncSteamGames(
        currentUserId,
        steamIdInput,
      );
      await loadAll();
      setStatusMessage(`Синхронизировано игр из Steam: ${synced.length}`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Ошибка синхронизации Steam',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSelectRecipient = async (
    target:
      | { type: 'room'; room: RoomWithMeta }
      | { type: 'friend'; friend: Profile },
  ) => {
    if (!recipientPicker) return;
    const action = recipientPicker;
    setBusyAction('recipient-action');
    setErrorMessage(null);
    try {
      let targetRoomId: string;
      let targetLabel: string;

      if (target.type === 'room') {
        targetRoomId = target.room.id;
        targetLabel = `#${target.room.name || 'комната'}`;
      } else {
        const dmRoom = await chatService.openOrCreateDm(
          currentUserId,
          target.friend.id,
        );
        targetRoomId = dmRoom.id;
        targetLabel = `@${target.friend.handle}`;
      }

      if (action.kind === 'game_invite' || action.kind === 'daily_coop') {
        await chatService.sendMessage({
          roomId: targetRoomId,
          senderId: currentUserId,
          content: `Зовёт отряд в ${action.gameTitle}!`,
          messageType: 'text',
          metadata: {
            kind: 'game_invite',
            game_title: action.gameTitle,
            max_players: Math.max(2, selectedUserIds.length),
            responses: { [currentUserId]: 'join' },
          },
        });
        if (action.kind === 'daily_coop') {
          setCoopVoted(true);
        }
        setStatusMessage(
          `Приглашение в «${action.gameTitle}» отправлено в ${targetLabel}`,
        );
      } else if (action.kind === 'challenge') {
        await chatService.sendMessage({
          roomId: targetRoomId,
          senderId: currentUserId,
          content: `[ЧЕЛЛЕНДЖ // ${action.challenge.difficulty.toUpperCase()}] «${action.challenge.title}» (${action.gameTitle}): ${action.challenge.description}`,
          messageType: 'system',
          metadata: {
            kind: 'ai_challenge',
            title: action.challenge.title,
            difficulty: action.challenge.difficulty,
            game: action.gameTitle,
          },
        });
        setStatusMessage(
          `Челлендж «${action.challenge.title}» отправлен в ${targetLabel}`,
        );
      } else if (action.kind === 'ai_event') {
        const res = await gamesAiService.generateAiEventAndMissions(
          targetRoomId,
        );
        setMissions((prev) => [...res.missions, ...prev]);
        setStatusMessage(
          `Событие «${res.title}» создано и отправлено в ${targetLabel}`,
        );
      }

      setRecipientPicker(null);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Не удалось выполнить отправку',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleInviteToPlay = (gameTitle: string) => {
    setRecipientPicker({ kind: 'game_invite', gameTitle });
  };

  const handleGenerateDailyCoop = async () => {
    setBusyAction('daily-coop');
    setErrorMessage(null);
    try {
      const next = await gamesAiService.generateDailyCoopGame();
      setDailyCoop(next);
      setCoopVoted(false);
      setStatusMessage(`ИИ выбрал игру дня: ${next.title}`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Не удалось обновить кооп-игру дня',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleAskAdvisor = async (e: FormEvent) => {
    e.preventDefault();
    const prompt = advisorPrompt.trim();
    if (!prompt) return;

    const userMsg: AdvisorMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: prompt,
    };
    setAdvisorMessages((prev) => [...prev, userMsg]);
    setAdvisorPrompt('');
    setBusyAction('advisor');
    setErrorMessage(null);

    try {
      const reply = await gamesAiService.askAdvisor(
        prompt,
        sharedGames.map((g) => g.title),
      );
      setAdvisorMessages((prev) => [
        ...prev,
        { id: `ai-${Date.now()}`, role: 'ai', text: reply },
      ]);
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : 'ИИ-советник временно недоступен';
      setAdvisorMessages((prev) => [
        ...prev,
        { id: `ai-err-${Date.now()}`, role: 'ai', text: `[ОШИБКА] ${msg}` },
      ]);
    } finally {
      setBusyAction(null);
    }
  };

  const handleCreateManualChallenge = (e: FormEvent) => {
    e.preventDefault();
    const check = canCreateManualChallenge(
      hasSelfChallengePass,
      lastManualChallengeAtMs,
    );
    if (!check.allowed) {
      setErrorMessage(check.reason ?? 'Ручной челлендж недоступен');
      return;
    }
    const title = manualChallengeTitle.trim();
    const description = manualChallengeDesc.trim();
    if (!title || !description) {
      setErrorMessage('Заполните название и условия челленджа');
      return;
    }
    const now = Date.now();
    setGeneratedChallenge({
      title,
      description,
      difficulty: 'свой',
    });
    setLastManualChallengeAtMs(now);
    try {
      localStorage.setItem(`squad_net_manual_challenge_${currentUserId}`, String(now));
    } catch {
      // Ignore storage errors
    }
    setManualChallengeTitle('');
    setManualChallengeDesc('');
    setShowManualChallenge(false);
    setStatusMessage(`Свой челлендж «${title}» создан!`);
  };

  const handleGenerateChallenge = async () => {
    setBusyAction('challenge');
    setErrorMessage(null);
    try {
      const ch = await gamesAiService.generateChallenge(
        challengeGame,
        challengePlayers,
        challengeConditions,
      );
      setGeneratedChallenge(ch);
    } catch (err) {
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Не удалось сгенерировать челлендж',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSendChallengeToChat = () => {
    if (!generatedChallenge) return;
    setRecipientPicker({
      kind: 'challenge',
      challenge: generatedChallenge,
      gameTitle: challengeGame,
    });
  };

  const handleGenerateEvent = () => {
    setRecipientPicker({ kind: 'ai_event' });
  };

  const handleVoteMission = async (missionId: string, approve: boolean) => {
    const existing = missions.find((m) => m.id === missionId);
    if (existing?.reward_claimed || existing?.completed_at) return;

    setBusyAction(`mission-${missionId}`);
    setErrorMessage(null);
    try {
      const updated = await gamesAiService.voteMission(missionId, approve);
      setMissions((prev) =>
        prev.map((m) => (m.id === missionId ? updated : m)),
      );
      if (updated.reward_claimed || updated.completed_at) {
        onBalanceChange?.();
        setStatusMessage(
          `Миссия выполнена! Награда +${updated.reward_pts} PTS начислена`,
        );
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Ошибка обновления миссии',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleAcceptBet = async (betId: string) => {
    setBusyAction(`bet-${betId}`);
    setErrorMessage(null);
    try {
      const updated = await gamesAiService.acceptBet(betId);
      setBets((prev) => prev.map((b) => (b.id === betId ? updated : b)));
      onBalanceChange?.();
      setStatusMessage('Ставка принята! PTS заморожены в эскроу');
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Не удалось принять ставку',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const handleSettleBet = async (betId: string, winnerId: string | null) => {
    setBusyAction(`bet-${betId}`);
    setErrorMessage(null);
    try {
      await gamesAiService.settleBet(betId, winnerId);
      const refreshed = await gamesAiService.listBets();
      setBets(refreshed);
      onBalanceChange?.();
      setStatusMessage(
        winnerId ? 'Пари закрыто, выигрыш начислен!' : 'Средства возвращены',
      );
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Не удалось закрыть пари',
      );
    } finally {
      setBusyAction(null);
    }
  };

  const profileById = useMemo(
    () => new Map(profiles.map((p) => [p.id, p])),
    [profiles],
  );

  const squadFilterProfiles = useMemo(() => {
    const friendIds = new Set(friends.map((f) => f.id));
    const seen = new Set<string>();
    const list: Profile[] = [];
    for (const p of [
      ...(currentUserProfile ? [currentUserProfile] : []),
      ...profiles,
      ...friends,
    ]) {
      if ((p.id === currentUserId || friendIds.has(p.id)) && !seen.has(p.id)) {
        seen.add(p.id);
        list.push(p);
      }
    }
    return list;
  }, [currentUserId, currentUserProfile, friends, profiles]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-[#141417] text-[#F4F4F5]">
      {(statusMessage || errorMessage) && (
        <div
          className={`flex items-center justify-between border-b px-4 py-2 font-mono text-xs ${
            errorMessage
              ? 'border-red-500/40 bg-red-500/10 text-red-300'
              : 'border-[#84CC16]/40 bg-[#84CC16]/10 text-[#84CC16]'
          }`}
        >
          <span>{errorMessage ?? statusMessage}</span>
          <button
            type="button"
            onClick={() => {
              setErrorMessage(null);
              setStatusMessage(null);
            }}
            className="ml-3 text-[#A1A1AA] hover:text-[#F4F4F5]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto lg:overflow-hidden p-3 lg:p-4 lg:grid-cols-3">
        {/* COLUMN: SHARED GAMES */}
        <section
          draggable={enableDragLayout}
          onDragStart={() => {
            if (enableDragLayout) setDraggedGamesCol('shared');
          }}
          onDragOver={(e) => {
            if (enableDragLayout && draggedGamesCol && draggedGamesCol !== 'shared') e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (enableDragLayout) reorderGamesCol('shared');
          }}
          onDragEnd={() => setDraggedGamesCol(null)}
          style={{ order: effectiveGamesOrder.indexOf('shared') }}
          className="flex h-full min-h-0 min-w-0 flex-col overflow-y-auto border border-[#2E2E34] bg-[#18181B]"
        >
          <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-3">
            <div>
              <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#F4F4F5]">
                ОБЩИЕ ИГРЫ
              </h2>
              <p className="mt-0.5 font-mono text-[11px] text-[#A1A1AA]">
                ОТРЯД ОНЛАЙН ({selectedUserIds.length}/{squadFilterProfiles.length})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddGame((v) => !v)}
              className="flex items-center gap-1 border border-[#2E2E34] bg-[#242429] px-2 py-1 font-mono text-[11px] font-bold text-[#84CC16] hover:border-[#84CC16]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>ИГРЫ</span>
            </button>
          </div>

          {squadFilterProfiles.length > 0 && (
            <div className="flex flex-wrap gap-1.5 border-b border-[#2E2E34] px-3 py-2">
              {squadFilterProfiles.map((prof) => {
                const active = selectedUserIds.includes(prof.id);
                return (
                  <button
                    key={prof.id}
                    type="button"
                    onClick={() => toggleUserFilter(prof.id)}
                    className={`border px-2 py-0.5 font-mono text-[10px] transition-colors ${
                      active
                        ? 'border-[#84CC16] bg-[#84CC16]/15 text-[#84CC16]'
                        : 'border-[#2E2E34] bg-[#242429] text-[#71717A]'
                    }`}
                  >
                    @{prof.handle}
                  </button>
                );
              })}
            </div>
          )}

          {showAddGame && (
            <div className="space-y-2 border-b border-[#2E2E34] bg-[#1E1E22]/60 p-3">
              <form onSubmit={handleAddManualGame} className="flex gap-2">
                <input
                  type="text"
                  value={manualGameTitle}
                  onChange={(e) => setManualGameTitle(e.target.value)}
                  placeholder="Добавить игру вручную..."
                  className="min-w-0 flex-1 border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={busyAction === 'add-game'}
                  className="border border-[#84CC16] bg-[#84CC16] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#141417]"
                >
                  +
                </button>
              </form>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={steamIdInput}
                  onChange={(e) => setSteamIdInput(e.target.value)}
                  placeholder="SteamID64 (17 цифр)"
                  className="min-w-0 flex-1 border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 font-mono text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#FB923C] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={handleSyncSteam}
                  disabled={busyAction === 'sync-steam'}
                  className="border border-[#FB923C] bg-[#242429] px-2.5 py-1.5 font-mono text-[11px] font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417]"
                >
                  {busyAction === 'sync-steam' ? 'СИНК...' : 'STEAM'}
                </button>
              </div>
            </div>
          )}

          <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
            {loading ? (
              <div className="py-8 text-center font-mono text-xs text-[#71717A]">
                ЗАГРУЗКА БИБЛИОТЕКИ...
              </div>
            ) : sharedGames.length === 0 ? (
              <div className="border border-dashed border-[#2E2E34] p-4 text-center font-mono text-xs text-[#71717A]">
                Нет общих игр. Добавьте игры вручную или через SteamID64.
              </div>
            ) : (
              sharedGames.map((game) => {
                const ownGame = companyGames.find(
                  (g) =>
                    g.user_id === currentUserId &&
                    g.title.trim().toLowerCase() === game.normalizedTitle &&
                    g.platform !== 'Steam',
                );
                return (
                <div
                  key={game.normalizedTitle}
                  className="border border-[#2E2E34] bg-[#242429] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <div className="flex h-10 w-16 shrink-0 items-center justify-center overflow-hidden border border-[#2E2E34] bg-[#18181B] text-[#FB923C]">
                        {game.cover_url || game.steam_appid ? (
                          <img
                            src={
                              game.cover_url ||
                              `https://shared.fastly.steamstatic.com/store_item_assets/steam/apps/${game.steam_appid}/capsule_184x69.jpg`
                            }
                            alt={game.title}
                            className="h-full w-full object-cover"
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                            }}
                          />
                        ) : (
                          <Gamepad2 className="h-5 w-5" />
                        )}
                      </div>
                      <div className="min-w-0">
                        <div className="truncate font-mono text-sm font-bold text-[#F4F4F5]">
                          {game.title}
                        </div>
                        <span
                          className={`mt-0.5 inline-block px-1.5 py-0.5 font-mono text-[10px] font-bold ${
                            game.ownedByAll
                              ? 'bg-[#84CC16] text-[#141417]'
                              : 'bg-[#18181B] text-[#A1A1AA]'
                          }`}
                        >
                          {game.ownerCount}/{game.totalSelected} ЕСТЬ
                        </span>
                      </div>
                    </div>
                    {ownGame && (
                      <button
                        type="button"
                        disabled={busyAction === `remove-game-${ownGame.id}`}
                        onClick={() => void handleRemoveGame(ownGame.id, ownGame.title)}
                        title="Удалить игру"
                        aria-label={`Удалить ${ownGame.title}`}
                        className="shrink-0 border border-[#2E2E34] bg-[#18181B] px-1.5 py-0.5 font-mono text-[10px] text-[#A1A1AA] hover:border-red-500 hover:text-red-400 disabled:opacity-50"
                      >
                        [ × ]
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busyAction === `invite-${game.title}`}
                    onClick={() => handleInviteToPlay(game.title)}
                    className="mt-2.5 w-full border border-[#FB923C] bg-[#FB923C] py-1.5 font-mono text-xs font-bold tracking-wider text-[#141417] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    [ ПОЗВАТЬ ИГРАТЬ ]
                  </button>
                </div>
                );
              })
            )}
          </div>
        </section>

        {/* CENTER COLUMN: DAILY CO-OP + AI ADVISOR */}
        <div
          draggable={enableDragLayout}
          onDragStart={() => {
            if (enableDragLayout) setDraggedGamesCol('coop_ai');
          }}
          onDragOver={(e) => {
            if (enableDragLayout && draggedGamesCol && draggedGamesCol !== 'coop_ai') e.preventDefault();
          }}
          onDrop={(e) => {
            e.preventDefault();
            if (enableDragLayout) reorderGamesCol('coop_ai');
          }}
          onDragEnd={() => setDraggedGamesCol(null)}
          style={{ order: effectiveGamesOrder.indexOf('coop_ai') }}
          className="flex h-full min-h-0 min-w-0 flex-col gap-4 overflow-y-auto"
        >
          {/* AI CO-OP GAME OF THE DAY */}
          <section className="border border-[#2E2E34] bg-[#18181B]">
            <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-3">
              <div className="flex items-center gap-2">
                <GaussBadge />
                <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#F4F4F5]">
                  КООП-ИГРА ДНЯ
                </h2>
              </div>
              <button
                type="button"
                onClick={handleGenerateDailyCoop}
                disabled={busyAction === 'daily-coop'}
                title="Сгенерировать новую игру дня"
                className="flex items-center gap-1 font-mono text-[10px] text-[#A1A1AA] hover:text-[#84CC16]"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${busyAction === 'daily-coop' ? 'animate-spin' : ''}`}
                />
                <span>ОБНОВИТЬ</span>
              </button>
            </div>

            <div className="p-4">
              <div className="relative mb-3 flex h-32 flex-col justify-end overflow-hidden border border-[#2E2E34] bg-gradient-to-br from-[#242429] via-[#1E1E22] to-[#FB923C]/20 p-3">
                {(() => {
                  const dailyCoopCover = dailyCoop
                    ? dailyCoop.cover_url ||
                      dailyCoop.image_url ||
                      (dailyCoop.title.toLowerCase().includes('lethal company')
                        ? FALLBACK_DAILY_COOP_COVER_URL
                        : null)
                    : FALLBACK_DAILY_COOP_COVER_URL;
                  return dailyCoopCover ? (
                    <img
                      src={dailyCoopCover}
                      alt={dailyCoop?.title ?? 'Lethal Company'}
                      onError={(e) => {
                        e.currentTarget.style.display = 'none';
                      }}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                  ) : null;
                })()}
                <div className="absolute inset-0 bg-gradient-to-t from-[#141417]/95 via-[#141417]/45 to-transparent" />
                <div className="relative z-10 font-mono text-[10px] uppercase tracking-wider text-[#FB923C]">
                  {dailyCoop?.genre ?? 'КООПЕРАТИВ'} • ДО{' '}
                  {dailyCoop?.max_players ?? 4} ИГРОКОВ
                </div>
                <div className="relative z-10 font-mono text-lg font-bold uppercase text-[#F4F4F5]">
                  {dailyCoop?.title ?? 'Lethal Company'}
                </div>
              </div>

              <div className="mb-3 flex items-start justify-between gap-3">
                <p className="text-xs leading-relaxed text-[#A1A1AA]">
                  {dailyCoop?.description ??
                    'Идеальный хаос на вечер для компании из 4 игроков: высокая синергия в войсе и быстрые раунды.'}
                </p>
                <span className="shrink-0 border border-[#2E2E34] bg-[#242429] px-2 py-1 font-mono text-[10px] font-bold text-[#F4F4F5]">
                  {coopVoted ? 'ГОЛОС УЧТЁН' : 'ГОЛОСОВАНИЕ'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => {
                  setRecipientPicker({
                    kind: 'daily_coop',
                    gameTitle: dailyCoop?.title ?? 'Lethal Company',
                  });
                }}
                className="w-full border border-[#84CC16] bg-[#84CC16] py-2 font-mono text-xs font-bold tracking-wider text-[#141417] transition-opacity hover:opacity-90"
              >
                [ ЗАПУСТИТЬ / ГОЛОСОВАТЬ ]
              </button>
            </div>
          </section>

          {/* AI GAME ADVISOR */}
          <section className="flex min-h-[280px] flex-1 flex-col border border-[#2E2E34] bg-[#18181B]">
            <div className="flex items-center gap-2 border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-3">
              <Bot className="h-4 w-4 text-[#FACC15]" />
              <GaussBadge subtitle="СОВЕТНИК" />
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
              {advisorMessages.map((msg) => (
                <div
                  key={msg.id}
                  className={`border p-2.5 text-xs leading-relaxed ${
                    msg.role === 'ai'
                      ? 'border-[#FACC15]/35 bg-[#242429] text-[#F4F4F5]'
                      : 'border-[#2E2E34] bg-[#1E1E22] text-[#A1A1AA]'
                  }`}
                >
                  <div
                    className={`mb-1 font-mono text-[10px] font-bold ${
                      msg.role === 'ai' ? 'text-[#FACC15]' : 'text-[#A1A1AA]'
                    }`}
                  >
                    {msg.role === 'ai' ? <GaussBadge /> : 'ВЫ:'}
                  </div>
                  <div>
                    {msg.role === 'ai' ? renderAiRichText(msg.text, msg.id) : msg.text}
                  </div>
                </div>
              ))}
            </div>

            <form
              onSubmit={handleAskAdvisor}
              className="flex gap-2 border-t border-[#2E2E34] bg-[#1E1E22] p-3"
            >
              <input
                type="text"
                value={advisorPrompt}
                onChange={(e) => setAdvisorPrompt(e.target.value)}
                placeholder="Спросить Гаусса..."
                className="min-w-0 flex-1 border border-[#2E2E34] bg-[#141417] px-3 py-1.5 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
              />
              <button
                type="submit"
                disabled={busyAction === 'advisor'}
                className="flex items-center gap-1 border border-[#2E2E34] bg-[#242429] px-3 py-1.5 font-mono text-xs font-bold text-[#F4F4F5] hover:border-[#84CC16] hover:text-[#84CC16] disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                <span>[ ОТПРАВИТЬ ]</span>
              </button>
            </form>
          </section>
        </div>

          {/* RIGHT COLUMN: CHALLENGE GENERATOR + SECRET MISSIONS & MINI-BETS */}
          <div
            draggable={enableDragLayout}
            onDragStart={() => {
              if (enableDragLayout) setDraggedGamesCol('challenges_bets');
            }}
            onDragOver={(e) => {
              if (enableDragLayout && draggedGamesCol && draggedGamesCol !== 'challenges_bets') e.preventDefault();
            }}
            onDrop={(e) => {
              e.preventDefault();
              if (enableDragLayout) reorderGamesCol('challenges_bets');
            }}
            onDragEnd={() => setDraggedGamesCol(null)}
            style={{ order: effectiveGamesOrder.indexOf('challenges_bets') }}
            className="flex h-full min-h-0 min-w-0 flex-col gap-4 overflow-y-auto"
          >
          {/* AI CHALLENGE GENERATOR */}
          <section className="border border-[#2E2E34] bg-[#18181B]">
            <div className="flex items-center justify-between gap-2 border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#FB923C]" />
                <GaussBadge />
                <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#F4F4F5]">
                  ГЕНЕРАТОР ЧЕЛЛЕНДЖЕЙ
                </h2>
              </div>
              {hasSelfChallengePass && (
                <button
                  type="button"
                  onClick={() => setShowManualChallenge((v) => !v)}
                  className="border border-[#84CC16] bg-[#84CC16]/15 px-2 py-0.5 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417]"
                >
                  {showManualChallenge ? '[ СКРЫТЬ ]' : '[ + СВОЙ ЧЕЛЛЕНДЖ ]'}
                </button>
              )}
            </div>

            {showManualChallenge && hasSelfChallengePass && (
              <form
                onSubmit={handleCreateManualChallenge}
                className="space-y-2 border-b border-[#2E2E34] bg-[#1E1E22]/70 p-4"
              >
                <div className="font-mono text-[10px] font-bold uppercase text-[#84CC16]">
                  РУЧНОЙ ЧЕЛЛЕНДЖ (ПРОПУСК 24Ч // КУЛДАУН 15 МИН)
                </div>
                <input
                  type="text"
                  value={manualChallengeTitle}
                  onChange={(e) => setManualChallengeTitle(e.target.value)}
                  placeholder="Название челленджа..."
                  className="w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                />
                <input
                  type="text"
                  value={manualChallengeDesc}
                  onChange={(e) => setManualChallengeDesc(e.target.value)}
                  placeholder="Условия и цель..."
                  className="w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 text-xs text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
                />
                <button
                  type="submit"
                  className="w-full border border-[#84CC16] bg-[#84CC16] py-1.5 font-mono text-xs font-bold text-[#141417]"
                >
                  [ СОЗДАТЬ БЕЗ ИИ ]
                </button>
              </form>
            )}

            <div className="space-y-3 p-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <div className="sm:col-span-2">
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#A1A1AA]">
                    ИГРА:
                  </label>
                  <input
                    type="text"
                    value={challengeGame}
                    onChange={(e) => setChallengeGame(e.target.value)}
                    className="w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus:border-[#FB923C] focus:outline-none"
                  />
                </div>
                <div>
                  <label className="mb-1 block font-mono text-[10px] uppercase text-[#A1A1AA]">
                    ИГРОКИ:
                  </label>
                  <select
                    value={challengePlayers}
                    onChange={(e) =>
                      setChallengePlayers(Number(e.target.value))
                    }
                    className="w-full border border-[#2E2E34] bg-[#141417] px-2 py-1.5 font-mono text-xs text-[#F4F4F5] focus:border-[#FB923C] focus:outline-none"
                  >
                    {[2, 3, 4, 5, 6].map((n) => (
                      <option key={n} value={n}>
                        {n}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="mb-1 block font-mono text-[10px] uppercase text-[#A1A1AA]">
                  ОСОБЫЕ УСЛОВИЯ:
                </label>
                <input
                  type="text"
                  value={challengeConditions}
                  onChange={(e) => setChallengeConditions(e.target.value)}
                  className="w-full border border-[#2E2E34] bg-[#141417] px-2.5 py-1.5 text-xs text-[#F4F4F5] focus:border-[#FB923C] focus:outline-none"
                />
              </div>

              <button
                type="button"
                onClick={handleGenerateChallenge}
                disabled={busyAction === 'challenge'}
                className="w-full border border-[#FB923C] bg-[#FB923C] py-2 font-mono text-xs font-bold tracking-wider text-[#141417] transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {busyAction === 'challenge'
                  ? '[ ГЕНЕРАЦИЯ... ]'
                  : '[ СГЕНЕРИРОВАТЬ ]'}
              </button>

              <div className="border border-[#2E2E34] bg-[#242429] p-3 font-mono text-xs leading-relaxed text-[#F4F4F5]">
                {generatedChallenge ? (
                  <>
                    <div className="mb-1 flex items-center justify-between text-[#FB923C]">
                      <span className="font-bold">
                        ЧЕЛЛЕНДЖ: «{generatedChallenge.title}»
                      </span>
                      <span className="text-[10px]">
                        [{generatedChallenge.difficulty.toUpperCase()}]
                      </span>
                    </div>
                    <p className="font-sans text-xs text-[#A1A1AA]">
                      {generatedChallenge.description}
                    </p>
                    <button
                      type="button"
                      disabled={busyAction === 'recipient-action'}
                      onClick={handleSendChallengeToChat}
                      className="mt-2.5 border border-[#84CC16] bg-[#18181B] px-2.5 py-1 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417] disabled:opacity-50"
                    >
                      [ В ЧАТ ]
                    </button>
                  </>
                ) : (
                  <p className="text-[#A1A1AA]">
                    ЧЕЛЛЕНДЖ: «СЛЕПЫЕ МАРОДЁРЫ» — войдите в комплекс без
                    фонариков; один игрок остаётся оператором радара на корабле.
                  </p>
                )}
              </div>
            </div>
          </section>

          {/* AI SECRET MISSIONS & MINI-BETS */}
          <section className="flex flex-1 flex-col border border-[#2E2E34] bg-[#18181B]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-3">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-[#84CC16]" />
                <h2 className="font-mono text-xs font-bold uppercase tracking-wider text-[#F4F4F5]">
                  ТАЙНЫЕ МИССИИ И МИНИ-ПАРИ
                </h2>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={handleGenerateEvent}
                  disabled={busyAction === 'ai-event'}
                  className="border border-[#FACC15]/50 bg-[#FACC15]/10 px-2 py-1 font-mono text-[10px] font-bold text-[#FACC15] hover:border-[#FACC15] hover:bg-[#FACC15] hover:text-[#141417]"
                >
                  [ + СОБЫТИЕ ГАУССА ]
                </button>
                <button
                  type="button"
                  onClick={() => setIsBetModalOpen(true)}
                  className="border border-[#FB923C] bg-[#FB923C]/15 px-2 py-1 font-mono text-[10px] font-bold text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417]"
                >
                  [ + МИНИ-ПАРИ ]
                </button>
              </div>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto p-3">
              {missions.map((mission) => {
                const done = Boolean(mission.reward_claimed || mission.completed_at);
                return (
                  <div
                    key={mission.id}
                    className="flex items-center justify-between gap-2 border border-[#2E2E34] bg-[#242429] p-2.5"
                  >
                    <div className="min-w-0">
                      <div className="font-mono text-[10px] uppercase text-[#FB923C]">
                        ТАЙНАЯ МИССИЯ (+{mission.reward_pts} PTS)
                      </div>
                      <div className="truncate text-xs font-medium text-[#F4F4F5]">
                        {mission.title}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={done || busyAction === `mission-${mission.id}`}
                      onClick={() => handleVoteMission(mission.id, true)}
                      className={`shrink-0 px-2 py-1 font-mono text-[10px] font-bold ${
                        done
                          ? 'cursor-default bg-[#84CC16] text-[#141417]'
                          : 'border border-[#FB923C] text-[#FB923C] hover:bg-[#FB923C] hover:text-[#141417]'
                      }`}
                    >
                      {done ? 'ВЫПОЛНЕНО' : 'АКТИВНА'}
                    </button>
                  </div>
                );
              })}

              {bets.map((bet) => {
                const creator = profileById.get(bet.creator_id);
                const opponent = bet.opponent_id
                  ? profileById.get(bet.opponent_id)
                  : null;
                const canAccept =
                  bet.status === 'open' &&
                  bet.creator_id !== currentUserId &&
                  (!bet.opponent_id || bet.opponent_id === currentUserId);
                const isParticipant =
                  bet.creator_id === currentUserId ||
                  bet.opponent_id === currentUserId;

                return (
                  <div
                    key={bet.id}
                    className="border border-[#2E2E34] bg-[#242429] p-2.5"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 font-mono text-[10px] uppercase text-[#84CC16]">
                          <Swords className="h-3 w-3" />
                          <span>МИНИ-ПАРИ • {bet.amount} PTS</span>
                        </div>
                        <div className="mt-0.5 text-xs font-medium text-[#F4F4F5]">
                          {bet.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1 font-mono text-[10px] text-[#71717A]">
                          <Users className="h-3 w-3" />
                          <span>
                            @{creator?.handle ?? 'игрок'} против{' '}
                            {opponent ? `@${opponent.handle}` : 'открыто'}
                          </span>
                        </div>
                      </div>

                      <span
                        className={`shrink-0 px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${
                          bet.status === 'open'
                            ? 'bg-[#84CC16] text-[#141417]'
                            : bet.status === 'accepted'
                              ? 'bg-[#FB923C] text-[#141417]'
                              : 'bg-[#18181B] text-[#71717A]'
                        }`}
                      >
                        {bet.status === 'open'
                          ? 'ОТКРЫТО'
                          : bet.status === 'accepted'
                            ? 'В ИГРЕ'
                            : bet.status === 'settled'
                              ? 'ЗАКРЫТО'
                              : 'ВОЗВРАТ'}
                      </span>
                    </div>

                    {(canAccept ||
                      (bet.status === 'accepted' && isParticipant) ||
                      (bet.status === 'open' &&
                        bet.creator_id === currentUserId)) && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {canAccept && (
                          <button
                            type="button"
                            disabled={busyAction === `bet-${bet.id}`}
                            onClick={() => handleAcceptBet(bet.id)}
                            className="border border-[#84CC16] bg-[#84CC16]/15 px-2 py-1 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417]"
                          >
                            [ ПРИНЯТЬ ({bet.amount} PTS) ]
                          </button>
                        )}
                        {bet.status === 'accepted' && isParticipant && (
                          <>
                            <button
                              type="button"
                              disabled={busyAction === `bet-${bet.id}`}
                              onClick={() =>
                                handleSettleBet(bet.id, currentUserId)
                              }
                              className="flex items-center gap-1 border border-[#84CC16] px-2 py-1 font-mono text-[10px] font-bold text-[#84CC16] hover:bg-[#84CC16] hover:text-[#141417]"
                            >
                              <Check className="h-3 w-3" />
                              <span>[ Я ПОБЕДИЛ ]</span>
                            </button>
                            {bet.opponent_id && (
                              <button
                                type="button"
                                disabled={busyAction === `bet-${bet.id}`}
                                onClick={() =>
                                  handleSettleBet(
                                    bet.id,
                                    bet.creator_id === currentUserId
                                      ? bet.opponent_id
                                      : bet.creator_id,
                                  )
                                }
                                className="border border-[#2E2E34] px-2 py-1 font-mono text-[10px] font-bold text-[#A1A1AA] hover:border-[#FB923C] hover:text-[#FB923C]"
                              >
                                [ ПОБЕДИЛ ОППОНЕНТ ]
                              </button>
                            )}
                          </>
                        )}
                        {bet.status === 'open' &&
                          bet.creator_id === currentUserId && (
                            <button
                              type="button"
                              disabled={busyAction === `bet-${bet.id}`}
                              onClick={() => handleSettleBet(bet.id, null)}
                              className="border border-[#2E2E34] px-2 py-1 font-mono text-[10px] font-bold text-[#A1A1AA] hover:text-[#F4F4F5]"
                            >
                              [ ОТМЕНИТЬ И ВЕРНУТЬ ]
                            </button>
                          )}
                      </div>
                    )}
                  </div>
                );
              })}

              {missions.length === 0 && bets.length === 0 && !loading && (
                <div className="border border-dashed border-[#2E2E34] p-4 text-center font-mono text-xs text-[#71717A]">
                  Пока нет активных миссий и мини-пари.
                </div>
              )}
            </div>
          </section>
          </div>
      </div>

      {recipientPicker && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <div className="w-full max-w-md border border-[#2E2E34] bg-[#18181B] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#1E1E22] px-4 py-3">
              <div className="min-w-0">
                <div className="font-mono text-[10px] uppercase tracking-wider text-[#FB923C]">
                  {recipientPicker.kind === 'ai_event'
                    ? 'КУДА ОТПРАВИТЬ СОБЫТИЕ ГАУССА'
                    : recipientPicker.kind === 'challenge'
                      ? 'КУДА ОТПРАВИТЬ ЧЕЛЛЕНДЖ'
                      : 'КУДА ОТПРАВИТЬ ИНВАЙТ'}
                </div>
                <div className="truncate font-mono text-xs font-bold text-[#F4F4F5]">
                  {recipientPicker.kind === 'ai_event'
                    ? 'Новое событие от Гаусса и тайные миссии'
                    : recipientPicker.kind === 'challenge'
                      ? `«${recipientPicker.challenge.title}»`
                      : `«${recipientPicker.gameTitle}»`}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRecipientPicker(null)}
                aria-label="Закрыть выбор получателя"
                className="text-[#A1A1AA] hover:text-[#F4F4F5]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-80 space-y-4 overflow-y-auto p-4">
              <div>
                <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#71717A]">
                  КОМНАТЫ
                </div>
                {rooms.filter((r) => r.type === 'group').length === 0 ? (
                  <p className="border border-dashed border-[#2E2E34] p-2.5 font-mono text-xs text-[#71717A]">
                    Нет доступных комнат
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {rooms
                      .filter((r) => r.type === 'group')
                      .map((room) => {
                        const isActive = room.id === activeRoomId;
                        const label = `#${room.name || 'комната'}`;
                        return (
                          <button
                            key={room.id}
                            type="button"
                            disabled={busyAction === 'recipient-action'}
                            onClick={() =>
                              void handleSelectRecipient({ type: 'room', room })
                            }
                            className={`flex w-full items-center justify-between border px-3 py-2 text-left font-mono text-xs transition-colors ${
                              isActive
                                ? 'border-[#84CC16] bg-[#84CC16]/10 text-[#84CC16]'
                                : 'border-[#2E2E34] bg-[#242429] text-[#F4F4F5] hover:border-[#84CC16]'
                            }`}
                          >
                            <span className="truncate font-bold">{label}</span>
                            {isActive && (
                              <span className="ml-2 shrink-0 bg-[#84CC16] px-1.5 py-0.5 text-[10px] font-bold text-[#141417]">
                                ТЕКУЩАЯ
                              </span>
                            )}
                          </button>
                        );
                      })}
                  </div>
                )}
              </div>

              <div>
                <div className="mb-2 font-mono text-[10px] font-bold uppercase tracking-wider text-[#71717A]">
                  ЛИЧНЫЕ ЧАТЫ
                </div>
                {friends.length === 0 ? (
                  <p className="border border-dashed border-[#2E2E34] p-2.5 font-mono text-xs text-[#71717A]">
                    Нет друзей для личной отправки
                  </p>
                ) : (
                  <div className="space-y-1.5">
                    {friends.map((friend) => (
                      <button
                        key={friend.id}
                        type="button"
                        disabled={busyAction === 'recipient-action'}
                        onClick={() =>
                          void handleSelectRecipient({ type: 'friend', friend })
                        }
                        className="flex w-full items-center justify-between border border-[#2E2E34] bg-[#242429] px-3 py-2 text-left font-mono text-xs text-[#F4F4F5] transition-colors hover:border-[#FB923C]"
                      >
                        <span className="font-bold text-[#FB923C]">
                          @{friend.handle}
                        </span>
                        <span className="ml-2 truncate text-[11px] text-[#A1A1AA]">
                          {friend.display_name}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      <CreateBetModal
        isOpen={isBetModalOpen}
        onClose={() => setIsBetModalOpen(false)}
        profiles={profiles}
        rooms={rooms}
        friends={friends}
        defaultRoomId={activeRoomId}
        currentUserId={currentUserId}
        userBalancePts={currentUserProfile?.pts_balance ?? 0}
        onSubmit={async ({
          opponentId,
          condition,
          amount,
          targetRoomId,
          targetFriendId,
        }) => {
          let resolvedRoomId = targetRoomId;
          if (!resolvedRoomId && targetFriendId) {
            const dmRoom = await chatService.openOrCreateDm(
              currentUserId,
              targetFriendId,
            );
            resolvedRoomId = dmRoom.id;
          }
          const created = await gamesAiService.createBet(
            resolvedRoomId,
            opponentId,
            condition,
            amount,
          );
          setBets((prev) => [created, ...prev]);
          onBalanceChange?.();
          setStatusMessage(`Мини-пари «${created.title}» создано!`);
        }}
      />
    </div>
  );
}
