import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { compactHighlight } from "../scripts/lib/normalize.mjs";
import { applyAliases } from "../scripts/lib/aliases.mjs";
import { buildHighlights } from "../scripts/lib/highlightsOutput.mjs";

const full = {
  id_match: 1, status: 2, state: "ready", steamid64: "76561198000000001",
  moment: {
    steamid64: "76561198000000001", player_name: "sajyyee", team: "team1", round: 7, kills: 3,
    tags: ["3k", "hs"], reason: "3K · клатч 1v1 · сквозь дым", weapons: ["AWP", "USP-S"], place: "LongA", duration_seconds: 14.4,
  },
  url: "https://cdn-highlights-5.example/a.mp4",
  thumbnail_url: "https://cdn-highlights-5.example/a.jpg",
  variants: { "9:16": "https://cdn-highlights-5.example/a.9x16.mp4" },
  unixtime_ready: 1792600114,
};

test("compactHighlight: ready даёт компактный объект", () => {
  assert.deepEqual(compactHighlight(full), {
    steamid64: "76561198000000001", name: "sajyyee", team: "team1", round: 7, kills: 3,
    tags: ["3k", "hs"], reason: "3K · клатч 1v1 · сквозь дым", weapons: ["AWP", "USP-S"], place: "LongA", duration: 14.4,
    url: full.url, thumb: full.thumbnail_url, readyAt: 1792600114,
  });
});

test("compactHighlight: waiting, null, не-https и пустой url — null; нет превью — thumb null", () => {
  assert.equal(compactHighlight(null), null);
  assert.equal(compactHighlight({ state: "waiting" }), null);
  assert.equal(compactHighlight({ ...full, url: "http://cdn.example/a.mp4" }), null);
  assert.equal(compactHighlight({ ...full, url: "javascript:alert(1)" }), null);
  assert.equal(compactHighlight({ ...full, url: undefined }), null);
  assert.equal(compactHighlight({ ...full, thumbnail_url: undefined }).thumb, null);
  assert.equal(compactHighlight({ ...full, thumbnail_url: "http://x/a.jpg" }).thumb, null, "превью только по https");
});

test("compactHighlight: нет moment — не падает, поля пустые", () => {
  const h = compactHighlight({ state: "ready", url: "https://cdn.example/b.mp4" });
  assert.equal(h.reason, null);
  assert.deepEqual(h.tags, []);
  assert.deepEqual(h.weapons, []);
  assert.equal(h.round, null);
});

test("applyAliases переносит highlight.steamid64 на основной аккаунт", () => {
  const map = { players: [], highlight: { steamid64: "alt", name: "x", url: "https://c/a.mp4" } };
  const [res] = applyAliases([map], { alt: "main" });
  assert.equal(res.highlight.steamid64, "main");
  const [none] = applyAliases([{ players: [], highlight: null }], { alt: "main" });
  assert.equal(none.highlight, null);
});

const hl = (id, name = "A") => ({ steamid64: id, name, team: "team1", round: 3, kills: 2, tags: [], reason: "2K", weapons: [], place: null, duration: 10, url: "https://c/x.mp4", thumb: null, readyAt: 1 });
const sessions = [
  { id: "2026-11-01", firstPlayedAt: 100, maps: [
    { mapId: "1:1", lobbyId: 1, map: "de_mirage", highlight: hl("A", "Ник из матча") },
    { mapId: "2:1", lobbyId: 2, map: "de_nuke", highlight: null },
  ] },
  { id: "2026-11-08", firstPlayedAt: 200, maps: [{ mapId: "3:1", lobbyId: 3, map: "de_cache", highlight: null }] },
  { id: "2026-11-15", firstPlayedAt: 300, maps: [
    { mapId: "4:1", lobbyId: 4, map: "de_inferno", highlight: hl("B") },
    { mapId: "5:1", lobbyId: 5, map: "de_dust2", highlight: hl("A") },
  ] },
];

test("buildHighlights: сессии без роликов пропущены, от новой к старой, порядок карт сохранён, имя через nameOf", () => {
  const out = buildHighlights(sessions, (id, fallback) => (id === "A" ? "Сайт-А" : fallback));
  assert.equal(out.version, 1);
  assert.deepEqual(out.sessions.map((s) => s.id), ["2026-11-15", "2026-11-01"]);
  assert.deepEqual(out.sessions[0].items.map((i) => i.mapId), ["4:1", "5:1"]);
  assert.equal(out.sessions[0].items[1].playerName, "Сайт-А");
  assert.equal(out.sessions[0].items[0].playerName, "A");
  const first = out.sessions[1].items[0];
  assert.equal(first.lobbyId, 1);
  assert.equal(first.map, "de_mirage");
  assert.equal(first.playerName, "Сайт-А");
  assert.equal(first.reason, "2K");
  assert.equal(first.url, "https://c/x.mp4");
  assert.equal(out.sessions[1].firstPlayedAt, 100);
});

test("реальный docs/data/highlights.json: число роликов = число матчей с ready в data/matches, все url https", () => {
  const out = JSON.parse(readFileSync("docs/data/highlights.json", "utf8"));
  let ready = 0;
  for (const f of readdirSync("data/matches")) {
    const m = JSON.parse(readFileSync(`data/matches/${f}`, "utf8"));
    if (m.data.highlight?.state === "ready") ready++;
  }
  const items = out.sessions.flatMap((s) => s.items);
  assert.equal(items.length, ready);
  assert.ok(items.every((i) => i.url.startsWith("https://")));
  assert.ok(items.every((i) => typeof i.playerName === "string" && i.playerName.length > 0));
});
