# HS / ADR / KAST / ассисты у игроков — план реализации

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** показать HS%, ADR, KAST и ассисты игроков на «За всё время» и «Сессии» (этап 1 из трёх; данные закладываем и под личный кабинет).

**Architecture:** `normalize.mjs` кладёт `hs/adr/kast` в игрока карты; `aggregate.mjs` считает взвешенные итоги; `build.mjs`/`sessionsOutput.mjs` выдают их в `stats.json`; `docs/index.html` рисует колонки. Рейтинги, рекорды, пороги не меняются. Сырые лобби перекачиваются целиком.

**Tech Stack:** Node ESM + `node --test`, ванильный JS/HTML/CSS, Playwright + Edge для проверки страницы (см. CLAUDE.md, «Тестирование изменений»).

**Spec:** `specs/2026-12-04-player-stats-design.md`

## Global Constraints

- Рейтинги («Сессии» 1–1500, «За всё время» 0–5000), пороги, рекорды, `recap`, `ratingHistory` НЕ меняются: после пересборки порядок игроков и рейтинги идентичны прежним.
- K/D, K, D всегда из лобби (`match_stats.live`); новые метрики — дополнительные поля.
- HS% = Σhs / Σk (не среднее процентов). ADR и KAST — средневзвешенные по `totalRounds` карты; KAST только по картам, где он не `null`, плюс `kastMaps`.
- Эмодзи в интерфейсе не использовать; цвета только через CSS-переменные; обе темы; 1280px и 375px без горизонтального скролла.
- Коммитить и пушить только по просьбе владельца (CLAUDE.md); русский язык в UI и документации.
- При правке `docs/glass.css` увеличить `?v=N` у `<link href="glass.css?v=5">` в `index.html` (сейчас 5).

## Review Focus

- Карты без KAST (4 карты 9.06, разбор «waiting»): `kast: null`, в агрегате не участвует, `kastMaps` меньше `mapsPlayed`; на странице «—» или подпись «по N картам», не «0%».
- Игрок с 0 убийств: `hsPct` = `null`, а не NaN/деление на 0.
- Перекачанные старые матчи теряют старый блок `match_more_stats.stats` (проверено на 10127963) → пойдут как `basic` вместо `full`. Счёт, победитель, составы, K/D, дуэли и оружие не должны измениться — это проверяет Task 3 до коммита данных.
- Игрок-алиас (`aliases.mjs`): метрики склеиваются с основным аккаунтом так же, как K/D.
- Старый формат демки (`normalizeFullMap`, у ещё не перекачанных файлов): `adr` и `kast` берём из демо-игрока (`p.adr`, `p.kast`), если в лобби `adr` нет.

---

### Task 1: normalize — hs, adr, kast у игрока карты

**Files:**
- Modify: `scripts/lib/normalize.mjs` (оба `players.push`/`map` в `normalizeFullMap`, добор из live, и `normalizeBasicMap`)
- Test: `test/normalize.test.mjs`

**Interfaces:**
- Produces: игрок карты получает поля `hs: number` (live.headshots ?? 0), `adr: number|null` (live.adr ?? демо `p.adr` ?? null), `kast: number|null` (проценты 0–100 или null). Новый хелпер `kastBySteamId(mapStats): Map<string, number>` — читает `mapStats.scoreboard.team_*.list[]` (`steamid64`, `kast`) нового формата; для `normalizeFullMap` kast = `p.kast`.

- [ ] **Step 1: Failing tests** в `test/normalize.test.mjs` (используйте существующие фикстуры/хелперы файла): (a) новый формат: лобби с `players[].match_stats.live {kills:15,headshots:4,adr:67,...}` и `maps[1].stats.scoreboard.team_2.list[{steamid64,kast:92}]` → игрок карты `{hs:4, adr:67, kast:92}`; (b) карта без `stats` (разбор «waiting») → `kast: null`, `adr` из live; (c) старый формат (`match_more_stats.stats.status==="finished"`, у демо-игрока `kast:67, adr:70`, live без `adr`) → `kast:67, adr:70`; (d) игрок, добранный из live (не попавший в демо) → `kast:null`.
- [ ] **Step 2:** `npm test -- test/normalize.test.mjs` → новые тесты FAIL.
- [ ] **Step 3:** Реализовать поля и `kastBySteamId`; обновить шапку-комментарий файла («демо-разбор не считаем» → метрики ADR/HS/KAST берутся как справочные, K/D по-прежнему из лобби).
- [ ] **Step 4:** `npm test` → всё PASS.

### Task 2: агрегация и вывод в stats.json

**Files:**
- Modify: `scripts/lib/aggregate.mjs`, `scripts/build.mjs` (`buildRow`), `scripts/lib/sessionsOutput.mjs` (игроки карты)
- Test: `test/aggregate.test.mjs`, `test/sessionsOutput.test.mjs`

**Interfaces:**
- Consumes: игрок карты из Task 1 + `mapTotalRounds` (его уже добавляют `build.mjs`/`sessionsOutput.mjs`).
- Produces: `aggregatePlayerMaps(mapsForPlayer)` дополнительно возвращает `{ a, aPerMap, hs, hsPct, adr, kast, kastMaps }`: `hsPct = k>0 ? hs/k : null` (доля 0–1), `adr`/`kast` — средневзвешенные по `mapTotalRounds` (если вес 0 или нет значений — `null`), `kastMaps` — число карт с kast. Строка игрока (`buildRow`) копирует эти поля. В `sessions[].maps[].players[]` добавляются `hs, adr, kast`.

- [ ] **Step 1: Failing tests:** три карты (раунды 24/20/16; adr 60/80/null; kast 50/null/70; k 10/10/0; hs 2/6/0) → `hsPct = 8/20`, `adr = (60*24+80*20)/44`, `kast = (50*24+70*16)/40`, `kastMaps = 2`; игрок с `k=0` → `hsPct === null`; все kast null → `kast === null, kastMaps === 0`; `aPerMap` = Σa / mapsPlayed. В `sessionsOutput.test.mjs`: игрок карты содержит `hs, adr, kast`.
- [ ] **Step 2:** Запустить → FAIL. **Step 3:** Реализовать. **Step 4:** `npm test` → PASS.

### Task 3: перекачка лобби и проверка, что ничего не сломалось

**Files:**
- Modify (данные): `data/matches/*.json`, `data/index.json`, `docs/data/stats.json`
- Scratch (не коммитить): копия старого `stats.json`, список id

**Interfaces:**
- Consumes: Task 1–2 (сборка уже умеет новые поля).

- [ ] **Step 1:** Скопировать `docs/data/stats.json` в scratchpad как эталон. Сделать `git status` — рабочее дерево по `data/` чистое.
- [ ] **Step 2:** Перекачать все лобби из `data/index.json`: `npm run add -- --force --file <файл с id>` (запросы идут с задержкой 2,5 с, около 3–4 минут; если Cloudflare отвечает 429/503 — скрипт сам повторяет). Куки не нужна.
- [ ] **Step 3:** `npm run build`.
- [ ] **Step 4:** Сравнить новый `stats.json` с эталоном throwaway-скриптом: для `allTime.players[]` и `sessions[].players[]` — `mapsPlayed, wins, k, d, kd, rating` совпадают; для `sessions[].maps[]` — `mapId, map, teams[].score/isWinner`, игроки `k/d/a/team` совпадают; число сессий и карт то же; `duels`/`weapons` не пропали (там, где были); `ratingHistory`, `records` идентичны. Ожидаемо могут отличаться только `statsTier`, `teams[].name`, новые поля. Любое другое расхождение — СТОП: показать владельцу список (какие матчи, что было → стало), откатить `git checkout -- data docs/data`, не продолжать.
- [ ] **Step 5:** Проверить покрытие: `adr` не `null` у всех игроков всех карт; `kast` `null` ровно у 4 карт 9.06 (9115489, 9117454, 9119022, 9122596); `npm test` PASS.

### Task 4: страница — колонки, строка на телефоне, подробности

**Files:**
- Modify: `docs/index.html` (`REQUIRED_COLUMNS` ~1190, `playerRowHtml` ~1845, `detailRowHtml`), при необходимости `docs/glass.css` (+ `?v`)

**Interfaces:**
- Consumes: поля строки игрока из Task 2: `hsPct, adr, kast, kastMaps, a, aPerMap`.
- Produces: колонки `hsPct` («HS%»), `adr` («ADR»), `kast` («KAST»), `a` («A») после «K/D», `collapseMobile: true`; форматтеры `fmtPct(v)` (доля → «41%», `null` → «—»), `fmtAdr(v)` (целое, `null` → «—»), `fmtKast(v)` (процент уже 0–100, «68%»).

- [ ] **Step 1:** Добавить колонки в `REQUIRED_COLUMNS` и ячейки в `playerRowHtml` (сортировка по клику работает по `id`; `null` — в конец). На вкладке «Карты» (`MAP_COLUMNS`) ничего не добавлять.
- [ ] **Step 2:** Строка `.player-meta` на телефоне: добавить группы «HS 41%», «ADR 72», «KAST 68%», «A 3.2» (неразрывные `pm-g`); если `kastMaps < mapsPlayed` — у KAST подпись `title`/в подробностях «по N картам».
- [ ] **Step 3:** В `detailRowHtml` добавить метрики «HS%», «ADR», «KAST (по N картам)», «Ассисты (всего / за карту)».
- [ ] **Step 4:** Проверка Playwright+Edge (CLAUDE.md): `npm run preview`, скриншоты «За всё время» и «Сессии» в светлой и тёмной теме на 1280px и 375px; ожидаем: колонки видны на десктопе, на телефоне строка под ником без горизонтального скролла, в консоли нет ошибок; у игрока без KAST — «—».

### Task 5: тесты-стражи и документация

**Files:**
- Modify: `test/assists-containment.test.mjs`, `CLAUDE.md`, `docs/rating-info.html`, `README.md` (если описывает поля)

- [ ] **Step 1:** Переписать `assists-containment.test.mjs`: ассисты и новые метрики разрешены в строках `allTime`/`sessions[].players` и в `sessions[].maps[].players`, но их НЕТ (`keysDeep` не содержит `hs/adr/kast/a/assists`) в `ratingHistory`, `records`, `recaps`; сохранить проверки про `duels` и `weapons`. Прогнать `npm test`.
- [ ] **Step 2:** CLAUDE.md: убрать два запрета («Ассисты ... ТОЛЬКО», «ADR/KAST/... убраны»), описать новые поля, источник KAST, правило взвешивания и что в рейтинги они не идут; оставить запрет для клатчей/opening/MVP («по-прежнему не возвращать без просьбы»). Обновить шапку-комментарий `aggregate.mjs`, если ещё говорит «ADR, KAST сюда не входят».
- [ ] **Step 3:** `docs/rating-info.html`: одна строка — HS%, ADR, KAST, ассисты показываются справочно и на рейтинг не влияют.
- [ ] **Step 4:** Итоговая проверка: `npm test` — все PASS; `git status` — список изменённых файлов показать владельцу; коммит и пуш — только по его просьбе.
