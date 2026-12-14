// Reads your known recipes from the Profession Master addon's saved data
// and writes data/recipes.json + data/recipe-cache.json for the page.
// Runs on your PC (it needs your WoW folder). No API keys needed:
// names, quality and icons come from Wowhead's public tooltip data.
//
//   node scripts/import-addon.mjs [--saved path/to/ProfessionMaster.lua]
//
// WoW writes the addon's file when you log out or type /reload, and the
// addon records a profession's recipes when you open its window.
// Only the configured characters' professions are exported: guildmates'
// data in the same file is never read out.

import { readFile, writeFile, mkdir, readdir, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readLuaAssignment } from "./lua-table.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DATA = path.join(ROOT, "data");
const readJson = async (file, fallback) => {
  try { return JSON.parse(await readFile(file, "utf8")); } catch { return fallback; }
};

const config = await readJson(path.join(ROOT, "config.json"));
const local = await readJson(path.join(ROOT, "local.json"), {}); // not committed: your PC's paths
const wowPath = process.env.WOW_PATH || local.wowPath;
if (!wowPath) { console.error('Put your WoW folder in local.json: { "wowPath": "E:/Games/.../_forever_" }'); process.exit(1); }

const PROFESSION_NAMES = { 164: "Blacksmithing", 165: "Leatherworking", 171: "Alchemy", 197: "Tailoring", 202: "Engineering",
  333: "Enchanting", 186: "Mining", 182: "Herbalism", 393: "Skinning", 185: "Cooking", 129: "First Aid", 356: "Fishing" };
const SPECIALIZATIONS = { 9788: "Armorsmith", 9787: "Weaponsmith", 17039: "Master Swordsmith", 17040: "Master Hammersmith",
  17041: "Master Axesmith", 10656: "Dragonscale Leatherworking", 10658: "Elemental Leatherworking", 10660: "Tribal Leatherworking",
  20219: "Gnomish Engineering", 20222: "Goblin Engineering" };

// ---------- find the saved file ----------
async function findSaved() {
  const arg = process.argv.indexOf("--saved");
  if (arg > 0) return process.argv[arg + 1];
  const accounts = path.join(wowPath, "WTF", "Account");
  let best = null;
  for (const acc of await readdir(accounts)) {
    const f = path.join(accounts, acc, "SavedVariables", "ProfessionMaster.lua");
    try { const s = await stat(f); if (!best || s.mtimeMs > best.t) best = { f, t: s.mtimeMs }; } catch {}
  }
  if (!best) throw new Error(`No ProfessionMaster.lua under ${accounts}`);
  return best.f;
}
const savedFile = await findSaved();
const saved = await readFile(savedFile, "utf8");
const pmData = readLuaAssignment(saved, "PM_Data") || {};
const pmSpecs = readLuaAssignment(saved, "PM_Specializations") || {};
const pmSkills = readLuaAssignment(saved, "PM_Skills") || {}; // the addon's item info per recipe: class, subclass, slot

// Blizzard item class/subclass/slot -> the page's categories
const ARMOR = { 0: "misc", 1: "cloth", 2: "leather", 3: "mail", 4: "plate", 6: "shield" };
const SLOT = { INVTYPE_HEAD: "head", INVTYPE_SHOULDER: "shoulder", INVTYPE_CHEST: "chest", INVTYPE_ROBE: "chest",
  INVTYPE_WAIST: "waist", INVTYPE_LEGS: "legs", INVTYPE_FEET: "feet", INVTYPE_WRIST: "wrist", INVTYPE_HAND: "hands",
  INVTYPE_SHIELD: "shield", INVTYPE_NECK: "neck", INVTYPE_FINGER: "finger", INVTYPE_CLOAK: "back", INVTYPE_TRINKET: "trinket" };
const WEAPON = { 0: ["axe", 1], 1: ["axe", 2], 4: ["mace", 1], 5: ["mace", 2], 7: ["sword", 1], 8: ["sword", 2], 15: ["dagger", 1],
  6: ["polearm", 2], 10: ["staff", 2], 13: ["fist", 1], 2: ["bow", 2], 3: ["gun", 2], 18: ["crossbow", 2], 16: ["thrown", 1] };
function categorize(info, name) {
  if (!info) return { group: "other" };
  const { classId: c, subclassId: sc, equipLoc } = info;
  if (/\b(Rod|Key)$/i.test(name) || c === 13) return { group: "tool" };          // enchanting rods, skeleton keys
  if (c === 4) return { group: "armor", armor: ARMOR[sc] || "misc", slot: SLOT[equipLoc] || null };
  if (c === 2) { const [weapon, hands] = WEAPON[sc] || ["other", null]; return { group: "weapon", weapon, hands }; }
  if (c === 0 && (sc === 6 || sc === 8)) return { group: "enhance" };              // Blizzard's "Item Enhancement": stones, spikes, spurs, counterweights
  if (c === 7) return { group: "material" };                                         // grinding stones, parts
  return { group: "other" };
}
const skillsDb = readLuaAssignment(
  await readFile(path.join(wowPath, "Interface/AddOns/ProfessionMaster/models/skills/forever.lua"), "utf8"), "foreverSkills");

// ---------- Wowhead names / quality / icons, cached ----------
const WH_CACHE = path.join(DATA, "wowhead-cache.json");
const wh = await readJson(WH_CACHE, {});
const whBase = "https://nether.wowhead.com/" + (config.wowhead?.match(/wowhead\.com\/([a-z-]+)/)?.[1] || "forever") + "/tooltip/";
async function wowhead(kind, id) {
  const key = `${kind}:${id}`;
  if (wh[key] && (kind !== "item" || "bind" in wh[key])) return wh[key];
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(whBase + `${kind}/${id}`, { headers: { "User-Agent": "recipe-page-builder" } });
      if (res.ok) {
        const j = await res.json();
        if (!j.name) return null;
        // Binding, read from the tooltip: BoP items can't be traded, so the page can hide them.
        const tip = j.tooltip || "";
        const bind = /Binds when picked up/i.test(tip) ? "bop" : /Binds when equipped/i.test(tip) ? "boe"
          : /Binds when used/i.test(tip) ? "bou" : null;
        return (wh[key] = { name: j.name, quality: j.quality ?? null, icon: j.icon || null, bind });
      }
      if (res.status === 404) return null;
    } catch {}
    await new Promise((r) => setTimeout(r, 1000 * (attempt + 1)));
  }
  return null;
}
async function pool(items, limit, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: limit }, async () => { while (i < items.length) await fn(items[i++]); }));
}

// ---------- characters ----------
const prev = await readJson(path.join(DATA, "recipes.json"), { characters: [], firstSeen: {}, names: {} });
const prevByKey = Object.fromEntries(prev.characters.map((c) => [c.key, c]));
const firstSeen = prev.firstSeen || {};
const characters = [];
const slug = (s) => s.trim().toLowerCase().replace(/\s+/g, "-");
const onlyProfessions = config.professions || [164];

for (const ch of config.characters) {
  // The addon keys characters "First Last-EUPvP"
  let found = null;
  for (const node of Object.values(pmData)) {
    for (const k of Object.keys(node?.own || {})) if (k.split("-")[0] === ch.name) found = { node, k };
  }
  const key = slug(ch.name);
  if (!found) {
    console.warn(`✗ ${ch.name}: not in the addon's data yet (log in with the addon on).`);
    if (prevByKey[key]) characters.push(prevByKey[key]);
    continue;
  }
  const { node, k } = found;
  const own = node.own[k] || {};
  const levels = node.ownLevels?.[k] || {};
  const ruleset = k.split("-")[1]?.replace(/^(EU|US|KR|TW)/, "") || "";
  const specIds = Object.values(pmSpecs?.[k] || {}).flat?.() || [];
  const professions = [];

  for (const profId of onlyProfessions) {
    const list = Array.isArray(own[profId]) ? own[profId] : Object.values(own[profId] || {});
    if (!list.length) {
      console.warn(`  ${ch.name}: no ${PROFESSION_NAMES[profId] || profId} recipes saved yet. Open that profession window in game, then /reload.`);
      const old = prevByKey[key]?.professions.find((p) => p.id === profId);
      if (old) professions.push(old);
      continue;
    }
    const firstScan = Math.min(...list.map((s) => s.added || Infinity));
    const isNewProfession = !prevByKey[key]?.professions.some((p) => p.id === profId);
    const recipes = [...new Set(list.map((s) => s.skillId))].sort((a, b) => a - b);
    for (const s of list) {
      // Everything from the first scan is "initial"; later ones are dated so the page can mark them NEW.
      const fk = `${key}:${s.skillId}`;
      if (firstSeen[fk]) continue;
      firstSeen[fk] = isNewProfession && s.added - firstScan < 3600 ? "initial" : new Date((s.added || Date.now() / 1000) * 1000).toISOString().slice(0, 10);
    }
    const spec = specIds.map((id) => SPECIALIZATIONS[id]).find(Boolean) || null;
    professions.push({
      id: profId, name: PROFESSION_NAMES[profId] || String(profId), secondary: false, spec,
      tiers: [{ id: profId, name: PROFESSION_NAMES[profId] || String(profId), skill: levels[profId] ?? null, max: 300, recipes }],
    });
    console.log(`✓ ${ch.name}: ${recipes.length} ${PROFESSION_NAMES[profId] || profId} recipes (skill ${levels[profId] ?? "?"})`);
  }
  characters.push({ key, name: ch.name, realm: ruleset, spec: ch.specialization || null, professions });
}

if (!characters.length) { console.error("Nothing to export."); process.exit(1); }

// ---------- recipe details ----------
const allIds = [...new Set(characters.flatMap((c) => c.professions.flatMap((p) => p.tiers.flatMap((t) => t.recipes))))];
const lookups = new Set();
for (const id of allIds) {
  const s = skillsDb[id];
  if (s?.itemId) lookups.add(`item:${s.itemId}`); else lookups.add(`spell:${id}`);
  for (const rid of Object.keys(s?.reagents || {})) lookups.add(`item:${rid}`);
}
const todo = [...lookups].filter((k) => !wh[k] || (k.startsWith("item:") && !("bind" in wh[k])));
if (todo.length) console.log(`Looking up ${todo.length} names on Wowhead…`);
await pool(todo, 4, async (k) => { const [kind, id] = k.split(":"); await wowhead(kind, id); });

const cache = {};
const names = {};
for (const id of allIds) {
  const s = skillsDb[id] || {};
  const item = s.itemId ? wh[`item:${s.itemId}`] : null;
  const spell = wh[`spell:${id}`];
  const info = item || spell || {};
  names[id] = info.name || `#${id}`;
  cache[id] = {
    name: info.name || `#${id}`,
    icon: info.icon || null,
    quality: info.quality ?? null,
    bind: info.bind || null,
    item: s.itemId || null,
    spell: Number(id),
    qty: s.itemAmount || 1,
    level: s.d?.[0] ?? null,
    cat: categorize(pmSkills[id], info.name || ""),
    reagents: Object.entries(s.reagents || {})
      .map(([rid, n]) => [wh[`item:${rid}`]?.name || `#${rid}`, n, Number(rid)])
      .sort((a, b) => b[1] - a[1]),
  };
}

await mkdir(DATA, { recursive: true });
const sortKeys = (o, num) => Object.fromEntries(Object.entries(o).sort(([a], [b]) => (num ? a - b : a.localeCompare(b))));
await writeFile(path.join(DATA, "recipes.json"), JSON.stringify({ region: config.region || "eu", source: "profession-master",
  characters, names: sortKeys(names, true), firstSeen: sortKeys(firstSeen) }, null, 1) + "\n");
await writeFile(path.join(DATA, "recipe-cache.json"), JSON.stringify(sortKeys(cache, true)) + "\n");
await writeFile(WH_CACHE, JSON.stringify(sortKeys(wh)) + "\n");
console.log("Done.");
