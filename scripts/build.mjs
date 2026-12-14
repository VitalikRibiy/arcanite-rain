// Turns data/*.json into one self-contained page: site/index.html
//   node scripts/build.mjs [path/to/recipes.json] [path/to/recipe-cache.json]

import { readFile, writeFile, mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const readJson = async (file, fallback) => {
  try { return JSON.parse(await readFile(file, "utf8")); } catch (e) { if (fallback !== undefined) return fallback; throw e; }
};
const [snapArg, cacheArg] = process.argv.slice(2);
const snapshot = await readJson(snapArg || path.join(ROOT, "data/recipes.json"));
const cache = await readJson(cacheArg || path.join(ROOT, "data/recipe-cache.json"), {});
const config = await readJson(path.join(ROOT, "config.json"));
const uk = await readJson(path.join(ROOT, "translations/uk.json"), {});

// Ship only the recipes someone actually knows, and only real "learned on" dates.
const names = snapshot.names || {};
const used = new Set(snapshot.characters.flatMap((c) => c.professions.flatMap((p) => p.tiers.flatMap((t) => t.recipes))));
const recipes = Object.fromEntries([...used].map((id) => [id, cache[id] || { name: names[id] || `#${id}`, reagents: [] }]));
const learned = Object.fromEntries(Object.entries(snapshot.firstSeen || {}).filter(([, d]) => d !== "initial"));
delete uk._comment;

const title = typeof config.title === "string" ? { en: config.title, uk: config.title } : config.title;
const payload = {
  title,
  region: snapshot.region,
  wowhead: config.wowhead || "https://www.wowhead.com",
  builtAt: new Date().toISOString(),
  discord: /^\d{15,21}$/.test(config.discord?.userId || "")
    ? { url: `https://discord.com/users/${config.discord.userId}`, username: config.discord.username || "" }
    : null,
  syncUrl: null,
  characters: snapshot.characters,
  recipes,
  learned,
  uk,
};
const json = JSON.stringify(payload).replace(/</g, "\\u003c");
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

const template = await readFile(path.join(ROOT, "scripts/page.html"), "utf8");
const html = template.replaceAll("{{TITLE}}", esc([...new Set([title.en, title.uk])].join(" · "))).replace("{{DATA}}", () => json);

await mkdir(path.join(ROOT, "site"), { recursive: true });
await writeFile(path.join(ROOT, "site/index.html"), html);
const missingUk = [...new Set(Object.values(recipes).flatMap((r) => [r.name, ...r.reagents.map((x) => x[0])]))].filter((n) => !uk[n]);
console.log(`site/index.html: ${snapshot.characters.length} characters, ${Object.keys(recipes).length} recipes, ${(html.length / 1024).toFixed(0)} KB`);
if (missingUk.length) console.log(`No Ukrainian name yet for ${missingUk.length} names (shown in English): ${missingUk.slice(0, 15).join(", ")}${missingUk.length > 15 ? ", …" : ""}`);
