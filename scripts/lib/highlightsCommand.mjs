// Команда бота /highlights: дозагрузить хайлайты вручную. Только без параметров (как /reset): хвост вроде
// «/highlights 5» не должен ничего запускать. Чистая функция — её бандлит и воркер, и тесты.
export const HIGHLIGHTS_HINT = "Команда /highlights пишется без параметров.";

const COMMAND = /^\s*\/highlights(?:@\w+)?(?:\s+([\s\S]*))?$/i;

// null — не команда; { error } — подсказка; { kind: "highlights" } — запускать.
export function parseHighlightsCommand(text) {
  const m = COMMAND.exec(String(text ?? ""));
  if (!m) return null;
  return (m[1] ?? "").trim() ? { error: HIGHLIGHTS_HINT } : { kind: "highlights" };
}
