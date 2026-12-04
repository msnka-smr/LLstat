import test from "node:test";
import assert from "node:assert/strict";
import { aggregatePlayerMaps } from "../scripts/lib/aggregate.mjs";

test("sums K/D and win/loss counts across all maps", () => {
  const maps = [
    { k: 20, d: 5, won: true },
    { k: 10, d: 15, won: false },
  ];
  const agg = aggregatePlayerMaps(maps);

  assert.equal(agg.mapsPlayed, 2);
  assert.equal(agg.wins, 1);
  assert.equal(agg.losses, 1);
  assert.equal(agg.k, 30);
  assert.equal(agg.d, 20);
  assert.equal(agg.kd, 30 / 20);
});

test("K/D falls back to raw kills when there are no deaths", () => {
  const agg = aggregatePlayerMaps([{ k: 5, d: 0, won: true }]);
  assert.equal(agg.kd, 5);
});

test("an empty map list yields all zeros", () => {
  const agg = aggregatePlayerMaps([]);
  assert.equal(agg.mapsPlayed, 0);
  assert.equal(agg.wins, 0);
  assert.equal(agg.losses, 0);
  assert.equal(agg.k, 0);
  assert.equal(agg.d, 0);
  assert.equal(agg.kd, 0);
});

// HS / ADR / KAST / ассисты (2026-12-04): справочные метрики, в рейтинг не идут.
const withExtras = [
  { k: 10, d: 5, a: 2, hs: 2, adr: 60, kast: 50, mapTotalRounds: 24, won: true },
  { k: 10, d: 8, a: 4, hs: 6, adr: 80, kast: null, mapTotalRounds: 20, won: false },
  { k: 0, d: 3, a: 0, hs: 0, adr: null, kast: 70, mapTotalRounds: 16, won: false },
];

test("hsPct is total headshots over total kills, not an average of percentages", () => {
  assert.equal(aggregatePlayerMaps(withExtras).hsPct, 8 / 20);
});

test("adr is weighted by the rounds of each map and skips maps without adr", () => {
  const { adr } = aggregatePlayerMaps(withExtras);
  assert.ok(Math.abs(adr - (60 * 24 + 80 * 20) / 44) < 1e-9);
});

test("kast is weighted by rounds over the maps that have it, kastMaps counts them", () => {
  const { kast, kastMaps } = aggregatePlayerMaps(withExtras);
  assert.ok(Math.abs(kast - (50 * 24 + 70 * 16) / 40) < 1e-9);
  assert.equal(kastMaps, 2);
});

test("assists are summed and averaged per map", () => {
  const { a, aPerMap } = aggregatePlayerMaps(withExtras);
  assert.equal(a, 6);
  assert.equal(aPerMap, 2);
});

test("no kills means hsPct is null; no kast anywhere means kast is null and kastMaps 0", () => {
  const agg = aggregatePlayerMaps([{ k: 0, d: 2, a: 1, hs: 0, adr: 50, kast: null, mapTotalRounds: 20, won: false }]);
  assert.equal(agg.hsPct, null);
  assert.equal(agg.kast, null);
  assert.equal(agg.kastMaps, 0);
});

test("maps without the new fields or rounds give null, never NaN", () => {
  const agg = aggregatePlayerMaps([{ k: 5, d: 5, won: true }]);
  assert.equal(agg.adr, null);
  assert.equal(agg.kast, null);
  assert.equal(agg.hsPct, 0);
  assert.equal(agg.a, 0);
  assert.equal(agg.aPerMap, 0);
});

test("an empty map list yields null extras and zero assists", () => {
  const agg = aggregatePlayerMaps([]);
  assert.deepEqual([agg.hsPct, agg.adr, agg.kast, agg.kastMaps, agg.a, agg.aPerMap], [null, null, null, 0, 0, 0]);
});
