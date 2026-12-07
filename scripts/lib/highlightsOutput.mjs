// docs/data/highlights.json — данные вкладки «Хайлайты»: только сессии, где есть хотя бы один готовый ролик,
// от новой к старой. Видео и превью лежат на CDN cybershoke, здесь только ссылки. В stats.json это не попадает.

// sessions — как отдаёт assignSessions (от старой к новой; карты с полем highlight из normalizeBasicMap).
// nameOf(steamid64, fallbackName) → отображаемое имя игрока на сайте.
export function buildHighlights(sessions, nameOf = (_id, fallback) => fallback) {
  const out = [];
  for (const session of [...sessions].reverse()) {
    const items = [];
    for (const map of session.maps) {
      const h = map.highlight;
      if (!h) continue;
      items.push({
        mapId: map.mapId,
        lobbyId: map.lobbyId,
        map: map.map,
        steamid64: h.steamid64,
        playerName: nameOf(h.steamid64, h.name ?? h.steamid64 ?? "Игрок") ?? h.name ?? "Игрок",
        team: h.team,
        round: h.round,
        kills: h.kills,
        tags: h.tags,
        reason: h.reason,
        weapons: h.weapons,
        place: h.place,
        duration: h.duration,
        url: h.url,
        thumb: h.thumb,
        readyAt: h.readyAt,
      });
    }
    if (items.length) out.push({ id: session.id, firstPlayedAt: session.firstPlayedAt, items });
  }
  return { version: 1, sessions: out };
}
