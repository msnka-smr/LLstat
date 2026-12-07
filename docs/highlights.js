// Вкладка «Хайлайты»: чистая логика (без DOM). Кладёт себя в window.Highlights.
// Формат данных — docs/data/highlights.json (см. scripts/lib/highlightsOutput.mjs).
(function (root) {
  "use strict";

  function sessionsOf(data) {
    return data && Array.isArray(data.sessions) ? data.sessions : [];
  }

  // Игроки, у которых есть ролики: по убыванию числа роликов, затем по имени.
  function players(data) {
    var byId = {};
    sessionsOf(data).forEach(function (s) {
      (s.items || []).forEach(function (it) {
        var key = it.steamid64 || it.playerName;
        var p = byId[key] || (byId[key] = { steamid64: it.steamid64, name: it.playerName, count: 0 });
        p.count++;
      });
    });
    return Object.keys(byId).map(function (k) { return byId[k]; }).sort(function (a, b) {
      return b.count - a.count || String(a.name).localeCompare(String(b.name), "ru");
    });
  }

  // Копии сессий только с роликами выбранного игрока (null — все); пустые сессии убираются.
  function filter(data, steamid64) {
    var out = [];
    var total = 0;
    sessionsOf(data).forEach(function (s) {
      var items = (s.items || []).filter(function (it) { return !steamid64 || it.steamid64 === steamid64; });
      if (!items.length) return;
      total += items.length;
      out.push({ id: s.id, firstPlayedAt: s.firstPlayedAt, items: items });
    });
    return { sessions: out, total: total };
  }

  function durationText(seconds) {
    if (typeof seconds !== "number" || !isFinite(seconds)) return "";
    var s = Math.round(seconds);
    var sec = s % 60;
    return Math.floor(s / 60) + ":" + (sec < 10 ? "0" : "") + sec;
  }

  // «Видео» не склоняется: «1 видео», «2 видео», «5 видео».
  function videoWord(n) {
    return n + " видео";
  }

  root.Highlights = { players: players, filter: filter, durationText: durationText, videoWord: videoWord };
})(typeof window !== "undefined" ? window : globalThis);
