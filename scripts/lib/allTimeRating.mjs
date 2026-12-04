// Рейтинг "за всё время" = УРОВЕНЬ игрока (решение владельца 2026-12-04; до этого был
// накопительный ELO-подобный рейтинг, который отражал и уровень, и число сыгранных карт —
// сильные игроки с малым числом карт прижимались к 1000, а по рейтингу делятся на команды).
//
// Для каждой карты считается «балл» — сумма четырёх слагаемых в единицах σ (разброс по всем
// игровым картам компании), с весами в процентах:
//   результат карты (+1 победа / −1 поражение / 0 ничья)          10%
//   K/D    (K/D − 1.0) / σ_kd                                      40%
//   ADR    (ADR − 80)  / σ_adr   — защита от «краденых» киллов     30%
//   KAST   (KAST − 72) / σ_kast  — вклад выживанием и помощью      20%
// Нет KAST (или ADR) у карты — слагаемое пропускается, остальные веса перенормируются.
//
// ОТНОСИТЕЛЬНО ПОСТОЯННОЙ ГРУППЫ (2026-12-04): из балла карты вычитается baseline — средний балл
// постоянных игроков (основной список, не «мало карт») на этой же карте (computeMapBaseline; меньше
// 3 постоянных на карте — берётся среднее по всем игрокам карты). Зачем: убийства и урон в лобби
// делятся «в ноль», поэтому приход сильных гостей снижал бы рейтинг всех постоянных, а слабых —
// завышал; график у всех шёл вниз после появления сильных игроков (так и вышло на первой версии:
// все постоянные ушли в минус после вечера с romanchik и Take this L). Теперь 1000 = средний
// постоянный игрок, а гости оцениваются относительно постоянных на тех же картах.
// Результат весит мало осознанно: состав делится примерно пополам и винрейт у всех около
// 40–60% — это больше удача состава, чем личный уровень (на реальных данных он объяснял бы
// ~6% разброса между игроками, а K/D и ADR — по ~40%).
//
// avg = среднее балла по ВСЕМ картам игрока (порядок карт не важен), L = avg · n/(n+3):
// подтяжка к нулю при малом числе карт (при n=3 — вдвое). 3 — не «на глаз»: n0 =
// σ²(одной карты игрока) / σ²(между игроками) ≈ 2.8.
// Рейтинг = 1000 + 450·L/σ_L вверх и 1000 + 300·L/σ_L вниз — вниз положе, чтобы слабый
// игрок не обваливался (иначе слабейший постоянный уходил на ~190). Границы 0..5000.
//
// ВСЕ константы фиксированы (откалиброваны по данным 2026-12-04, 790 игровых карт) и не
// пересчитываются на лету — иначе рейтинг «плыл» бы от каждого нового матча.
// history[i] = { before, after }: рейтинг по первым i и i+1 картам — на этом держатся график
// динамики и бейдж-дельта (computeRatingDelta).
const START_RATING = 1000;
const MIN_RATING = 0;
const MAX_RATING = 5000;
const REF_KD = 1.0;
const REF_ADR = 80;
const REF_KAST = 72;
const SIGMA_KD = 0.6;
const SIGMA_ADR = 27.5;
const SIGMA_KAST = 14.4;
const SIGMA_LEVEL = 0.536; // σ среднего балла (после вычета baseline) между постоянными игроками (≥30 карт)
const MIN_CORE_ON_MAP = 3; // меньше постоянных на карте — baseline по всем игрокам карты
const W_RESULT = 0.1;
const W_KD = 0.4;
const W_ADR = 0.3;
const W_KAST = 0.2;
const PULL_MAPS = 3;
const SCALE_UP = 450;
const SCALE_DOWN = 300;

function matchKd(m) {
  return m.d > 0 ? m.k / m.d : m.k;
}

function clamp(rating) {
  return Math.max(MIN_RATING, Math.min(MAX_RATING, rating));
}

// Балл одной карты в σ; слагаемые без данных пропускаются, веса перенормируются.
export function mapScore(m) {
  const result = m.won === true ? 1 : m.won === false ? -1 : 0;
  const parts = [
    [W_RESULT, result],
    [W_KD, (matchKd(m) - REF_KD) / SIGMA_KD],
  ];
  if (typeof m.adr === "number") parts.push([W_ADR, (m.adr - REF_ADR) / SIGMA_ADR]);
  if (typeof m.kast === "number") parts.push([W_KAST, (m.kast - REF_KAST) / SIGMA_KAST]);
  const weight = parts.reduce((s, p) => s + p[0], 0);
  return parts.reduce((s, p) => s + p[0] * p[1], 0) / weight;
}

// Средний балл постоянных игроков на карте (baseline). players — игроки карты (steamid64, k, d, adr,
// kast, won); coreIds — Set steamid64 постоянных. Нет карты/игроков — 0.
export function computeMapBaseline(players, coreIds) {
  if (!players?.length) return 0;
  const core = players.filter((p) => coreIds.has(p.steamid64));
  const pool = core.length >= MIN_CORE_ON_MAP ? core : players;
  return pool.reduce((sum, p) => sum + mapScore(p), 0) / pool.length;
}

function levelToRating(scoreSum, n) {
  if (n === 0) return START_RATING;
  const level = ((scoreSum / n) * n) / (n + PULL_MAPS);
  const sigmas = level / SIGMA_LEVEL;
  return clamp(START_RATING + (sigmas >= 0 ? SCALE_UP : SCALE_DOWN) * sigmas);
}

// matches — карты игрока (порядок значения не имеет, но история строится по порядку массива).
export function computeAllTimeRating(matches) {
  const history = [];
  let scoreSum = 0;
  let before = START_RATING;
  matches.forEach((m, i) => {
    scoreSum += mapScore(m) - (typeof m.baseline === "number" ? m.baseline : 0);
    const after = levelToRating(scoreSum, i + 1);
    history.push({ before, after });
    before = after;
  });
  return { rating: before, history };
}

// Изменение рейтинга "за всё время" за карты последней сессии (игрового
// вечера) конкретного игрока — используется для бейджа-дельты рядом с
// рейтингом на вкладке "За всё время". matches и history должны быть той же
// парой, что передавалась/вернулась из computeAllTimeRating (тот же порядок,
// matches[i] несёт sessionId). Игрок, не сыгравший последнюю сессию, получает 0; игрок, для которого
// она первая, — null (бейджа нет): рейтинг новичка сразу прыгает с 1000 к его уровню, это не «изменение».
export function computeRatingDelta(matches, history, lastSessionId) {
  if (!lastSessionId) return 0;
  const idx = matches.findIndex((m) => m.sessionId === lastSessionId);
  if (idx === -1) return 0;
  if (idx === 0) return null;
  const before = Math.round(history[idx].before);
  const after = Math.round(history[history.length - 1].after);
  return after - before;
}
