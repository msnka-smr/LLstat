// Полный цикл обновления: collect → build → commit → push.
// npm run update            — свои матчи (нужна CYBERSHOKE_COOKIE в .env)
// npm run add -- <id/ссылки> — ручная дозагрузка, дальше то же самое
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pushWithRebaseRetry } from "./lib/gitPush.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

function run(cmd, args) {
  console.log(`\n$ ${cmd} ${args.join(" ")}`);
  execFileSync(cmd, args, { cwd: ROOT, stdio: "inherit" });
}

function runCapture(cmd, args) {
  return execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8" });
}

function main() {
  const args = process.argv.slice(2);

  // матчи могут добавляться и с кнопки в GitHub Actions — без этого
  // локальный push после такого коммита отклонялся бы как non-fast-forward
  run("git", ["pull", "--rebase", "--autostash"]);
  run("node", ["scripts/collect.mjs", ...args]);
  // до проверки изменений в data/: смена аватарки в Steam сама по себе повод пересобрать
  run("node", ["scripts/refresh-avatars.mjs"]);
  // видео хайлайтов cybershoke готовит позже матча: подтягиваем у недавних матчей (до проверки data/ ниже)
  run("node", ["scripts/refresh-highlights.mjs"]);

  // build каждый раз пишет новый generatedAt, поэтому без этой проверки
  // коммит и пуш случались бы даже когда новых матчей нет
  if (!runCapture("git", ["status", "--porcelain", "--", "data"]).trim()) {
    console.log("\nНовых матчей нет — статистику не пересобираю, коммитить нечего.");
    return;
  }

  run("node", ["scripts/build.mjs"]);

  const status = runCapture("git", ["status", "--porcelain"]);
  if (!status.trim()) {
    console.log("\nНет изменений — коммитить нечего.");
    return;
  }

  run("git", ["add", "-A"]);
  const stamp = new Date().toISOString().slice(0, 16).replace("T", " ");
  run("git", ["commit", "-m", `Update stats (${stamp})`]);
  pushWithRebaseRetry(run);
}

main();
