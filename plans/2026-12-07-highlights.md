# Хайлайты Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Вкладка «Хайлайты» (видео cybershoke по сессиям, плеер по клику), дозагрузка новых роликов при каждом `update` и командой бота `/highlights`.

**Architecture:** `refresh-highlights.mjs` перезапрашивает лобби недавних матчей без готового ролика и дописывает в файл матча только `data.highlight` (когда он `ready`). Нормализатор кладёт компактный `highlight` в карту, `highlightsOutput.mjs` собирает `docs/data/highlights.json`. Страница грузит файл лениво, фильтрует/группирует чистым `docs/highlights.js`, рисует `renderHighlightsSection`. Команда `/highlights` в воркере запускает новый workflow `refresh-highlights.yml`.

**Tech Stack:** Node ≥ 20 (`node --test`), ванильный JS/HTML/CSS, Cloudflare Worker, GitHub Actions.

**Spec:** `specs/2026-12-07-highlights-design.md`

## Global Constraints

- `stats.json` не меняется: `highlight` НЕ копируется в `sessionsOutput.mjs`; containment-тест.
- Видео не хранить и не грузить автоматически: `<video>` создаётся только по клику, `preload="none"`, `poster` = превью. Один играющий ролик одновременно.
- В файле матча дописывается ТОЛЬКО `data.highlight`, и только когда ответ API `state === "ready"` и значение отличается от сохранённого (глубокое сравнение). `null`/`waiting` не пишем.
- Окно дозагрузки: матчи с `data.dates.unixtime_match_end` не старше **14 дней**; сбой одного запроса не роняет шаг (код выхода 0).
- Только `https://` URL роликов (иначе пропуск при сборке); любой текст из хайлайта на странице — через `escapeHtml`.
- Сериализация файла матча как в `collect.mjs`: `JSON.stringify(value, null, 2) + "\n"`; задержка между запросами 2500 мс.
- Нет эмодзи и клипарта (SVG/CSS), цвета через переменные темы, обе темы; 390px без горизонтального скролла; при правке `glass.css` поднять `?v=N` (сейчас 6).
- Команда бота без параметров; с параметрами — подсказка, ничего не запускается. Куку cybershoke в новом workflow не передаём. Деплой воркера делает владелец (`npx wrangler deploy` из `bot/`).
- Коммитим и пушим только по просьбе владельца. Русский язык в UI и документации.

## Review Focus

- Запрос к cybershoke упал или завис у части матчей: остальные обрабатываются, шаг завершается с кодом 0, в логе есть число ошибок.
- Ответ `ready`, но равен сохранённому: файл не переписывается (нет шумных коммитов); ответ `waiting`/`null`: файл не трогается.
- Файл матча после дозагрузки отличается от прежнего только полем `data.highlight` (остальные ключи и порядок не затронуты).
- Ролик с `url` не `https`, без превью или без `moment`/`reason`: пропуск или placeholder, страница и сборка не падают.
- Видео не запустилось (протухшая ссылка): на месте плеера «Видео недоступно» и ссылка на матч; `/highlights` с параметрами и при полной очереди ничего не запускает и отвечает понятным текстом.

---

### Task 1: Дозагрузка хайлайтов в файлы матчей

**Files:**
- Create: `scripts/lib/highlightsRefresh.mjs`
- Create: `scripts/refresh-highlights.mjs`
- Modify: `scripts/update.mjs` (запуск шага после `refresh-avatars`, ДО проверки «нет изменений в data/»)
- Test: `test/highlights-refresh.test.mjs`

**Interfaces:**
- Produces: `export const REFRESH_WINDOW_DAYS = 14`.
- Produces: `export function isRefreshCandidate(raw, nowSec, windowDays = REFRESH_WINDOW_DAYS): boolean` — `raw.data.highlight?.state !== "ready"` и `raw.data.dates.unixtime_match_end` есть и не старше окна.
- Produces: `export function applyFreshHighlight(raw, fresh): boolean` — `fresh` = ответ API; если `fresh.data.highlight.state === "ready"` и не `deepEqual` с `raw.data.highlight`, записывает его в `raw.data.highlight` и возвращает `true`; иначе `false`, `raw` не меняется.
- Produces: `export async function refreshHighlights(matchesDir: string, { fetchLobby, nowSec, windowDays, log }): Promise<{ checked: number, updated: number, failed: number }>` — читает `*.json`, для кандидатов вызывает `fetchLobby(idLobby: number): Promise<object>` (id из имени файла), при `true` пишет файл; ошибка `fetchLobby` увеличивает `failed`.
- Produces: `scripts/refresh-highlights.mjs` — запуск через `node scripts/refresh-highlights.mjs`; реальный `fetchLobby` = POST `https://cybershoke.net/api/api/v1/custom-matches/lobbys/info` с телом `{ id_lobby, lobby_password: "", players_waiting_all: false }` без куки, паузы 2500 мс; печатает `Хайлайты: проверено N, подтянуто M, ошибок K.` и отдельной строкой `highlights-updated=M`; ошибки не роняют процесс (как `refresh-avatars.mjs`).

- [ ] **Step 1: Failing tests** в `test/highlights-refresh.test.mjs` (временный каталог с файлами матчей, подменный `fetchLobby`): `isRefreshCandidate` — `null` и `waiting` в окне → `true`, `ready` → `false`, `waiting` старше 14 дней → `false`, нет `unixtime_match_end` → `false`; `applyFreshHighlight` — `ready` вместо `waiting` → `true` и поле записано, `ready` равный сохранённому → `false`, ответ `waiting`/`null` → `false`; `refreshHighlights` — обновляет один матч из трёх, файл меняется ТОЛЬКО в `data.highlight` (сравнить `JSON.parse` до/после с вырезанным полем и сам текст с `"\n"` в конце), один из `fetchLobby` бросает → `failed: 1`, остальные обработаны; второй запуск с теми же ответами → `updated: 0`, файл не перезаписывается (mtime/текст прежний).
- [ ] **Step 2:** `node --test test/highlights-refresh.test.mjs` — FAIL (нет модуля).
- [ ] **Step 3:** Реализовать модуль и скрипт; `update.mjs`: `run("node", ["scripts/refresh-highlights.mjs"])` сразу после `refresh-avatars.mjs`.
- [ ] **Step 4:** Тест PASS; `npm test` зелёный. Проверка порядка в `update.mjs`: `refresh-highlights` вызывается раньше `git status --porcelain -- data` (добавить это утверждение регэкспом в тест).
- [ ] **Step 5:** Commit (по просьбе владельца): `scripts/lib/highlightsRefresh.mjs`, `scripts/refresh-highlights.mjs`, `scripts/update.mjs`, тест.

---

### Task 2: Нормализация и highlights.json

**Files:**
- Modify: `scripts/lib/normalize.mjs` (`export function compactHighlight`, поле `highlight` в `normalizeBasicMap`)
- Modify: `scripts/lib/aliases.mjs` (`highlight.steamid64` через `canon`)
- Create: `scripts/lib/highlightsOutput.mjs`
- Modify: `scripts/build.mjs` (запись `docs/data/highlights.json`)
- Test: `test/highlights-output.test.mjs`; дополнить `test/assists-containment.test.mjs`

**Interfaces:**
- Produces: `export function compactHighlight(h): null | { steamid64, name, team, round, kills, tags, reason, weapons, place, duration, url, thumb, readyAt }` — `null` если `h?.state !== "ready"` или `url` не строка `https://`; `thumb` — `thumbnail_url` или `null`; поля `moment` по ключам `steamid64, player_name→name, team, round, kills, tags, reason, weapons, place, duration_seconds→duration` (отсутствующие — `null`/`[]`).
- Produces: поле `highlight` у карты из `normalizeBasicMap` (`compactHighlight(data.highlight)`).
- Produces: `export function buildHighlights(sessions, nameOf: (steamid64, fallbackName) => string): { version: 1, sessions: [{ id, firstPlayedAt, items: [{ mapId, lobbyId, map, steamid64, playerName, team, round, kills, tags, reason, weapons, place, duration, url, thumb, readyAt }] }] }` — только сессии с хотя бы одним роликом, от новой к старой (как `buildSessionsOutput`), внутри сессии в порядке карт; `playerName = nameOf(steamid64, name)`.
- `build.mjs`: `docs/data/highlights.json` пишется компактным JSON (без отступов) рядом с `stats.json` и `cabinet.json`; `nameOf` = отображаемое имя сайта (`displayName(registry, id)`), иначе имя из хайлайта.

- [ ] **Step 1: Failing tests:** `compactHighlight` — `ready` с полным `moment` даёт ожидаемый объект, `waiting`/`null` → `null`, `url` с `http://` → `null`, нет `thumbnail_url` → `thumb: null`; `applyAliases` переносит `highlight.steamid64` на основной id; `buildHighlights` на синтетических сессиях (две сессии, у одной нет роликов) — сессия без роликов отсутствует, порядок от новой к старой, `playerName` берётся из `nameOf`; на реальном `docs/data/highlights.json` после сборки число роликов равно числу матчей с `data.highlight.state === "ready"` в `data/matches`; в `assists-containment.test.mjs` — ключи `highlight`, `thumb`, `readyAt` отсутствуют в `stats.json`.
- [ ] **Step 2:** запуск — FAIL.
- [ ] **Step 3:** Реализовать; `sessionsOutput.mjs` НЕ трогать.
- [ ] **Step 4:** `npm run build`, затем тесты PASS; `stats.json` без изменений кроме `generatedAt` (сверить с копией до сборки; вернуть копию), `npm test` зелёный.
- [ ] **Step 5:** Commit: перечисленные файлы + `docs/data/highlights.json`.

---

### Task 3: Логика вкладки (docs/highlights.js)

**Files:**
- Create: `docs/highlights.js` (`window.Highlights`, по образцу `docs/duel.js`)
- Test: `test/highlights.test.mjs` (грузит файл через `vm`, как `test/duel.test.mjs`)

**Interfaces:**
- Consumes: формат `highlights.json` из Task 2.
- Produces: `Highlights.players(data): Array<{ steamid64, name, count }>` — игроки с роликами, по убыванию `count`, затем по имени (`localeCompare` ru).
- Produces: `Highlights.filter(data, steamid64 | null): { sessions: [...], total: number }` — копии сессий только с роликами выбранного игрока (`null` — все), пустые сессии убраны, `total` — число роликов.
- Produces: `Highlights.durationText(seconds): string` — `"0:14"`, `"1:05"` (округление до секунды, null → `""`).
- Produces: `Highlights.videoWord(n): string` — «видео» для 1, 11–14 и 0, 5–20…; формы: «1 видео», «2 видео», «5 видео» (слово «видео» не склоняется: функция возвращает `"N видео"`).

- [ ] **Step 1: Failing tests:** `players` на трёх роликах двух игроков (порядок и счёт); `filter(null)` возвращает всё, `filter(id)` скрывает чужие ролики и пустые сессии, `total` корректен, исходные данные не мутируются; `filter` по игроку без роликов → `{ sessions: [], total: 0 }`; `durationText(14.4) === "0:14"`, `durationText(65) === "1:05"`, `durationText(null) === ""`; `videoWord(5) === "5 видео"`.
- [ ] **Step 2:** `node --test test/highlights.test.mjs` — FAIL.
- [ ] **Step 3:** Реализовать (IIFE, без DOM).
- [ ] **Step 4:** тест PASS; `npm test` зелёный.
- [ ] **Step 5:** Commit: `docs/highlights.js`, тест.

---

### Task 4: Вкладка «Хайлайты» на странице

**Files:**
- Modify: `docs/index.html` (кнопка вкладки после «Личный кабинет»; `VALID_TABS`; `noTableTab()`; `<script src="highlights.js">`; контейнер `<div id="highlightsSection">`; `state.highlights`; вызов `renderHighlightsSection()` в `render()`; функции `loadHighlights`, `renderHighlightsSection`, `wireHighlights`; CSS `.hl-*`)
- Modify: `docs/glass.css` (стеклянный блок `.hl-*`, поднять `?v=` в `index.html` до 7)
- Test: `test/highlights-site-sync.test.mjs` (по образцу `test/cabinet-site-sync.test.mjs`)

**Interfaces:**
- Consumes: `Highlights.players/filter/durationText/videoWord` (Task 3), `loadDuelMe()` для быстрого выбора «себя».
- Produces: `state.highlights = { status: "idle"|"loading"|"ready"|"error", data, player: null, open: {} }` (`open` — раскрытые сессии по id; по умолчанию раскрыта только первая видимая сессия); `renderHighlightsSection()`.
- Экран по спеке: селект «Все игроки» + игроки с роликами (+ кнопка «Только я», если «себя» есть среди них), подпись «N видео»; блоки сессий «ДД.ММ.ГГГГ · N видео ▾/▸» (сворачиваемые, последняя раскрыта); строка ролика — превью 16:9 с SVG-кнопкой play и длительностью (серый placeholder, если `thumb` нет), подпись `reason`, строка «игрок · карта · раунд N»; клик по превью заменяет его на `<video controls autoplay playsinline preload="none" poster=thumb src=url>`, остальные играющие ставятся на паузу и возвращаются к превью; `error` видео → «Видео недоступно» + ссылка «Открыть в cybershoke» (`https://cybershoke.net/match/<lobbyId>`, `rel="noopener"`); пустые состояния (нет роликов вообще; нет роликов у фильтра; ошибка загрузки + «Повторить»); данные грузятся лениво `fetch("data/highlights.json", { cache: "no-store" })`.
- Мобильная сетка вкладок (вкладок 10): на ≤ 520px 10-я вкладка не должна оставаться одна в строке и ничего не переполняет (решить способом на усмотрение: например, последняя вкладка на всю строку); проверить скриншотом на 390px.

- [ ] **Step 1: Failing test** `highlights-site-sync.test.mjs`: в `index.html` есть `data-tab="highlights"`, `id="highlightsSection"`, `<script src="highlights.js">`, `"highlights"` в `VALID_TABS` и в `noTableTab`, вызов `renderHighlightsSection()` в `render`, `glass.css?v=` ≥ 7; в тексте `renderHighlightsSection` и `loadHighlights` нет эмодзи (`\p{Extended_Pictographic}`), есть `data/highlights.json`, `no-store`, `escapeHtml`, `preload="none"`, `noopener`; в функции нет `autoplay` вне создания видео-элемента (строка `autoplay` встречается только вместе с `createElement("video")`/`<video`).
- [ ] **Step 2:** запуск — FAIL.
- [ ] **Step 3:** Реализовать вкладку и стили (стеклянные панели по образцу `.cab-*` / `.duel-box`, цвета только из переменных).
- [ ] **Step 4:** `node --test test/highlights-site-sync.test.mjs` PASS; `npm test` зелёный.
- [ ] **Step 5:** Commit: `docs/index.html`, `docs/glass.css`, тест.

---

### Task 5: Команда бота `/highlights` и workflow

**Files:**
- Create: `scripts/lib/highlightsCommand.mjs`
- Create: `.github/workflows/refresh-highlights.yml`
- Modify: `bot/src/worker.mjs` (разбор команды ДО разбора ссылок; `handleHighlightsCommand`; упоминание в `HINT`)
- Modify: `bot/wrangler.toml` (`WORKFLOW_HIGHLIGHTS_FILE = "refresh-highlights.yml"`)
- Modify: `bot/README.md`
- Test: `test/highlights-command.test.mjs`; дополнить `test/bot-worker.test.mjs`

**Interfaces:**
- Produces: `export function parseHighlightsCommand(text: string): null | { kind: "highlights" } | { error: string }` — регэксп `^\s*\/highlights(?:@\w+)?(?:\s+([\s\S]*))?$` (без учёта регистра); пустые параметры → `{ kind: "highlights" }`; непустые → `{ error: HIGHLIGHTS_HINT }` (`"Команда /highlights пишется без параметров."`); не команда → `null`.
- Produces: в воркере `handleHighlightsCommand(env, chatId, command, fetchFn)`: ошибка → сообщение с текстом ошибки; `queueIsFull(env, fetchFn, env.WORKFLOW_HIGHLIGHTS_FILE)` → `BUSY_HIGHLIGHTS` («Дозагрузка хайлайтов уже идёт, и в очереди есть ещё одна. Подожди моего сообщения «Готово» и пришли команду ещё раз.»); иначе `dispatchWorkflow(env, file, {}, fetchFn)` и ответ «Принял, дозагружаю хайлайты. Напишу, когда закончу.»; неудача диспетча — сообщение «Не удалось запустить дозагрузку: GitHub ответил <status>. <body>».
- Workflow `refresh-highlights.yml`: `workflow_dispatch` без входов; права `contents: write`, `pages: write`; `concurrency: { group: update-stats, cancel-in-progress: false }` (та же группа, что у `update-stats.yml`); шаги: checkout, setup-node 24, `git pull --ff-only`, `node scripts/refresh-highlights.mjs` (число `highlights-updated=M` сохранить в `$GITHUB_ENV`), `node scripts/build.mjs`, коммит и `git push` только если `git diff --cached` не пуст (с `git pull --rebase` перед push при отказе, как в `update.mjs`/`set-matchday.yml`), запрос сборки Pages (как в `update-stats.yml`), итог в Telegram («Готово: подтянуто новых видео: M. Сайт обновится через минуту-две.» / «Готово, новых видео нет.» / «Ошибка дозагрузки хайлайтов. Лог: <url>»), без куки cybershoke.

- [ ] **Step 1: Failing tests:** `parseHighlightsCommand` — `/highlights` и `/Highlights@my_bot` → `{ kind: "highlights" }`, `/highlights 5` → `error`, `/maps ...`, обычный текст и ссылка на матч → `null`; в `bot-worker.test.mjs` (ENV + `WORKFLOW_HIGHLIGHTS_FILE: "refresh-highlights.yml"`): `/highlights` от разрешённого чата → диспетч запрошен по URL с `refresh-highlights.yml/dispatches` (без `inputs` или пустые) и ответ с «дозагружаю»; при двух активных запусках (`runs`) — диспетча нет, ответ `BUSY_HIGHLIGHTS`; `/highlights 1` → диспетча нет, ответ с подсказкой; чужой `chat.id` → тишина; ссылка на матч по-прежнему запускает `update-stats.yml`; `HINT` упоминает `/highlights`; `wrangler.toml` содержит `WORKFLOW_HIGHLIGHTS_FILE` и файл workflow существует.
- [ ] **Step 2:** запуск — FAIL.
- [ ] **Step 3:** Реализовать; `bot/README.md` — раздел про `/highlights` и напоминание, что после правки воркера нужен `npx wrangler deploy` из `bot/`.
- [ ] **Step 4:** тесты PASS; `npm test` зелёный.
- [ ] **Step 5:** Commit: перечисленные файлы + тесты.

---

### Task 6: Живая проверка, документация, итог

**Files:**
- Modify: `CLAUDE.md` (вкладка «Хайлайты», `highlights.json`, дозагрузка в `update`, `/highlights`, окно 14 дней, вкладок 10)
- Modify: `test/assists-containment.test.mjs` (если не сделано в Task 2)
- Data: `data/matches/*.json` (разовая живая дозагрузка), `docs/data/highlights.json`

- [ ] **Step 1:** Живая дозагрузка: `node scripts/refresh-highlights.mjs` (ожидается подтянуто ≥ 1: матч 14345608 от 2.12 был `waiting`, у cybershoke он уже `ready`); `git diff --stat data/` показывает только затронутые файлы матчей, внутри них изменено только `data.highlight` (сверить `git diff` одного файла); повторный запуск → `подтянуто 0`.
- [ ] **Step 2:** `npm run build` (вернуть `stats.json` к прежнему, кроме `generatedAt`, если иных изменений нет); `docs/data/highlights.json` содержит 25 роликов в 5 сессиях.
- [ ] **Step 3:** Локальный просмотр (`npm run preview`, Edge через CDP как в предыдущем этапе): скриншоты вкладки на 1280px и 390px в обеих темах (свёрнутые/раскрытые сессии, фильтр по игроку, пустое состояние, ошибка загрузки при переименованном `highlights.json`); консоль без ошибок, `scrollWidth <= innerWidth`; реальное воспроизведение одного ролика на десктопе (клик по превью → `video.readyState > 0` и `currentTime` растёт), второй клик останавливает первый.
- [ ] **Step 4:** Обновить `CLAUDE.md`; `npm test` целиком зелёный.
- [ ] **Step 5:** Commit по просьбе владельца; push только по отдельной просьбе. В итоговом сообщении напомнить: команда `/highlights` заработает после `npx wrangler deploy` из `bot/`.

---

## Self-review

- Покрытие спеки: дозагрузка в `update` и правила записи (T1), поле `highlight`, алиасы, `highlights.json`, containment (T2), фильтр и группировка (T3), вкладка, плеер по клику, пустые/ошибочные состояния, мобильная сетка вкладок (T4), `/highlights`, workflow, README, `wrangler.toml`, деплой владельцем (T5), живая проверка и документация (T6). Не делаем: 9:16, ночной cron, шаринг, скачивание, фильтр по тегам.
- Согласованность: `compactHighlight` (T2) → `buildHighlights` (T2) → формат в `Highlights.*` (T3) → `renderHighlightsSection` (T4) используют одни и те же поля (`steamid64, playerName, reason, round, map, lobbyId, duration, url, thumb`). `refresh-highlights.mjs` (T1) переиспользуется workflow (T5).
- Пропорция: сложные места (дозагрузка, команда бота) описаны сигнатурами и поведением, без тел.
