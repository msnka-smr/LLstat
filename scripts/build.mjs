// Этап 3: build полностью пересобирает docs/data/stats.json из сырых файлов
// data/matches/*.json — никогда не читает предыдущий stats.json и не ходит в сеть.
import { readFile, writeFile, mkdir, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { normalizeLobby } from "./lib/normalize.mjs";
import { applyAliases } from "./lib/aliases.mjs";
import { assignSessions } from "./lib/session.mjs";
import { aggregatePlayerMaps } from "./lib/aggregate.mjs";
import { computeThreshold } from "./lib/qualify.mjs";
import { sortRows } from "./lib/sort.mjs";
import { buildSessionsOutput } from "./lib/sessionsOutput.mjs";
import { computeRatingHistory } from "./lib/ratingHistory.mjs";
import { computeRecords } from "./lib/records.mjs";
import { computeRecap } from "./lib/recap.mjs";
import { computeAllTimeRating, computeRatingDelta, computeMapBaseline } from "./lib/allTimeRating.mjs";
import { buildCabinet } from "./lib/cabinetOutput.mjs";
import { buildHighlights } from "./lib/highlightsOutput.mjs";
import { summarizeMapFrequency, mapIconUrl, mapBannerUrl } from "./lib/mapCatalog.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MATCHES_DIR = path.join(ROOT, "data", "matches");
const CONFIG_PATH = path.join(ROOT, "data", "config.json");
const PLAYERS_PATH = path.join(ROOT, "data", "players.json");
const THRESHOLD_STATE_PATH = path.join(ROOT, "data", "threshold-state.json");
const OUTPUT_PATH = path.join(ROOT, "docs", "data", "stats.json");
const CABINET_PATH = path.join(ROOT, "docs", "data", "cabinet.json");
const HIGHLIGHTS_PATH = path.join(ROOT, "docs", "data", "highlights.json");

const DEFAULT_CONFIG = {
  coreSteamIds: [],
  steamAliases: {},
  sessionGapHours: 6,
  sessionTimezone: "Europe/Samara",
  qualifyShare: 0.3,
  qualifyMinMaps: 5,
};

async function readJson(filePath, fallback) {
  try {
    return JSON.parse(await readFile(filePath, "utf8"));
  } catch (err) {
    if (err.code === "ENOENT") return fallback;
    throw err;
  }
}

async function writeJson(filePath, value) {
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, JSON.stringify(value, null, 2) + "\n");
}

async function loadAllMaps() {
  await mkdir(MATCHES_DIR, { recursive: true });
  const files = await readdir(MATCHES_DIR);
  const maps = [];
  for (const file of files) {
    if (!file.endsWith(".json")) continue;
    const raw = await readJson(path.join(MATCHES_DIR, file), null);
    if (!raw) continue;
    maps.push(...normalizeLobby(raw));
  }
  return maps;
}

function countCorePlayers(map, coreSteamIds) {
  if (!coreSteamIds.length) return null;
  const core = new Set(coreSteamIds.map(String));
  return map.players.filter((p) => core.has(p.steamid64)).length;
}

function updatePlayersRegistry(registry, maps) {
  // сортируем по времени, чтобы "последний ник" был действительно последним
  const byTime = [...maps].sort((a, b) => (a.playedAt ?? 0) - (b.playedAt ?? 0));
  for (const map of byTime) {
    for (const p of map.players) {
      const entry = registry[p.steamid64] ?? {
        displayName: null,
        nicknames: [],
        lastSeenName: null,
        avatarUrl: null,
      };
      if (!p.aliased) {
        if (!entry.nicknames.includes(p.name)) entry.nicknames.push(p.name);
        entry.lastSeenName = p.name;
        if (p.avatar) entry.avatarUrl = p.avatar;
      }
      registry[p.steamid64] = entry;
    }
  }
  return registry;
}

function displayName(registry, steamid64) {
  const entry = registry[steamid64];
  return entry?.displayName ?? entry?.lastSeenName ?? steamid64;
}

function buildRow(steamid64, registry, mapsForPlayer, threshold, rating) {
  const agg = aggregatePlayerMaps(mapsForPlayer);
  const totalRounds = mapsForPlayer.reduce((sum, m) => sum + (m.mapTotalRounds ?? 0), 0);
  return {
    steamid64,
    name: displayName(registry, steamid64),
    avatarUrl: registry[steamid64]?.steamAvatarUrl ?? registry[steamid64]?.avatarUrl ?? null,
    steamProfileUrl: `https://steamcommunity.com/profiles/${steamid64}`,
    totalRounds,
    mapsPlayed: agg.mapsPlayed,
    wins: agg.wins,
    losses: agg.losses,
    winRate: agg.mapsPlayed ? agg.wins / agg.mapsPlayed : null,
    k: agg.k,
    d: agg.d,
    kd: agg.kd,
    kdDiff: agg.k - agg.d,
    a: agg.a,
    aPerMap: agg.aPerMap,
    hsPct: agg.hsPct,
    adr: agg.adr,
    kast: agg.kast,
    kastMaps: agg.kastMaps,
    rating,
    isQualified: agg.mapsPlayed >= threshold,
  };
}

async function main() {
  const config = { ...DEFAULT_CONFIG, ...(await readJson(CONFIG_PATH, {})) };
  const registry = await readJson(PLAYERS_PATH, {});

  const allMaps = applyAliases(await loadAllMaps(), config.steamAliases);

  const includedMaps = allMaps.filter((m) => {
    const coreCount = countCorePlayers(m, config.coreSteamIds);
    return coreCount === null || coreCount >= 3;
  });

  updatePlayersRegistry(registry, includedMaps);
  await writeJson(PLAYERS_PATH, registry);

  const { maps: sortedMaps, sessions } = assignSessions(includedMaps, {
    gapHours: config.sessionGapHours,
    timezone: config.sessionTimezone,
  });
  const lastSession = sessions[sessions.length - 1] ?? null;

  const byPlayerAllTime = new Map();
  for (const map of sortedMaps) {
    for (const p of map.players) {
      const list = byPlayerAllTime.get(p.steamid64) ?? [];
      list.push({ ...p, mapTotalRounds: map.totalRounds, sessionId: map.sessionId, mapId: map.mapId });
      byPlayerAllTime.set(p.steamid64, list);
    }
  }

  const threshold = computeThreshold(
    [...byPlayerAllTime.values()].map((maps) => maps.length),
    { qualifyShare: config.qualifyShare, qualifyMinMaps: config.qualifyMinMaps }
  );
  const maxMaps = Math.max(0, ...[...byPlayerAllTime.values()].map((maps) => maps.length));

  // Рейтинг "за всё время" оценивает карту относительно постоянной группы: baseline карты — средний
  // балл постоянных игроков (основной список, mapsPlayed >= порога) на этой карте.
  const coreIds = new Set(
    [...byPlayerAllTime.entries()].filter(([, maps]) => maps.length >= threshold).map(([id]) => id)
  );
  const baselineByMap = new Map(sortedMaps.map((map) => [map.mapId, computeMapBaseline(map.players, coreIds)]));
  for (const maps of byPlayerAllTime.values()) for (const m of maps) m.baseline = baselineByMap.get(m.mapId);

  // byPlayerAllTime уже хронологический: sortedMaps идёт по playedAt, и мы
  // только добавляем в список каждого игрока по ходу этого же перебора.
  // История для графика "Динамика рейтинга": тот же replay, что и рейтинг выше.
  const ratingHistoryInput = {};
  const allTimeRows = [...byPlayerAllTime.entries()].map(([steamid64, mapsForPlayer]) => {
    const { rating, history } = computeAllTimeRating(mapsForPlayer);
    ratingHistoryInput[steamid64] = { matches: mapsForPlayer, history };
    const row = buildRow(steamid64, registry, mapsForPlayer, threshold, Math.round(rating));
    row.ratingDelta = computeRatingDelta(mapsForPlayer, history, lastSession?.id ?? null);
    return row;
  });
  const allTimeRowsSorted = sortRows(allTimeRows, "rating", "desc");

  // Вкладка "Карты": статистика по каждой карте за всю историю, без привязки
  // к сессиям и без рейтинга — тот же пул карт (sortedMaps), что и "За всё
  // время", просто сгруппированный по имени карты вместо игрока.
  const mapsOutput = summarizeMapFrequency(sortedMaps).map(({ mapKey, displayName: mapDisplayName, timesPlayed }) => {
    const byPlayerOnMap = new Map();
    for (const map of sortedMaps) {
      if (map.map !== mapKey) continue;
      for (const p of map.players) {
        const list = byPlayerOnMap.get(p.steamid64) ?? [];
        list.push({ ...p, mapTotalRounds: map.totalRounds });
        byPlayerOnMap.set(p.steamid64, list);
      }
    }
    const players = [...byPlayerOnMap.entries()].map(([steamid64, mapsForPlayer]) =>
      buildRow(steamid64, registry, mapsForPlayer, 0, null)
    );
    // Сортировка по умолчанию — число карт, при равенстве выше тот, у кого
    // лучше K/D. sortRows сортирует только по одной колонке, поэтому сначала
    // сортируем по kd (вторичный ключ), а затем стабильно — по mapsPlayed:
    // Array.prototype.sort в Node гарантированно стабилен (ES2019), так что
    // порядок внутри "ничьей" по mapsPlayed останется таким, как после
    // первого прохода.
    const playersByMapsThenKd = sortRows(sortRows(players, "kd", "desc"), "mapsPlayed", "desc");
    return {
      mapKey,
      displayName: mapDisplayName,
      iconUrl: mapIconUrl(mapKey),
      bannerUrl: mapBannerUrl(mapKey),
      timesPlayed,
      players: playersByMapsThenKd,
    };
  });

  // Порог плавает и нигде не запоминается (пересчитывается каждый build), но если
  // он вырос настолько, что кто-то выпал из квалификации — молча посереть для
  // человека выглядит как баг. Единственное, что переживает между запусками —
  // сам факт "кто был квалифицирован при каком пороге", специально для этого баннера.
  const prevThresholdState = await readJson(THRESHOLD_STATE_PATH, null);
  const qualifiedNowIds = allTimeRowsSorted.filter((r) => r.isQualified).map((r) => r.steamid64);
  let qualificationDrop = null;
  if (prevThresholdState && threshold > prevThresholdState.threshold) {
    const droppedIds = prevThresholdState.qualifiedSteamIds.filter(
      (id) => !qualifiedNowIds.includes(id)
    );
    if (droppedIds.length) {
      qualificationDrop = {
        previousThreshold: prevThresholdState.threshold,
        threshold,
        droppedNames: droppedIds.map((id) => displayName(registry, id)),
      };
    }
  }
  await writeJson(THRESHOLD_STATE_PATH, { threshold, qualifiedSteamIds: qualifiedNowIds });

  // Все игровые вечера, от новых к старым. Пороги квалификации для строк те же,
  // что для таблицы "За всё время" (текущие), — как и раньше для последней сессии.
  const sessionsOutput = buildSessionsOutput(
    sessions,
    (steamid64, mapsForPlayer, rating) => buildRow(steamid64, registry, mapsForPlayer, threshold, rating),
    (steamid64) => displayName(registry, steamid64)
  );

  // "Итоги вечера": считаем после sessionsOutput и истории рейтинга, обоим нужен один и тот же набор сессий.
  const ratingHistoryOut = computeRatingHistory(sessions, ratingHistoryInput);
  for (const s of sessionsOutput) s.recap = computeRecap(s, ratingHistoryOut);

  const output = {
    generatedAt: new Date().toISOString(),
    totalMapsCollected: sortedMaps.length,
    qualification: {
      threshold,
      maxMaps,
      qualifyShare: config.qualifyShare,
      qualifyMinMaps: config.qualifyMinMaps,
      qualificationDrop,
    },
    allTime: { players: allTimeRowsSorted },
    sessions: sessionsOutput,
    ratingHistory: ratingHistoryOut,
    records: computeRecords(sortedMaps, sessions),
    maps: mapsOutput,
  };

  await writeJson(OUTPUT_PATH, output);
  // «Личный кабинет»: отдельный файл, грузится страницей только при открытии вкладки; без отступов ради размера
  await mkdir(path.dirname(CABINET_PATH), { recursive: true });
  await writeFile(CABINET_PATH, JSON.stringify(buildCabinet(sessions)) + "\n");
  // «Хайлайты»: тоже отдельный файл, страница грузит его при открытии вкладки
  const highlightName = (id, fallback) => (registry[id] ? displayName(registry, id) : fallback);
  await writeFile(HIGHLIGHTS_PATH, JSON.stringify(buildHighlights(sessions, highlightName)) + "\n");

  console.log(`Карт учтено: ${sortedMaps.length}, сессий: ${sessions.length}, порог: ${threshold} карт (максимум ${maxMaps}).`);
  console.log(`Записано в ${path.relative(ROOT, OUTPUT_PATH)}`);
}

main().catch((err) => {
  console.error(err.stack ?? err.message);
  process.exit(1);
});
