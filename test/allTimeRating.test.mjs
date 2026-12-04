import test from "node:test";
import assert from "node:assert/strict";
import { computeAllTimeRating, computeRatingDelta, computeMapBaseline } from "../scripts/lib/allTimeRating.mjs";

// Рейтинг «За всё время» = УРОВЕНЬ игрока (2026-12-04): средний «балл за карту» из результата
// (10), K/D (40), ADR (30), KAST (20) в единицах σ компании, с подтяжкой к 1000 при малом числе
// карт (n/(n+3)); вверх шкала 450 на σ уровня, вниз 300. Константы фиксированы в коде.
const SIGMA_LEVEL = 0.536;
const avgMap = (won) => ({ k: 10, d: 10, adr: 80, kast: 72, won }); // ровно «средняя» карта: балл = только результат
const near = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≈ ${b}`);

test("no maps means 1000", () => {
  assert.equal(computeAllTimeRating([]).rating, 1000);
  assert.deepEqual(computeAllTimeRating([]).history, []);
});

test("an average player (K/D 1.0, ADR 80, KAST 72, half wins) stays at 1000", () => {
  const maps = Array.from({ length: 50 }, (_, i) => avgMap(i % 2 === 0));
  near(computeAllTimeRating(maps).rating, 1000);
});

test("a clearly strong player is far above 1000, a clearly weak one below it but above 0", () => {
  const strong = Array(50).fill({ k: 20, d: 10, adr: 110, kast: 85, won: true });
  const weak = Array(50).fill({ k: 5, d: 10, adr: 50, kast: 55, won: false });
  const s = computeAllTimeRating(strong).rating;
  const w = computeAllTimeRating(weak).rating;
  assert.ok(s > 1500, `сильный: ${s}`);
  assert.ok(w < 1000 && w > 0, `слабый: ${w}`);
});

test("few maps are pulled toward 1000 by n/(n+3)", () => {
  const few = Array(3).fill(avgMap(true));
  const many = Array(1000).fill(avgMap(true));
  const devFew = computeAllTimeRating(few).rating - 1000;
  const devMany = computeAllTimeRating(many).rating - 1000;
  near(devFew / devMany, (3 / 6) / (1000 / 1003), 1e-9);
});

test("the scale is gentler below 1000 than above it (450 vs 300 per σ of level)", () => {
  const won = Array(1000).fill(avgMap(true)); // балл = +0.1 (только результат)
  const lost = Array(1000).fill(avgMap(false)); // балл = −0.1
  const up = computeAllTimeRating(won).rating - 1000;
  const down = 1000 - computeAllTimeRating(lost).rating;
  near(up / down, 450 / 300, 1e-9);
  near(up, 450 * ((0.1 * 1000) / 1003) / SIGMA_LEVEL, 1e-6);
});

test("weights: result 10, K/D 40, ADR 30, KAST 20 — each metric moves the level by its share", () => {
  const level = (m) => (computeAllTimeRating(Array(1000).fill({ ...avgMap(null), ...m })).rating - 1000) * SIGMA_LEVEL / 450 * (1003 / 1000);
  near(level({ won: true }), 0.1, 1e-9); // результат +1 → 0.1
  near(level({ k: 16, d: 10 }), 0.4 * (1.6 - 1) / 0.6, 1e-9); // K/D 1.6 → 0.4·(0.6/σ_kd 0.6)
  near(level({ adr: 80 + 27.5 }), 0.3 * 1, 1e-9); // ADR +1σ → 0.3
  near(level({ kast: 72 + 14.4 }), 0.2 * 1, 1e-9); // KAST +1σ → 0.2
});

test("a map without KAST (or ADR) is scored from the remaining weights, never NaN", () => {
  const noKast = Array(1000).fill({ k: 10, d: 10, adr: 80, kast: null, won: true });
  const noBoth = Array(1000).fill({ k: 10, d: 10, won: true }); // adr и kast не заданы
  const lvl = (maps) => (computeAllTimeRating(maps).rating - 1000) * SIGMA_LEVEL / 450 * (1003 / 1000);
  near(lvl(noKast), 0.1 / 0.8, 1e-9); // только результат из весов .1+.4+.3
  near(lvl(noBoth), 0.1 / 0.5, 1e-9); // только результат из весов .1+.4
  assert.ok(Number.isFinite(computeAllTimeRating(noBoth).rating));
});

test("a map without deaths uses kills as K/D; a draw (won null) counts as 0 for the result part", () => {
  const draw = computeAllTimeRating(Array(1000).fill({ k: 10, d: 10, adr: 80, kast: 72, won: null })).rating;
  near(draw, 1000);
  const noDeaths = computeAllTimeRating(Array(10).fill({ k: 5, d: 0, adr: 80, kast: 72, won: null })).rating;
  assert.ok(noDeaths > 1000);
});

test("rating never leaves the 0-5000 range", () => {
  const worst = computeAllTimeRating(Array(1000).fill({ k: 0, d: 20, adr: 0, kast: 0, won: false })).rating;
  const best = computeAllTimeRating(Array(1000).fill({ k: 50, d: 1, adr: 400, kast: 100, won: true })).rating;
  assert.equal(worst, 0);
  assert.equal(best, 5000);
});

test("history[i].after is the rating over the first i+1 maps and chains through before", () => {
  const maps = [
    { k: 20, d: 8, adr: 100, kast: 80, won: true },
    { k: 5, d: 15, adr: 50, kast: 55, won: false },
    { k: 12, d: 10, adr: 85, kast: null, won: true },
    { k: 9, d: 11, adr: 70, kast: 65, won: false },
  ];
  const { history, rating } = computeAllTimeRating(maps);
  assert.equal(history.length, 4);
  assert.equal(history[0].before, 1000);
  history.forEach((h, i) => {
    near(h.after, computeAllTimeRating(maps.slice(0, i + 1)).rating);
    if (i > 0) near(h.before, history[i - 1].after);
  });
  near(rating, history[3].after);
});

test("computeRatingDelta is 0 when there is no last session", () => {
  const matches = [{ k: 10, d: 10, adr: 80, kast: 72, won: true, sessionId: "2026-01-01" }];
  const { history } = computeAllTimeRating(matches);
  assert.equal(computeRatingDelta(matches, history, null), 0);
});

test("computeRatingDelta is 0 when the player didn't play the last session", () => {
  const matches = Array(6).fill({ ...avgMap(true), sessionId: "2026-01-01" });
  const { history } = computeAllTimeRating(matches);
  assert.equal(computeRatingDelta(matches, history, "2026-01-02"), 0);
});

test("computeRatingDelta is the rounded rating change over the last session's maps (up after a great one, down after a bad one)", () => {
  const older = Array.from({ length: 10 }, (_, i) => ({ ...avgMap(i % 2 === 0), sessionId: "2026-01-01" }));
  const great = [{ k: 25, d: 8, adr: 120, kast: 90, won: true, sessionId: "2026-01-02" }, { k: 22, d: 9, adr: 115, kast: 88, won: true, sessionId: "2026-01-02" }];
  const bad = [{ k: 3, d: 18, adr: 40, kast: 50, won: false, sessionId: "2026-01-02" }, { k: 4, d: 17, adr: 45, kast: 52, won: false, sessionId: "2026-01-02" }];
  for (const [last, sign] of [[great, 1], [bad, -1]]) {
    const matches = [...older, ...last];
    const { history } = computeAllTimeRating(matches);
    const expected = Math.round(history[matches.length - 1].after) - Math.round(history[10].before);
    assert.equal(computeRatingDelta(matches, history, "2026-01-02"), expected);
    assert.ok(sign * expected > 0, `дельта ${expected} должна иметь знак ${sign}`);
  }
});

// У новичка рейтинг первого вечера прыгает с 1000 сразу к его уровню (напр. +688) — это не «изменение
// за вечер»: бейдж-дельты за первый вечер игрока нет (null), как и у не игравших последнюю сессию он не 0.
test("computeRatingDelta is null when the last session is the player's first one (debut jump)", () => {
  const matches = [
    { k: 25, d: 8, adr: 120, kast: 90, won: true, sessionId: "2026-01-02" },
    { k: 22, d: 9, adr: 115, kast: 88, won: true, sessionId: "2026-01-02" },
  ];
  const { history } = computeAllTimeRating(matches);
  assert.equal(computeRatingDelta(matches, history, "2026-01-02"), null);
});

// Карта оценивается ОТНОСИТЕЛЬНО постоянной группы (2026-12-04): из балла вычитается baseline —
// средний балл постоянных игроков на этой карте. Без этого приход сильных гостей снижал бы рейтинг
// всех постоянных (убийства и урон в лобби делятся «в ноль»), а слабых — завышал: график у всех
// шёл вниз после прихода сильных игроков.
test("a map's baseline is subtracted from the score: playing exactly like the baseline gives 1000", () => {
  const maps = Array(50).fill({ ...avgMap(true), baseline: 0.1 }); // балл карты 0.1 (победа) − baseline 0.1 = 0
  near(computeAllTimeRating(maps).rating, 1000);
  const noBase = Array(50).fill(avgMap(true));
  assert.ok(computeAllTimeRating(noBase).rating > 1000, "без baseline прежнее поведение");
});

test("a higher baseline (strong lobby) lowers the score of the same play; a lower one raises it", () => {
  const same = { k: 12, d: 10, adr: 85, kast: 74, won: true };
  const strongLobby = computeAllTimeRating(Array(30).fill({ ...same, baseline: 0.4 })).rating;
  const weakLobby = computeAllTimeRating(Array(30).fill({ ...same, baseline: -0.4 })).rating;
  assert.ok(weakLobby > strongLobby);
});

test("computeMapBaseline averages the scores of core players on the map; fewer than 3 core players fall back to everyone", () => {
  const p = (id, won) => ({ steamid64: id, k: 10, d: 10, adr: 80, kast: 72, won }); // балл = ±0.1
  const lobby = [p("c1", true), p("c2", true), p("c3", true), p("g1", false), p("g2", false)];
  near(computeMapBaseline(lobby, new Set(["c1", "c2", "c3"])), 0.1); // средний балл постоянных
  near(computeMapBaseline(lobby, new Set(["c1", "c2"])), (3 * 0.1 + 2 * -0.1) / 5); // мало постоянных → все
  near(computeMapBaseline(lobby, new Set()), (3 * 0.1 + 2 * -0.1) / 5);
  assert.equal(computeMapBaseline([], new Set(["c1"])), 0);
});
