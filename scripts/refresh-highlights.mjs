// Дозагружает хайлайты недавних матчей (см. scripts/lib/highlightsRefresh.mjs). Без куки, без пересборки.
// Запускается из update.mjs и из workflow refresh-highlights.yml (команда бота /highlights).
// Сбой сети не должен валить обновление статистики: ошибки только в лог, код выхода 0.
import path from "node:path";
import { fileURLToPath } from "node:url";

import { refreshHighlights } from "./lib/highlightsRefresh.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MATCHES_DIR = path.join(ROOT, "data", "matches");
const API_URL = "https://cybershoke.net/api/api/v1/custom-matches/lobbys/info";
const REQUEST_DELAY_MS = 2500; // как в collect.mjs

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let lastRequestAt = 0;

async function fetchLobby(idLobby) {
  const wait = REQUEST_DELAY_MS - (Date.now() - lastRequestAt);
  if (wait > 0) await sleep(wait);
  lastRequestAt = Date.now();
  const res = await fetch(API_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id_lobby: idLobby, lobby_password: "", players_waiting_all: false }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function main() {
  const { checked, updated, failed } = await refreshHighlights(MATCHES_DIR, { fetchLobby });
  console.log(`Хайлайты: проверено ${checked}, подтянуто ${updated}, ошибок ${failed}.`);
  console.log(`highlights-updated=${updated}`);
}

main().catch((err) => {
  console.warn(`Хайлайты не дозагружены: ${err.message}`);
  console.log("highlights-updated=0");
});
