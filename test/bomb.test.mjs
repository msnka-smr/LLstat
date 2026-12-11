import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// docs/bomb.js — браузерный скрипт без сборки: кладёт себя в window.Bomb.
// Без document в песочнице отдаёт только логику (create, formatTime, lcdText).
const sandbox = {};
vm.runInNewContext(readFileSync("docs/bomb.js", "utf8"), sandbox);
const B = sandbox.Bomb;
const T0 = 1_000_000;

function typeCode(g, code, now) { for (const ch of code) g.press(ch, now); }

test("код — реальный код C4, таймер 40 секунд", () => {
  assert.equal(B.CODE, "7355608");
  assert.equal(B.SECONDS, 40);
});

test("до нажатия на бомбу таймер стоит, цифры не принимаются", () => {
  const g = B.create();
  assert.equal(g.phase, "idle");
  assert.equal(g.remaining(T0), 40000);
  g.press("7", T0);
  assert.equal(g.input, "");
});

test("верный код обезвреживает и фиксирует остаток времени", () => {
  const g = B.create();
  g.start(T0);
  typeCode(g, "7355608", T0 + 12000);
  assert.equal(g.phase, "defused");
  assert.equal(g.remaining(T0 + 99999), 28000);
  assert.equal(B.lcdText(g, T0 + 12000), "DEFUSED");
});

test("неверный код сбрасывает ввод, считает ошибку, бомба продолжает тикать", () => {
  const g = B.create();
  g.start(T0);
  typeCode(g, "1234567", T0 + 1000);
  assert.equal(g.phase, "armed");
  assert.equal(g.input, "");
  assert.equal(g.errors, 1);
  assert.equal(g.isError(T0 + 1300), true);
  assert.equal(B.lcdText(g, T0 + 1300), "-ERROR-");
  assert.equal(g.isError(T0 + 1000 + 700), false);
  assert.equal(B.lcdText(g, T0 + 2000), "*******");
  typeCode(g, "7355608", T0 + 3000);
  assert.equal(g.phase, "defused");
});

test("не успели за 40 секунд: взрыв, дальше ввод не принимается", () => {
  const g = B.create();
  g.start(T0);
  g.press("7", T0 + 39999);
  assert.equal(g.phase, "armed");
  g.press("3", T0 + 40000);
  assert.equal(g.phase, "exploded");
  assert.equal(g.remaining(T0 + 50000), 0);
  assert.equal(B.lcdText(g, T0 + 50000), "BOOM!!!");
  typeCode(g, "7355608", T0 + 40001);
  assert.equal(g.phase, "exploded");
});

test("tick переводит в взрыв и без нажатий", () => {
  const g = B.create();
  g.start(T0);
  assert.equal(g.tick(T0 + 40000), "exploded");
});

test("после взрыва можно начать заново, после обезвреживания нельзя", () => {
  const g = B.create();
  g.start(T0);
  g.tick(T0 + 41000);
  g.reset();
  assert.equal(g.phase, "idle");
  assert.equal(g.start(T0 + 50000), true);
  assert.equal(g.remaining(T0 + 50000), 40000);
  typeCode(g, "7355608", T0 + 50100);
  assert.equal(g.start(T0 + 60000), false);
  assert.equal(g.phase, "defused");
});

test("повторный старт во время отсчёта не сбрасывает таймер", () => {
  const g = B.create();
  g.start(T0);
  assert.equal(g.start(T0 + 10000), false);
  assert.equal(g.remaining(T0 + 10000), 30000);
});

test("кнопка C стирает набранное; не-цифры игнорируются", () => {
  const g = B.create();
  g.start(T0);
  g.press("7", T0); g.press("3", T0); g.press("x", T0); g.press("12", T0);
  assert.equal(g.input, "73");
  assert.equal(B.lcdText(g, T0), "73*****");
  g.clear(T0);
  assert.equal(g.input, "");
});

test("формат времени: 00:40 … 00:01, секунды округляются вверх", () => {
  assert.equal(B.formatTime(40000), "00:40");
  assert.equal(B.formatTime(9001), "00:10");
  assert.equal(B.formatTime(1), "00:01");
  assert.equal(B.formatTime(0), "00:00");
  assert.equal(B.formatTime(-5), "00:00");
});
