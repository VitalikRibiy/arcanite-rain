// Run by a Windows scheduled task every few minutes. When WoW has written
// the addon's file again (logout or /reload), re-import and push data/ to
// GitHub, which rebuilds the page. Does nothing if nothing changed.
//
//   node scripts/auto-sync.mjs            normal run
//   node scripts/auto-sync.mjs --force    import and push even if the file looks unchanged

import { readFile, writeFile, appendFile, readdir, stat } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STATE = path.join(ROOT, ".auto-sync-state.json");
const LOG = path.join(ROOT, "auto-sync.log");
const log = async (msg) => appendFile(LOG, `${new Date().toISOString()} ${msg}\n`);
const run = (cmd, args) => execFileSync(cmd, args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

try {
  const local = JSON.parse(await readFile(path.join(ROOT, "local.json"), "utf8"));
  const accounts = path.join(local.wowPath, "WTF", "Account");
  let newest = 0;
  for (const acc of await readdir(accounts)) {
    try { newest = Math.max(newest, (await stat(path.join(accounts, acc, "SavedVariables", "ProfessionMaster.lua"))).mtimeMs); } catch {}
  }
  let state = {};
  try { state = JSON.parse(await readFile(STATE, "utf8")); } catch {}
  if (!process.argv.includes("--force") && newest && newest === state.mtime) process.exit(0);

  run(process.execPath, [path.join(ROOT, "scripts", "import-addon.mjs")]);
  await writeFile(STATE, JSON.stringify({ mtime: newest }));

  run("git", ["add", "data"]);
  // Only real content changes count (line-ending rewrites on Windows do not).
  try { run("git", ["diff", "--cached", "--quiet", "--", "data"]); await log("no recipe changes"); process.exit(0); } catch {}
  run("git", ["commit", "-m", `Recipes updated ${new Date().toISOString().slice(0, 16).replace("T", " ")}`]);
  run("git", ["push"]);
  await log("pushed new recipes");
} catch (e) {
  await log(`error: ${[e.message, e.stdout, e.stderr].filter(Boolean).join(" | ").trim()}`);
  process.exit(1);
}
