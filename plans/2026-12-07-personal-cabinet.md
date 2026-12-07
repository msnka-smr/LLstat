# Личный кабинет Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Новая вкладка сайта «Личный кабинет»: статистика игрока из разбора демки cybershoke по подвкладкам, периоды «Всё время» / «Месяц», сравнение с другим игроком полосками.

**Architecture:** `normalize.mjs` вытаскивает из `match_more_stats.maps[1].stats.profiles[id].card` плоский набор чисел и кладёт его в нормализованную карту (`cabinet`); новый `scripts/lib/cabinetOutput.mjs` собирает из сессий компактный `docs/data/cabinet.json` (строки игрок×карта, массивы); `build.mjs` его пишет. Страница грузит файл лениво при открытии вкладки, агрегаты по периоду считает чистый `docs/cabinet.js` (`window.Cabinet`), рисует `renderCabinetSection` в `index.html`.

**Tech Stack:** Node ≥ 20 (`node --test`), ванильный JS/HTML/CSS без сборки, Glass-стили в `docs/glass.css`.

**Spec:** `specs/2026-12-07-personal-cabinet-design.md`

## Global Constraints

- `stats.json` не растёт: в него ничего нового не кладём (сырой `cabinet` карты НЕ копировать в `sessionsOutput.mjs`).
- Рейтинги, `ratingHistory`, рекорды, итоги вечера и существующие таблицы не меняются; новые метрики туда не попадают (дополнить `test/assists-containment.test.mjs`).
- K/D, ADR, HS, KAST, ассисты — из лобби (как на «За всё время»); из `card` только impact, mvp, kpr, fk, fd, клатчи, мультикиллы, трейды, аим, гранаты.
- Отсутствующее значение = `null`, не ноль; не входит в сумму и в знаменатель; подпись «по N из M карт», где N < M.
- KAST > 100 режем до 100 (`capKast`).
- Периоды: «Всё время» и «Месяц» (`Duel.pickSessions(sessions, "month")`). Без «5 вечеров».
- «Себя» — `localStorage` `llstat:duelMe`. Кнопки «Поделиться» нет. Эмодзи нет, только SVG/CSS. Цвета только через переменные темы, обе темы.
- `cabinet.json` ≤ 500 КБ. Страница: 1280px и 390px без горизонтального скролла.
- При правке `glass.css` увеличить `?v=N` в `index.html` (сейчас 5).
- Коммитим только по просьбе владельца; пушим только по просьбе. Язык UI и документации — русский.

## Review Focus

- Профиль игрока есть, но у него нет группы/плитки (например, нет `aim`): сборка не падает, поле `null`, на странице «—».
- Игрок без единой карты с разбором демки в периоде: подвкладки Aim/Гранаты/Opening/Клатчи показывают понятную заглушку, General работает по лобби.
- Нулевые знаменатели: 0 смертей (K/D), 0 раундов, оба значения в сравнении равны 0 — не `Infinity`/`NaN`, полоска 50/50 нейтральная.
- `cabinet.json` не загрузился (404/офлайн/битый JSON): вкладка показывает сообщение, остальной сайт работает.
- Два аккаунта одного человека (алиасы) в одной карте: запись основного, вторая отбрасывается; без алиаса игроки не склеиваются.

---

### Task 1: Профиль из демки в нормализованной карте

**Files:**
- Modify: `scripts/lib/normalize.mjs` (рядом с `compactWeapons`, вызов в `normalizeBasicMap`, около строки 252)
- Modify: `scripts/lib/aliases.mjs` (`applyAliases`: ключи `cabinet` через `canon`, как у `weapons`)
- Test: `test/cabinet-normalize.test.mjs`

**Interfaces:**
- Produces: `export const CARD_FIELDS: string[]` (порядок фиксирован): `impact, mvp, kpr, fk, fd, v1, v2, v3, v4, v5, k2, k3, k4, k5, trade_kills, traded_deaths, accuracy, head_acc, spray, counter_strafe, ttk, enemies_flashed, utility_damage, flashes, smokes, he, molotov`.
- Produces: `export function compactCards(demoStats): { [steamid64]: { [field]: number | null } } | null` — `null`, если нет `profiles`. Поле, которого нет в `card.groups[].tiles[]`, — `null`.
- Produces: поле `cabinet` у карты из `normalizeBasicMap` (результат `compactCards`).

- [ ] **Step 1: Failing tests** в `test/cabinet-normalize.test.mjs`: `compactCards` на синтетическом профиле (группы `basic`+`clutches`, без `aim`) даёт `impact: 1.98`, `v3: 1`, `accuracy: null`; без `profiles` → `null`; `applyAliases` переносит ключ `cabinet` на канонический id; на реальном `data/matches/10127963.json` через `normalizeLobby` у каждой карты есть `cabinet` и у каждого из 10 игроков все `CARD_FIELDS` — число или `null`, ровно ключи `CARD_FIELDS`.
- [ ] **Step 2:** `node --test test/cabinet-normalize.test.mjs` — FAIL (нет экспорта).
- [ ] **Step 3:** Реализовать `CARD_FIELDS`, `compactCards` (плитки ищутся по `key` во всех группах, значение `Number`, нечисло → `null`), подключить в `normalizeBasicMap` (`cabinet: compactCards(demoStats)`), расширить `applyAliases`.
- [ ] **Step 4:** тот же запуск — PASS; `npm test` целиком зелёный.
- [ ] **Step 5:** Commit (по просьбе владельца): `git add scripts/lib/normalize.mjs scripts/lib/aliases.mjs test/cabinet-normalize.test.mjs`, сообщение «кабинет: компактный профиль игрока из демки».

---

### Task 2: Сборка cabinet.json

**Files:**
- Create: `scripts/lib/cabinetOutput.mjs`
- Modify: `scripts/build.mjs` (после записи `stats.json`: `writeFile` компактного JSON без отступов в `docs/data/cabinet.json`, строка в лог)
- Test: `test/cabinet-output.test.mjs`

**Interfaces:**
- Consumes: `CARD_FIELDS` из Task 1; `sessions` из `assignSessions` (карты с `players`, `cabinet`, `totalRounds`, `sessionId`, `playedAt`, `mapId`).
- Produces: `export const METRICS: Array<{ key, label, tab, type, agg, better }>`: `tab` ∈ `general|aim|grenades|opening|clutch`; `type` ∈ `int|float1|float2|pc|signed|ms`; `agg` ∈ `sum|wavg|ratio`; `better` ∈ `high|low`. Метрики лобби (`kd`, `plus_minus`, `adr`, `kast`, `hs`, `a`) и карточные (все `CARD_FIELDS`, `better: "low"` у `fd`, `traded_deaths`, `ttk`). Подвкладки: General = kd, plus_minus, adr, kast, hs, a, impact, mvp, kpr; Aim = accuracy, head_acc, spray, counter_strafe, ttk; Гранаты = utility; Opening и трейды = fk, fd, trade_kills, traded_deaths; Клатчи = v1–v5, k2–k5.
- Produces: `export function buildCabinet(sessions): { version: 1, metrics: METRICS, fields: string[], players: { [steamid64]: { rows: any[][] } } }`. Строка: `[mapId, sessionId, playedAt, rounds, k, d, a, hs, adr, kast, ...значения CARD_FIELDS]`; `fields` описывает порядок (`["mapId","sessionId","playedAt","rounds","k","d","a","hs","adr","kast", ...CARD_FIELDS]`). Строка пишется для КАЖДОЙ карты игрока (лобби-значения есть всегда); карточные поля `null`, если у карты нет профиля или поля.
- Produces: `docs/data/cabinet.json`.

- [ ] **Step 1: Failing tests:** синтетические сессии → строка с правильным порядком и `null` на карте без `cabinet`; `rounds` = `totalRounds`; игрок без записи профиля на карте с профилем → карточные `null`; на реальном `docs/data/cabinet.json` (после `npm run build`): число карт у игрока равно `mapsPlayed` из `stats.json`, у 70 карт есть карточные значения (хотя бы одно не `null`), размер файла ≤ 500 000 байт.
- [ ] **Step 2:** запуск — FAIL.
- [ ] **Step 3:** Реализовать `METRICS`, `buildCabinet`; в `build.mjs` вызвать на `sessions` и записать файл.
- [ ] **Step 4:** `npm run build`, затем `node --test test/cabinet-output.test.mjs` — PASS; `git diff --stat docs/data/stats.json` пусто по существу (кроме `generatedAt`); `npm test` зелёный.
- [ ] **Step 5:** Commit: `cabinetOutput.mjs`, `build.mjs`, тест, `docs/data/cabinet.json`.

---

### Task 3: Логика агрегатов и сравнения (`docs/cabinet.js`)

**Files:**
- Create: `docs/cabinet.js` (`window.Cabinet`, по образцу `docs/duel.js`)
- Test: `test/cabinet.test.mjs` (грузит файл через `vm`, как `test/duel.test.mjs`)

**Interfaces:**
- Consumes: формат `cabinet.json` из Task 2 (`fields`, `metrics`, `players[id].rows`).
- Produces:
  - `Cabinet.aggregate(cabinet, steamid64, sessionIds | null): { maps: number, demoMaps: number, values: { [key]: { value: number|null, n: number, perMap: number|null } } }` — `sessionIds` = список id сессий периода, `null` = всё время.
  - `Cabinet.compare(aggA, aggB, metrics): Array<{ key, a, b, share: number|null, winner: "a"|"b"|"tie"|null }>` — `share` = доля A на полоске 0–1; для `better: "low"` доля инвертируется, чтобы бóльшая часть полоски всегда у лучшего.
  - `Cabinet.formatValue(value, type): string` — `null` → «—»; `pc` → «81%»; `signed` → «+20»/«−3» (знак минус U+2212); `ms` → «284 мс»; `float2`/`float1` — две/одна цифра с запятой.
- Правила агрегации: `kd` = Σk/Σd (d=0 → `null`); `plus_minus` = Σ(k−d); `hs` = Σhs/Σk × 100; `a`, `mvp`, `fk`, `fd`, клатчи, мультикиллы, трейды, гранаты — суммы (`perMap` = сумма/n карт, где поле не `null`); `adr`, `kast` (cap 100), `impact`, `kpr`, `accuracy`, `head_acc`, `spray`, `counter_strafe`, `ttk`, `utility_damage`, `enemies_flashed` — среднее, взвешенное по `rounds`, только по картам, где поле не `null`; `n` = число карт, вошедших в метрику; `demoMaps` = карты, где хоть одно карточное поле не `null`.

- [ ] **Step 1: Failing tests:** `aggregate` на трёх синтетических картах (одна без профиля) даёт `kd = Σk/Σd`, взвешенный `adr`, `n = 2` у `accuracy`, `demoMaps = 2`, `maps = 3`; `sessionIds` фильтрует строки; игрок без строк → `maps: 0`, все `value: null`; `d = 0` → `kd: null`; `compare`: у `ttk` (low) меньшее значение побеждает и `share` инвертирован, при обоих `0` → `share: 0.5`, `winner: "tie"`, при `null` → `winner: null`; `formatValue` на всех шести типах и на `null`.
- [ ] **Step 2:** `node --test test/cabinet.test.mjs` — FAIL.
- [ ] **Step 3:** Реализовать модуль (IIFE, `window.Cabinet`), чистые функции, без DOM.
- [ ] **Step 4:** тест PASS; `npm test` зелёный.
- [ ] **Step 5:** Commit: `docs/cabinet.js`, `test/cabinet.test.mjs`.

---

### Task 4: Вкладка на странице

**Files:**
- Modify: `docs/index.html` (кнопка вкладки после «Оружие»; `VALID_TABS`; `noTableTab()`; `<script src="cabinet.js">` рядом с `duel.js`; контейнер `<div id="cabinetSection">` рядом с `duelSection`; `state.cabinet`; вызов `renderCabinetSection()` в `render()`; новая функция `renderCabinetSection`)
- Modify: `docs/glass.css` (стили кабинета; поднять `?v=` в `index.html` до 6)
- Test: `test/cabinet-site-sync.test.mjs` (по образцу `test/matchday-site-sync.test.mjs`)

**Interfaces:**
- Consumes: `Cabinet.aggregate/compare/formatValue` (Task 3), `Duel.pickSessions(sessions, "month")`, `state.data.allTime.players` (имя, аватар, `rating`, тир через существующий `tierFor`/аналог для `ALLTIME_TIERS`), `state.data.sessions` (число карт игрока в периоде).
- Produces: `state.cabinet = { me, other, period: "all"|"month", subtab, status: "idle"|"loading"|"ready"|"error", data }`; `renderCabinetSection()`.
- Ленивая загрузка: при первом открытии вкладки `fetch("data/cabinet.json", { cache: "no-store" })`, статусы «Загрузка…» / сообщение об ошибке.
- Экран: шапка (аватар `steamAvatarUrl`/`avatarUrl`, ник, тир и рейтинг «За всё время», «карт: N, с разбором демки: M», чипы периода «Всё время»/«Месяц», селект игрока, селект «Сравнить с…» с пустым значением = без сравнения); подвкладки General · Aim · Гранаты · Opening и трейды · Клатчи и мультикиллы; плитки (General, Aim, Гранаты, Opening) и ряды (клатчи 1v1…1v5, мультикиллы 2k…5k); подпись «по N из M карт» где N < M; режим сравнения — строка «A · полоска · B» с подсветкой лучшего, цвета игроков — переменные темы (новые `--cab-a`, `--cab-b` в обеих темах); заглушки из Review Focus; «себя» читать/писать через `llstat:duelMe` (в try/catch, как в `loadDuelMe`).

- [ ] **Step 1: Failing test** `test/cabinet-site-sync.test.mjs`: в `index.html` есть `data-tab="cabinet"`, `"cabinet"` в `VALID_TABS` и в `noTableTab`, подключён `cabinet.js`, есть `id="cabinetSection"`, поднятый `glass.css?v=6`; в тексте `renderCabinetSection` нет эмодзи (диапазон `\p{Extended_Pictographic}`), нет упоминания «5 вечеров».
- [ ] **Step 2:** запуск — FAIL.
- [ ] **Step 3:** Реализовать вкладку по описанию выше; стили в `glass.css` через переменные темы; мобильная раскладка: подвкладки в строку с переносом без горизонтального скролла страницы, плитки по 2 в ряд.
- [ ] **Step 4:** `node --test test/cabinet-site-sync.test.mjs` PASS; `npm test` зелёный.
- [ ] **Step 5:** Commit: `docs/index.html`, `docs/glass.css`, тест.

---

### Task 5: Проверка в браузере, containment, документация

**Files:**
- Modify: `test/assists-containment.test.mjs` (новые метрики кабинета не появляются в `allTime`, строках сессий, `ratingHistory`, `records`, `recap`; `stats.json` не содержит поля `cabinet`)
- Modify: `CLAUDE.md` (раздел про вкладку «Личный кабинет», `cabinet.json`, откуда какие метрики; поправить список вкладок и «opening-duels/clutches… не показываем» → «только в Личном кабинете»; число карт 79)
- Modify: `specs/2026-12-04-player-stats-design.md` не трогать; в `specs/2026-12-07-personal-cabinet-design.md` поправить п.1 «Уточнений»: строки пишутся для всех карт игрока (карточные `null` без профиля)

- [ ] **Step 1:** Дописать containment-тест; запуск — PASS (он должен упасть, если ключи кабинета утекут в `stats.json`: проверить, временно добавив поле, затем откатить).
- [ ] **Step 2:** Локальный просмотр: `npm run preview` (http://localhost:8123), Playwright + Edge по CLAUDE.md. Скриншоты вкладки в тёмной и светлой темах, 1280px и 390px: General, Aim, режим сравнения (две «разные» метрики и одна `low`), игрок без разбора демки, период «Месяц». Консоль без ошибок, `document.documentElement.scrollWidth <= window.innerWidth` на 390px.
- [ ] **Step 3:** Показать скриншоты владельцу, поправить по замечаниям.
- [ ] **Step 4:** Обновить `CLAUDE.md` и спеку; `npm test` целиком зелёный.
- [ ] **Step 5:** Commit по просьбе владельца; push только по отдельной просьбе.

---

## Self-review

- Покрытие спеки: данные из `card` (T1), отдельный `cabinet.json` + сборка (T2), агрегаты/null/сравнение/`low`-метрики (T3), экран/подвкладки/периоды/шапка/«себя»/заглушки (T4), containment/документация/проверка на телефоне и в обеих темах (T5). «Топ оружия» и «5 вечеров» сознательно отсутствуют.
- Согласованность: `CARD_FIELDS` (T1) → `fields`/`METRICS` (T2) → `Cabinet.aggregate` (T3) → `renderCabinetSection` (T4) используют одни и те же ключи.
- Отклонение от спеки: строки пишутся для всех карт игрока (а не только с профилем), чтобы General работал по всем 79 картам; спека поправлена в T5.
