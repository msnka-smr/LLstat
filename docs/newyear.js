// Новогодний слой сайта: карточка поздравления с отсчётом, снег, сияние, вкладка «Итоги года».
// Весь слой живёт здесь и в newyear.css. Включён только в окне [ACTIVE_FROM, ACTIVE_UNTIL):
// после ACTIVE_UNTIL скрипт ничего не рисует, вкладка прячется — убирать руками не обязательно.
// Чтобы убрать совсем: удалить newyear.js, newyear.css, их <link>/<script>, вкладку
// data-tab="year", <div id="yearSection"> и строки с "year"/NewYear в index.html.
// Чистые функции без DOM проверяет test/newyear.test.mjs.
(function (root) {
  var ACTIVE_FROM = new Date(2026, 11, 1);  // 1 декабря 2026
  var ACTIVE_UNTIL = new Date(2027, 0, 10); // до 10 января 2027 (не включая)
  var SNOW_KEY = "llstat:snow";             // "off" — снег выключен снежинкой-пасхалкой

  function isActive(now) { return now >= ACTIVE_FROM && now < ACTIVE_UNTIL; }

  // Следующее 1 января 00:00 по местному времени. В январе (после НГ) отсчёт уже не нужен.
  function countdown(now) {
    var ny = new Date(now.getFullYear() + 1, 0, 1);
    if (now.getMonth() === 0) return { done: true, d: 0, h: 0, m: 0, s: 0 };
    var ms = Math.max(0, ny - now);
    return {
      done: false,
      d: Math.floor(ms / 864e5),
      h: Math.floor(ms / 36e5) % 24,
      m: Math.floor(ms / 6e4) % 60,
      s: Math.floor(ms / 1e3) % 60
    };
  }

  // Год, который «заканчивается»: до НГ это текущий, в январе — прошлый.
  function endingYear(now) { return now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear(); }

  // Сколько карт сыграно в году (по firstPlayedAt сессии). Нет данных — null, чтобы не писать «0 карт».
  function mapsInYear(sessions, year) {
    if (!sessions || !sessions.length) return null;
    var n = 0;
    sessions.forEach(function (s) {
      // в stats.json это секунды Unix; строку ISO тоже понимаем (на случай смены формата)
      var v = s.firstPlayedAt, d = new Date(typeof v === "number" ? v * 1000 : v);
      if (!isNaN(d) && d.getFullYear() === year) n += (s.maps || []).length;
    });
    return n > 0 ? n : null;
  }

  // Мужской род «играл» — осознанный выбор владельца сайта.
  function greeting(now, mapsCount) {
    if (countdown(now).done) {
      return { title: "С Новым годом!", text: "Спасибо, что играл с нами. Пусть в этом году будет больше побед и меньше лагов." };
    }
    var played = mapsCount ? ": в этом году сыграно " + mapsCount + " " + mapsWord(mapsCount) : "";
    return {
      title: "С наступающим Новым годом!",
      text: "Спасибо, что играл с нами" + played + ". Пусть в новом будет больше побед и меньше лагов."
    };
  }
  // «сыграно 66 карт / 21 карта / 22 карты»
  function mapsWord(n) {
    var a = n % 10, b = n % 100;
    if (a === 1 && b !== 11) return "карта";
    if (a >= 2 && a <= 4 && (b < 12 || b > 14)) return "карты";
    return "карт";
  }

  function snowEnabled(storage) {
    try { return storage.getItem(SNOW_KEY) !== "off"; } catch (e) { return true; }
  }
  function setSnowEnabled(storage, on) {
    try { if (on) storage.removeItem(SNOW_KEY); else storage.setItem(SNOW_KEY, "off"); } catch (e) {}
  }

  var api = {
    isActive: isActive, countdown: countdown, endingYear: endingYear, mapsInYear: mapsInYear,
    greeting: greeting, mapsWord: mapsWord, snowEnabled: snowEnabled, setSnowEnabled: setSnowEnabled
  };
  root.NewYear = api;
  if (!root.document) return; // тесты: DOM не нужен

  // ---------- DOM ----------
  var doc = root.document;
  var SVG_NS = "http://www.w3.org/2000/svg";
  var mounted = false, timer = null, card = null;

  function flakeSvg(cls, style) {
    var svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("class", "ny-flake" + (cls ? " " + cls : ""));
    svg.setAttribute("style", style);
    svg.setAttribute("viewBox", "-12 -12 24 24");
    svg.setAttribute("aria-hidden", "true");
    var g = doc.createElementNS(SVG_NS, "g");
    g.setAttribute("fill", "none"); g.setAttribute("stroke", "currentColor");
    g.setAttribute("stroke-width", "1.3"); g.setAttribute("stroke-linecap", "round");
    for (var i = 0; i < 6; i++) {
      var p = doc.createElementNS(SVG_NS, "path");
      p.setAttribute("d", "M0 0V-11M0 -6.5L-3.2 -9.6M0 -6.5L3.2 -9.6");
      p.setAttribute("transform", "rotate(" + i * 60 + ")");
      g.appendChild(p);
    }
    svg.appendChild(g);
    return svg;
  }

  function el(tag, cls, text) {
    var e = doc.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function buildBackground() {
    var bg = el("div", "ny-bg"); bg.setAttribute("aria-hidden", "true");
    bg.appendChild(el("div", "ny-aurora"));
    var snow = el("div", "ny-snow");
    var narrow = root.innerWidth && root.innerWidth < 640;
    var n = narrow ? 22 : 44;
    for (var i = 0; i < n; i++) {
      var s = doc.createElement("i"), size = 2 + Math.random() * 4;
      s.style.cssText = "left:" + (Math.random() * 100) + "%;width:" + size + "px;height:" + size + "px;" +
        "animation-duration:" + (9 + Math.random() * 10) + "s;animation-delay:-" + (Math.random() * 18) + "s;" +
        "--dx:" + ((Math.random() - 0.5) * 120) + "px;opacity:" + (0.35 + Math.random() * 0.5);
      snow.appendChild(s);
    }
    bg.appendChild(snow);
    return bg;
  }

  function buildCard() {
    var c = el("section", "ny-greet");
    var egg = flakeSvg("ny-egg", "width:64px;height:64px;left:-26px;top:-28px");
    egg.addEventListener("click", function () {
      var on = !doc.body.classList.contains("ny-nosnow");
      doc.body.classList.toggle("ny-nosnow", on);
      egg.classList.toggle("spun", on);
      setSnowEnabled(root.localStorage, !on);
    });
    if (!snowEnabled(root.localStorage)) { doc.body.classList.add("ny-nosnow"); egg.classList.add("spun"); }
    c.appendChild(egg);
    c.appendChild(flakeSvg("", "width:44px;height:44px;right:34%;bottom:-18px;transform:rotate(18deg)"));
    c.appendChild(flakeSvg("", "width:30px;height:30px;right:10px;top:8px;transform:rotate(-12deg)"));
    ["left:9%;top:12%", "left:58%;top:8%;animation-delay:.8s", "left:92%;top:30%;animation-delay:1.4s"].forEach(function (st) {
      var sp = el("span", "ny-spark"); sp.setAttribute("style", st); c.appendChild(sp);
    });
    var left = el("div", "ny-greet-text");
    left.appendChild(el("div", "ny-eyebrow"));
    left.appendChild(el("h2"));
    left.appendChild(el("p"));
    c.appendChild(left);
    var cnt = el("div", "ny-count");
    [["d", "дней"], ["h", "часов"], ["m", "минут"], ["s", "секунд"]].forEach(function (u) {
      var cell = el("div"); var strong = el("strong", "ny-c-" + u[0], "--");
      cell.appendChild(strong); cell.appendChild(el("span", null, u[1])); cnt.appendChild(cell);
    });
    c.appendChild(cnt);
    return c;
  }

  function tick(data) {
    if (!card) return;
    var now = new Date(), cd = countdown(now), pad = function (x) { return String(x).padStart(2, "0"); };
    var y = endingYear(now);
    var g = greeting(now, mapsInYear(data && data.sessions, y));
    card.querySelector(".ny-eyebrow").textContent = y + " · " + (y + 1);
    card.querySelector("h2").textContent = g.title;
    card.querySelector("p").textContent = g.text;
    card.querySelector(".ny-count").style.display = cd.done ? "none" : "";
    if (!cd.done) {
      card.querySelector(".ny-c-d").textContent = cd.d;
      card.querySelector(".ny-c-h").textContent = pad(cd.h);
      card.querySelector(".ny-c-m").textContent = pad(cd.m);
      card.querySelector(".ny-c-s").textContent = pad(cd.s);
    }
  }

  // Вызывается из render() страницы: создаёт слой один раз, дальше только обновляет цифры.
  function mount(data) {
    var now = new Date();
    var tab = doc.querySelector('.tab[data-tab="year"]');
    if (tab) tab.style.display = isActive(now) ? "" : "none";
    if (!isActive(now)) return;
    if (!mounted) {
      mounted = true;
      doc.body.classList.add("ny");
      doc.body.appendChild(buildBackground());
      card = buildCard();
      doc.body.insertBefore(card, doc.body.firstChild);
      // логотип в шапке: вариант в новогодней шапке (картинку нарисовал владелец), после праздника вернётся прежний
      var logo = doc.querySelector(".title-row > img");
      if (logo) { logo.src = "img/logo-newyear.png"; logo.classList.add("ny-logo"); }
    }
    tick(data);
    if (timer) clearInterval(timer);
    timer = setInterval(function () { tick(data); }, 1000);
  }

  // Вкладка «Итоги года»: бомба-пасхалка (bomb.js). Пока бомба не обезврежена, видно только «итоги скоро»;
  // верный код 7355608 открывает карточку с датой. Выбор запоминается, повторно разминировать не нужно.
  // Сами итоги ещё не придуманы — в карточке заглушка из макета.
  var DEFUSED_KEY = "llstat:bombDefused";
  var bomb = null;

  function isDefused() { try { return root.localStorage.getItem(DEFUSED_KEY) === "1"; } catch (e) { return false; } }
  function saveDefused() { try { root.localStorage.setItem(DEFUSED_KEY, "1"); } catch (e) {} }

  function resultCard(y) {
    var c = el("div", "ny-yearcard");
    var svg = doc.createElementNS(SVG_NS, "svg");
    svg.setAttribute("viewBox", "0 0 24 24"); svg.setAttribute("fill", "none"); svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "1.6"); svg.setAttribute("stroke-linecap", "round"); svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    [["rect", { x: 3, y: 5, width: 18, height: 16, rx: 3 }], ["path", { d: "M8 3v4M16 3v4M3 10h18" }],
     ["path", { d: "M12 13v3.5M10.3 14.2l3.4 1.6M13.7 14.2l-3.4 1.6" }]].forEach(function (s) {
      var n = doc.createElementNS(SVG_NS, s[0]);
      Object.keys(s[1]).forEach(function (k) { n.setAttribute(k, s[1][k]); });
      svg.appendChild(n);
    });
    c.appendChild(svg);
    c.appendChild(el("h3", null, "Итоги " + y + " года"));
    c.appendChild(el("p", null, "Опубликуем их в последнюю неделю декабря."));
    c.appendChild(el("small", null, "Рейтинг года, лучшее оружие, самые яркие карты: всё из ваших матчей."));
    return c;
  }

  function destroyBomb() { if (bomb) { bomb.destroy(); bomb = null; } }

  function renderYear(box, visible, data) {
    if (!box) return;
    if (!visible || !isActive(new Date())) { destroyBomb(); box.dataset.built = ""; box.style.display = "none"; box.textContent = ""; return; }
    box.style.display = "";
    if (box.dataset.built === "1") return; // render() зовут часто; не пересоздаём бомбу посреди отсчёта
    box.dataset.built = "1";
    box.textContent = "";
    var y = endingYear(new Date());
    if (isDefused() || !root.Bomb || !root.Bomb.mount) { box.appendChild(resultCard(y)); return; }
    var wrap = el("div", "ny-bombcard");
    wrap.appendChild(el("h3", null, "Итоги " + y + " года скоро"));
    var slot = el("div", "ny-bomb-slot");
    wrap.appendChild(slot);
    box.appendChild(wrap);
    bomb = root.Bomb.mount(slot, {
      onDefused: function () {
        saveDefused(); destroyBomb();
        if (box.dataset.built !== "1") return; // успели уйти с вкладки
        box.textContent = "";
        var card = resultCard(y); card.classList.add("ny-reveal");
        box.appendChild(card);
      }
    });
  }
  api.mount = mount;
  api.renderYear = renderYear;
})(typeof window !== "undefined" ? window : globalThis);
