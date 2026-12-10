export interface HandleValidationResult {
  valid: boolean;
  normalized: string;
  error?: string;
}

const HANDLE_REGEX = /^[a-z0-9_]{3,24}$/;

export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').toLowerCase();
}

export function validateHandle(raw: string): HandleValidationResult {
  const normalized = normalizeHandle(raw);

  if (normalized.length < 3 || normalized.length > 24) {
    return {
      valid: false,
      normalized,
      error: 'ID должен содержать от 3 до 24 латинских букв, цифр или _',
    };
  }

  if (!HANDLE_REGEX.test(normalized)) {
    return {
      valid: false,
      normalized,
      error: 'Допустимы только латинские буквы (a-z), цифры (0-9) и символ _',
    };
  }

  return {
    valid: true,
    normalized,
  };
}

export function handleToSyntheticEmail(handle: string): string {
  const normalized = normalizeHandle(handle);
  return `${normalized}@squadnet.local`;
}
