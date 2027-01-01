# GOKU gap report - graphics, arrangement, symmetry, weather (lap OZ-033, 2026-12-06)

Question from the owner: *can GOKU tell if things are symmetric, properly arranged, whether trees are in the air or on the ground,
how everything behaves with temperature / weather - and where is detail still missing?*

Answer: **yes for the first four, with numbers; for "missing detail" GOKU can list it and measure some of it, but cannot judge "looks real".**
Every line below says how it is known: MEASURED (an audit printed it), SEEN (visible in a picture, no audit number), CODE (read in the source),
NEEDS REFERENCE (cannot be judged without a real photo or asset).

## 1. What GOKU can now measure (the audit suite)

| question | audit | result now |
|---|---|---|
| Is it symmetric? | model_audit (voxel mirror test, self-tested with a lopsided box) | 10 of 11 cars 98-99.9%, bike 95.9%, hero 99.96%, zombie 99.98%; **sprint-r 94.7% WARN** |
| Is it arranged properly? | world_audit + world_fix (shared geometry in worldgeo.mjs) | 0 building overlaps, 0 on road / kerb / canal / park, 0 trees on road / in building / canal / pond / on plot wall / in doorway / in fountain / on park path; **walls and entrances included** |
| Are trees in the air or on the ground? | model_audit tree ray test (the game's own ray) + species base depth | 5 places, 478 trees ray-tested, **0 floating, 0 sunk** after this lap's fix; 7 species have the root flare 20-41 cm deep (WARN band) |
| Do far and near houses match? | lod_audit | 4 of 6 types PASS; **crest_modern +0.86 m, west_row +0.91 m taller at far LOD (WARN)** |
| How does weather x time x temperature look? | weather_audit (36 pictures + computed temperatures) | daylight PASS everywhere; temperature 4.9 C winter dawn - 42.2 C summer 15:00; rain cools 29.3 -> 22.2 C; lamps 0 by day / 3.2 at night |
| Which surfaces respond to rain / wind? | weather_audit response table | walls, roads, ground, vehicles 100%; tree shader reads wind; **people 0 of 41 (FAIL)**, props 2 of 35 (WARN) |
| Is the picture rich and inside budget? | graphics_audit | avenue marker 137 draw calls (limit 150), 221k triangles (limit 300k); 4 views under contrast 45 (WARN) |

## 2. Fixed in the last laps (before -> after, same audit)

| what | before | after | how it was proven |
|---|---|---|---|
| building overlaps | 1847 pairs | 0 | world_audit |
| compound walls that cut a neighbour / road | 448 / 1 | walls dropped on those plots (open plots) | world_audit houseInsidePlotWall, plotWallOnRoad |
| trees in house doorways / gate approach | 144 | 0 (removed) | world_audit treeInEntrance |
| trees on park paths, in fountains, on benches, on plaza | 53 | 0 (removed) | world_audit treeInParkFeature **failed on old data, passes on new** |
| trees sunk in the raised median / footpath (avenues) | 22 of 150 sampled | 0 (per-tree base height) | model_audit tree ray test |
| spawn-park mango standing IN a fountain | -0.67 m | gone, 85 trees checked, 0 findings | ray test in the running game |
| trees missing after teleport until the player walked 4 m | present | tile arrival resets the refresh gate | in-game tree count after a far teleport |
| portico poking 0.9 m through its own wall | 3.0 m deep | 1.85 m | lod_audit + picture |
| no temperature at all | none | season x hour x weather model, HUD in C | weather_audit tempRange / tempDailyCycle / rainCools |
| rain did nothing to walls, roads, cars; trees ignored wind | 0% | 100% of walls, roads, ground, vehicles; tree sway | weather_audit wet:* and wind:trees |
| v2 street lamps never lit at night | dead | glowing lens + light pool | weather_audit nightLamps + night picture |
| plot walls: hero, cars, zombies walk through them | 0 of 332 rays stopped | 332 of 332 stopped, 12 of 12 gates open (0.5 m thick colliders, no extra draw call) | collider_audit wallsSolid FAIL -> PASS (own selftest PASS) |
| people in rain: 0 of 41 materials changed (the only audit FAIL) | dry | 38 of 41 change (clothes 16% darker and glossier, skin env only) | weather_audit wet:people FAIL -> PASS |
| nights: 5 of 6 pictures under luma 20, not one window lit | rain 12.6, storm 11.3, 0 lit panes | storm 19.2, rain 21.4, clear 31.2; 20850 window-pane vertices, 55% on in the evening, 20% at 03:00 (no extra draw call) | weather_audit nightPlayable + new nightWindows (FAIL on old code, PASS now) |

## 3. Open gaps (backlog = `goku/improvement_backlog.json`, one item per lap)

| # | gap | how known |
|---|---|---|
| G-01 | Humans are procedural primitives (22 meshes, 24k triangles, no real GLB, 28 optional animation files missing). Highest ceiling on "looks real". | MEASURED + SEEN. **Needs owner: a real GLB or approval to find a CC0 one.** |
| G-02 | ~~Nights too dark and no lit windows~~ **improved in lap OZ-035**: 1 of 6 night cells under luma 20 (storm 19.2), windows light up (see section 2). Left: no light spill on the street, near and far houses light different panes | MEASURED |
| G-03 | LOW tier (the target tier) has no weather colour grade; only sky, fog and light respond | CODE |
| G-04 | ~~Plot walls not solid~~ **fixed in OZ-037** for the 2167 walled houses (0 of 332 -> 332 of 332 wall rays stopped on a 12-house sample). Left: other fences, hedges, gate leaves, balconies; no test with a car at speed | MEASURED |
| G-05 | crest_modern / west_row far version ~0.9 m taller than near | MEASURED |
| G-06 | PARTLY FIXED (OZ-036): people now get wet (wet:people FAIL -> PASS, 38 of 41 materials). STILL OPEN: breath vapour in cold, heat shimmer, puddles, rain splashes | MEASURED + CODE |
| G-07 | Ground-floor "black voids" and flat plaster walls in daylight pictures (cause not yet proven) | SEEN |
| G-08 | 34% of built-up 50 m cells are bare; only 69.4% of buildings face their road | MEASURED |
| G-09 | Minor lanes (< 5.5 m) have no lamps and no parked cars; audits cannot see them yet | CODE |
| G-10 | Real-life street furniture missing: wires / poles / transformers, billboards, zebra crossings, speed bumps, bus stops, laundry, planters, fences | NEEDS REFERENCE. **Needs owner: 5-10 reference photos.** |
| G-11 | Terrain is flat (y = 0 everywhere) | CODE |
| G-12 | Horde scene 217 draw calls / ~458k triangles (older measurement, mobile budget 150 / 300k) | MEASURED (old) |
| G-13 | Contrast under 45: avenue_far 36.4, avenue_house_L 36.5, zombie_close 40.5, park_wide 43.6 | MEASURED |
| G-14 | Seven tree species root flare 20-41 cm deep | MEASURED |
| G-15 | Audits still not written: texel density, z-fighting / flicker, shadow acne, LOD pop distance (collider coverage exists since OZ-037: `collider_audit.mjs`) | - |
| G-16 | Vehicle interiors, building interiors | CODE |
| G-17 | Scheduled goku-qa workflow on main fails at "Publish reports". Cause (CI log run 47579268680): main is BEHIND the reports branch ("game: new file is 10, old was 11"); the data-loss guard is correct. | MEASURED (CI log). **Needs owner: approve merging PR #12 into main.** |
| G-18 | Real-GPU FPS on the owner's phone / 4 GB laptop never measured (sandbox GL is software) | NOT MEASURABLE here. **Needs owner: one FPS line from his device.** |
| G-19 | sprint-r car 94.7% symmetric | MEASURED |
| G-20 | Park plans are generated by the game; audits must keep mirroring `CityProps.parkPlan` | watch |
| G-21 | GOKU F35 is not yet installed on the owner's real laptop (proven only on a simulated laptop) | MEASURED (simulation). **Needs owner: double-click `INSTALL_GOKU_F35.cmd`, send the receipt.** |
| G-22 | Full F35 brain is not in the cloud (public repo cannot hold it); only the `oz` skill runs there (`goku-oz.yml`) | CODE. **Needs owner: a private GitHub repo, or "keep oz only".** |

## 4. What GOKU cannot judge (honest limits)

- Whether a face, a body, a car or a street **looks real**. The numbers catch flat, empty, over-budget or mis-placed things; a person or a reference photo has to judge beauty.
- Anything on a real GPU: FPS, thermal throttling, real shader compile time. Sandbox GL is software; draw calls and triangles are valid, FPS is not.
- Minor lanes and anything else the game generates that no audit mirrors yet (lesson L15).
- Anything that needs a real-life reference the owner has not supplied (G-10).

## 4b. What GOKU F35 does ITSELF now (the `oz` skill, lap OZ-034)

The owner's rule: a report is not acceptable until GOKU itself can do these things, not Claude. So the audits above are wrapped in a skill inside
GOKU F35 (`tools/goku-f35/oz_qa.py`, hooked into `brain/task_agent.py` by `install_oz_addon.py`). Typed into GOKU's own keyboard door:

| owner asked | GOKU command | proof (through GOKU's router, not by hand) |
|---|---|---|
| are houses / trees / roads arranged properly | `oz audit world` + `oz verify` (own Python re-check of the tile data) | Python verifier equals the JS audit exactly on old faulty data (1847 overlaps, 600 trees in houses, 53 in park features, 11 on roads, 1 house on road) and on current data (0) |
| symmetry, trees in the air / on the ground, LOD, weather | `oz audit model` / `lod` / `weather` / `graphics` (or `oz loop` for all) | `oz loop` ran world, verify, model, lod, weather, graphics in 264 s: 16/2/0, 39/8/0, 4/2/0, 15/2/1, 4/4/0 (PASS/WARN/FAIL) |
| remember and improve over time | `memory/oz_runs.jsonl`, `oz next` (first open backlog item GOKU may do itself) | before/after deltas kept between runs |
| fix what is wrong | `oz fix world apply confirm` (only on a `goku/<id>` branch) | planted faults: overlap 1->0, tree in house 1->0, tree in fountain 1->0; refused on a non-goku branch |
| compare the picture with a reference | `oz look <png>`, `oz compare <a.png> <b.png>` | agrees with the JS picture audit on 8 screenshots (entropy +-0.02, edges +-0.002, contrast +-0.5) |
| is GOKU itself honest | `oz selftest` | 11/11: planted overlap, tree in house, tree in fountain, tree on road, house on road and a blurred picture are all caught |

Installing it: `tools/goku-upgrade/INSTALL_GOKU_F35.cmd` replaces the old GOKU code (backup zip beside the folder), never overwrites learning data
(1208 of 1208 files byte-identical afterwards on the simulated laptop), runs twice with no change, re-places the oz hook if a later upgrade replaced it.

Limits (honest): GOKU's own 0.5B model cannot write Three.js code, so only deterministic data repairs are automatic; code and art changes still need
the online free model chain or a person. Browser audits need Node + Playwright + a running game: cloud, not the 4 GB laptop (laptop runs
`oz audit world`, `verify`, `look`, `compare`, `gaps`, `next`). `oz compare` is pixel statistics; real ground-level reference photos are still missing (G-10).

## 5. How the improvement loop runs from here

1. Take the first backlog item with `status: open` and `needs_owner: false`.
2. Reproduce it with the audit named in `metric`; save the before number.
3. Fix one cause on a `goku/<id>` branch, re-run the same audit, keep the change only if the number improves and no other audit gets worse.
4. Write the lesson in `references/lessons-ledger.md`, set the item to `done` with before/after, regenerate `improvement_backlog.json`.
5. Items with `needs_owner: true` are shown to the owner as ONE question at a time.
