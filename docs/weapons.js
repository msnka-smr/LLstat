// Вкладка «Оружие»: кто из чего убивал. Читает sessions[].maps[].weapons из stats.json
// ({ steamid64: { оружие: [убийства, из них в голову] } }, разбор демки), в агрегаты и
// рейтинги ничего не пишет. Чистые функции без DOM — проверяются test/weapons.test.mjs.
// Выбор периода берёт у window.Duel (duel.js грузится раньше).
(function (root) {
  var MIN_KILLS_FOR_HS = 5; // без порога 1 убийство из 1 в голову давало бы «лучшие 100%»

  // Каждое оружие и каждая граната — отдельная «группа» из одного вида (так вкладка считает по видам оружия).
  // Порядок — порядок в списках на странице: винтовки, снайперки, пистолеты, ПП, дробовики, пулемёты, нож и «утилита».
  // weapons — названия в данных (stats.json) ровно как их пишет разбор демки; noHs: у ножа и гранат «в голову» не бывает.
  function one(id, label, weapon, noHs) {
    var g = { id: id, label: label, weapons: [weapon] };
    if (noHs) g.noHs = true;
    return g;
  }
  var GROUPS = [
    one("ak47", "AK-47", "AK-47"),
    one("m4a1", "M4A1-S", "M4A1"),
    one("m4a4", "M4A4", "M4A4"),
    one("galil", "Galil AR", "Galil AR"),
    one("famas", "FAMAS", "FAMAS"),
    one("sg553", "SG 553", "SG 553"),
    one("aug", "AUG", "AUG"),
    one("awp", "AWP", "AWP"),
    one("ssg08", "SSG 08", "SSG 08"),
    one("g3sg1", "G3SG1", "G3SG1"),
    one("scar20", "SCAR-20", "SCAR-20"),
    one("deagle", "Desert Eagle", "Desert Eagle"),
    one("usp", "USP-S", "USP-S"),
    one("glock", "Glock-18", "Glock-18"),
    one("p2000", "P2000", "P2000"),
    one("p250", "P250", "P250"),
    one("fiveseven", "Five-SeveN", "Five-SeveN"),
    one("dualies", "Dual Berettas", "Dual Berettas"),
    one("tec9", "Tec-9", "Tec-9"),
    one("cz75", "CZ75-Auto", "CZ75 Auto"),
    one("r8", "R8 Revolver", "R8 Revolver"),
    one("mp9", "MP9", "MP9"),
    one("mac10", "MAC-10", "MAC-10"),
    one("mp7", "MP7", "MP7"),
    one("mp5", "MP5-SD", "MP5-SD"),
    one("ump45", "UMP-45", "UMP-45"),
    one("p90", "P90", "P90"),
    one("bizon", "PP-Bizon", "PP-Bizon"),
    one("nova", "Nova", "Nova"),
    one("xm1014", "XM1014", "XM1014"),
    one("mag7", "MAG-7", "MAG-7"),
    one("sawedoff", "Sawed-Off", "Sawed-Off"),
    one("negev", "Negev", "Negev"),
    one("m249", "M249", "M249"),
    one("knife", "Нож", "Knife", true),
    one("zeus", "Zeus x27", "Zeus x27", true),
    one("he", "HE-граната", "HE Grenade", true),
    // Молотов (за T) и зажигательная граната (за CT) — одно «огненное» оружие: считаем суммой, а в карточке показываем, сколько с какой.
    { id: "fire", label: "Молотов и зажигательная", weapons: ["Molotov", "Incendiary Grenade"], noHs: true, explain: true,
      short: { "Molotov": "Молотов", "Incendiary Grenade": "Зажигательная" } },
    { id: "other", label: "Прочее", weapons: [] }, // оружие, которого нет в списке выше
  ];  var GROUP_BY_ID = {};
  var GROUP_OF_WEAPON = {};
  GROUPS.forEach(function (g) {
    GROUP_BY_ID[g.id] = g;
    g.weapons.forEach(function (w) { GROUP_OF_WEAPON[w] = g.id; });
  });

  function groupOf(weapon) {
    return GROUP_OF_WEAPON[weapon] || "other";
  }

  function pc(hs, kills) {
    return kills > 0 ? Math.round((hs / kills) * 100) : null;
  }

  // Суммы по периоду: players[id] = { kills, hs, groups: { gid: { kills, hs, weapons } } }.
  // mapsTotal — все карты периода, mapsCounted — те из них, где есть разбор демки.
  // cover[id] — карты игрока (maps) и сколько из них без демки (noDemoMaps) и убийств по лобби
  // на них (noDemoKills): «за всё время» считает убийства по лобби, а оружие знаем только по демкам.
  function computeStats(sessions, opts) {
    var period = opts && opts.period;
    var res = { period: period || "all", mapsTotal: 0, mapsCounted: 0, players: {}, cover: {} };
    root.Duel.pickSessions(sessions, period || "all").forEach(function (s) {
      s.maps.forEach(function (m) {
        res.mapsTotal++;
        (m.players || []).forEach(function (p) {
          var c = res.cover[p.steamid64] || (res.cover[p.steamid64] = { maps: 0, noDemoMaps: 0, noDemoKills: 0 });
          c.maps++;
          if (!m.weapons) { c.noDemoMaps++; c.noDemoKills += p.k || 0; }
        });
        if (!m.weapons) return;
        res.mapsCounted++;
        Object.keys(m.weapons).forEach(function (id) {
          var p = res.players[id] || (res.players[id] = { kills: 0, hs: 0, groups: {} });
          Object.keys(m.weapons[id]).forEach(function (weapon) {
            var k = m.weapons[id][weapon][0], h = m.weapons[id][weapon][1];
            var g = p.groups[groupOf(weapon)] || (p.groups[groupOf(weapon)] = { kills: 0, hs: 0, weapons: {} });
            var w = g.weapons[weapon] || (g.weapons[weapon] = [0, 0]);
            g.kills += k; g.hs += h; w[0] += k; w[1] += h;
            p.kills += k; p.hs += h;
          });
        });
      });
    });
    return res;
  }

  // Строки по убийствам (больше — выше), при равенстве выше тот, у кого больше хедшотов;
  // место считается только по убийствам, равные делят его.
  function ranked(rows) {
    rows.sort(function (x, y) { return y.kills - x.kills || y.hs - x.hs || (x.id < y.id ? -1 : 1); });
    rows.forEach(function (r, i) {
      r.place = i > 0 && rows[i - 1].kills === r.kills ? rows[i - 1].place : i + 1;
    });
    return rows;
  }

  // Рейтинг игроков на одной группе оружия.
  function leaders(stats, gid) {
    var rows = [];
    Object.keys(stats.players).forEach(function (id) {
      var g = stats.players[id].groups[gid];
      if (g && g.kills > 0) rows.push({ id: id, kills: g.kills, hs: g.hs, hsPc: pc(g.hs, g.kills) });
    });
    return ranked(rows);
  }

  // Арсенал одного игрока: группы по убийствам, доля от всех его убийств, место среди друзей.
  function playerCard(stats, id) {
    var p = stats.players[id];
    if (!p || !p.kills) return null;
    var rows = Object.keys(p.groups).map(function (gid) {
      var g = p.groups[gid];
      var board = leaders(stats, gid);
      var place = 0;
      board.forEach(function (r) { if (r.id === id) place = r.place; });
      return {
        gid: gid, kills: g.kills, hs: g.hs, hsPc: pc(g.hs, g.kills),
        share: Math.round((g.kills / p.kills) * 100), place: place, of: board.length,
      };
    });
    rows.sort(function (x, y) { return y.kills - x.kills || GROUPS.indexOf(GROUP_BY_ID[x.gid]) - GROUPS.indexOf(GROUP_BY_ID[y.gid]); });
    return { kills: p.kills, hs: p.hs, favorite: rows[0].gid, rows: rows };
  }

  // Таблица «оружие × игроки»; best — лучшая ячейка строки (по убийствам или по HS%).
  // Ноль не бывает лучшим, а HS% засчитывается только от MIN_KILLS_FOR_HS убийств.
  function compare(stats, ids, gids, metric) {
    var byHs = metric === "hsPc";
    return {
      metric: byHs ? "hsPc" : "kills",
      rows: gids.map(function (gid) {
        var cells = ids.map(function (id) {
          var g = stats.players[id] && stats.players[id].groups[gid];
          var kills = g ? g.kills : 0, hs = g ? g.hs : 0;
          var value = byHs ? (kills >= MIN_KILLS_FOR_HS ? pc(hs, kills) : null) : kills;
          return { id: id, kills: kills, hs: hs, hsPc: pc(hs, kills), value: value };
        });
        var top = 0;
        cells.forEach(function (c) { if (c.value != null && c.value > top) top = c.value; });
        cells.forEach(function (c) { c.best = top > 0 && c.value === top; delete c.value; });
        return { gid: gid, cells: cells };
      }),
    };
  }

  root.Weapons = {
    GROUPS: GROUPS, MIN_KILLS_FOR_HS: MIN_KILLS_FOR_HS,
    groupOf: groupOf, computeStats: computeStats, leaders: leaders, playerCard: playerCard, compare: compare,
  };
})(typeof window !== "undefined" ? window : globalThis);
