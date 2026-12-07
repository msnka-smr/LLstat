import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { parseHighlightsCommand, HIGHLIGHTS_HINT } from "../scripts/lib/highlightsCommand.mjs";

test("/highlights и /Highlights@bot без параметров — команда", () => {
  assert.deepEqual(parseHighlightsCommand("/highlights"), { kind: "highlights" });
  assert.deepEqual(parseHighlightsCommand("  /Highlights@my_bot  "), { kind: "highlights" });
});

test("/highlights с параметрами — ошибка-подсказка, а не запуск", () => {
  assert.deepEqual(parseHighlightsCommand("/highlights 5"), { error: HIGHLIGHTS_HINT });
  assert.deepEqual(parseHighlightsCommand("/highlights@my_bot все"), { error: HIGHLIGHTS_HINT });
  assert.match(HIGHLIGHTS_HINT, /без параметров/);
});

test("остальное — не команда хайлайтов", () => {
  for (const t of ["/maps de_nuke", "/reset", "привет", "https://cybershoke.net/match/12345678", "/highlightsx", "", null, undefined]) {
    assert.equal(parseHighlightsCommand(t), null, String(t));
  }
});

test("workflow и переменная воркера на месте, группа конкурентности общая с update-stats", () => {
  assert.ok(existsSync(".github/workflows/refresh-highlights.yml"));
  const wf = readFileSync(".github/workflows/refresh-highlights.yml", "utf8");
  assert.match(wf, /workflow_dispatch/);
  assert.match(wf, /group:\s*update-stats/);
  assert.match(wf, /cancel-in-progress:\s*false/);
  assert.match(wf, /node scripts\/refresh-highlights\.mjs/);
  assert.match(wf, /node scripts\/build\.mjs/);
  assert.ok(!/CYBERSHOKE_COOKIE/.test(wf), "куку cybershoke в этом workflow не передаём");
  assert.match(readFileSync("bot/wrangler.toml", "utf8"), /WORKFLOW_HIGHLIGHTS_FILE\s*=\s*"refresh-highlights\.yml"/);
});

test("workflow дозагрузки не коммитит, если в data/ ничего не изменилось (иначе шум из-за generatedAt)", () => {
  const wf = readFileSync(".github/workflows/refresh-highlights.yml", "utf8");
  const i = wf.indexOf("node scripts/build.mjs");
  const before = wf.slice(0, i);
  assert.match(before, /git status --porcelain -- data/, "проверка изменений в data/ до сборки");
});
