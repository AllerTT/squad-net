import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');

function loadDotEnv(filePath) {
  const result = {};
  if (!fs.existsSync(filePath)) return result;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    let val = line.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    result[key] = val;
  }
  return result;
}

async function supabaseRequest(supabaseUrl, serviceKey, endpoint, options = {}) {
  const res = await fetch(`${supabaseUrl}${endpoint}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      ...(options.headers || {}),
    },
  });

  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`HTTP ${res.status}: ${errText || res.statusText}`);
  }

  const text = await res.text();
  return text ? JSON.parse(text) : null;
}

async function lookupProfileByHandle(supabaseUrl, serviceKey, rawHandle) {
  const cleanHandle = rawHandle.trim().replace(/^@+/, '').toLowerCase();
  if (!cleanHandle) return null;
  const rows = await supabaseRequest(
    supabaseUrl,
    serviceKey,
    `/rest/v1/profiles?handle=eq.${encodeURIComponent(cleanHandle)}&select=id,handle,display_name,pts_balance&limit=1`,
    { method: 'GET' },
  );
  return Array.isArray(rows) && rows.length > 0 ? rows[0] : null;
}

async function applyPtsAdjustment(supabaseUrl, serviceKey, profile, amount, mode) {
  const res = await supabaseRequest(supabaseUrl, serviceKey, '/rest/v1/rpc/admin_adjust_pts', {
    method: 'POST',
    body: JSON.stringify({
      p_handle: profile.handle,
      p_delta: Math.abs(Math.floor(Number(amount) || 0)),
      p_mode: mode,
    }),
  });

  return {
    previous: Number(res?.previous_balance ?? profile.pts_balance ?? 0),
    next: Number(res?.pts_balance ?? 0),
    delta: Number(res?.delta ?? 0),
  };
}

async function main() {
  const envFromFile = loadDotEnv(path.join(ROOT_DIR, '.env'));
  let supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    envFromFile.SUPABASE_URL ||
    envFromFile.VITE_SUPABASE_URL ||
    '';
  let serviceKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    envFromFile.SUPABASE_SERVICE_ROLE_KEY ||
    '';

  const rl = readline.createInterface({ input, output });

  try {
    console.log('==============================================');
    console.log('  SQUAD_NET // LOCAL PTS ADMIN TOOL (DEV)');
    console.log('==============================================');

    if (!supabaseUrl) {
      supabaseUrl = (await rl.question('Введите SUPABASE_URL: ')).trim();
    }
    if (!serviceKey) {
      serviceKey = (await rl.question('Введите SUPABASE_SERVICE_ROLE_KEY: ')).trim();
    }

    if (!supabaseUrl || !serviceKey) {
      console.error('Ошибка: требуется SUPABASE_URL и SUPABASE_SERVICE_ROLE_KEY.');
      process.exitCode = 1;
      return;
    }

    supabaseUrl = supabaseUrl.replace(/\/+$/, '');

    let currentProfile = null;
    while (true) {
      if (!currentProfile) {
        const handleInput = await rl.question(
          '\nВведите @handle пользователя (или "exit" для выхода): ',
        );
        if (handleInput.trim().toLowerCase() === 'exit') break;

        try {
          currentProfile = await lookupProfileByHandle(
            supabaseUrl,
            serviceKey,
            handleInput,
          );
          if (!currentProfile) {
            console.log('Пользователь не найден.');
            continue;
          }
        } catch (err) {
          console.error('Ошибка поиска:', err instanceof Error ? err.message : err);
          continue;
        }
      }

      console.log('\n----------------------------------------------');
      console.log(
        `Пользователь: ${currentProfile.display_name} (@${currentProfile.handle})`,
      );
      console.log(`Текущий баланс PTS: ${currentProfile.pts_balance}`);
      console.log('----------------------------------------------');
      console.log('1) + Выдать PTS');
      console.log('2) - Списать PTS');
      console.log('3) Обнулить PTS');
      console.log('4) Выбрать другого пользователя');
      console.log('5) Выход');

      const choice = (await rl.question('Выберите действие [1-5]: ')).trim();

      if (choice === '5') break;
      if (choice === '4') {
        currentProfile = null;
        continue;
      }

      try {
        if (choice === '1' || choice === '2') {
          const amountRaw = await rl.question('Введите количество PTS: ');
          const amount = Math.floor(Number(amountRaw));
          if (!Number.isFinite(amount) || amount <= 0) {
            console.log('Введите положительное целое число.');
            continue;
          }
          const mode = choice === '1' ? 'add' : 'sub';
          const res = await applyPtsAdjustment(
            supabaseUrl,
            serviceKey,
            currentProfile,
            amount,
            mode,
          );
          currentProfile.pts_balance = res.next;
          console.log(
            `Готово! Было: ${res.previous} -> Стало: ${res.next} (delta: ${res.delta})`,
          );
        } else if (choice === '3') {
          const res = await applyPtsAdjustment(
            supabaseUrl,
            serviceKey,
            currentProfile,
            0,
            'reset',
          );
          currentProfile.pts_balance = res.next;
          console.log(`Баланс обнулён! Было: ${res.previous} -> Стало: ${res.next}`);
        } else {
          console.log('Неизвестный пункт меню.');
        }
      } catch (err) {
        console.error('Ошибка операции:', err instanceof Error ? err.message : err);
      }
    }
  } finally {
    rl.close();
  }
}

void main();
