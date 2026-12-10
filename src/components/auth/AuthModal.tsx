import { useState, type FormEvent } from 'react';
import { Lock, ShieldCheck, UserPlus, LogIn, Terminal } from 'lucide-react';
import {
  clearAuthSession,
  getAppConfig,
  saveAppConfig,
  saveAuthSession,
} from '../../lib/appConfig';
import { validateHandle } from '../../lib/handles';
import { isSupabaseConfigured, supabase } from '../../lib/supabase';
import { authService } from '../../services/authService';
import type { Profile } from '../../types/domain';

export interface AuthModalProps {
  onAuthenticated: (profile: Profile) => void;
}

type AuthMode = 'login' | 'register';

export function AuthModal({ onAuthenticated }: AuthModalProps) {
  const [mode, setMode] = useState<AuthMode>('login');
  const [handle, setHandle] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [rememberMe, setRememberMe] = useState<boolean>(() => getAppConfig().rememberMe);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const requiresInvite = Boolean((import.meta.env.VITE_INVITE_CODE as string | undefined)?.trim());
  const configured = isSupabaseConfigured();

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const validation = validateHandle(handle);
    if (!validation.valid) {
      setError(validation.error ?? 'Некорректный @ID');
      return;
    }

    if (password.length < 6) {
      setError('Пароль должен содержать минимум 6 символов');
      return;
    }

    setLoading(true);
    try {
      const profile =
        mode === 'login'
          ? await authService.login(validation.normalized, password)
          : await authService.register(
              validation.normalized,
              password,
              displayName,
              requiresInvite ? inviteCode : undefined,
            );
      await saveAppConfig({ rememberMe });
      if (rememberMe && supabase) {
        const { data: sessionData } = await supabase.auth.getSession();
        const session = sessionData.session;
        if (session?.access_token && session?.refresh_token) {
          await saveAuthSession({
            access_token: session.access_token,
            refresh_token: session.refresh_token,
          });
        }
      } else {
        await clearAuthSession();
      }
      onAuthenticated(profile);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка авторизации');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#141417] p-4">
      <div className="w-full max-w-md border border-[#2E2E34] bg-[#1E1E22] shadow-2xl">
        {/* Header bar */}
        <div className="flex items-center justify-between border-b border-[#2E2E34] bg-[#18181B] px-4 py-3">
          <div className="flex items-center gap-2">
            <Terminal className="h-4 w-4 text-[#84CC16]" />
            <h1 className="font-mono text-sm font-semibold tracking-wider text-[#F4F4F5]">
              {mode === 'login' ? '[ ВХОД В SQUAD_NET ]' : '[ РЕГИСТРАЦИЯ В SQUAD_NET ]'}
            </h1>
          </div>
          <span className="font-mono text-[11px] text-[#FB923C]">v1.4.2</span>
        </div>

        {/* Mode switcher */}
        <div className="grid grid-cols-2 border-b border-[#2E2E34] bg-[#18181B]">
          <button
            type="button"
            onClick={() => {
              setMode('login');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2.5 font-mono text-xs uppercase tracking-wider transition-colors ${
              mode === 'login'
                ? 'border-b-2 border-[#84CC16] bg-[#1E1E22] text-[#84CC16]'
                : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            <LogIn className="h-3.5 w-3.5" />
            Вход
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('register');
              setError(null);
            }}
            className={`flex items-center justify-center gap-2 py-2.5 font-mono text-xs uppercase tracking-wider transition-colors ${
              mode === 'register'
                ? 'border-b-2 border-[#84CC16] bg-[#1E1E22] text-[#84CC16]'
                : 'text-[#A1A1AA] hover:text-[#F4F4F5]'
            }`}
          >
            <UserPlus className="h-3.5 w-3.5" />
            Регистрация
          </button>
        </div>

        <form noValidate onSubmit={handleSubmit} className="space-y-4 p-5">
          {!configured && (
            <div className="border border-[#FB923C]/50 bg-[#FB923C]/10 px-3 py-2 font-mono text-xs text-[#FB923C]">
              Supabase не настроен. Проверьте VITE_SUPABASE_URL и VITE_SUPABASE_ANON_KEY.
            </div>
          )}

          <div>
            <label
              htmlFor="auth-handle"
              className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]"
            >
              Уникальный @ID
            </label>
            <div className="flex items-center border border-[#2E2E34] bg-[#242429] focus-within:border-[#84CC16]">
              <span className="pl-3 font-mono text-sm text-[#84CC16]">@</span>
              <input
                id="auth-handle"
                type="text"
                autoComplete="username"
                value={handle}
                onChange={(e) => setHandle(e.target.value)}
                placeholder="reaktor_99"
                className="w-full bg-transparent px-2 py-2 font-mono text-sm text-[#F4F4F5] placeholder-[#71717A] focus:outline-none"
                required
              />
            </div>
            <p className="mt-1 font-mono text-[11px] text-[#71717A]">
              3–24 символа: латиница (a-z), цифры и _
            </p>
          </div>

          {mode === 'register' && (
            <div>
              <label
                htmlFor="auth-display-name"
                className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]"
              >
                Отображаемый позывной
              </label>
              <input
                id="auth-display-name"
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Реактор"
                className="w-full border border-[#2E2E34] bg-[#242429] px-3 py-2 text-sm text-[#F4F4F5] placeholder-[#71717A] focus:border-[#84CC16] focus:outline-none"
              />
            </div>
          )}

          <div>
            <label
              htmlFor="auth-password"
              className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]"
            >
              Пароль
            </label>
            <div className="flex items-center border border-[#2E2E34] bg-[#242429] focus-within:border-[#84CC16]">
              <Lock className="ml-3 h-3.5 w-3.5 text-[#71717A]" />
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full bg-transparent px-2.5 py-2 text-sm text-[#F4F4F5] placeholder-[#71717A] focus:outline-none"
                required
              />
            </div>
          </div>

          {mode === 'register' && requiresInvite && (
            <div>
              <label
                htmlFor="auth-invite"
                className="mb-1.5 block font-mono text-[11px] uppercase tracking-wider text-[#A1A1AA]"
              >
                Инвайт-код отряда
              </label>
              <div className="flex items-center border border-[#2E2E34] bg-[#242429] focus-within:border-[#FB923C]">
                <ShieldCheck className="ml-3 h-3.5 w-3.5 text-[#FB923C]" />
                <input
                  id="auth-invite"
                  type="text"
                  value={inviteCode}
                  onChange={(e) => setInviteCode(e.target.value)}
                  placeholder="SQUAD-XXXX"
                  className="w-full bg-transparent px-2.5 py-2 font-mono text-sm text-[#F4F4F5] placeholder-[#71717A] focus:outline-none"
                  required
                />
              </div>
            </div>
          )}

          <label className="flex cursor-pointer items-center gap-2.5 select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => {
                const next = e.target.checked;
                setRememberMe(next);
                void saveAppConfig({ rememberMe: next });
              }}
              className="h-4 w-4 accent-[#84CC16]"
            />
            <span className="font-mono text-xs text-[#A1A1AA]">Запомнить вход</span>
          </label>

          {error && (
            <div
              role="alert"
              className="border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-400"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={loading || !configured}
            className="w-full bg-[#84CC16] py-2.5 font-mono text-xs font-bold uppercase tracking-wider text-[#141417] transition-colors hover:bg-[#a3e635] disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading
              ? 'ПОДКЛЮЧЕНИЕ...'
              : mode === 'login'
                ? 'ВОЙТИ В СИСТЕМУ'
                : 'СОЗДАТЬ ПРОФИЛЬ (+500 PTS)'}
          </button>
        </form>
      </div>
    </div>
  );
}
