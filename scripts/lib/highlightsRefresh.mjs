// Дозагрузка хайлайтов: cybershoke готовит видео через 6 минут – 4,5 часа после матча, а матч мы сохраняем
// один раз. Здесь перезапрашиваем недавние матчи без готового ролика и дописываем в файл ТОЛЬКО data.highlight.
import { readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isDeepStrictEqual } from "node:util";

export const REFRESH_WINDOW_DAYS = 14;

// Кандидат: ролика ещё нет (null или waiting) и матч закончился не раньше окна назад.
export function isRefreshCandidate(raw, nowSec, windowDays = REFRESH_WINDOW_DAYS) {
  if (raw?.data?.highlight?.state === "ready") return false;
  const end = raw?.data?.dates?.unixtime_match_end;
  if (typeof end !== "number") return false;
  return nowSec - end <= windowDays * 86400;
}

// Пишет в raw ответ API, только если он `ready` и отличается от сохранённого. null и waiting не пишем
// (иначе шумные коммиты без пользы). Возвращает true, если raw изменён.
export function applyFreshHighlight(raw, fresh) {
  const next = fresh?.data?.highlight;
  if (next?.state !== "ready") return false;
  if (isDeepStrictEqual(raw?.data?.highlight, next)) return false;
  raw.data.highlight = next;
  return true;
}

// fetchLobby(idLobby) → ответ lobbys/info. Ошибка одного запроса увеличивает failed и не прерывает остальные.
export async function refreshHighlights(matchesDir, { fetchLobby, nowSec = Date.now() / 1000, windowDays = REFRESH_WINDOW_DAYS, log = console.log }) {
  const files = (await readdir(matchesDir)).filter((f) => f.endsWith(".json")).sort();
  let checked = 0, updated = 0, failed = 0;
  for (const file of files) {
    const filePath = path.join(matchesDir, file);
    let raw;
    try {
      raw = JSON.parse(await readFile(filePath, "utf8"));
    } catch {
      continue;
    }
    if (!isRefreshCandidate(raw, nowSec, windowDays)) continue;
    checked++;
    const idLobby = Number(path.basename(file, ".json"));
    try {
      const fresh = await fetchLobby(idLobby);
      if (applyFreshHighlight(raw, fresh)) {
        await writeFile(filePath, JSON.stringify(raw, null, 2) + "\n");
        updated++;
        log(`  ${idLobby}: хайлайт готов`);
      }
    } catch (err) {
      failed++;
      log(`  ${idLobby}: не удалось проверить хайлайт (${err.message})`);
    }
  }
  return { checked, updated, failed };
}
