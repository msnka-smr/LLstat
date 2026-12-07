import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { FIELDS, METRICS } from "../scripts/lib/cabinetOutput.mjs";

// docs/cabinet.js — браузерный скрипт без сборки: кладёт себя в window.Cabinet.
const sandbox = {};
vm.runInNewContext(readFileSync("docs/cabinet.js", "utf8"), sandbox);
const plain = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const aggregate = (...a) => plain(sandbox.Cabinet.aggregate(...a));
const compare = (...a) => plain(sandbox.Cabinet.compare(...a));
const fmt = sandbox.Cabinet.formatValue;

function row(mapId, sessionId, rounds, lobby, card = {}) {
  const r = FIELDS.map(() => null);
  const set = (k, v) => { r[FIELDS.indexOf(k)] = v; };
  set("mapId", mapId); set("sessionId", sessionId); set("playedAt", 1); set("rounds", rounds);
  for (const [k, v] of Object.entries(lobby)) set(k, v);
  for (const [k, v] of Object.entries(card)) set(k, v);
  return r;
}
const cab = {
  fields: FIELDS, metrics: METRICS,
  players: {
    A: { rows: [
      row("m1", "s1", 20, { k: 10, d: 5, a: 2, hs: 5, adr: 100, kast: 80 }, { accuracy: 30, mvp: 4, v3: 1, ttk: 300 }),
      row("m2", "s1", 30, { k: 6, d: 10, a: 1, hs: 3, adr: 60, kast: 60 }, { accuracy: 20, mvp: 1, v3: 2, ttk: 400 }),
      row("m3", "s2", 10, { k: 4, d: 2, a: 0, hs: 0, adr: 90, kast: null }),
    ] },
    Z: { rows: [row("m1", "s1", 20, { k: 3, d: 0, a: 0, hs: 0, adr: 50, kast: 50 })] },
  },
};

test("aggregate: kd, hs, плюс-минус, сумма и среднее на карту", () => {
  const g = aggregate(cab, "A", null);
  assert.equal(g.maps, 3);
  assert.equal(g.demoMaps, 2);
  assert.equal(g.values.kd.value, 20 / 17);
  assert.equal(g.values.plus_minus.value, 3);
  assert.equal(g.values.hs.value, (8 / 20) * 100);
  assert.equal(g.values.a.value, 3);
  assert.equal(g.values.mvp.value, 5);
  assert.equal(g.values.mvp.n, 2);
  assert.equal(g.values.mvp.perMap, 2.5);
});

test("aggregate: adr взвешен по раундам, kast без null-карт, n = число карт метрики", () => {
  const g = aggregate(cab, "A", null);
  assert.equal(g.values.adr.value, (100 * 20 + 60 * 30 + 90 * 10) / 60);
  assert.equal(g.values.adr.n, 3);
  assert.equal(g.values.kast.value, (80 * 20 + 60 * 30) / 50);
  assert.equal(g.values.kast.n, 2);
  assert.equal(g.values.accuracy.value, (30 * 20 + 20 * 30) / 50);
  assert.equal(g.values.accuracy.n, 2);
});

test("aggregate: KAST выше 100 режется до 100", () => {
  const c = { ...cab, players: { Q: { rows: [row("m", "s", 10, { k: 1, d: 1, kast: 143 })] } } };
  assert.equal(aggregate(c, "Q", null).values.kast.value, 100);
});

test("aggregate: фильтр по сессиям периода; игрок без строк — maps 0 и null", () => {
  const g = aggregate(cab, "A", ["s2"]);
  assert.equal(g.maps, 1);
  assert.equal(g.demoMaps, 0);
  assert.equal(g.values.accuracy.value, null);
  assert.equal(g.values.accuracy.n, 0);
  const none = aggregate(cab, "NOBODY", null);
  assert.equal(none.maps, 0);
  assert.ok(Object.values(none.values).every((v) => v.value === null));
  assert.equal(aggregate(cab, "A", ["нет-такой"]).maps, 0);
});

test("aggregate: 0 смертей — kd null, не Infinity", () => {
  const g = aggregate(cab, "Z", null);
  assert.equal(g.values.kd.value, null);
  assert.equal(g.values.hs.value, 0);
});

test("compare: меньше-лучше (ttk) инвертирует долю, суммы сравниваются на карту", () => {
  const a = aggregate(cab, "A", null);
  const z = aggregate(cab, "Z", null);
  const rows = compare(a, a, METRICS);
  assert.ok(rows.every((r) => r.winner === "tie" || r.winner === null));
  const lowA = { values: { ttk: { value: 300, n: 1, perMap: null } } };
  const lowB = { values: { ttk: { value: 600, n: 1, perMap: null } } };
  const [r] = compare(lowA, lowB, METRICS.filter((m) => m.key === "ttk"));
  assert.equal(r.winner, "a");
  assert.ok(Math.abs(r.share - (0.5 + 0.5 * (600 - 300) / 900)) < 1e-9, "у A меньше TTK — его доля больше 0.5");
  const sumA = { values: { mvp: { value: 10, n: 2, perMap: 5 } } };
  const sumB = { values: { mvp: { value: 12, n: 6, perMap: 2 } } };
  const [s] = compare(sumA, sumB, METRICS.filter((m) => m.key === "mvp"));
  assert.equal(s.a, 5); assert.equal(s.b, 2);
  assert.equal(s.winner, "a");
  assert.ok(z.maps === 1);
});

test("compare: оба нуля — ничья 0.5, null — без победителя, отрицательные значения не ломают долю", () => {
  const zero = { values: { fk: { value: 0, n: 1, perMap: 0 } } };
  const fk = METRICS.filter((m) => m.key === "fk");
  const [t] = compare(zero, zero, fk);
  assert.equal(t.share, 0.5); assert.equal(t.winner, "tie");
  const none = { values: { fk: { value: null, n: 0, perMap: null } } };
  const [n] = compare(zero, none, fk);
  assert.equal(n.winner, null); assert.equal(n.share, null);
  const pm = METRICS.filter((m) => m.key === "plus_minus");
  const [p] = compare({ values: { plus_minus: { value: -5, n: 1, perMap: -5 } } }, { values: { plus_minus: { value: 3, n: 1, perMap: 3 } } }, pm);
  assert.ok(p.share >= 0 && p.share <= 1);
  assert.equal(p.winner, "b");
});

test("formatValue: все типы и null", () => {
  assert.equal(fmt(null, "int"), "—");
  assert.equal(fmt(1.5432, "float2"), "1,54");
  assert.equal(fmt(206.04, "float1"), "206,0");
  assert.equal(fmt(80.6, "int"), "81");
  assert.equal(fmt(81.2, "pc"), "81%");
  assert.equal(fmt(20, "signed"), "+20");
  assert.equal(fmt(-3, "signed"), "−3");
  assert.equal(fmt(0, "signed"), "0");
  assert.equal(fmt(284.4, "ms"), "284 мс");
});

test("compare: значения, равные после округления до показанной точности, — ничья без жирного", () => {
  const acc = METRICS.filter((m) => m.key === "head_acc");
  const [r] = compare({ values: { head_acc: { value: 13.2, n: 1, perMap: null } } }, { values: { head_acc: { value: 12.8, n: 1, perMap: null } } }, acc);
  assert.equal(r.winner, "tie", "13,2% и 12,8% оба показываются как 13%");
  const [d] = compare({ values: { head_acc: { value: 13.2, n: 1, perMap: null } } }, { values: { head_acc: { value: 14.4, n: 1, perMap: null } } }, acc);
  assert.equal(d.winner, "b", "13% и 14% — разные");
  const kd = METRICS.filter((m) => m.key === "kd");
  const [k] = compare({ values: { kd: { value: 1.004, n: 1, perMap: null } } }, { values: { kd: { value: 1.001, n: 1, perMap: null } } }, kd);
  assert.equal(k.winner, "tie", "1,00 и 1,00");
  const mvp = METRICS.filter((m) => m.key === "mvp");
  const [s] = compare({ values: { mvp: { value: 9, n: 3, perMap: 2.04 } } }, { values: { mvp: { value: 9, n: 3, perMap: 1.96 } } }, mvp);
  assert.equal(s.winner, "tie", "суммы сравниваются на карту с одним знаком: 2,0 и 2,0");
});
