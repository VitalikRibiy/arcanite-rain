# Arcanite Rain · Арканітовий дощ

The Blacksmithing recipes of **Illuminat Beerserker** (WoW Forever, EU PvP, Armorsmith),
on one small page in Ukrainian and English, with "Order" buttons that lead to Discord.

**Where the recipes come from:** the Profession Master
addon. When you open your Blacksmithing window it records every known recipe; WoW
saves that to disk when you log out or type `/reload`. A small job on your PC then
uploads the list to GitHub, and GitHub rebuilds the page. No Blizzard API keys needed.

```
WoW + addon ──(logout / /reload)──▶ ProfessionMaster.lua
   ▶ scripts/auto-sync.mjs (every 5 min, only when the file changed)
   ▶ git push data/ ──▶ GitHub Action builds the page ──▶ GitHub Pages link
```

Only your own characters' professions are exported. The addon's file also holds
guildmates' data; that is never read out or uploaded.

## Files

| Path | What it is |
| --- | --- |
| `config.json` | Title, character, professions, Discord ID |
| `local.json` | Your WoW folder (stays on your PC, not uploaded) |
| `translations/uk.json` | Ukrainian names (English name → Ukrainian) |
| `scripts/import-addon.mjs` | Reads the addon's file → `data/` (names, quality, icons from Wowhead) |
| `scripts/build.mjs` + `page.html` | Builds `site/index.html` |
| `scripts/auto-sync.mjs` | Import + push when the addon's file changed |
| `scripts/install-autosync.ps1` | Registers the 5-minute Windows task |

## Setup (once)

1. Make a public GitHub repo, push this folder to it.
2. Repo **Settings → Pages → Source: GitHub Actions**.
3. In this folder: `powershell -ExecutionPolicy Bypass -File scripts\install-autosync.ps1`

## Updating

- Learned a new recipe? Open the Blacksmithing window, then `/reload` or log out.
  Within ~5 minutes the page shows it with a **НОВЕ / NEW** badge (for 14 days).
- By hand: `node scripts/auto-sync.mjs --force`
- Something wrong? See `auto-sync.log`.

## config.json

| Key | Meaning |
| --- | --- |
| `title` | `{ "en": …, "uk": … }` |
| `professions` | Profession IDs to show. `164` = Blacksmithing |
| `discord.userId` | Your Discord user ID (17–20 digits); turns on the Order buttons |
| `characters` | Full two-part names, plus an optional `specialization` label |

New recipe names without a Ukrainian translation show in English; `node scripts/build.mjs`
lists them so they can be added to `translations/uk.json`.
