import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CARD_FIELDS, compactCards, normalizeLobby } from "../scripts/lib/normalize.mjs";
import { applyAliases } from "../scripts/lib/aliases.mjs";

const tile = (key, value) => ({ key, name: `{{MSTAT-${key}}}`, value, type: "int" });

test("compactCards: плитки из всех групп по ключу, отсутствующие — null", () => {
  const stats = {
    profiles: {
      111: {
        card: {
          groups: [
            { key: "basic", tiles: [tile("impact", 1.98), tile("mvp", 7), tile("kpr", 1.08)] },
            { key: "clutches", tiles: [tile("v1", 0), tile("v3", 1)] },
          ],
        },
      },
    },
  };
  const out = compactCards(stats);
  assert.equal(out["111"].impact, 1.98);
  assert.equal(out["111"].v3, 1);
  assert.equal(out["111"].accuracy, null, "нет группы aim — null, а не 0");
  assert.deepEqual(Object.keys(out["111"]), CARD_FIELDS);
});

test("compactCards: нечисловое значение плитки — null; нет profiles — null", () => {
  const out = compactCards({ profiles: { 1: { card: { groups: [{ key: "x", tiles: [tile("mvp", "n/a")] }] } } } });
  assert.equal(out["1"].mvp, null);
  assert.equal(compactCards(undefined), null);
  assert.equal(compactCards({}), null);
});

test("applyAliases переносит ключ cabinet на канонический steamid64, основной аккаунт в карте приоритетнее", () => {
  const map = {
    players: [{ steamid64: "alt", name: "x" }],
    cabinet: { alt: { mvp: 3 } },
  };
  const [res] = applyAliases([map], { alt: "main" });
  assert.deepEqual(Object.keys(res.cabinet), ["main"]);
  assert.equal(res.cabinet.main.mvp, 3);

  const both = { players: [], cabinet: { main: { mvp: 1 }, alt: { mvp: 9 } } };
  const [res2] = applyAliases([both], { alt: "main" });
  assert.equal(res2.cabinet.main.mvp, 1, "если оба аккаунта в одной карте — запись основного");
});

test("реальный матч: у каждого игрока карты все CARD_FIELDS (число или null)", () => {
  const raw = JSON.parse(readFileSync("data/matches/10127963.json", "utf8"));
  const [map] = normalizeLobby(raw);
  assert.ok(map.cabinet, "у карты есть cabinet");
  const ids = Object.keys(map.cabinet);
  assert.equal(ids.length, 10);
  for (const id of ids) {
    assert.deepEqual(Object.keys(map.cabinet[id]), CARD_FIELDS);
    for (const v of Object.values(map.cabinet[id])) assert.ok(v === null || typeof v === "number");
  }
  assert.ok(Object.values(map.cabinet).some((c) => c.impact !== null), "хотя бы у кого-то impact не null");
});
