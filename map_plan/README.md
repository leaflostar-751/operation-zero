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
