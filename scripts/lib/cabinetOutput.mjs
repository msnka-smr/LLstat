// docs/data/cabinet.json — данные вкладки «Личный кабинет». Строка = игрок × карта; значения лобби
// (k, d, a, hs, adr, kast) есть у каждой карты, карточные метрики из разбора демки (CARD_FIELDS) —
// число или null (нет разбора / нет плитки). Агрегаты по периоду считает страница (docs/cabinet.js).
import { CARD_FIELDS } from "./normalize.mjs";

const LOBBY_FIELDS = ["k", "d", "a", "hs", "adr", "kast"];
export const FIELDS = ["mapId", "sessionId", "playedAt", "rounds", ...LOBBY_FIELDS, ...CARD_FIELDS];

// agg: sum — сумма (и среднее на карту), wavg — среднее, взвешенное по раундам карты,
// ratio — отношение сумм (kd = Σk/Σd, hs = Σhs/Σk). better: "low" — меньше значит лучше.
const m = (key, label, tab, type, agg, better = "high") => ({ key, label, tab, type, agg, better });
export const METRICS = [
  m("kd", "K/D", "general", "float2", "ratio"),
  m("plus_minus", "+/−", "general", "signed", "sum"),
  m("adr", "ADR", "general", "int", "wavg"),
  m("kast", "KAST", "general", "pc", "wavg"),
  m("hs", "HS%", "general", "pc", "ratio"),
  m("a", "Ассисты", "general", "int", "sum"),
  m("impact", "Impact", "general", "float2", "wavg"),
  m("mvp", "MVP", "general", "int", "sum"),
  m("kpr", "Убийств за раунд", "general", "float2", "wavg"),

  m("accuracy", "Точность", "aim", "pc", "wavg"),
  m("head_acc", "Точность в голову", "aim", "pc", "wavg"),
  m("spray", "Спрей", "aim", "pc", "wavg"),
  m("counter_strafe", "Контрстрейф", "aim", "pc", "wavg"),
  m("ttk", "Время до убийства", "aim", "ms", "wavg", "low"),

  m("enemies_flashed", "Врагов ослеплено", "grenades", "int", "sum"),
  m("utility_damage", "Урон гранатами", "grenades", "int", "sum"),
  m("flashes", "Флешки", "grenades", "int", "sum"),
  m("smokes", "Дымы", "grenades", "int", "sum"),
  m("he", "Осколочные", "grenades", "int", "sum"),
  m("molotov", "Молотовы", "grenades", "int", "sum"),

  m("fk", "Первые убийства", "opening", "int", "sum"),
  m("fd", "Первые смерти", "opening", "int", "sum", "low"),
  m("trade_kills", "Трейд-убийства", "opening", "int", "sum"),
  m("traded_deaths", "Смерти с трейдом", "opening", "int", "sum", "low"),

  m("v1", "Клатч 1v1", "clutch", "int", "sum"),
  m("v2", "Клатч 1v2", "clutch", "int", "sum"),
  m("v3", "Клатч 1v3", "clutch", "int", "sum"),
  m("v4", "Клатч 1v4", "clutch", "int", "sum"),
  m("v5", "Клатч 1v5", "clutch", "int", "sum"),
  m("k2", "2 убийства за раунд", "clutch", "int", "sum"),
  m("k3", "3 убийства за раунд", "clutch", "int", "sum"),
  m("k4", "4 убийства за раунд", "clutch", "int", "sum"),
  m("k5", "5 убийств за раунд", "clutch", "int", "sum"),
];

// sessions — как отдаёт assignSessions (карты с players, cabinet, totalRounds, sessionId, playedAt, mapId).
export function buildCabinet(sessions) {
  const players = {};
  for (const session of sessions) {
    for (const map of session.maps) {
      for (const p of map.players) {
        const card = map.cabinet?.[p.steamid64] ?? null;
        const row = [
          map.mapId, map.sessionId ?? session.id, map.playedAt, map.totalRounds ?? null,
          p.k ?? 0, p.d ?? 0, p.a ?? 0, p.hs ?? 0, p.adr ?? null, p.kast ?? null,
          ...CARD_FIELDS.map((f) => card?.[f] ?? null),
        ];
        (players[p.steamid64] ??= { rows: [] }).rows.push(row);
      }
    }
  }
  return { version: 1, metrics: METRICS, fields: FIELDS, players };
}
