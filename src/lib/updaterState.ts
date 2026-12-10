export type UpdaterStatusType =
  | 'idle'
  | 'checking'
  | 'available'
  | 'downloading'
  | 'downloaded'
  | 'up-to-date'
  | 'error';

export interface UpdaterStatusEvent {
  status: Exclude<UpdaterStatusType, 'idle'>;
  version?: string;
  progress?: number;
  error?: string;
}

export interface UpdaterBannerState {
  status: UpdaterStatusType;
  version?: string;
  progress?: number;
  error?: string;
}

export const INITIAL_UPDATER_STATE: UpdaterBannerState = {
  status: 'idle',
};

export function formatUpdaterBadgeLabel(state: UpdaterBannerState): string | null {
  switch (state.status) {
    case 'available':
      return state.version ? `[ ОБНОВЛЕНИЕ v${state.version} ]` : '[ ОБНОВЛЕНИЕ ]';
    case 'downloading':
      return typeof state.progress === 'number'
        ? `[ ЗАГРУЗКА ${Math.round(state.progress)}% ]`
        : '[ ЗАГРУЗКА... ]';
    case 'downloaded':
      return state.version ? `[ ПЕРЕЗАПУСТИТЬ v${state.version} ]` : '[ ПЕРЕЗАПУСТИТЬ ]';
    case 'idle':
    case 'checking':
    case 'up-to-date':
    case 'error':
    default:
      return null;
  }
}

export function reduceUpdaterState(
  prev: UpdaterBannerState,
  event: UpdaterStatusEvent,
): UpdaterBannerState {
  const version = event.version ?? prev.version;
  switch (event.status) {
    case 'checking':
      return { status: 'checking' };
    case 'available':
      return { status: 'available', version };
    case 'downloading':
      return {
        status: 'downloading',
        version,
        progress: typeof event.progress === 'number' ? event.progress : prev.progress,
      };
    case 'downloaded':
      return { status: 'downloaded', version };
    case 'up-to-date':
      return { status: 'up-to-date', version };
    case 'error':
      return { status: 'error', version, error: event.error };
  }
}
