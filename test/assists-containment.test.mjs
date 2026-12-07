import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Справочные метрики (ассисты, HS%, ADR, KAST): с 2026-12-04 они показываются в таблицах
// «За всё время» и «Сессии» (владелец снял прежний запрет; по картам они лежат в
// sessions[].maps[].players[] для будущего «Личного кабинета»), но
// в рейтинги, историю рейтинга, рекорды и итоги вечера не идут. Дуэли и оружие по-прежнему
// живут только в sessions[].maps[].
const stats = JSON.parse(readFileSync("docs/data/stats.json", "utf8"));

function keysDeep(value, found = new Set()) {
  if (Array.isArray(value)) value.forEach((v) => keysDeep(v, found));
  else if (value && typeof value === "object") {
    for (const [k, v] of Object.entries(value)) { found.add(k); keysDeep(v, found); }
  }
  return found;
}

test("ассисты, HS, ADR и KAST есть в sessions[].maps[].players", () => {
  const players = stats.sessions.flatMap((s) => s.maps.flatMap((m) => m.players ?? []));
  assert.ok(players.length > 0);
  assert.ok(players.every((p) => Number.isInteger(p.a) && p.a >= 0));
  assert.ok(players.every((p) => Number.isInteger(p.hs) && p.hs >= 0));
  assert.ok(players.every((p) => p.adr === null || (typeof p.adr === "number" && p.adr >= 0)));
  assert.ok(players.every((p) => p.kast === null || (p.kast >= 0 && p.kast <= 100)));
  assert.ok(players.some((p) => p.adr !== null), "ADR должен быть хотя бы у части игроков");
  assert.ok(players.some((p) => p.kast !== null), "KAST должен быть хотя бы у части игроков");
});

test("строки игроков (allTime и сессии) несут a, aPerMap, hsPct, adr, kast, kastMaps", () => {
  const rows = [...stats.allTime.players, ...stats.sessions.flatMap((s) => s.players)];
  assert.ok(rows.length > 0);
  for (const r of rows) {
    assert.ok(Number.isInteger(r.a) && r.a >= 0, "a");
    assert.ok(typeof r.aPerMap === "number" && r.aPerMap >= 0, "aPerMap");
    assert.ok(r.hsPct === null || (r.hsPct >= 0 && r.hsPct <= 1), "hsPct — доля 0–1 или null");
    assert.ok(r.adr === null || r.adr >= 0, "adr");
    assert.ok(r.kast === null || (r.kast >= 0 && r.kast <= 100), "kast — проценты 0–100 или null");
    assert.ok(Number.isInteger(r.kastMaps) && r.kastMaps >= 0 && r.kastMaps <= r.mapsPlayed, "kastMaps <= mapsPlayed");
    assert.equal(r.kast === null, r.kastMaps === 0, "kast null ровно когда нет ни одной карты с KAST");
  }
});

test("матрица дуэлей есть только в sessions[].maps[]; ни в allTime, ни в строках сессий, ни в картах, ни в рейтинге, ни в рекордах, ни в итогах", () => {
  const withDuels = stats.sessions.flatMap((s) => s.maps).filter((m) => m.duels && m.duels.kills);
  assert.ok(withDuels.length > 0, "у карт с разбором демки должна быть матрица");
  const rest = {
    allTime: stats.allTime,
    sessionRows: stats.sessions.map((s) => s.players),
    recaps: stats.sessions.map((s) => s.recap),
    ratingHistory: stats.ratingHistory,
    records: stats.records,
    maps: stats.maps,
  };
  assert.equal(keysDeep(rest).has("duels"), false);
});

test("ассистов, HS, ADR и KAST нет ни в истории рейтинга, ни в рекордах, ни в итогах вечера", () => {
  const rest = {
    recaps: stats.sessions.map((s) => s.recap),
    ratingHistory: stats.ratingHistory,
    records: stats.records,
  };
  const keys = keysDeep(rest);
  for (const k of ["a", "aPerMap", "assists", "hs", "hsPct", "adr", "kast", "kastMaps"]) {
    assert.equal(keys.has(k), false, k);
  }
});

test("новые метрики не влияют на рейтинг: порядок и значения рейтинга не зависят от hs/adr/kast", async () => {
  const { calcSessionRating } = await import("../scripts/lib/sessionRating.mjs");
  const base = [{ k: 20, d: 10, won: true, mapTotalRounds: 24 }, { k: 8, d: 14, won: false, mapTotalRounds: 20 }];
  const withExtras = base.map((m) => ({ ...m, a: 9, hs: 12, adr: 120, kast: 95 }));
  assert.equal(calcSessionRating(withExtras), calcSessionRating(base));
});

test("оружие есть только в sessions[].maps[]; ни в allTime, ни в строках сессий, ни в картах, ни в рейтинге, ни в рекордах, ни в итогах", () => {
  const withWeapons = stats.sessions.flatMap((s) => s.maps).filter((m) => m.weapons);
  assert.ok(withWeapons.length > 0, "у карт с разбором демки должно быть оружие");
  const rest = {
    allTime: stats.allTime,
    sessionRows: stats.sessions.map((s) => s.players),
    recaps: stats.sessions.map((s) => s.recap),
    ratingHistory: stats.ratingHistory,
    records: stats.records,
    maps: stats.maps,
  };
  assert.equal(keysDeep(rest).has("weapons"), false);
});

// «Личный кабинет» (2026-12-07): метрики из карточки игрока живут только в docs/data/cabinet.json.
// В stats.json (рейтинги, история, рекорды, итоги, таблицы, карты сессий) их быть не должно.
test("метрики «Личного кабинета» не попадают в stats.json", () => {
  const forbidden = [
    "cabinet", "impact", "kpr", "fk", "fd", "v1", "v2", "v3", "v4", "v5", "k2", "k3", "k4", "k5",
    "trade_kills", "traded_deaths", "accuracy", "head_acc", "spray", "counter_strafe", "ttk",
    "enemies_flashed", "utility_damage", "flashes", "smokes", "molotov", "mvp", "he",
  ];
  const found = keysDeep(stats);
  for (const k of forbidden) assert.ok(!found.has(k), `в stats.json появилось поле «${k}»`);
});

test("cabinet.json самодостаточен: версия, поля, метрики, игроки; в stats.json его данных нет", () => {
  const cab = JSON.parse(readFileSync("docs/data/cabinet.json", "utf8"));
  assert.equal(cab.version, 1);
  assert.ok(Array.isArray(cab.fields) && cab.fields.length > 10);
  assert.ok(cab.metrics.length > 20);
  assert.ok(Object.keys(cab.players).length > 0);
  for (const pl of Object.values(cab.players)) {
    for (const row of pl.rows) assert.equal(row.length, cab.fields.length);
  }
});

// Хайлайты (2026-12-07): ролики живут только в docs/data/highlights.json, в stats.json их быть не должно.
test("хайлайты не попадают в stats.json", () => {
  const found = keysDeep(stats);
  for (const k of ["highlight", "highlights", "thumb", "readyAt"]) assert.ok(!found.has(k), `в stats.json появилось поле «${k}»`);
});
