# GOKU graphics audit - run 1: baseline: PR#11 build, before graphics fixes

commit deddc8f, 2026-12-04T04:50:29.064Z

| marker | verdict | entropy | dominant | edges | contrast | vs previous run |
|---|---|---|---|---|---|---|
| hero_full | WARN (contrast <45 (washed out)) | 3.25 | 0.318 | 0.1208 | 44.2 | first time seen |
| hero_face | PASS | 3.67 | 0.298 | 0.1502 | 50.1 | first time seen |
| zombie_close | WARN (contrast <45 (washed out)) | 3.85 | 0.277 | 0.11 | 41.6 | first time seen |
| cars_lot | WARN (contrast <45 (washed out)) | 3.81 | 0.327 | 0.1466 | 40.6 | first time seen |
| park_wide | WARN (contrast <45 (washed out)) | 3.63 | 0.284 | 0.123 | 41.9 | first time seen |
| avenue_far | WARN (contrast <45 (washed out)) | 4.08 | 0.229 | 0.1664 | 36.3 | first time seen |
| avenue_house_L | WARN (contrast <45 (washed out)) | 3.91 | 0.259 | 0.1665 | 34.3 | first time seen |
| avenue_house_R | WARN (contrast <45 (washed out)) | 4.24 | 0.306 | 0.2063 | 42 | first time seen |

Budget at the avenue marker (mobile): 135 draw calls (limit 150) OK, 222515 triangles (limit 300000) OK

Hero proportions: hips at 0.516 of height (real adults ~0.52), head bone at 0.892 (~0.88) -> OK; fallback rig: true
Hero mesh: 21 visible meshes, 23589 triangles; zombie (near): n/a

Missing optional real assets (28): characters/animations/crouch-walk.fbx, characters/animations/crouch-walk.glb, characters/animations/crouch.fbx, characters/animations/crouch.glb, characters/animations/crouch_walk.fbx, characters/animations/crouch_walk.glb, characters/animations/fall.fbx, characters/animations/fall.glb, characters/animations/idle.fbx, characters/animations/idle.glb, characters/animations/jump.fbx, characters/animations/jump.glb ...

Not measured: whether faces/bodies look like real people. Open contact_sheet.jpg and judge; the numbers above only catch flat, empty or over-budget scenes.