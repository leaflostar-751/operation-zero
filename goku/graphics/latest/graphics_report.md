# GOKU graphics audit - run 7: OZ-032 final: all fixes, regression PASS

commit 4543f6f, tier LOW, 2026-12-04T12:44:28.034Z

| marker | verdict | entropy | dominant | edges | contrast | vs previous run |
|---|---|---|---|---|---|---|
| hero_full | PASS | 3.85 | 0.213 | 0.1351 | 45 | edges WORSE (0.1357 -> 0.1351), contrast WORSE |
| hero_face | PASS | 4.16 | 0.217 | 0.1564 | 49.7 | edges better (0.1559 -> 0.1564), contrast = |
| zombie_close | PASS | 4.17 | 0.216 | 0.1505 | 61.1 | edges WORSE (0.1657 -> 0.1505), contrast better |
| cars_lot | PASS | 4.05 | 0.232 | 0.1581 | 45.2 | edges better (0.158 -> 0.1581), contrast = |
| park_wide | WARN (contrast <45 (washed out)) | 3.93 | 0.279 | 0.1323 | 43.8 | edges better (0.1319 -> 0.1323), contrast better |
| avenue_far | WARN (contrast <45 (washed out)) | 4.34 | 0.226 | 0.1796 | 36.6 | edges better (0.179 -> 0.1796), contrast = |
| avenue_house_L | WARN (contrast <45 (washed out)) | 4.1 | 0.249 | 0.1982 | 36.7 | edges WORSE (0.1984 -> 0.1982), contrast WORSE |
| avenue_house_R | PASS | 4.48 | 0.25 | 0.2265 | 45.4 | edges better (0.2262 -> 0.2265), contrast WORSE |

Budget at the avenue marker (mobile): 137 draw calls (limit 150) OK, 223163 triangles (limit 300000) OK; previous run 138 calls / 231933 tris (better)

Hero proportions: hips at 0.516 of height (real adults ~0.52), head bone at 0.892 (~0.88) -> OK; fallback rig: true
Hero mesh: 22 visible meshes, 23913 triangles; zombie (near): n/a

Next focus (worst first):
1. WARN avenue_far: contrast <45 (washed out)
2. WARN avenue_house_L: contrast <45 (washed out)
3. WARN park_wide: contrast <45 (washed out)
4. humans are procedural (hero.glb / zombie.glb / animations missing): this is the ceiling for how real people can look

Missing optional real assets (28): characters/animations/crouch-walk.fbx, characters/animations/crouch-walk.glb, characters/animations/crouch.fbx, characters/animations/crouch.glb, characters/animations/crouch_walk.fbx, characters/animations/crouch_walk.glb, characters/animations/fall.fbx, characters/animations/fall.glb, characters/animations/idle.fbx, characters/animations/idle.glb, characters/animations/jump.fbx, characters/animations/jump.glb ...

Not measured: whether faces/bodies look like real people. Open contact_sheet.jpg and judge; the numbers above only catch flat, empty or over-budget scenes.