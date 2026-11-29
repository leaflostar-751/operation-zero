# Redwater City — map skeleton (M1, plan only)

Top-down plan of the new, larger map. **The game does not use it yet**; the owner has to approve it first.

- `skeleton.json` — roads, canal centreline, parks, landmarks in local metres (x east, z north, origin = west end of the traced strip).
- `render_plan.py` — draws `plan_full.png` from `skeleton.json` (`python3 render_plan.py out.png`; needs numpy, scipy, Pillow).
- `plan_full.png`, `plan_west.png`, `plan_crestview_south.png` — the renders.

## How accurate is it (be honest)
- Source: 11 owner screenshots of an aerial map, used as a **layout reference only** (no imagery or textures are copied).
- Scale from each screenshot's scale bar, position from its centre coordinates. Checked by drawing the traced lines back on four screenshots: highway, rail crossing, oval park, pond and Market Road land within about 10-20 m.
- Screenshot 5 had no coordinates: its position/scale is an ESTIMATE (about +-100 m). The Crestview Estates avenue grid is a guess from the wide view.
- The dense fill (West Quarter / Old Quarter lanes and houses, villa plots, trees) is **procedural**, not traced.
- All names are fictional. No religious building of any kind (project rule OZ-019).

## Size
About 7 km x 3 km. The current game map is 1.1 km x 0.7 km, so this needs tiles + instancing + LOD (Step 4 performance) before it can be switched on.

## v2 — natural, detailed generator (M1b)
After the owner said the first plan looked empty and artificial, the screenshots were studied again (trees, building sizes, roof items, lane shape, palettes, fields) — see `analysis.json`.

- `v2/gen_world.py` — builds the world data from `skeleton.json` + the analysis numbers: ~18.8k buildings (floors, roof colour, stair-head rooms, water tanks, solar arrays, clutter), ~41.7k trees/bushes, lanes, plots (built / scrub / ploughed), 700+ field patches, farm clusters, canal tree belts. Seeded, 2.6 s.
- `v2/render_detail.py` — draws satellite-style views from that data (`python3 gen_world.py && python3 render_detail.py`): shadows toward the north-west like the screenshots, vehicles on the highway, rooftop details.
- `v2/overview.png`, `v2/detail_*.png` — results.

Checked by drawing the same place at the same scale next to the original screenshot (3 refinement rounds). **Honest result:** much closer in density, darkness, shadows, tree belts and rooftop vocabulary, but still cleaner and more regular than the real town; at very high zoom (0.16 m/px) houses are plain boxes. The real 3D look will come from detailed house/tree models in the game (Step 4 / M2), this plan only fixes layout and density.
The same data (buildings, trees, lanes) is what the game will later instance in 3D tiles.

## v3 - roadside trees, hard rules, measured road widths (OZ-020 round 3)
Why: the owner pointed out that road trees were symmetric (a mirrored double row on every road), fitted in some places and not in others
(trunks on asphalt or inside houses), while the screenshots show irregular, mostly one-sided belts.

What was measured (see `analysis_roads.json`, proxies from the screenshots, not surveys):
- highway verge: left and right side are independent (L/R correlation 0.23 and -0.04); trees on both sides along only 0-11 % of the length; one dense belt (~17 m thick, cover 56 % in the first 3 m) beside open scrub; runs 10-30 m, gaps 36-220 m
- road widths: west highway ~10.5 m (generator had 30 m), ring highway ~17.5 m, Crestview avenues divided with a planted median holding a row of small trees, streets ~8 m; Crestview roads are pale grey
- bugs found while comparing: Oval Avenue vertices were out of order and the avenue ran through the oval park; the river overpass was a 70x40 m slab; the canal bank was a wide sand strip; Crestview density was a solid carpet

New files (all in `v2/`):
- `road_spec.py` width/median per road (one place for generator, masks, renderer, trees)
- `world_masks.py` 1 m masks: asphalt, shoulder, buildings, water, footpaths + signed clearance
- `roadside_trees.py A|B|C` three selectable tree styles on one engine + the hard rules for every tree (trunk never on asphalt/shoulder/footpath, never in a building or water, crown <= 45 % over asphalt, lane mouths open); nudge or drop
  - A image-fitted natural (per-side independent runs, clumps, ~15 % gaps)  B planned avenue (near-regular, staggered)  C lush groves (dense belts, double rows)
- `audit_trees.py` counts violations (GOKU can run it): before 3586 of 41571 trees bad (8.6 %), now 0 for A, B and C
- renderer: `WORLD_PKL=world_v2_A.pkl ROADS=natural python3 render_detail.py deliver` (irregular road width +-7 %, edge wobble, gravel shoulders, footpath runs, junction flares, repair patches, medians); `ROADS=flat` draws the old roads; `render_detail.py boxes spec.json outdir` renders any boxes

Run: `python3 gen_world.py && python3 roadside_trees.py A && python3 audit_trees.py world_v2_A.pkl`  (B and C the same way).
Still different from the screenshots: Crestview houses are smaller and more regular than the real large 2-3 floor houses, roundabouts and split avenues are not drawn, the old quarter is more regular. Owner has not chosen a tree style.

## v4 - road network repair (OZ-021)
The owner saw roads that "do not attach naturally" and junk pieces. `v2/network.py audit` now measures this instead of someone pointing at each place:
- only 11 of 58 road ends joined another road; roads overlapped (V6a, S2a, B1w/B1e), the ring highway had a 170 deg hairpin, the Crestview grid ended in open space, 458 field-track pieces (59 km) floated unconnected, 41 buildings stood on asphalt
- `v2/fix_skeleton.py` (run once, data repair in skeleton.json): duplicates removed, West/East Ring Avenues added, grid avenues end on boundary roads, overshoots trimmed, short ends extended to the road they should join; `gen_world.py` joins Crestview Boulevard to the ring highway and drops the hairpin vertex; field tracks are now continuous lattice lines
- `v2/network.py fix`: extends lane ends to asphalt, deletes track pieces that reach no road, buildings on asphalt, lanes through buildings/water
- `v2/network_markup.py world.pkl prefix`: top-down pictures with problems marked; `network_report.json` has before/after numbers
- renderer: dead-end streets get a turning bulb; Crestview lanes and the oval ring are pale concrete like the screenshots
Pipeline: `python3 gen_world.py && python3 network.py fix world_v2.pkl world_v2.pkl && python3 roadside_trees.py A && python3 audit_trees.py world_v2_A.pkl`
Not done: houses are still box types with the same footprints, trees are still two kinds (round crown, bush), cars are the 5 game cars.

