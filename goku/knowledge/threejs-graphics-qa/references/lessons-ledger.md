# Lessons ledger (append only; newest at the bottom)

Each lesson: what was seen -> root cause -> fix -> measured effect -> what to do next time. Numbers are from
`goku/graphics_ledger.json` (LOW tier, 8 fixed markers, software GL, 2026-12-04).

## L1 - The LOW tier has no colour grade, so everything looked washed out
- Seen: contrast 34-44 at 7 of 8 markers; the scene looked flat on exactly the tier phones and 4 GB laptops use.
- Cause: the grade (contrast, saturation, tint) lives in the post-processing pass; LOW turns post-processing off.
- Fix: replace Three.js `CustomToneMapping` with ACES + a gentle S-curve + saturation + split tone, so the grade runs
  inside the normal material shaders (zero extra passes / draw calls). Tiers with post keep plain ACES (no double grade).
- Effect: cars_lot 40.6 -> 45.2, avenue_house_R 42.0 -> 45.4, hero_full 44.2 -> 45.0 (zombie_close 41.6 -> 48.7..61.1, see L6); passing markers 1 -> 5 of 8.
- Confirmed on GitHub's own runner with the real production build (vite build + real Rapier): same 5 PASS / 3 WARN, 138 draw calls.
- Next time: when a tier lacks a feature, look for the cheap place inside the existing shader to put it.

## L2 - A contrast number can go up for the wrong reason
- Seen: a linear contrast curve `(c-0.17)*1.18+0.17` gave better numbers but turned dark gear and zombie legs into
  pure black blocks. Switching to an S-curve in gamma space lowered the number first (every marker "WORSE"), then a
  stronger S-curve (0.30 -> 0.55) brought it back without crushing detail.
- Rule: contrast (standard deviation of luminance) rewards crushed shadows. Never keep a fix on the number alone;
  open the picture. Darks must keep detail (no pure black on albedo you can read).

## L3 - Flat ground at eye level
- Seen: the lawn was one colour; the plaza was a plain cream disc.
- Cause: texture detail normalised away and only a 90 m wavelength mottle; plaza was vertex colour only.
- Fix: shader variation at 3 m / 80 cm / 15 cm scales with a distance fade (so it never shimmers), warm dry vs cool lush
  patches, dusty olive instead of neon; paving joints + per-slab tone on the thin path layers only (y < 12 cm).
- Next time: real surfaces vary at three scales; check eye-level shots, not the top-down map.

## L4 - Albedo that is too bright blows out under a strong sun
- Seen: avenue concrete (albedo 0.62) read as a pale smear.
- Fix: tint 22 % darker (0xc6c4be). Keep road/wall albedo roughly 0.25-0.55 for sunlit surfaces.

## L5 - "Black" gear is unreadable when backlit
- Seen: the plate carrier (0x17191c) was a black rectangle on the chest; goggles sat over the eyes (black bar).
- Fix: plates 0x3e4439, coyote pouches 0x6b5f47 with flaps, goggles pushed up on the helmet; zombie clothes x0.72.
- Rule: no readable gear below albedo about 0.2; a dark colour needs a lighter second tone next to it.

## L6 - Audit artefacts that look like bugs (do not "fix" the game for these)
- Grey wedge at the bottom of avenue_far = first-person rifle viewmodel through the detached debug camera
  (a raycast from that pixel hits only the median grass).
- The partner (GOKU) walks into the zombie close-up: hide it for that marker.
- Draw calls/triangles vary by 1-2 calls and ~1-9k tris run to run: treat < 3 % as noise.
- zombie_close moves with the zombie (same code gave contrast 61.1 locally and 48.7 on CI): trust it only for large changes; average several runs before claiming a gain there.

## L7 - Honest ceiling
- Proportions are right (hips 0.516, head bone 0.892, 7.8 heads) but the humans are built from primitives. Better faces,
  hands and clothing folds need a real model (hero.glb + animations). Until the owner picks a licence-safe source,
  GOKU must say "stylised procedural" and never "looks real".

## Open items the audit still flags
- avenue_far 36.6, avenue_house_L 36.7, park_wide 43.8 are under the contrast flag (bright, evenly lit daylight scenes).
  Candidates, one at a time: ambient/IBL strength on LOW, tree-canopy undersides, a second shadow tone, wall albedo.
- Horde scene is still over budget (217 draw calls, ~458k triangles; shadow pass ~175k).
- Walls are flat plaster; minor lanes have no parked cars or lamps; palms/ashoka use card leaves.

## L8 - An audit must model everything the game BUILDS, not just the footprint
- Seen: world_audit said "0 trees in buildings" while two trees stood inside a 1.9 m compound wall and three under a portico balcony.
  Found only because the in-game ray test reported them 1.9-2.07 m and 3.58 m "below" their own foot.
- Fix: `compoundRect` + `entranceZones` in worldgeo.mjs; trees on a wall line / in a door path / garage forecourt / gate approach are now findings.
  Result: 448 walls dropped (open plot, flag b[8]) where they cut a neighbour, 144 entrance trees removed.
- Rule: when a ray test disagrees with the data audit, the data audit is incomplete. Fix the audit first.

## L9 - Two builders for one object drift apart
- Seen: near houses come from HouseKit (L0), far ones from CityV2.simpleHouse (L1). The plot wall existed twice (heights 2.0 vs 1.9, one gate 0.2 m
  apart, different colours), and the "open plot" flag only reached one of them. A classic portico poked 0.9 m through its own front wall.
- Fix: flag passed to both builders; portico depth 3.0 -> 1.85. `lod_audit.mjs` now compares L0 / L1 / L2 bounding boxes per house type.
- Rule: any rule applied to a house must be applied in every LOD builder; run lod_audit after touching either.

## L10 - Streaming that waits for the player to move hides new data
- Seen: after a teleport (or respawn) the new tile loaded but its trees, lamps and parked cars stayed missing until the player walked 4 m.
- Fix: a tile that arrives invalidates the refresh gate (`_tf = 1e9`).
- Rule: gate expensive refreshes on "focus moved OR new data arrived", never on movement alone.

## L11 - Raised surfaces: ground is not y = 0
- Seen: 22 of 150 sampled avenue trees sat 0.16 m inside the 15 cm median / paved footpath.
- Fix: per-tree base height from the road cross-section (median |d| < 2.6 m; footpath hw-0.2 .. hw+2.6 on non-highway roads).
- Rule: ground-contact tests must use the real surface under the foot; planting height comes from the data, not a constant.

## L12 - A silent empty audit is the worst audit
- Seen: OzDebug `trees()` returned 0 trees on the v2 map, so the old tree audit "passed" while checking nothing.
- Fix: v2 trees read from the instanced pools; audits print `checked` and the run is invalid when it is 0.

## L13 - Whole systems can be dead without a single error
- Seen: weather only touched sky, fog, light and ONE ground material. Rain never wetted walls, roads or cars, trees never moved in wind,
  there was no temperature, and on the v2 map the street lamps never lit at night (WeatherSystem looked for `city.lampMat`, which v2 does not have).
- Fix: temperature model (season x hour x weather), `CityV2.setClimate` (wet surfaces, tree sway), vehicle wetness, `PropPools.setNight`
  (glowing lens + light pools). weather_audit now has `wet:<surface>`, `wind:trees`, `nightLamps`, `tempRange`, `rainCools` checks.
- Rule: for every input a system exposes (wind, wet, heat, night) measure which things change when it changes. A thing that never changes is a gap.

## L14 - Wetness must not fight other writers of material.color
- Seen: grass looked frosted at 15:00 in rain (wet env-reflection x2.4 under a low sun); the infection tint also writes skin colour.
- Fix: wetness strengths per surface kind (roads shine, walls darken, grass hardly changes); characters excluded until they get a separate wet uniform.

## L15 - The game builds things the data never mentions (parks, lanes)
- Seen: after every data audit passed, the in-game ray test still put one mango 0.67 m "below" its foot. The ground under it was a fountain basin:
  `CityProps.parkPlan` builds a ring path, cross paths, a plaza, two fountains, benches and lamps, none of which exist in the tile files.
  World audit then showed 53 trees in fountains (4), on park paths (45), on benches / lamps (3) and on the plaza (1).
- Fix: `worldgeo.parkFeatures` mirrors parkPlan; world_audit `treeInParkFeature` + `treeInPondWater`; world_fix removes them (42696 -> 42643 trees).
  The new check FAILED on the old data (53) and passes on the new (0): a new check is proven on data that is known to be bad before it is trusted.
- Rule: list every generator in the game (parkPlan, lane generator, roadProps) and give each its mirror in worldgeo. Minor lanes are still unmirrored (backlog G-09).

## L16 - The agent must do the work itself, or the report is not acceptable
- Seen: audits were written and run by Claude and reported as "GOKU can do it". The owner's GOKU F35 had never been given them, so asking GOKU to do the same still failed.
- Fix: the audits became a skill inside GOKU F35 (`oz_qa.py`, hooked into `brain/task_agent.py try_handle`). Proof is taken through GOKU's own router (`oz selftest`, `oz loop`), not by running the scripts by hand.
- Rule: a capability counts only when the agent answers it from its own keyboard door and the receipt shows it. Separate "I did it" from "GOKU did it" in every report.

## L17 - An upgrade tool and a patch fight each other unless the upgrade knows the patch
- Seen: re-running the upgrade replaced the hooked `task_agent.py` every time (hook lost, backup spam), and the first installer silently skipped the add-on because its files were not beside it.
- Fix: `goku_upgrade.without_addon()` strips the hook before comparing, `ADDON_FILES` are not "obsolete", installer searches both folders and prints a loud warning when the add-on is missing; the add-on re-checks `oz selftest` after patching.
- Rule: every patch to a vendor file needs (1) a marker line, (2) an idempotent installer, (3) an upgrade tool that normalises the marker away, (4) a proof run twice with 0 changes on the second run.

## L18 - An independent checker must be independent
- Seen: a verifier that reuses the audit's own code can only agree with it. `oz verify` re-implements the world checks in Python and was run on the OLD faulty data first: it found exactly the same counts as the JS audit.
- Rule: a second opinion is a second implementation, proven on data that is known to be bad.

## L19 - A self-test that only runs on the developer's machine is not a self-test
- Seen: the first GitHub run of GOKU's oz loop showed `selftest:symmetry-detects-a-lopsided-box` as WARN "skipped: Failed to resolve module specifier 'three'". The audit page used `import('three')`, which works in the local harness (import map) but not in a production build.
- Fix: the lopsided box is built from the car's own classes (clone a mesh, hand-made 12-triangle geometry); no import. Re-run: PASS (99.84% -> 97.96%, hotspot 0.1 m from the box).
- Rule: run every audit once in the real CI environment and read its WARNs for "skipped"; a skipped self-test means the run proves nothing.

## L20 - Night is two problems: how bright the dark is, and what is lit in it
- Seen: 5 of 6 night pictures under mean luma 20 and not one window lit (v2 houses had no emissive pass at all). Raising ambient alone would only grey the scene.
- Fix: a per-window switch-on threshold stored in a 1-byte vertex attribute (`aLit`) so one shared material lights its own windows (no extra draw call, no extra light); WeatherSystem sets the share of lit windows from dusk and hour (55% evening, 20% at 03:00). Ambient floor and overcast-night fill raised a little; daytime values untouched.
- Rule: when a thing must change with a global input (night), give the data a per-instance switch instead of a new mesh. A new check (`nightWindows`) was proven on the old code first: FAIL there, PASS now.

## L21 - Test what STOPS you, not what you can see
- Seen: the plot walls were arranged correctly (world_audit PASS) and drawn, but had no collider at all: 0 of 332 Rapier rays were stopped. Nothing in the old audits could notice, because they all looked at geometry.
- Fix: `collider_audit.mjs` shoots real physics rays at the walls from outside. Wall colliders are 0.5 m thick from the outer face inward (a fast car cannot cross 0.2 m in one 60 Hz step), added after props were laid out so nothing already placed moved.
- Rule: every visible solid needs a physics proof. The audit's own self-test first failed on its own flaw (ray started inside the new collider); fix the test, keep the failed run in the ledger.

## L22 - A better sky can lower the contrast number
- Seen: sky gradient 2.4 -> 3.4 made the sky a visible deep blue (more real) but the avenue contrast went 36.7 -> 35.3 and cars_lot 45.0 -> 42.8: a bright pale sky counts as "contrast" against grey ground. A flat S-curve 0.72 gave +1.5 but darkened the storm night (19.2 -> 16.8).
- Fix: keep the sky (picture better), make the S-curve strength depend on brightness (0.50 in the darks, 0.74 in the mids and highs), revert the sun-intensity test (highlights moved 3 levels only).
- Rule: change one lever at a time and write the cost of each next to its gain; when the number does not move, report that, and look for the real cause (here: the materials themselves are all in luma 130-190).

## L23 - Same code, other machine, other answer: read the first CI run of every new audit
- Seen: collider_audit gave 332/332 solid and 12/12 gates open here, but only 202/368 (54.9%) and 7/12 on GitHub. The GOKU summary line was cut at 200 characters, so the per-side numbers were not even visible.
- Cause (proved in a 10-line test): a Rapier collider that was inserted a moment ago is invisible to castRay until the next world step (`before null, afterInsert null, afterSync 4 m`). On a slow runner a step comes every few hundred ms, so the audit asked inside that gap and got "nothing there" for walls and house bodies that exist. It is a test-timing problem, not a game bug (the game steps every frame).
- Fix: the audit calls `world.updateSceneQueries()` before it asks; text of the verdicts shortened so the numbers fit in GOKU's summary; `--throttle N` flag added for slow-machine tests (it did NOT reproduce the gap here: CPU throttling does not slow the render loop enough).
- Rule: after the first CI run of a new audit, compare its numbers with the local run before trusting either; a green workflow only means the script ran.
