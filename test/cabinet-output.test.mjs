import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import { CARD_FIELDS } from "../scripts/lib/normalize.mjs";
import { METRICS, buildCabinet } from "../scripts/lib/cabinetOutput.mjs";

const card = (o = {}) => Object.fromEntries(CARD_FIELDS.map((f) => [f, o[f] ?? null]));
const player = (id, k, d) => ({ steamid64: id, k, d, a: 2, hs: 3, adr: 80.5, kast: 70 });

const sessions = [
  {
    id: "2026-12-01",
    maps: [
      { mapId: "1:1", sessionId: "2026-12-01", playedAt: 100, totalRounds: 24,
        players: [player("A", 10, 5), player("B", 4, 9)],
        cabinet: { A: card({ mvp: 5, v3: 1 }) } },
      { mapId: "2:1", sessionId: "2026-12-01", playedAt: 200, totalRounds: 20,
        players: [player("A", 8, 8)], cabinet: null },
    ],
  },
];

test("buildCabinet: поля и порядок значений в строке", () => {
  const c = buildCabinet(sessions);
  assert.equal(c.version, 1);
  assert.deepEqual(c.fields, ["mapId", "sessionId", "playedAt", "rounds", "k", "d", "a", "hs", "adr", "kast", ...CARD_FIELDS]);
  const row = c.players.A.rows[0];
  assert.equal(row.length, c.fields.length);
  assert.deepEqual(row.slice(0, 10), ["1:1", "2026-12-01", 100, 24, 10, 5, 2, 3, 80.5, 70]);
  assert.equal(row[c.fields.indexOf("mvp")], 5);
  assert.equal(row[c.fields.indexOf("v3")], 1);
});

test("buildCabinet: строка на каждую карту игрока; карточные поля null без профиля", () => {
  const c = buildCabinet(sessions);
  assert.equal(c.players.A.rows.length, 2);
  const noProfile = c.players.A.rows[1];
  assert.ok(noProfile.slice(10).every((v) => v === null));
  assert.equal(noProfile[4], 8, "лобби-значения есть и без профиля");
  // B на карте с профилем, но записи для B в cabinet нет — карточные поля null
  assert.ok(c.players.B.rows[0].slice(10).every((v) => v === null));
  assert.equal(c.players.B.rows.length, 1);
});

test("METRICS: ключи уникальны, карточные поля покрыты, у fd/traded_deaths/ttk better=low", () => {
  const keys = METRICS.map((m) => m.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const f of CARD_FIELDS) assert.ok(keys.includes(f), `нет метрики ${f}`);
  for (const k of ["kd", "plus_minus", "adr", "kast", "hs", "a"]) assert.ok(keys.includes(k), k);
  for (const k of ["fd", "traded_deaths", "ttk"]) assert.equal(METRICS.find((m) => m.key === k).better, "low");
  const tabs = new Set(["general", "aim", "grenades", "opening", "clutch"]);
  const types = new Set(["int", "float1", "float2", "pc", "signed", "ms"]);
  const aggs = new Set(["sum", "wavg", "ratio"]);
  for (const m of METRICS) {
    assert.ok(tabs.has(m.tab) && types.has(m.type) && aggs.has(m.agg) && ["high", "low"].includes(m.better) && m.label, m.key);
  }
});

test("METRICS: суммы гранат — целые числа (без «345,0»)", () => {
  for (const k of ["enemies_flashed", "utility_damage"]) {
    const mt = METRICS.find((x) => x.key === k);
    assert.equal(mt.agg, "sum");
    assert.equal(mt.type, "int", k);
  }
});

test("реальный docs/data/cabinet.json: число карт игрока = mapsPlayed, размер ≤ 500 КБ, профили у 70 карт", () => {
  const cab = JSON.parse(readFileSync("docs/data/cabinet.json", "utf8"));
  const stats = JSON.parse(readFileSync("docs/data/stats.json", "utf8"));
  assert.ok(statSync("docs/data/cabinet.json").size <= 500_000, "файл слишком большой");
  for (const p of stats.allTime.players) {
    assert.equal(cab.players[p.steamid64]?.rows.length ?? 0, p.mapsPlayed, p.name);
  }
  const demoMaps = new Set();
  for (const pl of Object.values(cab.players)) {
    for (const r of pl.rows) if (r.slice(10).some((v) => v !== null)) demoMaps.add(r[0]);
  }
  assert.equal(demoMaps.size, 70);
});

test("METRICS: у неочевидных показателей есть пояснение (hint)", () => {
  const need = ["plus_minus", "kast", "hs", "impact", "kpr", "accuracy", "head_acc", "spray", "counter_strafe", "ttk", "fk", "fd", "trade_kills", "traded_deaths"];
  for (const k of need) {
    const mt = METRICS.find((x) => x.key === k);
    assert.ok(typeof mt.hint === "string" && mt.hint.length >= 15 && mt.hint.length <= 140, `нет пояснения у ${k}`);
  }
  assert.match(METRICS.find((x) => x.key === "plus_minus").hint, /убийств.*смертей|K\s*[−-]\s*D/i, "+/− объяснено как убийства минус смерти");
  assert.ok(METRICS.every((x) => x.hint === undefined || typeof x.hint === "string"));
});
