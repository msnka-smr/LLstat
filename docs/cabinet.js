// Личный кабинет: чистая логика (без DOM). Кладёт себя в window.Cabinet.
// Формат данных — docs/data/cabinet.json (см. scripts/lib/cabinetOutput.mjs):
// players[id].rows — массивы значений в порядке cabinet.fields.
(function (root) {
  "use strict";

  function indexFields(cabinet) {
    var idx = {};
    cabinet.fields.forEach(function (f, i) { idx[f] = i; });
    return idx;
  }

  function isNum(v) { return typeof v === "number" && isFinite(v); }

  function emptyValue() { return { value: null, n: 0, perMap: null }; }

  function aggregate(cabinet, steamid64, sessionIds) {
    var player = cabinet.players[steamid64];
    var idx = indexFields(cabinet);
    var allow = sessionIds ? new Set(sessionIds) : null;
    var rows = ((player && player.rows) || []).filter(function (r) {
      return !allow || allow.has(r[idx.sessionId]);
    });
    var cardStart = idx.kast + 1;

    var res = { maps: rows.length, demoMaps: 0, values: {} };
    rows.forEach(function (r) {
      for (var i = cardStart; i < r.length; i++) if (isNum(r[i])) { res.demoMaps++; return; }
    });

    cabinet.metrics.forEach(function (m) {
      var out = emptyValue();
      var key = m.key;
      if (key === "kd" || key === "hs" || key === "plus_minus" || key === "a") {
        var k = 0, d = 0, a = 0, hs = 0;
        rows.forEach(function (r) { k += r[idx.k] || 0; d += r[idx.d] || 0; a += r[idx.a] || 0; hs += r[idx.hs] || 0; });
        out.n = rows.length;
        if (rows.length) {
          if (key === "kd") out.value = d > 0 ? k / d : null;
          else if (key === "hs") out.value = k > 0 ? (hs / k) * 100 : null;
          else if (key === "plus_minus") out.value = k - d;
          else out.value = a;
          if (key === "plus_minus" || key === "a") out.perMap = out.value / rows.length;
        }
        res.values[key] = out;
        return;
      }
      var sum = 0, wsum = 0, wtot = 0, n = 0;
      rows.forEach(function (r) {
        var v = r[idx[key]];
        if (!isNum(v)) return;
        if (key === "kast" && v > 100) v = 100; // баг cybershoke: KAST > 100%
        n++;
        if (m.agg === "sum") { sum += v; return; }
        var w = isNum(r[idx.rounds]) && r[idx.rounds] > 0 ? r[idx.rounds] : 0;
        wsum += v * w; wtot += w;
      });
      out.n = n;
      if (n) {
        if (m.agg === "sum") { out.value = sum; out.perMap = sum / n; }
        else out.value = wtot > 0 ? wsum / wtot : null;
      }
      res.values[key] = out;
    });
    return res;
  }

  // Что сравниваем: суммы — на карту (у игроков разное число карт), остальное — само значение.
  function comparable(m, v) {
    if (!v) return null;
    var x = m.agg === "sum" ? v.perMap : v.value;
    return isNum(x) ? x : null;
  }

  // Число знаков, с которым значение метрики показывается на странице: победитель определяется по
  // округлённым значениям, чтобы при одинаковых цифрах на экране ни один не выделялся.
  function shownDecimals(m) {
    if (m.agg === "sum") return 1; // суммы в сравнении показываются на карту, с одним знаком
    return m.type === "float2" ? 2 : m.type === "float1" ? 1 : 0;
  }

  function round(x, d) { var f = Math.pow(10, d); return Math.round(x * f) / f; }

  function compare(aggA, aggB, metrics) {
    return metrics.map(function (m) {
      var a = comparable(m, aggA.values[m.key]);
      var b = comparable(m, aggB.values[m.key]);
      if (a === null || b === null) return { key: m.key, a: a, b: b, share: null, winner: null };
      var denom = Math.abs(a) + Math.abs(b);
      var share = denom === 0 ? 0.5 : 0.5 + 0.5 * (a - b) / denom;
      if (m.better === "low") share = 1 - share;
      var d = shownDecimals(m), ra = round(a, d), rb = round(b, d);
      var winner = ra === rb ? "tie" : (m.better === "low" ? (ra < rb ? "a" : "b") : (ra > rb ? "a" : "b"));
      return { key: m.key, a: a, b: b, share: share, winner: winner };
    });
  }

  function formatValue(v, type) {
    if (!isNum(v)) return "—";
    switch (type) {
      case "float2": return v.toFixed(2).replace(".", ",");
      case "float1": return v.toFixed(1).replace(".", ",");
      case "pc": return Math.round(v) + "%";
      case "ms": return Math.round(v) + " мс";
      case "signed": {
        var r = Math.round(v);
        return r > 0 ? "+" + r : r < 0 ? "−" + Math.abs(r) : "0";
      }
      default: return String(Math.round(v));
    }
  }

  root.Cabinet = { aggregate: aggregate, compare: compare, formatValue: formatValue };
})(typeof window !== "undefined" ? window : globalThis);
