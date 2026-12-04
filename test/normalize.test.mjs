import test from "node:test";
import assert from "node:assert/strict";
import { normalizeLobby } from "../scripts/lib/normalize.mjs";

// Регрессия на реальный случай: cybershoke уронил игрока из
// match_more_stats.stats.teamN.players[], хотя он был в лобби и его K/D
// видны на странице матча (data.players[].match_stats.live). Найдено на
// живом матче 10552874 (см. переписку по этапу 3 в SPEC-процессе).
function buildRawLobby({ dropSteamId }) {
  const team1Players = [{ steamid64: "1", name: "a", kills: 10, deaths: 5 }];
  const team2Players = [
    { steamid64: "2", name: "b", kills: 8, deaths: 6 },
    { steamid64: "3", name: "c", kills: 7, deaths: 9 },
  ].filter((p) => p.steamid64 !== dropSteamId);

  const roster = {
    1: { name: "a", id_slot: 3, match_stats: { live: { kills: 10, deaths: 5 } } },
    2: { name: "b", id_slot: 2, match_stats: { live: { kills: 8, deaths: 6 } } },
    3: { name: "c", id_slot: 2, match_stats: { live: { kills: 7, deaths: 9 } } },
  };

  return {
    data: {
      id_lobby: 999,
      players: roster,
      dates: { unixtime_match_end: 1700000000 },
      match_more_stats: {
        stats: { status: "finished" }, // как в реальном API: дублирует maps["1"] для BO1, но normalizeLobby смотрит только на status здесь
        maps: {
          1: {
            stats: {
              status: "finished",
              map: "de_dust2",
              totalRounds: 16,
              team1: { name: "t1", score: 16, isWinner: true, players: team1Players },
              team2: { name: "t2", score: 10, isWinner: false, players: team2Players },
            },
          },
        },
      },
    },
  };
}

test("a player missing from teamN.players but present in the roster is backfilled from match_stats.live", () => {
  const raw = buildRawLobby({ dropSteamId: "3" });
  const [map] = normalizeLobby(raw);
  assert.equal(map.players.length, 3, "все трое из ростера должны попасть на карту");

  const backfilled = map.players.find((p) => p.steamid64 === "3");
  assert.ok(backfilled, "игрок 3 должен быть добран из match_stats.live");
  assert.equal(backfilled.k, 7);
  assert.equal(backfilled.d, 9);
  assert.equal(backfilled.team, "team2", "команда определяется по id_slot игроков той же группы");
  assert.equal(backfilled.won, false);
});

test("without a drop, all three roster players come straight from teamN.players", () => {
  const raw = buildRawLobby({ dropSteamId: null });
  const [map] = normalizeLobby(raw);
  assert.equal(map.players.length, 3);
});

// Регрессия на реальный случай: на матче 11399948 демо-разбор показал
// Volbe 9 килов и 0 (!) смертей, а страница матча (и match_stats.live)
// показывала 9/12 — демка потеряла все его смерти и, похоже, приписала их
// соседу по команде (у того demo.deaths вышло заметно больше, чем в лобби).
// K/D всегда должен приходить из live, а не из демо-разбора team1/team2.
test("K/D comes from the roster's match_stats.live, not the demo-parsed team1/team2.players", () => {
  const raw = buildRawLobby({ dropSteamId: null });
  raw.data.match_more_stats.maps[1].stats.team1.players[0].kills = 9;
  raw.data.match_more_stats.maps[1].stats.team1.players[0].deaths = 0; // демо ошиблась
  raw.data.players["1"].match_stats.live = { kills: 9, deaths: 12 }; // реальные цифры со страницы матча

  const [map] = normalizeLobby(raw);
  const a = map.players.find((p) => p.steamid64 === "1");
  assert.equal(a.k, 9);
  assert.equal(a.d, 12, "должно быть 12 (из лобби), а не 0 (из демки)");
});

// Регрессия на реальный случай: cybershoke иногда засчитывает ножевой раунд
// (выбор стороны) как настоящий раунд №1, добавляя +1 очко победившей его
// команде. Признак — все килы раунда №1 оружием "Knife". Подтверждено на
// живых матчах против скриншотов из клиента CS2: de_dust2 показывал 13:8
// вместо истинных 13:7, de_inferno — 13:4 вместо 3:13 (после разворота
// команд), и в обоих случаях команда, выигравшая раунд №1 (все килы ножом),
// получала лишнее очко.
function buildLobbyWithPhantomKnifeRound() {
  const knifeRound = {
    winner: "team2",
    events: [
      { weapon: "Knife", killerSteam: "2", victimSteam: "1" },
      { weapon: "Knife", killerSteam: "2", victimSteam: "1" },
      { weapon: "Knife", killerSteam: "1", victimSteam: "2" },
    ],
  };
  const realRound = {
    winner: "team1",
    events: [{ weapon: "AK-47", killerSteam: "1", victimSteam: "2" }],
  };
  return {
    data: {
      id_lobby: 999,
      players: {},
      dates: { unixtime_match_end: 1700000000 },
      match_more_stats: {
        stats: { status: "finished" },
        maps: {
          1: {
            stats: {
              status: "finished",
              map: "de_inferno",
              totalRounds: 17, // включает фантомный раунд — 13 (team1) + 4 (team2)
              rounds: [knifeRound, ...Array(16).fill(realRound)],
              team1: {
                name: "t1",
                score: 13,
                isWinner: true,
                players: [{ steamid64: "1", name: "a", kills: 10, deaths: 5 }],
              },
              team2: {
                name: "t2",
                score: 4, // истинный счёт — 3, +1 за фантомный раунд, который выиграла team2
                isWinner: false,
                players: [{ steamid64: "2", name: "b", kills: 3, deaths: 15 }],
              },
            },
          },
        },
      },
    },
  };
}

test("a knife round miscounted as round 1 is stripped from the score and totalRounds", () => {
  const [map] = normalizeLobby(buildLobbyWithPhantomKnifeRound());
  assert.equal(map.totalRounds, 16, "фантомный раунд убран из totalRounds");
  const team1 = map.teams.find((t) => t.key === "team1");
  const team2 = map.teams.find((t) => t.key === "team2");
  assert.equal(team1.score, 13, "победитель фантомного раунда не выигрывал — его счёт не трогаем");
  assert.equal(team2.score, 3, "команда, выигравшая ножевой раунд, теряет то лишнее очко");

  const a = map.players.find((p) => p.steamid64 === "1");
  const b = map.players.find((p) => p.steamid64 === "2");
  assert.equal(a.k, 10, "килы cybershoke уже сам не считает из ножевого раунда — не трогаем");
  assert.equal(a.d, 3, "raw deaths=5 минус 2 смерти в ножевом раунде (по victimSteam)");
  assert.equal(b.d, 14, "raw deaths=15 минус 1 смерть в ножевом раунде");
});

test("a normal round 1 (not all-knife) leaves the score untouched", () => {
  const raw = buildLobbyWithPhantomKnifeRound();
  raw.data.match_more_stats.maps[1].stats.rounds[0] = { winner: "team1", events: [{ weapon: "AK-47" }] };
  const [map] = normalizeLobby(raw);
  assert.equal(map.totalRounds, 17);
  assert.equal(map.teams.find((t) => t.key === "team2").score, 4);
});

// Ассисты берутся из лобби (match_stats.live.assists) и нужны только для
// списка «Карты вечера» на вкладке «Сессии»; в рейтинги они не попадают.
test("assists come from match_stats.live for demo-parsed (full) maps, missing means 0", () => {
  const raw = buildRawLobby({ dropSteamId: "3" }); // игрок 3 добирается из ростера
  raw.data.players["1"].match_stats.live.assists = 4;
  raw.data.players["3"].match_stats.live.assists = 2;
  const [map] = normalizeLobby(raw);
  assert.equal(map.players.find((p) => p.steamid64 === "1").a, 4);
  assert.equal(map.players.find((p) => p.steamid64 === "3").a, 2, "добранный из ростера тоже");
  assert.equal(map.players.find((p) => p.steamid64 === "2").a, 0, "нет assists в live — 0");
});

test("assists come from match_stats.live for lobby-only (basic) maps", () => {
  const raw = {
    data: {
      id_lobby: 555,
      dates: { unixtime_match_end: 1700000000 },
      match_settings: { map_name: "de_nuke" },
      match_stats: { base: { team_2: { score: 13 }, team_3: { score: 5 }, team_winner: 2 } },
      players: {
        1: { steamid64: "1", name: "a", id_slot: 2, match_stats: { live: { kills: 20, deaths: 10, assists: 7 } } },
        2: { steamid64: "2", name: "b", id_slot: 3, match_stats: { live: { kills: 5, deaths: 15 } } },
      },
    },
  };
  const [map] = normalizeLobby(raw);
  assert.equal(map.statsTier, "basic");
  assert.equal(map.players.find((p) => p.steamid64 === "1").a, 7);
  assert.equal(map.players.find((p) => p.steamid64 === "2").a, 0);
});

// Матрица дуэлей («кто кого убил») нужна только для списка «Карты вечера».
// У cybershoke два формата разбора демки: старый (match_more_stats.stats.status ===
// "finished", maps[i].stats.duels.kills) и новый (maps[1].state === "ready",
// maps[1].stats.duels.matrix.kills). Читаем оба; без разбора демки duels = null.
test("duels are read from the old demo-parse format (full maps)", () => {
  const raw = buildRawLobby({ dropSteamId: null });
  raw.data.match_more_stats.maps[1].stats.duels = { kills: { 1: { 2: 4, 3: 0 }, 2: { 1: 6 } }, headToHead: {} };
  const [map] = normalizeLobby(raw);
  assert.deepEqual(map.duels, { kills: { 1: { 2: 4 }, 2: { 1: 6 } } }, "нулевые дуэли не храним");
});

test("duels are read from the new demo-parse format (lobby-only maps with a ready analysis)", () => {
  const raw = {
    data: {
      id_lobby: 556,
      dates: { unixtime_match_end: 1700000000 },
      match_settings: { map_name: "de_mirage" },
      match_stats: { base: { team_2: { score: 13 }, team_3: { score: 5 }, team_winner: 2 } },
      players: {
        1: { steamid64: "1", name: "a", id_slot: 2, match_stats: { live: { kills: 20, deaths: 10, assists: 1 } } },
        2: { steamid64: "2", name: "b", id_slot: 3, match_stats: { live: { kills: 5, deaths: 15, assists: 0 } } },
      },
      match_more_stats: { maps: { 1: { state: "ready", stats: { duels: { matrix: { kills: { 1: { 2: 7 }, 2: { 1: 3 } } } } } } } },
    },
  };
  const [map] = normalizeLobby(raw);
  assert.equal(map.statsTier, "basic");
  assert.deepEqual(map.duels, { kills: { 1: { 2: 7 }, 2: { 1: 3 } } });
});

test("no demo analysis means duels is null", () => {
  assert.equal(normalizeLobby(buildRawLobby({ dropSteamId: null }))[0].duels, null);
});

// Оружие («кто из чего убивал») для вкладки «Оружие»: { steamid64: { оружие: [убийства, из них в голову] } }.
// Читаем оба формата разбора демки; ножевой раунд-фантом и убийства своих не считаем.
test("weapons are counted per killer from the old demo-parse format; phantom knife round and team kills are skipped", () => {
  const raw = buildLobbyWithPhantomKnifeRound();
  const rounds = raw.data.match_more_stats.maps[1].stats.rounds;
  rounds[1] = { winner: "team1", events: [
    { weapon: "AK-47", killerSteam: "1", victimSteam: "2", killerTeam: 1, victimTeam: 2, hs: true },
    { weapon: "AK-47", killerSteam: "1", victimSteam: "3", killerTeam: 1, victimTeam: 1, hs: false }, // свой
    { weapon: "USP-S", killerSteam: "2", victimSteam: "1", killerTeam: 2, victimTeam: 1, hs: false },
  ] };
  rounds.length = 2;
  const [map] = normalizeLobby(raw);
  assert.deepEqual(map.weapons, { 1: { "AK-47": [1, 1] }, 2: { "USP-S": [1, 0] } });
});

test("weapons are read from the new demo-parse format (lobby-only maps)", () => {
  const kill = (k, kt, v, vt, weapon, hs) => ({ killer: { steamid64: k, team: kt }, victim: { steamid64: v, team: vt }, weapon, hs });
  const raw = {
    data: {
      id_lobby: 557,
      dates: { unixtime_match_end: 1700000000 },
      match_settings: { map_name: "de_mirage" },
      match_stats: { base: { team_2: { score: 13 }, team_3: { score: 5 }, team_winner: 2 } },
      players: { 1: { steamid64: "1", name: "a", id_slot: 2, match_stats: { live: { kills: 2, deaths: 0 } } } },
      match_more_stats: { maps: { 1: { state: "ready", stats: { rounds: { timeline: [
        { kills: [kill("1", "team_2", "2", "team_3", "Knife", false)] }, // ножевой раунд
        { kills: [kill("1", "team_2", "2", "team_3", "AWP", true), kill("1", "team_2", "3", "team_3", "AWP", false)] },
      ] } } } } },
    },
  };
  const [map] = normalizeLobby(raw);
  assert.equal(map.statsTier, "basic");
  assert.deepEqual(map.weapons, { 1: { AWP: [2, 1] } });
});

test("a legit round 1 with a knife kill among other weapons is kept", () => {
  const raw = buildLobbyWithPhantomKnifeRound();
  raw.data.match_more_stats.maps[1].stats.rounds = [
    { winner: "team1", events: [
      { weapon: "Knife", killerSteam: "1", victimSteam: "2", killerTeam: 1, victimTeam: 2 },
      { weapon: "Glock-18", killerSteam: "1", victimSteam: "2", killerTeam: 1, victimTeam: 2 },
    ] },
  ];
  assert.deepEqual(normalizeLobby(raw)[0].weapons, { 1: { Knife: [1, 0], "Glock-18": [1, 0] } });
});

test("no demo analysis means weapons is null", () => {
  assert.equal(normalizeLobby(buildRawLobby({ dropSteamId: null }))[0].weapons, null);
});

// HS / ADR / KAST (2026-12-04). HS и ADR — из лобби (match_stats.live), KAST — из разбора
// демки: у нового формата это maps[1].stats.scoreboard.team_*.list[], у старого — kast
// демо-игрока. Нет разбора демки — kast: null. K/D по-прежнему только из лобби.
function newFormatLobby({ withScoreboard }) {
  const maps = withScoreboard
    ? { 1: { state: "ready", stats: { scoreboard: { team_2: { list: [{ steamid64: "1", kast: 92 }] }, team_3: { list: [{ steamid64: "2", kast: 63 }] } } } } }
    : { 1: { state: "waiting", stats: null } };
  return {
    data: {
      id_lobby: 557,
      dates: { unixtime_match_end: 1700000000 },
      match_settings: { map_name: "de_anubis" },
      match_stats: { base: { team_2: { score: 13 }, team_3: { score: 11 }, team_winner: 2 } },
      players: {
        1: { steamid64: "1", name: "a", id_slot: 2, match_stats: { live: { kills: 15, deaths: 15, assists: 3, headshots: 4, adr: 67 } } },
        2: { steamid64: "2", name: "b", id_slot: 3, match_stats: { live: { kills: 17, deaths: 20, assists: 4, headshots: 5, adr: 79 } } },
      },
      match_more_stats: { maps },
    },
  };
}

test("new format: hs and adr come from the lobby, kast from the demo scoreboard", () => {
  const [map] = normalizeLobby(newFormatLobby({ withScoreboard: true }));
  const a = map.players.find((p) => p.steamid64 === "1");
  const b = map.players.find((p) => p.steamid64 === "2");
  assert.deepEqual([a.hs, a.adr, a.kast], [4, 67, 92]);
  assert.deepEqual([b.hs, b.adr, b.kast], [5, 79, 63]);
});

test("no demo analysis (waiting): kast is null, hs and adr still come from the lobby", () => {
  const [map] = normalizeLobby(newFormatLobby({ withScoreboard: false }));
  const a = map.players.find((p) => p.steamid64 === "1");
  assert.deepEqual([a.hs, a.adr, a.kast], [4, 67, null]);
});

test("old format (full map): kast and adr fall back to the demo player when the lobby has no adr", () => {
  const raw = buildRawLobby({ dropSteamId: "3" }); // игрок 3 добирается из ростера
  const demoPlayers = raw.data.match_more_stats.maps[1].stats.team1.players;
  demoPlayers[0].kast = 67;
  demoPlayers[0].adr = 70;
  raw.data.players["1"].match_stats.live.headshots = 3;
  const [map] = normalizeLobby(raw);
  const p1 = map.players.find((p) => p.steamid64 === "1");
  assert.deepEqual([p1.hs, p1.adr, p1.kast], [3, 70, 67]);
  const backfilled = map.players.find((p) => p.steamid64 === "3");
  assert.deepEqual([backfilled.hs, backfilled.adr, backfilled.kast], [0, null, null], "добранный из ростера: kast нет");
});

test("old format: the lobby's adr wins over the demo's", () => {
  const raw = buildRawLobby({ dropSteamId: null });
  raw.data.match_more_stats.maps[1].stats.team1.players[0].adr = 70;
  raw.data.players["1"].match_stats.live.adr = 72.5;
  const [map] = normalizeLobby(raw);
  assert.equal(map.players.find((p) => p.steamid64 === "1").adr, 72.5);
});

test("basic map: team names come from the new demo-parse format (stats.teams.team_N.name), null without it", () => {
  const raw = newFormatLobby({ withScoreboard: true });
  raw.data.match_more_stats.maps[1].stats.teams = { team_2: { name: "team_AlexMax" }, team_3: { name: "team_msn" } };
  const [map] = normalizeLobby(raw);
  assert.deepEqual(map.teams.map((t) => [t.key, t.name]), [["team_2", "team_AlexMax"], ["team_3", "team_msn"]]);
  const [noDemo] = normalizeLobby(newFormatLobby({ withScoreboard: false }));
  assert.deepEqual(noDemo.teams.map((t) => t.name), [null, null]);
});

// Реальный баг cybershoke (матч 12738005 и соседние): в разборе демки KAST бывает больше 100%
// (143%, 171%, 262% за 21 раунд). Решение владельца 2026-12-04: такое значение не принимаем —
// ставим 100%; остальные значения карты не трогаем.
test("kast above 100 is capped at 100, other players and hs/adr stay as they are", () => {
  const raw = newFormatLobby({ withScoreboard: true });
  raw.data.match_more_stats.maps[1].stats.scoreboard.team_2.list[0].kast = 143;
  const [map] = normalizeLobby(raw);
  assert.deepEqual(map.players.map((p) => p.kast), [100, 63]);
  assert.deepEqual(map.players.map((p) => p.adr), [67, 79]);
});

test("old format: kast above 100 is capped at 100 as well", () => {
  const raw = buildRawLobby({ dropSteamId: null });
  raw.data.match_more_stats.maps[1].stats.team1.players[0].kast = 262;
  const [map] = normalizeLobby(raw);
  assert.equal(map.players.find((p) => p.steamid64 === "1").kast, 100);
});

test("kast exactly 100 is valid", () => {
  const raw = newFormatLobby({ withScoreboard: true });
  raw.data.match_more_stats.maps[1].stats.scoreboard.team_2.list[0].kast = 100;
  const [map] = normalizeLobby(raw);
  assert.equal(map.players.find((p) => p.steamid64 === "1").kast, 100);
});
