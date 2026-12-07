# GOKU audit suite - what each audit answers, how to run it, what it cannot see

All audits write to `goku/analysis/` (pictures to `goku/analysis/weather/`), append one run to their own ledger
(`*_ledger.json`, never rewritten) and print PASS / WARN / FAIL with the numbers. Run them one after another, not in parallel
(software GL is slow). Game URL for browser audits: `http://localhost:<port>/?oz_debug=1&map=v2`.

| audit | question it answers | needs browser | command |
|---|---|---|---|
| graphics_audit | is the picture rich or flat, is it inside the mobile budget, are the humans proportioned? | yes | `node tools/goku-graphics/graphics_audit.mjs --url <u> --label "<x>"` |
| world_audit | is everything ARRANGED properly: overlaps, trees in buildings / roads / walls / doorways / fountains / park paths / ponds, wall on road, road alignment, bare ground? | no (reads the tile data) | `node tools/goku-graphics/world_audit.mjs --label "<x>"` |
| world_fix | repair what world_audit finds (dry run by default, `--apply` writes tiles, logs every change) | no | `node tools/goku-graphics/world_fix.mjs [--apply]` |
| model_audit | are cars / hero / zombie SYMMETRIC; do vehicles, people and every tree species touch the ground; are trees in the air or buried? | yes | `node tools/goku-graphics/model_audit.mjs --url <u> --label "<x>"` |
| lod_audit | does a house keep its size and shape between the near (HouseKit) and far (CityV2.simpleHouse) builder? | yes | `node tools/goku-graphics/lod_audit.mjs --url <u>` |
| weather_audit | how does every weather x time of day LOOK (luma, contrast, visibility), is the temperature physically sensible, which kinds of surface actually respond to rain / wind / heat? | yes | `node tools/goku-graphics/weather_audit.mjs --url <u>` |

## How each one avoids lying
- world_audit / world_fix share `worldgeo.mjs` (oriented rectangles, separating-axis depth, compound-wall rectangle, entrance zones).
  Footprints alone are NOT enough: a house also owns its plot wall (1.9 m), its portico and its gate approach (lesson L8), and a park owns
  the paths, plaza, fountains and benches that the game generates (lesson L15). A new check is first run on known-bad data and must FAIL there.
- model_audit has a self-test: a deliberately lopsided box must score low, a symmetric one high. If the self-test fails, ignore the run.
  Tree contact uses the game's own ray test; `checked` must be > 0 or the run proves nothing (lesson L12).
- weather_audit reports `consoleErrors` and measures the whole matrix at one fixed place; hide the player and the partner first.
- Every verdict line carries its numbers. A WARN is a thing to look at in the contact sheet, a FAIL is a thing to fix.

## GOKU F35 runs this suite itself (`oz` skill)
The same audits are commands typed into GOKU F35 (`tools/goku-f35/oz_qa.py`; installed by `tools/goku-upgrade/INSTALL_GOKU_F35.cmd`):
`oz selftest`, `oz audit world|model|lod|weather|collider|graphics`, `oz verify` (independent Python re-check of the tile data), `oz loop` (all of them, with memory),
`oz next`, `oz gaps`, `oz fix world [apply confirm]` (goku/<id> branches only), `oz look <png>`, `oz compare <a> <b>`, `oz report`.
Reports go to `<GOKU>/reports/oz/OZ_REPORT_<stamp>.md`, memory to `<GOKU>/memory/oz_runs.jsonl`. The browser audits need Node + Playwright + a running game
(cloud workflow `.github/workflows/goku-oz.yml`), the light ones run on a 4 GB laptop. See lessons L16-L18.

## What the suite still cannot see (write these next, in this order)
1. ~~Collision coverage~~ exists: `collider_audit.mjs` fires real Rapier rays at the plot walls of a sample of houses (OZ-037). Still to extend: every other visible solid (fences, hedges, balconies, gate leaves), cars at speed (tunnelling).
2. Texel density / UV stretch, z-fighting and flicker (needs two frames), shadow acne, LOD pop distance.
3. Facade detail: windows, shutters, stains and wall variation (edge density per wall crop, not per picture).
4. Whether a face, a hand or a car "looks real" - only a person or a reference photo comparison can say that.
