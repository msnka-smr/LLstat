// Агрегирует карты одного игрока за период. K/D/A и справочные метрики из лобби
// и разбора демки (HS%, ADR, KAST). Это только показатели для таблиц; рейтинги считаются отдельно
// (sessionRating.mjs, allTimeRating.mjs) — рейтинг «За всё время» берёт ADR и KAST по каждой карте
// сам, а не из этих средних.
//
// HS% — доля попаданий в голову от всех убийств (не среднее процентов по картам).
// ADR и KAST — средние, взвешенные по числу раундов карты (`mapTotalRounds`); карта без
// значения (null) в среднее не входит. `kastMaps` — на скольких картах KAST известен.
function weightedAverage(maps, field) {
  let sum = 0;
  let weight = 0;
  let count = 0;
  for (const m of maps) {
    const v = m[field];
    const w = m.mapTotalRounds ?? 0;
    if (v == null || !(w > 0)) continue;
    sum += v * w;
    weight += w;
    count++;
  }
  return { value: weight > 0 ? sum / weight : null, count };
}

export function aggregatePlayerMaps(mapsForPlayer) {
  let mapsPlayed = 0;
  let wins = 0;
  let k = 0;
  let d = 0;
  let a = 0;
  let hs = 0;

  for (const m of mapsForPlayer) {
    mapsPlayed++;
    if (m.won) wins++;
    k += m.k ?? 0;
    d += m.d ?? 0;
    a += m.a ?? 0;
    hs += m.hs ?? 0;
  }

  const losses = mapsPlayed - wins;
  const kd = d > 0 ? k / d : k;
  const kastAgg = weightedAverage(mapsForPlayer, "kast");

  return {
    mapsPlayed,
    wins,
    losses,
    k,
    d,
    kd,
    a,
    aPerMap: mapsPlayed ? a / mapsPlayed : 0,
    hs,
    hsPct: k > 0 ? hs / k : null,
    adr: weightedAverage(mapsForPlayer, "adr").value,
    kast: kastAgg.value,
    kastMaps: kastAgg.count,
  };
}
