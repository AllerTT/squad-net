# Бесплатный деплой и настройка SQUAD_NET

Это пошаговое руководство поможет бесплатно развернуть серверную часть SQUAD_NET на **Supabase** и **Cloudflare Workers**, настроить `.env` и собрать десктопный клиент (`.exe` для Windows или `.AppImage` / `.deb` для Linux).

---

## Шаг 1. Настройка базы данных в Supabase (бесплатный тариф)

1. Зарегистрируйтесь на [supabase.com](https://supabase.com) и создайте новый проект (Free tier).
2. Откройте раздел **SQL Editor → New query**.
3. Скопируйте всё содержимое файла `supabase/migrations/001_init.sql` и выполните запрос (**Run**).
   - Скрипт создаст таблицы профилей, комнат, сообщений, ставок, миссий, цитат, игр, музыки, а также настроит RLS-политики и RPC-функции для безопасного начисления PTS.
4. Создайте два публичных Storage-бакета в разделе **Storage → New bucket**:
   - `stickers-memes` — отметьте **Public bucket** (для хранения мемов, стикеров и картинок из чата).
   - `avatars` — отметьте **Public bucket** (для аватарок пользователей).
   - Для обоих бакетов в разделе **Storage → Policies** добавьте RLS-политики: разрешите `SELECT` (чтение) всем, а `INSERT` / `UPDATE` / `DELETE` — авторизованным пользователям (`authenticated`).
5. Отключите подтверждение email (так как вход в SQUAD_NET работает по `@ID`, а не по реальной почте):
   - Перейдите в **Authentication → Providers → Email**.
   - Выключите тумблер **Confirm email** и сохраните изменения.
6. Получите ключи подключения в **Settings → API**:
   - **Project URL** → это `VITE_SUPABASE_URL`.
   - **anon public** key → это `VITE_SUPABASE_ANON_KEY`.
   - **service_role** key → понадобится для Cloudflare Worker (`SUPABASE_SERVICE_ROLE_KEY`, **никогда не вставляйте его в клиентский `.env`**).

---

## Шаг 2. Деплой ИИ-прокси и Steam-сервиса на Cloudflare Workers (бесплатный тариф)

1. Зарегистрируйтесь на [dash.cloudflare.com](https://dash.cloudflare.com).
2. Установите зависимости воркера и авторизуйтесь в Wrangler:
   ```bash
   cd worker
   npm install
   npx wrangler login
   ```
3. Задайте секретные ключи (можно указать хотя бы один ИИ-ключ; при наличии нескольких воркер автоматически делает фолбэк **Gemini → Groq → OpenRouter**):
   ```bash
   npx wrangler secret put GEMINI_API_KEY
   npx wrangler secret put GROQ_API_KEY
   npx wrangler secret put OPENROUTER_API_KEY
   npx wrangler secret put STEAM_API_KEY
   npx wrangler secret put SUPABASE_URL
   npx wrangler secret put SUPABASE_ANON_KEY
   npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
   ```
   - Бесплатные ключи ИИ: [Google AI Studio (Gemini)](https://aistudio.google.com/), [Groq Console](https://console.groq.com/), [OpenRouter](https://openrouter.ai/).
   - Ключ Steam Web API: [steamcommunity.com/dev/apikey](https://steamcommunity.com/dev/apikey).
4. Задеплойте воркер:
   ```bash
   npx wrangler deploy
   ```
5. Скопируйте выданный адрес вида `https://squad-net-worker.<ваш-субдомен>.workers.dev` — это ваш `VITE_WORKER_URL`.
   - Крон-триггер `0 6 * * *` из `worker/wrangler.toml` будет автоматически подбирать «Кооп-игру дня» каждое утро.

---

## Шаг 3. Настройка локального `.env`

1. Скопируйте `.env.example` в `.env` в корне репозитория:
   ```bash
   cp .env.example .env
   ```
2. Заполните переменные:
   ```env
   VITE_SUPABASE_URL=https://your-project-id.supabase.co
   VITE_SUPABASE_ANON_KEY=your-supabase-anon-key
   VITE_WORKER_URL=https://squad-net-worker.your-subdomain.workers.dev
   VITE_INVITE_CODE=
   ```
   - Если хотите закрытую регистрацию только для своего отряда, укажите любой пароль в `VITE_INVITE_CODE`.

---

## Шаг 4. Локальный запуск и сборка `.exe` / `.AppImage`

1. Установите зависимости в корне проекта:
   ```bash
   npm install
   ```
2. Проверка типов и тестов:
   ```bash
   npm run typecheck
   npm test
   ```
3. Сборка установщика для **Windows** (`.exe` появится в папке `release/`):
   ```bash
   npm run electron:build:win
   ```
4. Сборка для **Linux** (`.AppImage` и `.deb` появятся в папке `release/`):
   ```bash
   npm run electron:build:linux
   ```

---

## Шаг 5. Автоматическая сборка через GitHub Actions

В репозитории уже настроен workflow `.github/workflows/build.yml`. Чтобы собирать релизы в облаке бесплатно:

1. Откройте репозиторий на GitHub → **Settings → Secrets and variables → Actions**.
2. Добавьте секреты:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_ANON_KEY`
   - `VITE_WORKER_URL`
   - `VITE_INVITE_CODE` (опционально)
3. При каждом `push` в `main`/`master`, создании тега `v*` или ручном запуске (**Run workflow**) GitHub соберёт артефакты `squad-net-win` (`.exe`) и `squad-net-linux` (`.AppImage`, `.deb`).
