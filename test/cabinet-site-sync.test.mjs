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

test("вкладка «Личный кабинет» подключена: кнопка, контейнер, скрипт, список вкладок, noTableTab", () => {
  assert.match(html, /data-tab="cabinet"/);
  assert.match(html, /id="cabinetSection"/);
  assert.match(html, /<script src="cabinet\.js"><\/script>/);
  assert.match(html, /VALID_TABS = \[[^\]]*"cabinet"/);
  assert.match(functionBody("noTableTab"), /state\.tab === "cabinet"/);
  assert.match(functionBody("render"), /renderCabinetSection\(\)/);
});

test("glass.css подключён с поднятой версией (>= 6)", () => {
  const m = html.match(/glass\.css\?v=(\d+)/);
  assert.ok(m && Number(m[1]) >= 6);
});

test("кабинет: эмодзи нет, «5 вечеров» нет, данные грузятся лениво с no-store, «себя» из llstat:duelMe", () => {
  const body = [functionBody("renderCabinetSection"), functionBody("loadCabinet")].join("\n");
  assert.ok(!/\p{Extended_Pictographic}/u.test(body), "в коде кабинета эмодзи");
  assert.ok(!/5 вечеров|last5/.test(body));
  assert.match(body, /data\/cabinet\.json/);
  assert.match(body, /no-store/);
  assert.match(html, /cabinet: \{ me: loadDuelMe\(\)/);
});

test("периоды кабинета — только «Всё время» и «Месяц»", () => {
  const m = html.match(/var CABINET_PERIODS = (\[[^\]]*\])/);
  assert.ok(m, "нет CABINET_PERIODS");
  const ids = [...m[1].matchAll(/id: "(\w+)"/g)].map((x) => x[1]);
  assert.deepEqual(ids, ["all", "month"]);
});

test("подвкладки кабинета по-русски: «Общее», не «General»", () => {
  const m = html.match(/var CABINET_SUBTABS = (\[[\s\S]*?\]);/);
  assert.ok(m, "нет CABINET_SUBTABS");
  assert.match(m[1], /label: "Общее"/);
  assert.ok(!/General/.test(m[1]));
});

test("кабинет показывает пояснения метрик (hint) и в плитках, и в сравнении", () => {
  assert.match(functionBody("cabinetTilesHtml"), /m\.hint/);
  assert.match(functionBody("cabinetCompareHtml"), /m\.hint/);
});
