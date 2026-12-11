import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// docs/newyear.js — браузерный скрипт без сборки: кладёт себя в window.NewYear.
// Без document в песочнице рисовать он не пытается, отдаёт только чистые функции.
const sandbox = {};
vm.runInNewContext(readFileSync("docs/newyear.js", "utf8"), sandbox);
const NY = sandbox.NewYear;

test("слой включён с 1 декабря 2026 до 10 января 2027 (не включая)", () => {
  assert.equal(NY.isActive(new Date(2026, 10, 30, 23, 59)), false);
  assert.equal(NY.isActive(new Date(2026, 11, 1)), true);
  assert.equal(NY.isActive(new Date(2027, 0, 9, 23, 59)), true);
  assert.equal(NY.isActive(new Date(2027, 0, 10)), false);
});

test("отсчёт до 1 января считает дни, часы, минуты, секунды", () => {
  const c = NY.countdown(new Date(2026, 11, 30, 22, 58, 55));
  assert.deepEqual({ ...c }, { done: false, d: 1, h: 1, m: 1, s: 5 });
  const last = NY.countdown(new Date(2026, 11, 31, 23, 59, 59));
  assert.deepEqual({ ...last }, { done: false, d: 0, h: 0, m: 0, s: 1 });
});

test("в январе отсчёт закончен", () => {
  assert.equal(NY.countdown(new Date(2027, 0, 1, 0, 0, 1)).done, true);
});

test("заканчивающийся год: до НГ текущий, в январе прошлый", () => {
  assert.equal(NY.endingYear(new Date(2026, 11, 11)), 2026);
  assert.equal(NY.endingYear(new Date(2027, 0, 3)), 2026);
});

test("карты года считаются по firstPlayedAt сессий", () => {
  const sessions = [
    { firstPlayedAt: Date.UTC(2026, 11, 2, 18) / 1000, maps: [{}, {}, {}] },
    { firstPlayedAt: Date.UTC(2026, 5, 10, 18) / 1000, maps: [{}, {}] },
    { firstPlayedAt: Date.UTC(2025, 11, 31, 12) / 1000, maps: [{}] },
    { firstPlayedAt: "2026-07-01T12:00:00Z", maps: [{}] },
    { firstPlayedAt: "мусор", maps: [{}] }
  ];
  assert.equal(NY.mapsInYear(sessions, 2026), 6);
  assert.equal(NY.mapsInYear(sessions, 2024), null);
  assert.equal(NY.mapsInYear([], 2026), null);
  assert.equal(NY.mapsInYear(undefined, 2026), null);
});

test("склонение слова «карта»", () => {
  const f = NY.mapsWord;
  assert.deepEqual([1, 2, 5, 11, 12, 21, 22, 66, 111].map(f),
    ["карта", "карты", "карт", "карт", "карт", "карта", "карты", "карт", "карт"]);
});

test("поздравление: с числом карт, без него и после Нового года", () => {
  const before = NY.greeting(new Date(2026, 11, 20), 66);
  assert.equal(before.title, "С наступающим Новым годом!");
  assert.equal(before.text,
    "Спасибо, что играл с нами: в этом году сыграно 66 карт. Пусть в новом будет больше побед и меньше лагов.");
  assert.equal(NY.greeting(new Date(2026, 11, 20), null).text,
    "Спасибо, что играл с нами. Пусть в новом будет больше побед и меньше лагов.");
  assert.equal(NY.greeting(new Date(2027, 0, 2), 66).title, "С Новым годом!");
});

test("снег по умолчанию включён, выбор пасхалки запоминается", () => {
  const mem = new Map();
  const storage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, v), removeItem: (k) => mem.delete(k) };
  assert.equal(NY.snowEnabled(storage), true);
  NY.setSnowEnabled(storage, false);
  assert.equal(NY.snowEnabled(storage), false);
  NY.setSnowEnabled(storage, true);
  assert.equal(NY.snowEnabled(storage), true);
});

test("хранилище недоступно: снег включён, ошибок нет", () => {
  const broken = { getItem() { throw new Error("x"); }, setItem() { throw new Error("x"); }, removeItem() { throw new Error("x"); } };
  assert.equal(NY.snowEnabled(broken), true);
  assert.doesNotThrow(() => NY.setSnowEnabled(broken, false));
});
