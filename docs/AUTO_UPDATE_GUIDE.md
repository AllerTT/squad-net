# Руководство по автообновлениям SQUAD_NET (GitHub Releases)

Это пошаговая инструкция, как настроить публикацию сборок на GitHub, чтобы все ваши друзья получали новые версии **SQUAD_NET** автоматически прямо внутри приложения.

---

## Шаг 1. Укажите ваш GitHub-логин в `electron-builder.yml`

Откройте файл `electron-builder.yml` в корне проекта и замените `YOUR_GITHUB_USER` на ваш реальный логин (или организацию) на GitHub:

```yaml
publish:
  - provider: github
    owner: YOUR_GITHUB_USER
    repo: squad-net
```

> **Важно:** Имя репозитория в поле `repo` должно совпадать с именем вашего репозитория на GitHub (по умолчанию `squad-net`).

---

## Шаг 2. Создайте репозиторий на GitHub и загрузите код

1. Зайдите на [github.com](https://github.com) и создайте новый репозиторий с именем `squad-net`.
   - Рекомендуется выбрать **Public**, чтобы `electron-updater` у друзей скачивал обновления без дополнительных токенов доступа.
2. Привяжите локальный проект и отправьте код:
   ```bash
   git init
   git add .
   git commit -m "Initial SQUAD_NET release setup"
   git branch -M main
   git remote add origin https://github.com/YOUR_GITHUB_USER/squad-net.git
   git push -u origin main
   ```

---

## Шаг 3. Добавьте секреты в GitHub Actions

Чтобы облачная сборка (Windows + Linux) подключалась к вашему Supabase и Cloudflare Worker, добавьте секреты в настройках репозитория:

**GitHub -> ваш репозиторий -> Settings -> Secrets and variables -> Actions -> New repository secret**

Добавьте 3 обязательных секрета (и при необходимости 4-й для инвайт-кода):

1. `VITE_SUPABASE_URL` — URL вашего проекта Supabase (например, `https://xxxx.supabase.co`)
2. `VITE_SUPABASE_ANON_KEY` — публичный `anon` ключ Supabase
3. `VITE_WORKER_URL` — URL вашего Cloudflare Worker (для музыки/ИИ/Steam)
4. `VITE_INVITE_CODE` *(опционально)* — инвайт-код, если используете закрытую регистрацию

> `GITHUB_TOKEN` создавать не нужно — GitHub Actions выдаёт его автоматически с правами `contents: write`, которые уже настроены в `.github/workflows/build.yml`.

---

## Шаг 4. Как выпустить новую версию (например, `v1.5.0`)

Каждый раз, когда вы хотите выкатить обновление для всех друзей:

1. **Обновите версию** в `package.json`:
   ```json
   "version": "1.5.0"
   ```
   *(По желанию также можно обновить отображаемую версию в `src/components/layout/Titlebar.tsx`.)*

2. **Закоммитьте изменения и поставьте тег `v1.5.0`**:
   ```bash
   git add .
   git commit -m "chore: release v1.5.0"
   git tag v1.5.0
   git push origin main --tags
   ```

3. **Дождитесь завершения GitHub Actions**:
   - Откройте вкладку **Actions** в репозитории на GitHub.
   - Workflow **Build SQUAD_NET Desktop** соберёт приложение для Windows и Linux, прогонит тесты и автоматически создаст **GitHub Release** для тега `v1.5.0` со всеми нужными файлами:
     - `SQUAD_NET-Setup-1.5.0.exe`, `.blockmap` и `latest.yml` (для Windows)
     - `SQUAD_NET-1.5.0.AppImage`, `.deb` и `latest-linux.yml` (для Linux)

---

## Шаг 5. Как обновление работает у друзей

1. Вы один раз отправляете друзьям установщик `SQUAD_NET-Setup-1.x.x.exe` (или `.AppImage`/`.deb`) из первого релиза.
2. При каждом запуске установленного приложения **SQUAD_NET** тихо проверяет GitHub Releases в фоне (`app.isPackaged === true`).
3. Если вышла новая версия (например, `1.5.0`), в верхней панели (`Titlebar`) появится кнопка:
   - **`[ ОБНОВЛЕНИЕ v1.5.0 ]`** — при нажатии начинается скачивание с отображением прогресса (`[ ЗАГРУЗКА 42% ]`).
4. После завершения загрузки кнопка превращается в лаймовую:
   - **`[ ПЕРЕЗАПУСТИТЬ v1.5.0 ]`** — при нажатии приложение автоматически закроется, установит обновление и запустится уже на новой версии.
