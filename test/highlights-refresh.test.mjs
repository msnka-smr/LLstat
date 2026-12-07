import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  REFRESH_WINDOW_DAYS,
  isRefreshCandidate,
  applyFreshHighlight,
  refreshHighlights,
} from "../scripts/lib/highlightsRefresh.mjs";

const NOW = 1_800_000_000;
const DAY = 86400;
const READY = { state: "ready", url: "https://cdn.example/a.mp4", moment: { reason: "3K" } };

const raw = (highlight, endAgoDays = 1, extra = {}) => ({
  result: "success",
  data: { id_lobby: 1, dates: endAgoDays === null ? {} : { unixtime_match_end: NOW - endAgoDays * DAY }, highlight, ...extra },
});

test("окно дозагрузки — 14 дней", () => assert.equal(REFRESH_WINDOW_DAYS, 14));

test("isRefreshCandidate: null и waiting в окне — да; ready, старше окна, без даты — нет", () => {
  assert.equal(isRefreshCandidate(raw(null), NOW), true);
  assert.equal(isRefreshCandidate(raw({ state: "waiting" }), NOW), true);
  assert.equal(isRefreshCandidate(raw(READY), NOW), false);
  assert.equal(isRefreshCandidate(raw({ state: "waiting" }, 15), NOW), false);
  assert.equal(isRefreshCandidate(raw({ state: "waiting" }, 13), NOW), true);
  assert.equal(isRefreshCandidate(raw(null, null), NOW), false);
});

test("applyFreshHighlight: ready вместо waiting — пишет; равный ready, waiting и null — не трогает", () => {
  const a = raw({ state: "waiting" });
  assert.equal(applyFreshHighlight(a, raw(READY)), true);
  assert.deepEqual(a.data.highlight, READY);

  const b = raw(READY);
  assert.equal(applyFreshHighlight(b, raw({ ...READY, moment: { ...READY.moment } })), false, "равное значение");

  const c = raw(null);
  assert.equal(applyFreshHighlight(c, raw({ state: "waiting" })), false);
  assert.equal(c.data.highlight, null);
  assert.equal(applyFreshHighlight(c, raw(null)), false);
  assert.equal(applyFreshHighlight(c, { data: {} }), false);
  assert.equal(applyFreshHighlight(c, null), false);
});

function setup(files) {
  const dir = mkdtempSync(path.join(os.tmpdir(), "hl-refresh-"));
  for (const [name, value] of Object.entries(files)) writeFileSync(path.join(dir, name), JSON.stringify(value, null, 2) + "\n");
  return dir;
}

test("refreshHighlights: обновляет один матч из трёх; файл меняется только в data.highlight", async () => {
  const before = {
    "11.json": raw({ state: "waiting" }, 1, { other: { keep: [1, 2, 3] } }),
    "12.json": raw(READY),
    "13.json": raw(null, 30),
  };
  const dir = setup(before);
  try {
    const asked = [];
    const res = await refreshHighlights(dir, {
      nowSec: NOW,
      log: () => {},
      fetchLobby: async (id) => { asked.push(id); return raw(READY); },
    });
    assert.deepEqual(res, { checked: 1, updated: 1, failed: 0 });
    assert.deepEqual(asked, [11], "запрашивается только кандидат");

    const text = readFileSync(path.join(dir, "11.json"), "utf8");
    assert.ok(text.endsWith("}\n"), "формат как у collect.mjs: 2 пробела и перевод строки");
    const after = JSON.parse(text);
    assert.deepEqual(after.data.highlight, READY);
    const strip = (o) => { const c = JSON.parse(JSON.stringify(o)); delete c.data.highlight; return c; };
    assert.deepEqual(strip(after), strip(before["11.json"]), "остальное содержимое не тронуто");
    assert.equal(readFileSync(path.join(dir, "12.json"), "utf8"), JSON.stringify(before["12.json"], null, 2) + "\n");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("refreshHighlights: ошибка запроса не роняет шаг; повторный запуск без изменений ничего не пишет", async () => {
  const dir = setup({ "21.json": raw({ state: "waiting" }), "22.json": raw(null) });
  try {
    const failing = await refreshHighlights(dir, {
      nowSec: NOW, log: () => {},
      fetchLobby: async (id) => { if (id === 21) throw new Error("сеть"); return raw(READY); },
    });
    assert.deepEqual(failing, { checked: 2, updated: 1, failed: 1 });
    assert.equal(JSON.parse(readFileSync(path.join(dir, "21.json"), "utf8")).data.highlight.state, "waiting");

    const mtimes = readdirSync(dir).map((f) => statSync(path.join(dir, f)).mtimeMs);
    await new Promise((r) => setTimeout(r, 20));
    const again = await refreshHighlights(dir, { nowSec: NOW, log: () => {}, fetchLobby: async () => raw({ state: "waiting" }) });
    assert.deepEqual(again, { checked: 1, updated: 0, failed: 0 }, "22.json уже ready, остался только 21.json");
    assert.deepEqual(readdirSync(dir).map((f) => statSync(path.join(dir, f)).mtimeMs), mtimes, "файлы не перезаписаны");
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("update.mjs вызывает refresh-highlights после refresh-avatars и до проверки изменений в data/", () => {
  const src = readFileSync("scripts/update.mjs", "utf8");
  const a = src.indexOf("refresh-avatars.mjs");
  const h = src.indexOf("refresh-highlights.mjs");
  const s = src.indexOf('"status", "--porcelain", "--", "data"');
  assert.ok(a !== -1 && h !== -1 && s !== -1);
  assert.ok(a < h && h < s);
});
