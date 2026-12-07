import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync("docs/index.html", "utf8");

function functionBody(name) {
  const start = html.indexOf(`function ${name}(`);
  assert.ok(start !== -1, `нет функции ${name}`);
  const next = html.indexOf("\n  function ", start + 10);
  return html.slice(start, next === -1 ? undefined : next);
}

test("вкладка «Хайлайты» подключена: кнопка, контейнер, скрипт, список вкладок, noTableTab, render", () => {
  assert.match(html, /data-tab="highlights"/);
  assert.match(html, /id="highlightsSection"/);
  assert.match(html, /<script src="highlights\.js"><\/script>/);
  assert.match(html, /VALID_TABS = \[[^\]]*"highlights"/);
  assert.match(functionBody("noTableTab"), /state\.tab === "highlights"/);
  assert.match(functionBody("render"), /renderHighlightsSection\(\)/);
});

test("порядок вкладок: «Хайлайты» после «Личный кабинет», перед «Рекорды»", () => {
  const i = (s) => html.indexOf(`data-tab="${s}"`);
  assert.ok(i("cabinet") < i("highlights") && i("highlights") < i("records"));
});

test("glass.css подключён с поднятой версией (>= 7)", () => {
  const m = html.match(/glass\.css\?v=(\d+)/);
  assert.ok(m && Number(m[1]) >= 7);
});

test("страница хайлайтов: ленивая загрузка, no-store, escapeHtml, preload none, noopener, без эмодзи", () => {
  const body = [functionBody("renderHighlightsSection"), functionBody("loadHighlights"), functionBody("hlRowHtml")].join("\n");
  assert.ok(!/\p{Extended_Pictographic}/u.test(body), "в коде вкладки эмодзи");
  assert.match(body, /data\/highlights\.json/);
  assert.match(body, /no-store/);
  assert.match(body, /escapeHtml/);
  assert.match(body, /preload="none"/);
  assert.match(body, /noopener/);
});

test("видео не стартует само: autoplay встречается только внутри создаваемого <video>", () => {
  const body = [functionBody("renderHighlightsSection"), functionBody("hlRowHtml")].join("\n");
  const hits = [...body.matchAll(/autoplay/g)];
  for (const h of hits) {
    const around = body.slice(Math.max(0, h.index - 160), h.index + 20);
    assert.match(around, /<video/, "autoplay вне <video>");
  }
});

test("мобильная сетка вкладок: последняя одинокая вкладка занимает всю строку", () => {
  assert.match(html, /\.tab:nth-child\(3n \+ 1\):last-child\s*\{[^}]*grid-column:\s*span 6/);
});

test("уход со вкладки и сворачивание сессии ставят видео на паузу, плеер сбрасывается", () => {
  const body = functionBody("renderHighlightsSection");
  const leave = body.slice(0, body.indexOf("el.style.display = \"\""));
  assert.match(leave, /pause\(\)/, "пауза при уходе со вкладки");
  assert.match(leave, /hs\.playing = null|state\.highlights\.playing = null/, "playing сброшен");
  assert.match(leave, /innerHTML = ""/, "разметка очищена");
  const collapse = body.slice(body.indexOf("hl-head\").forEach"));
  assert.match(collapse, /pause\(\)/, "пауза при сворачивании");
});
