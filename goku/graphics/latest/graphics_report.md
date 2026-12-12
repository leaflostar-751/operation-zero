# GOKU graphics audit - run 8: final lap OZ-033

commit d780211, tier LOW, 2026-12-06T02:20:06.458Z

| marker | verdict | entropy | dominant | edges | contrast | vs previous run |
|---|---|---|---|---|---|---|
| hero_full | PASS | 3.95 | 0.21 | 0.1481 | 45.3 | edges better (0.1351 -> 0.1481), contrast better |
| hero_face | PASS | 4.17 | 0.217 | 0.1582 | 49.7 | edges better (0.1564 -> 0.1582), contrast = |
| zombie_close | WARN (contrast <45 (washed out)) | 3.37 | 0.261 | 0.1008 | 40.5 | edges WORSE (0.1505 -> 0.1008), contrast WORSE |
| cars_lot | PASS | 4.06 | 0.228 | 0.1595 | 45.1 | edges better (0.1581 -> 0.1595), contrast WORSE |
| park_wide | WARN (contrast <45 (washed out)) | 3.92 | 0.282 | 0.1323 | 43.6 | edges = (0.1323 -> 0.1323), contrast WORSE |
| avenue_far | WARN (contrast <45 (washed out)) | 4.31 | 0.23 | 0.1768 | 36.4 | edges WORSE (0.1796 -> 0.1768), contrast WORSE |
| avenue_house_L | WARN (contrast <45 (washed out)) | 4.1 | 0.247 | 0.1959 | 36.5 | edges WORSE (0.1982 -> 0.1959), contrast WORSE |
| avenue_house_R | PASS | 4.53 | 0.247 | 0.2276 | 46 | edges better (0.2265 -> 0.2276), contrast better |

Budget at the avenue marker (mobile): 137 draw calls (limit 150) OK, 221111 triangles (limit 300000) OK; previous run 137 calls / 223163 tris (=)

Hero proportions: hips at 0.516 of height (real adults ~0.52), head bone at 0.892 (~0.88) -> OK; fallback rig: true
Hero mesh: 22 visible meshes, 23913 triangles; zombie (near): n/a

Next focus (worst first):
1. WARN avenue_far: contrast <45 (washed out)
2. WARN avenue_house_L: contrast <45 (washed out)
3. WARN zombie_close: contrast <45 (washed out)
4. WARN park_wide: contrast <45 (washed out)
5. humans are procedural (hero.glb / zombie.glb / animations missing): this is the ceiling for how real people can look

Missing optional real assets (28): characters/animations/crouch-walk.fbx, characters/animations/crouch-walk.glb, characters/animations/crouch.fbx, characters/animations/crouch.glb, characters/animations/crouch_walk.fbx, characters/animations/crouch_walk.glb, characters/animations/fall.fbx, characters/animations/fall.glb, characters/animations/idle.fbx, characters/animations/idle.glb, characters/animations/jump.fbx, characters/animations/jump.glb ...

Not measured: whether faces/bodies look like real people. Open contact_sheet.jpg and judge; the numbers above only catch flat, empty or over-budget scenes.