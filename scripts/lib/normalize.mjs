// Превращает сырой ответ lobbys/info в один или несколько объектов «нормализованная карта».
// K/D всегда берётся из лобби (match_stats.live) — демо-разбору даже K/D не доверяем
// напрямую: на живых матчах демка иногда безвозвратно теряет чьи-то смерти
// (см. detectPhantomKnifeRound и normalizeFullMap). Демо-статы (team1/team2)
// используются только чтобы понять состав команд, победителя и счёт по
// раундам. Каждый игрок несёт steamid64, имя, аватар, команду, победу, K/D, ассисты
// `a` и справочные метрики: `hs` (попадания в голову) и `adr` — из лобби, `kast` —
// из разбора демки (null, если его нет). ADR и KAST входят в рейтинг «За всё время» (allTimeRating.mjs),
// HS и ассисты — справочные.
// Матрица дуэлей «убийца → жертва → сколько раз» без нулей; null, если пусто.
// Нужна только списку «Карты вечера» — в рейтинги и агрегаты не идёт, а K/D
// по-прежнему берётся из лобби (суммы по матрице могут отличаться на 1–2: демо
// не видит самоубийств, огонь/падения и иногда теряет события).
function compactDuels(kills) {
  if (!kills || typeof kills !== "object") return null;
  const out = {};
  for (const [killer, victims] of Object.entries(kills)) {
    for (const [victim, n] of Object.entries(victims ?? {})) {
      if (n > 0) (out[killer] ??= {})[victim] = n;
    }
  }
  return Object.keys(out).length ? { kills: out } : null;
}

// Оружие убийц: { steamid64: { оружие: [убийства, из них в голову] } }; null, если
// нет разбора демки. Нужно только вкладке «Оружие» — в рейтинги и агрегаты не идёт.
// Читаем оба формата: старый (stats.rounds[].events[]) и новый
// (stats.rounds.timeline[].kills[]). Фантомный ножевой раунд (признак тот же, что в
// detectPhantomKnifeRound) и убийства своих не считаем.
function compactWeapons(stats) {
  const rounds = Array.isArray(stats?.rounds)
    ? stats.rounds.map((r) =>
        (r.events ?? []).map((e) => ({
          killer: e.killerSteam, victim: e.victimSteam, killerTeam: e.killerTeam, victimTeam: e.victimTeam,
          weapon: e.weapon, hs: !!e.hs,
        }))
      )
    : Array.isArray(stats?.rounds?.timeline)
      ? stats.rounds.timeline.map((r) =>
          (r.kills ?? []).map((e) => ({
            killer: e.killer?.steamid64, victim: e.victim?.steamid64, killerTeam: e.killer?.team, victimTeam: e.victim?.team,
            weapon: e.weapon, hs: !!e.hs,
          }))
        )
      : null;
  if (!rounds) return null;
  if (rounds[0]?.length && rounds[0].every((e) => e.weapon === "Knife")) rounds.shift();
  const out = {};
  for (const e of rounds.flat()) {
    if (e.killer == null || !e.weapon) continue;
    if (e.killerTeam != null && e.killerTeam === e.victimTeam) continue; // огонь по своим
    const row = ((out[String(e.killer)] ??= {})[e.weapon] ??= [0, 0]);
    row[0] += 1;
    if (e.hs) row[1] += 1;
  }
  return Object.keys(out).length ? out : null;
}

// Метрики «Личного кабинета» из карточки игрока в разборе демки (profiles[id].card.groups[].tiles[]).
// K/D, ADR, HS, KAST и ассисты сюда НЕ входят: они берутся из лобби. Порядок полей фиксирован
// (на нём держится формат docs/data/cabinet.json).
export const CARD_FIELDS = [
  "impact", "mvp", "kpr",
  "fk", "fd",
  "v1", "v2", "v3", "v4", "v5",
  "k2", "k3", "k4", "k5",
  "trade_kills", "traded_deaths",
  "accuracy", "head_acc", "spray", "counter_strafe", "ttk",
  "enemies_flashed", "utility_damage", "flashes", "smokes", "he", "molotov",
];

// { steamid64: { поле: число | null } }; null, если у карты нет разбора демки.
// Нет плитки или значение не число — null (не ноль).
export function compactCards(mapStats) {
  const profiles = mapStats?.profiles;
  if (!profiles || typeof profiles !== "object") return null;
  const out = {};
  for (const [id, profile] of Object.entries(profiles)) {
    const tiles = new Map();
    for (const group of profile?.card?.groups ?? []) {
      for (const t of group?.tiles ?? []) {
        if (t?.key != null) tiles.set(t.key, typeof t.value === "number" && Number.isFinite(t.value) ? t.value : null);
      }
    }
    out[String(id)] = Object.fromEntries(CARD_FIELDS.map((f) => [f, tiles.get(f) ?? null]));
  }
  return Object.keys(out).length ? out : null;
}

// Хайлайт матча (data.highlight) в компактном виде для docs/data/highlights.json. null, если ролик ещё не готов
// или ссылка не https (на страницу такое не пускаем). Видео и превью остаются на CDN cybershoke.
const isHttps = (u) => typeof u === "string" && u.startsWith("https://");
export function compactHighlight(h) {
  if (h?.state !== "ready" || !isHttps(h.url)) return null;
  const m = h.moment ?? {};
  return {
    steamid64: m.steamid64 != null ? String(m.steamid64) : h.steamid64 != null ? String(h.steamid64) : null,
    name: m.player_name ?? null,
    team: m.team ?? null,
    round: m.round ?? null,
    kills: m.kills ?? null,
    tags: Array.isArray(m.tags) ? m.tags : [],
    reason: m.reason ?? null,
    weapons: Array.isArray(m.weapons) ? m.weapons : [],
    place: m.place ?? null,
    duration: typeof m.duration_seconds === "number" ? m.duration_seconds : null,
    url: h.url,
    thumb: isHttps(h.thumbnail_url) ? h.thumbnail_url : null,
    readyAt: h.unixtime_ready ?? null,
  };
}

// Баг cybershoke: на части карт KAST > 100% (143%, 262%...). Решение владельца 2026-12-04:
// такое значение не принимаем, ставим 100%.
function capKast(v) {
  return typeof v === "number" ? Math.min(v, 100) : null;
}

// KAST игроков карты (проценты 0–100) из нового формата разбора демки:
// maps[1].stats.scoreboard.team_*.list[]. Нет разбора — пустая Map (kast: null).
// Входит в рейтинг «За всё время» (20%).
function kastBySteamId(mapStats) {
  const out = new Map();
  const scoreboard = mapStats?.scoreboard;
  if (!scoreboard || typeof scoreboard !== "object") return out;
  for (const [key, team] of Object.entries(scoreboard)) {
    if (!key.startsWith("team_")) continue;
    for (const row of team?.list ?? []) {
      if (row?.steamid64 != null && typeof row.kast === "number") out.set(String(row.steamid64), capKast(row.kast));
    }
  }
  return out;
}

export function normalizeLobby(raw) {
  const data = raw?.data;
  if (!data) return [];

  const playedAtFallback =
    data.dates?.unixtime_match_end ?? data.dates?.unixtime_start_match ?? null;

  const mmsStats = data.match_more_stats?.stats;
  const mmsMaps = data.match_more_stats?.maps;

  // Полный разбор демки (когда он есть) всё равно содержит счёт по картам и
  // K/D — берём их оттуда тем же способом, что и из лобби, с той же
  // поправкой на фантомный ножевой раунд.
  if (mmsStats?.status === "finished" && mmsMaps) {
    return Object.entries(mmsMaps)
      .map(([mapIndexStr, mapEntry]) =>
        normalizeFullMap({
          lobbyId: data.id_lobby,
          mapIndex: Number(mapIndexStr),
          stats: mapEntry.stats,
          playedAtFallback,
          roster: data.players ?? {},
        })
      )
      .filter(Boolean);
  }

  return [normalizeBasicMap({ lobbyId: data.id_lobby, data, playedAtFallback })];
}

// Лобби с enable_knife_round периодически заводят ножевой раунд (выбор
// стороны) прямо в demo — cybershoke иногда засчитывает его как настоящий
// раунд №1, добавляя +1 очко победившей его команде и +1 к totalRounds.
// Признак: все килы раунда №1 — оружием "Knife" (обычные раунды такого не
// дают). Проверено на трёх картах одной сессии против скриншотов из клиента
// CS2 — расхождение исчезает ровно там и только там, где сработал этот признак.
//
// У cybershoke это же протекает и в личную статистику: p.kills уже сам по
// себе не считает килы ножевого раунда (проверено на всей истории — совпадает
// без исключений), а вот p.deaths его включает всегда — вычитаем смерть в
// этом раунде точечно, по конкретному steamid64 из events.
function detectPhantomKnifeRound(stats) {
  const round1 = stats.rounds?.[0];
  if (!round1?.events?.length) return null;
  const allKnife = round1.events.every((e) => e.weapon === "Knife");
  if (!allKnife) return null;
  const deathsBySteamId = new Map();
  for (const e of round1.events) {
    const id = String(e.victimSteam);
    deathsBySteamId.set(id, (deathsBySteamId.get(id) ?? 0) + 1);
  }
  return { winner: round1.winner, deathsBySteamId };
}

function normalizeFullMap({ lobbyId, mapIndex, stats, playedAtFallback, roster }) {
  if (!stats) return null;
  const phantom = detectPhantomKnifeRound(stats);
  const totalRounds = phantom ? (stats.totalRounds ?? 0) - 1 : stats.totalRounds ?? 0;
  const teams = ["team1", "team2"].map((key) => ({
    key,
    name: stats[key]?.name ?? null,
    score: key === phantom?.winner ? (stats[key]?.score ?? 0) - 1 : stats[key]?.score ?? null,
    isWinner: !!stats[key]?.isWinner,
  }));

  const players = [];
  const seenSteamIds = new Set();
  for (const teamKey of ["team1", "team2"]) {
    const teamIsWinner = !!stats[teamKey]?.isWinner;
    for (const p of stats[teamKey]?.players ?? []) {
      const steamid64 = String(p.steamid64);
      seenSteamIds.add(steamid64);
      // K/D берём из лобби (match_stats.live), а не из демо-разбора: на живых
      // матчах демка иногда теряет смерти одного игрока целиком (0 вместо
      // 12+) и, судя по всему, приписывает их случайному соседу по команде —
      // подтверждено скриншотом со страницы матча. Демо-числа остаются
      // резервом на случай, если live почему-то не пришёл.
      const live = roster[steamid64]?.match_stats?.live;
      const phantomDeaths = phantom?.deathsBySteamId.get(steamid64) ?? 0;
      players.push({
        steamid64,
        name: p.name,
        avatar: roster[steamid64]?.avatar ?? null,
        team: teamKey,
        won: teamIsWinner,
        k: live?.kills ?? p.kills ?? 0,
        d: live?.deaths ?? (p.deaths ?? 0) - phantomDeaths,
        a: live?.assists ?? 0,
        hs: live?.headshots ?? 0,
        adr: live?.adr ?? p.adr ?? null,
        kast: capKast(p.kast),
      });
    }
  }

  // Демо-парсер cybershoke иногда молча роняет игрока из team1/team2.players
  // (подтверждено на живом матче), хотя тот был в лобби и его K/D видны на
  // странице матча. Добираем таких из data.players[].match_stats.live по
  // id_slot: slot игрока сверяем со slot'ами уже найденных игроков той же
  // stats-команды, чтобы понять, к какой из team1/team2 он относится.
  const slotToTeamKey = new Map();
  for (const teamKey of ["team1", "team2"]) {
    for (const p of stats[teamKey]?.players ?? []) {
      const slot = roster[String(p.steamid64)]?.id_slot;
      if (slot != null) slotToTeamKey.set(slot, teamKey);
    }
  }
  for (const [steamid64, rp] of Object.entries(roster)) {
    if (seenSteamIds.has(steamid64)) continue;
    const teamKey = slotToTeamKey.get(rp.id_slot);
    if (!teamKey) continue; // не игровой слот (спектатор и т.п.) или команду не определить
    const live = rp.match_stats?.live;
    if (!live) continue; // и демо, и live-статы отсутствуют — добрать нечем
    players.push({
      steamid64,
      name: rp.name,
      avatar: rp.avatar ?? null,
      team: teamKey,
      won: !!stats[teamKey]?.isWinner,
      k: live.kills ?? 0,
      d: live.deaths ?? 0,
      a: live.assists ?? 0,
      hs: live.headshots ?? 0,
      adr: live.adr ?? null,
      kast: null, // игрока нет в демо-разборе — KAST взять неоткуда
    });
  }

  return {
    mapId: `${lobbyId}:${mapIndex}`,
    lobbyId,
    mapIndex,
    map: stats.map ?? null,
    playedAt: playedAtFallback,
    totalRounds: totalRounds || null,
    teams,
    players,
    duels: compactDuels(stats.duels?.kills), // старый формат разбора демки
    weapons: compactWeapons(stats),
    statsTier: "full",
  };
}

function normalizeBasicMap({ lobbyId, data, playedAtFallback }) {
  const base = data.match_stats?.base ?? {};
  const winnerSlot = base.team_winner ?? null;
  const teamKeys = Object.keys(base).filter((k) => k.startsWith("team_") && k !== "team_winner");
  const totalRounds = teamKeys.reduce((sum, k) => sum + (base[k]?.score ?? 0), 0) || null;

  const demoStats = Object.values(data.match_more_stats?.maps ?? {})[0]?.stats;
  const kast = kastBySteamId(demoStats);
  const players = Object.values(data.players ?? {}).map((p) => {
    const live = p.match_stats?.live ?? {};
    const slot = p.id_slot;
    const team = teamKeys.includes(`team_${slot}`) ? `team_${slot}` : null;
    return {
      steamid64: String(p.steamid64),
      name: p.name,
      avatar: p.avatar ?? null,
      team,
      won: team != null && winnerSlot != null ? slot === winnerSlot : null,
      k: live.kills ?? 0,
      d: live.deaths ?? 0,
      a: live.assists ?? 0,
      hs: live.headshots ?? 0,
      adr: live.adr ?? null,
      kast: kast.get(String(p.steamid64)) ?? null,
    };
  });

  return {
    mapId: `${lobbyId}:1`,
    lobbyId,
    cabinet: compactCards(demoStats), // метрики «Личного кабинета»: только в cabinet.json, не в stats.json
    highlight: compactHighlight(data.highlight), // видео-хайлайт: только в highlights.json, не в stats.json
    mapIndex: 1,
    map: data.match_settings?.map_name ?? null,
    playedAt: playedAtFallback,
    totalRounds,
    teams: teamKeys.map((k) => ({
      key: k,
      name: demoStats?.teams?.[k]?.name ?? null, // имена команд есть только в новом формате разбора демки
      score: base[k]?.score ?? null,
      isWinner: k === `team_${winnerSlot}`,
    })),
    players,
    // новый формат разбора демки (maps[1].state === "ready"): cybershoke отдаёт его
    // и там, где старого блока stats нет, — такие карты у нас "basic" по счёту/K/D.
    duels: compactDuels(demoStats?.duels?.matrix?.kills),
    weapons: compactWeapons(demoStats),
    statsTier: "basic",
  };
}
