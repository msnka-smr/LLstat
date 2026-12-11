// Пасхалка на вкладке «Итоги года»: бомба C4 с таймером 40 секунд. Цифры кода 7355608 набираются
// кнопками на самой бомбе (или с клавиатуры). Верный код — обезвредили, таймер вышел — взрыв.
// Часть 1 (window.Bomb.create) — чистая логика без DOM, её проверяет test/bomb.test.mjs.
// Часть 2 (window.Bomb.mount) — отрисовка и обработчики; стили — bomb.css.
// Рисунок бомбы свой (SVG/CSS), картинки Valve не используются.
(function (root) {
  var CODE = "7355608";   // реальный код C4 в Counter-Strike
  var SECONDS = 40;       // столько тикает бомба
  var ERROR_MS = 700;     // сколько горит «ошибка» после неверного кода

  // ---------- логика ----------
  function create(opts) {
    opts = opts || {};
    var code = opts.code || CODE, seconds = opts.seconds || SECONDS, errorMs = opts.errorMs || ERROR_MS;
    var g = { phase: "idle", input: "", deadline: 0, errorAt: -Infinity, errors: 0, defusedLeft: 0 };

    function tick(now) {
      if (g.phase === "armed" && now >= g.deadline) { g.phase = "exploded"; g.input = ""; }
      return g.phase;
    }
    g.start = function (now) {
      if (g.phase === "armed" || g.phase === "defused") return false;
      g.phase = "armed"; g.input = ""; g.deadline = now + seconds * 1000; g.errorAt = -Infinity;
      return true;
    };
    g.tick = tick;
    g.press = function (digit, now) {
      if (tick(now) !== "armed") return g.phase;
      if (!/^[0-9]$/.test(digit)) return g.phase;
      g.input += digit;
      if (g.input.length === code.length) {
        if (g.input === code) { g.phase = "defused"; g.defusedLeft = Math.max(0, g.deadline - now); }
        else { g.input = ""; g.errorAt = now; g.errors++; }
      }
      return g.phase;
    };
    g.clear = function (now) { if (tick(now) === "armed") g.input = ""; };
    g.reset = function () { g.phase = "idle"; g.input = ""; g.errorAt = -Infinity; };
    g.remaining = function (now) {
      if (g.phase === "idle") return seconds * 1000;
      if (g.phase === "defused") return g.defusedLeft;
      if (g.phase === "exploded") return 0;
      return Math.max(0, g.deadline - now);
    };
    g.isError = function (now) { return now - g.errorAt < errorMs; };
    g.codeLength = code.length;
    return g;
  }

  // «00:40» — секунды округляем вверх, чтобы 0 показывался только при взрыве
  function formatTime(ms) {
    var s = Math.ceil(Math.max(0, ms) / 1000);
    return "00:" + (s < 10 ? "0" + s : String(s));
  }

  // Текст на ЖК-дисплее ровно в 7 символов, как длина кода
  function lcdText(game, now) {
    var ph = game.phase;
    if (ph === "defused") return "DEFUSED";
    if (ph === "exploded") return "BOOM!!!";
    if (ph === "armed" && game.isError(now)) return "-ERROR-";
    var s = game.input, n = game.codeLength;
    while (s.length < n) s += "*";
    return s;
  }

  var api = { CODE: CODE, SECONDS: SECONDS, create: create, formatTime: formatTime };
  api.lcdText = lcdText;
  root.Bomb = api;
  if (!root.document) return; // тесты: DOM не нужен

  // ---------- рисунок ----------
  var doc = root.document;
  // семисегментная цифра для таймера: сегменты a b c d e f g
  var SEG = { "0": "abcdef", "1": "bc", "2": "abdeg", "3": "abcdg", "4": "bcfg", "5": "acdfg", "6": "acdefg", "7": "abc", "8": "abcdefg", "9": "abcdfg" };
  var RECT = { a: [3, 0, 14, 3], b: [17, 3.5, 3, 12], c: [17, 18.5, 3, 12], d: [3, 31, 14, 3], e: [0, 18.5, 3, 12], f: [0, 3.5, 3, 12], g: [3, 15.5, 14, 3] };
  function digit(ch) {
    var on = SEG[ch] || "", out = '<svg class="bm-d" viewBox="0 0 20 34" aria-hidden="true">';
    Object.keys(RECT).forEach(function (k) {
      var r = RECT[k];
      out += '<rect class="' + (on.indexOf(k) !== -1 ? "on" : "off") + '" x="' + r[0] + '" y="' + r[1] + '" width="' + r[2] + '" height="' + r[3] + '" rx="1.2"/>';
    });
    return out + "</svg>";
  }
  var COLON = '<svg class="bm-colon" viewBox="0 0 6 34" aria-hidden="true"><rect class="on" x="1" y="9" width="4" height="4" rx="1"/><rect class="on" x="1" y="21" width="4" height="4" rx="1"/></svg>';
  function timeHtml(str) { return digit(str[0]) + digit(str[1]) + COLON + digit(str[3]) + digit(str[4]); }

  var KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", ""];

  // Провод: тень, тёмный контур, цветная изоляция и блик; на концах — пайка
  function wire(d, color, dark, w, ends) {
    var s = '<path d="' + d + '" stroke="#000" stroke-opacity=".38" stroke-width="' + (w + 2) + '" transform="translate(1.5 3)"/>' +
      '<path d="' + d + '" stroke="' + dark + '" stroke-width="' + (w + 1.6) + '"/>' +
      '<path d="' + d + '" stroke="' + color + '" stroke-width="' + w + '"/>' +
      '<path d="' + d + '" stroke="#fff" stroke-opacity=".42" stroke-width="' + (w * 0.26) + '" transform="translate(-' + (w * 0.18) + ' -' + (w * 0.22) + ')"/>';
    (ends || []).forEach(function (p) {
      s += '<circle class="solder" cx="' + p[0] + '" cy="' + p[1] + '" r="' + (w * 0.8) + '"/>';
    });
    return s;
  }
  // Плоский шлейф: полоса из параллельных жил, считаем смещения вдоль кривой.
  // Выходит из разъёма у клавиатуры и уходит вниз под нижнюю ленту.
  function ribbonSvg() {
    var P = [[70, 362], [44, 362], [28, 372], [26, 394]], pts = [], i, t;
    for (i = 0; i <= 28; i++) {
      t = i / 28;
      var u = 1 - t;
      pts.push([u*u*u*P[0][0] + 3*u*u*t*P[1][0] + 3*u*t*t*P[2][0] + t*t*t*P[3][0],
                u*u*u*P[0][1] + 3*u*u*t*P[1][1] + 3*u*t*t*P[2][1] + t*t*t*P[3][1]]);
    }
    pts.push([25, 412], [24, 436]);
    function offset(k) {
      return pts.map(function (p, n) {
        var a = pts[Math.max(0, n - 1)], b = pts[Math.min(pts.length - 1, n + 1)];
        var dx = b[0] - a[0], dy = b[1] - a[1], len = Math.sqrt(dx * dx + dy * dy) || 1;
        return [p[0] - dy / len * k, p[1] + dx / len * k];
      });
    }
    function pl(arr) { return arr.map(function (p) { return p[0].toFixed(1) + "," + p[1].toFixed(1); }).join(" "); }
    var W = 9, edgeA = offset(W), edgeB = offset(-W).reverse();
    var s = '<svg class="bm-ribbon" viewBox="0 0 330 460" aria-hidden="true">' +
      '<polygon class="rb-shadow" points="' + pl(edgeA.concat(edgeB)) + '" transform="translate(1.5 3)"/>' +
      '<polygon class="rb-band" points="' + pl(edgeA.concat(edgeB)) + '"/>';
    for (i = 0; i < 8; i++) {
      s += '<polyline class="rb-core' + (i === 0 ? " rb-core--red" : "") + '" points="' + pl(offset(-W + 1.2 + i * ((2 * W - 2.4) / 7))) + '"/>';
    }
    s += '<polyline class="rb-shine" points="' + pl(offset(W - 1.4)) + '"/>' +
      '<g class="plug"><rect x="54" y="346" width="20" height="32" rx="2.5"/>' +
      [352, 358, 364, 370].map(function (y) { return '<rect class="pin" x="56" y="' + y + '" width="4" height="2.4" rx="0.6"/>'; }).join("") + "</g></svg>";
    return s;
  }
  function wiresSvg() {
    return '<svg class="bm-wires" viewBox="0 0 330 460" aria-hidden="true">' +
      // клеммник справа
      '<g class="term"><rect x="292" y="312" width="26" height="22" rx="3"/><circle cx="300" cy="323" r="3.6"/><circle cx="311" cy="323" r="3.6"/></g>' +
      wire("M40 38C34 4 96 -8 172 -2C250 4 312 20 320 82C324 122 298 150 268 152", "#d23a34", "#6e100d", 5.2, [[40, 38], [268, 152]]) +
      wire("M252 50C304 36 328 84 326 152C324 232 312 304 268 332C256 340 246 340 238 340", "#e6bd2e", "#6f5608", 4.4, [[252, 50], [238, 340]]) +
      wire("M240 262C272 262 292 280 300 316", "#2f6fd0", "#10306c", 4, [[240, 262], [300, 318]]) +
      wire("M64 122C22 132 6 192 24 250C34 284 54 292 66 288", "#3b3e45", "#0a0b0d", 4.2, [[64, 122], [66, 288]]) +
      wire("M268 124C304 118 314 76 292 52C284 44 270 42 256 42", "#eef0f3", "#7d838c", 3.2, [[268, 124], [256, 42]]) +
      // белые стяжки
      '<g class="tie"><rect x="30" y="20" width="14" height="4" rx="1" transform="rotate(-24 37 22)"/><rect x="304" y="38" width="14" height="4" rx="1" transform="rotate(28 311 40)"/><rect x="318" y="176" width="12" height="4" rx="1" transform="rotate(8 324 178)"/></g>' +
      "</svg>";
  }
  // Рисует бомбу в box. opts: onDefused(), seconds, code. Возвращает { destroy }.
  function mount(box, opts) {
    opts = opts || {};
    var game = create({ code: opts.code, seconds: opts.seconds });
    box.textContent = "";
    var wrap = doc.createElement("div");
    wrap.className = "bomb-wrap";
    wrap.innerHTML =
      '<div class="bomb" data-phase="idle" role="group" aria-label="Бомба C4 с таймером">' +
        '<div class="bm-brick b1"></div><div class="bm-brick b2"></div><div class="bm-brick b3"></div>' +
        '<div class="bm-tape ta"></div>' + ribbonSvg() + '<div class="bm-tape tb"></div>' +
        wiresSvg() +
        '<div class="bm-switch"><b></b><i></i></div>' +
        '<div class="bm-timer"><div class="bm-time"></div></div>' +
        '<div class="bm-pcb bm-pcb--lcd"><div class="bm-lcd" aria-live="polite"><span></span></div></div>' +
        '<div class="bm-pcb bm-pcb--pad"><span class="bm-silk bm-silk--pad">KEYPAD</span>' +
          '<div class="bm-leds"><i></i><i></i><i></i><i class="g"></i></div>' +
          '<div class="bm-keys">' +
            KEYS.map(function (k) {
              if (!k) return '<span class="bm-key bm-key--empty"></span>';
              return '<button type="button" class="bm-key' + (k === "C" ? " bm-key--clear" : "") + '" data-k="' + k + '" aria-label="' + (k === "C" ? "Сбросить ввод" : "Цифра " + k) + '">' + k + "</button>";
            }).join("") +
          "</div>" +
        "</div>" +
        '<div class="bm-flash" aria-hidden="true"></div>' +
      "</div>" +
      '<p class="bm-hint" aria-live="polite"></p>' +
      '<button type="button" class="bm-retry" style="display:none">Попробовать снова</button>';
    box.appendChild(wrap);
    var bomb = wrap.querySelector(".bomb"), timeEl = wrap.querySelector(".bm-time"), lcd = wrap.querySelector(".bm-lcd span");
    var hint = wrap.querySelector(".bm-hint"), retry = wrap.querySelector(".bm-retry");
    var last = {}, timer = null, finished = false;

    var HINTS = {
      idle: "Нажмите на бомбу: включится таймер на 40 секунд",
      armed: "Введите код обезвреживания. Время идёт.",
      exploded: "Бум. Не успели.",
      defused: "Бомба обезврежена."
    };

    function paint() {
      var now = Date.now();
      game.tick(now);
      var ph = game.phase, err = ph === "armed" && game.isError(now), left = game.remaining(now);
      var tStr = formatTime(left), lText = lcdText(game, now);
      if (last.t !== tStr) { timeEl.innerHTML = timeHtml(tStr); last.t = tStr; }
      if (last.l !== lText) { lcd.textContent = lText; last.l = lText; }
      bomb.setAttribute("data-phase", ph);
      bomb.classList.toggle("is-error", err);
      bomb.classList.toggle("is-hurry", ph === "armed" && left <= 10000);
      var h = err ? "Неверный код. Ещё раз." : HINTS[ph];
      if (last.h !== h) { hint.textContent = h; last.h = h; }
      retry.style.display = ph === "exploded" ? "" : "none";
      if (ph === "defused" && !finished) {
        finished = true;
        if (opts.onDefused) setTimeout(opts.onDefused, 900);
      }
      if (ph === "exploded" || ph === "defused") stop();
    }
    function run() { if (!timer) timer = setInterval(paint, 100); }
    function stop() { if (timer) { clearInterval(timer); timer = null; } }

    function press(d) { game.press(d, Date.now()); paint(); }

    bomb.addEventListener("click", function (e) {
      if (game.phase === "idle") { game.start(Date.now()); run(); paint(); return; } // первое нажатие только запускает таймер
      if (game.phase !== "armed") return;
      var key = e.target.closest(".bm-key");
      if (!key || key.classList.contains("bm-key--empty")) return;
      if (key.dataset.k === "C") { game.clear(Date.now()); paint(); } else press(key.dataset.k);
    });
    retry.addEventListener("click", function () { game.reset(); last = {}; game.start(Date.now()); run(); paint(); });
    function onKey(e) {
      if (game.phase !== "armed") return;
      if (/^[0-9]$/.test(e.key)) { press(e.key); e.preventDefault(); }
      else if (e.key === "Backspace" || e.key === "Escape") { game.clear(Date.now()); paint(); e.preventDefault(); }
    }
    doc.addEventListener("keydown", onKey);
    paint();
    return { destroy: function () { stop(); doc.removeEventListener("keydown", onKey); } };
  }

  api.mount = mount;
})(typeof window !== "undefined" ? window : globalThis);