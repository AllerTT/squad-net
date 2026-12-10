interface ErrorLike {
  code?: string;
  message?: string;
  status?: number;
}

const CYRILLIC_RE = /[а-яА-ЯёЁ]/;

export function mapSupabaseErrorToRussian(err: unknown): string {
  if (!err) {
    return 'Произошла неизвестная ошибка';
  }

  const obj = (typeof err === 'object' ? err : { message: String(err) }) as ErrorLike;
  const code = (obj.code ?? '').toLowerCase();
  const msg = (obj.message ?? '').trim();
  const lower = msg.toLowerCase();

  // Auth errors
  if (
    code === 'user_already_exists' ||
    lower.includes('already registered') ||
    lower.includes('already been registered')
  ) {
    return 'Этот @ID уже занят';
  }

  if (code === 'invalid_credentials' || lower.includes('invalid login credentials')) {
    return 'Неверный @ID или пароль';
  }

  if (code === 'weak_password' || lower.includes('password should be at least')) {
    return 'Пароль слишком слабый (минимум 6 символов)';
  }

  if (
    code === 'over_request_rate_limit' ||
    obj.status === 429 ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return 'Слишком много попыток. Подождите немного';
  }

  // Postgres error codes
  if (code === '23505' || lower.includes('duplicate key value')) {
    return 'Запись или заявка уже существует';
  }

  if (code === '23503') {
    return 'Связанная запись не найдена';
  }

  if (code === '42501' || lower.includes('row-level security')) {
    return 'Недостаточно прав для этого действия';
  }

  // Preserve custom Russian messages (e.g. from Postgres RPCs)
  if (msg && CYRILLIC_RE.test(msg)) {
    return msg;
  }

  return 'Ошибка операции. Попробуйте позже';
}
