import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

// docs/highlights.js — браузерный скрипт без сборки: кладёт себя в window.Highlights.
const sandbox = {};
vm.runInNewContext(readFileSync("docs/highlights.js", "utf8"), sandbox);
const plain = (v) => (v == null ? v : JSON.parse(JSON.stringify(v)));
const players = (...a) => plain(sandbox.Highlights.players(...a));
const filter = (...a) => plain(sandbox.Highlights.filter(...a));
const { durationText, videoWord } = sandbox.Highlights;

const item = (mapId, id, name, extra = {}) => ({ mapId, lobbyId: Number(mapId.split(":")[0]), map: "de_mirage", steamid64: id, playerName: name, reason: "2K", duration: 10, url: "https://c/x.mp4", thumb: null, ...extra });
const data = {
  version: 1,
  sessions: [
    { id: "2026-12-02", firstPlayedAt: 300, items: [item("5:1", "B", "Борис"), item("4:1", "A", "Анна"), item("3:1", "A", "Анна")] },
    { id: "2026-11-04", firstPlayedAt: 200, items: [item("2:1", "B", "Борис")] },
    { id: "2026-10-21", firstPlayedAt: 100, items: [item("1:1", "C", "Яна")] },
  ],
};

test("players: игроки с роликами, по убыванию числа роликов, затем по имени", () => {
  assert.deepEqual(players(data), [
    { steamid64: "A", name: "Анна", count: 2 },
    { steamid64: "B", name: "Борис", count: 2 },
    { steamid64: "C", name: "Яна", count: 1 },
  ]);
  assert.deepEqual(players({ sessions: [] }), []);
  assert.deepEqual(players(null), []);
});

test("filter(null) возвращает всё, filter(id) — только ролики игрока, пустые сессии убраны, исходные данные целы", () => {
  const snapshot = JSON.stringify(data);
  const all = filter(data, null);
  assert.equal(all.total, 5);
  assert.equal(all.sessions.length, 3);

  const b = filter(data, "B");
  assert.equal(b.total, 2);
  assert.deepEqual(b.sessions.map((s) => s.id), ["2026-12-02", "2026-11-04"]);
  assert.deepEqual(b.sessions[0].items.map((i) => i.mapId), ["5:1"]);
  assert.equal(b.sessions[0].firstPlayedAt, 300);

  assert.equal(JSON.stringify(data), snapshot, "filter не мутирует данные");
});

test("filter по игроку без роликов и по пустым данным", () => {
  assert.deepEqual(filter(data, "Z"), { sessions: [], total: 0 });
  assert.deepEqual(filter(null, null), { sessions: [], total: 0 });
  assert.deepEqual(filter({}, "A"), { sessions: [], total: 0 });
});

test("durationText: минуты и секунды, null — пусто", () => {
  assert.equal(durationText(14.4), "0:14");
  assert.equal(durationText(14.6), "0:15");
  assert.equal(durationText(65), "1:05");
  assert.equal(durationText(0), "0:00");
  assert.equal(durationText(null), "");
  assert.equal(durationText(undefined), "");
});

test("videoWord: «N видео» без склонения", () => {
  assert.equal(videoWord(1), "1 видео");
  assert.equal(videoWord(2), "2 видео");
  assert.equal(videoWord(5), "5 видео");
  assert.equal(videoWord(0), "0 видео");
});
