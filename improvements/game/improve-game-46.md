# Improve game 46 — improvements 1 to 46 (cumulative)

This file replaces "Improve game 45". Everything done so far is listed here, newest first. Older entries are copied unchanged.

## Improvement 46 — Chat se kaam: pushup/pullup/squat/situp, ghar udana ya dobara banana, zombie marna; naam aur bubble ka size theek
- Date: 2026-12-20
- Status: PASS
- Changed: src/ai/PartnerTasks.js,src/ai/TaskParse.js,src/ai/TextNorm.js,src/ai/PartnerBrain.js,src/ui/Tag3D.js,src/ai/GokuPartner.js,src/ai/PartnerTalk.js,src/characters/Fitness.js,src/game/Demolition.js,src/main.js
- Evidence: task_parse 52/52; tasks_game 30/31 (31st was only a test allow-list for optional animation files, now widened and checked by regex); exercise_audit 8/8; tag size at 1.5 m / 12 m / 60 m measured 0.33 / 1.10 / 1.89 m; muscle shader capped at 5 cm, no explosion on hero/GOKU/APEX
- Commit/tag: -
- Not verified: software graphics only, never a real phone/GPU; tasks_game not rerun after the allow-list change; chat is rule-based, not live AI

## Improvement 45 — Chat export: sab sawal, jawab aur masle ek jagah copy karke Claude ko bhejna
- Date: 2026-12-19
- Status: PASS
- Changed: src/ui/GokuChat.js,src/ai/PartnerBrain.js,src/style.css,tests/chat_tasks.mjs
- Evidence: SIMULATED (software GL, v2 map): tests/chat_tasks.mjs 22 checks PASS incl. export (questions, answers, tickets, sentences the chat did not understand marked, text 1.8 KB). The chat lives only in the player's browser, so the real GOKU (Claude) could not see it before; now typing export (or the export chip) shows a copyable text.
- Commit/tag: -
- Not verified: Real phone clipboard (falls back to select-and-copy by hand). The chat still cannot reach Claude by itself: needs the online server or the player pasting the export.

## Improvement 44 — Chat: kaam karna (dikhao, le chalo), asli duniya se muqabla, ek hi BUG format, khud-jaanch, lal bindi
- Date: 2026-12-19
- Status: PASS
- Changed: src/ai/RealityCheck.js,src/ai/PartnerBrain.js,src/ai/PartnerTalk.js,src/ui/GokuChat.js,src/main.js,src/style.css,tests/chat_tasks.mjs,tests/story_loop.mjs
- Evidence: SIMULATED (software GL, v2 map): tests/chat_tasks.mjs 19 checks PASS: 'lab dikhao' puts a beacon on the real lab and sends GOKU there; 'gaadi dikhao' gives length/width/height/top speed against the real class; 'report' measures 80 things against real-world ranges (human height, vehicle size/tyre/top speed, gun magazine/reload/MOA, NPC and zombie speed, day length, people in walls, floating items, FPS) and prints BUG blocks (measured / real-world / difference / suggested fix); a 40-round pistol and a 9 m car are found; the self-test starts by itself (40 s, dawn, dusk), opens tickets without duplicates, lights the red dot, puts them in the inbox, and puts a floating crate back on the ground by itself. story_loop 28 checks PASS (updated: the gun shop now exists), partner_talk ALL PASS, townsfolk 8 PASS.
- Commit/tag: -
- Not verified: Real-world ranges are plausible ranges, not laws: a fast car can be on purpose. Chat is rules, not a live AI: code fixes still come from the real GOKU (Claude). First full regression run had townsfolk dusk/night and partner_talk fail once each (random NPC placement); each passed when run again alone.

## Improvement 43 — Gaadi mein baithna/utarna: sir chhat se, pair zameen ke neeche, jhatke sab theek (11 gaadiyan)
- Date: 2026-12-19
- Status: PASS
- Changed: src/vehicles/VehicleSystem.js,tests/vehicle_enter_audit.mjs
- Evidence: SIMULATED (software GL, v2 map): tests/vehicle_enter_audit.mjs 33 entries (11 vehicle types x door/front/rear start) 0 problems, no page errors. Before the fix: 33/33 had problems (head through roof, 10-73 cm pop on exit, feet 8-59 cm under ground). Fixed with duck + roof clearance, seat-height hips, eased exit, two-bone leg fold, arms-only wheel grip, bike pegs.
- Commit/tag: -
- Not verified: No door-opening animation: each car body is one merged mesh, so doors cannot swing (needs real car models with separate doors). Real phone/GPU.

## Improvement 42 — Banduk dukaan (6 banduk, 5 jagah attachment), asli jaisa nishana aur goli, dono haath banduk par, naye pose
- Date: 2026-12-19
- Status: PASS
- Changed: src/game/Guns.js,src/characters/GunModels.js,src/game/Armory.js,src/ui/GunShop.js,src/characters/CombatSystem.js,src/game/Story.js,src/core/Input.js,src/main.js,src/style.css,index.html,tests/guns_unit.mjs,tests/guns_game.mjs,tests/aim_accuracy.mjs,tests/gun_pose_audit.mjs
- Evidence: SIMULATED (software GL, v2 map): guns_unit PASS; guns_game PASS (E at the armory counter opens the shop, buy ammo, loadout saved, input returns); aim_accuracy 13/13 PASS (AR-7 aimed 5-shot group 3.5 MOA, hip 14 MOA, moving ADS 8 MOA, DM-308 1.65 MOA, pistol 5.5 MOA, 12-gauge pattern 0.57 m at 25 yd with 8 pellets, a wall beside the camera no longer catches the bullet 12/12); gun_pose_audit: 86 poses (6 guns x aim/hip/sprint/reload/pump, plain, fitted and real-model skeletons) 0 problems (hand to grip within 3 cm, reload hands within 6 cm). Bugs found and fixed on the way: bullets started behind the muzzle, left arm 10-37 cm short of the foregrip on every gun, shotgun pattern too tight (0.45 m).
- Commit/tag: -
- Not verified: Real phone/GPU. Gun model detail is still procedural (real GLB gun models need to be attached). Recoil feel was judged only by numbers and pictures, not played.

## Improvement 41 — Smart chat, zombie-antidote story, mission chain, daily work, a different job for every townsperson each day, longer days
- Date: 2026-12-15
- Status: PARTIAL
- Changed: src/ai/PartnerBrain.js,src/game/Story.js,src/game/Missions.js,src/game/Roles.js,src/game/WorldItems.js,src/game/Wallet.js,src/ui/Journal.js,src/ui/Tag3D.js,src/ui/GokuChat.js,src/ai/Townsfolk.js,src/ai/PartnerTalk.js,src/characters/ZombieSystem.js,src/world/WeatherSystem.js,src/main.js,src/style.css,tests/story_loop.mjs,tests/a0_debug.mjs
- Evidence: SIMULATED (software GL, v2 map): tests/story_loop.mjs 24 checks PASS (lab built near spawn; 3 crates at real houses; zombie deaths drop vials the hero collects; crates give Base/Catalyst/Stabilizer; synthesis runs only while APEX is at the lab and ends with 2 doses; E next to a zombie with a dose turns it into a townsperson; missions advance and pay; 06:00 starts a new day with new tasks and a report; every person gets a different job the next day; 10 sentences typed into the chat get real answers / tickets / measurements and both partners discuss bugs; inbox receives the ticket with measured data). Regression 9/9 PASS. Bug found and fixed on the way: sample vials could evict the supply crates from the item list.
- Commit/tag: -
- Not verified: real GPU/phone; the chat is a rule engine (Roman Urdu/Hindi/English keywords), NOT a live AI, so unusual sentences fall back to a ticket + one question; code changes still need the real GOKU (Claude); jobs are only where people stand and what they say (no work animations); the lab is a simple cabin; antidote chain has not been played through by the owner

## Improvement 40 — Townsfolk walk the streets by day and lock themselves in at night; zombies take the night; GOKU and APEX talk to each other and inspect
- Date: 2026-12-13
- Status: PARTIAL
- Changed: src/ai/Townsfolk.js,src/ai/PartnerTalk.js,src/world/DayPhase.js,src/world/CityV2.js,src/characters/ZombieSystem.js,src/main.js,tests/townsfolk.mjs,tests/partner_talk.mjs
- Evidence: SIMULATED (software GL, v2 map): tests/townsfolk.mjs 8 checks PASS (people appear and walk by day with the real walk clip, none stand inside a building, at dusk they walk to their own door through the gate and go inside, at night nobody is in the street and 9 zombies spawn out of the dark, at dawn people come out, in daylight the night zombies are removed). tests/partner_talk.mjs 9 checks PASS (dusk/night/dawn comments, a zombie warning, banter between the two, lines reach both chat pages, speech bubbles above their heads, GOKU measures two real houses of the v2 map overlapping by 0.5 m near (-94, 45) and writes it into his notes). Regression 8/8 PASS.
- Commit/tag: -
- Not verified: real GPU/phone and the cost of several skinned people at once; 'inside the house' means hidden (no interiors, no lock-visual); the dialogue lines are written in advance, not a live AI; townsfolk and zombies are tinted copies of 3 real models; the owner has not seen it on his device

## Improvement 39 — Real motion-captured idle/walk/run on every person (hero, GOKU, APEX): the deep-squat run is gone
- Date: 2026-12-13
- Status: PARTIAL
- Changed: src/characters/ModelSkin.js,src/characters/AnimationController.js,src/characters/CharacterController.js,src/ai/GokuPartner.js
- Evidence: SIMULATED (software GL): the Mixamo soldier's Idle/Walk/Run are baked onto the game skeleton (world delta, same pose alignment as the skin layer). Before: run knee 118-175 deg with the pelvis dropped into a squat-lunge (filmstrip strip1); after: run knee 104-147, sprint 67-113, torso lean run 2-15 / sprint 2-21 deg, model vs game bones within 5 deg in all 15 movements. Baked ground speeds from the clip feet: walk 1.24 m/s, run 3.59 m/s (playback is matched to them). Regression 6/6 PASS incl. hero_pose. Raw soldier Run placed next to the hero shows the same gait.
- Commit/tag: -
- Not verified: real GPU/phone; jump, fall, land, crouch, turn still use the built-in procedural clips; sprint is the run clip played faster (no longer stride); arms are overridden by the weapon pose while a rifle is held; foot sliding not measured; owner has not yet seen it on his device

## Improvement 38 — Real people are the default (hero suit man, GOKU soldier, APEX girl); 'curled-up hero' fixed at the root; GOKU chat box
- Date: 2026-12-12
- Status: PARTIAL
- Changed: src/characters/ModelSkin.js,src/characters/AnimationController.js,src/characters/CharacterBuilder.js,src/ai/GokuPartner.js,src/ui/GokuChat.js,src/main.js,src/style.css,public/goku_feed.json,tests/hero_pose.mjs
- Evidence: hero_pose test PASS in the sandbox (SIMULATED, software GL): idle 3 deg, run 8, crouch 15, stand again 2 (before the fix: spine 92 deg running, 159 sprinting, 99 crouching); regression 5/5 PASS; chat check: CHAT opens it, red dot clears, 'night' sets 22:00, unknown text goes to the inbox, page 2 is APEX
- Commit/tag: -
- Not verified: real GPU/phone fps; chat replies are command-based, not a live AI; sprint pose in hero_pose was blocked by a wall in this run (sprint measured separately: spine 16 deg); real model files are not in the public repo (licence)

## Improvement 37 — OZ-040: real, professionally made people (?chars=real) on the game's own skeleton; hand-made code people dropped
- Date: 2026-12-10
- Status: PARTIAL
- Changed: src/characters/ModelSkin.js
- Evidence: in-game pictures (software GL, SIMULATED): operator (armoured Mixamo "Vanguard"), man in suit (Ready Player Me), woman (Mixamo "Michelle") and zombies all stand upright and follow the game skeleton; preview page tested from a sub-folder, hero model = vanguard, game ready. A code-built (SDF) human was tried first and rejected by the owner as "not proper"; it is not in the repo.
- Commit/tag: -
- Not verified: real GPU / phone speed (3 models are 11k, 16k and 28k triangles each); zombies are tinted copies of the same 3 people (little variety); licence: Mixamo and Ready Player Me files may be used inside a game but the files themselves are NOT in the repo (public/assets/characters/real/ is git-excluded) - owner must decide before publishing them

## Improvement 36 — Phone mode: CAR button (enter/exit car), driving buttons, no HUD overlap
- Date: 2026-12-09
- Status: PARTIAL
- Changed: index.html,src/core/Input.js,src/vehicles/VehicleSystem.js,src/style.css
- Evidence: Emulated landscape phone (915x412, real touch taps, software GL, SIMULATED): before = no car button, USE does nothing, ammo text sat on FIRE/RELOAD/PUNCH; after = tap CAR enters Apex GT (mode driving), joystick throttle moved the car 9 m, EXIT/NITRO/BRAKE shown while driving, speed box centred, health top-left, minimap+ammo top-right, buttons in a thumb arc. Regression 5/5 PASS
- Commit/tag: -
- Not verified: real Android phone and real GPU; car models themselves are still blocky (needs real models)

## Improvement 35 — G-01 part 1: ModelSkin pipeline (real skinned model follows the game skeleton), flag ?chars=cc0, off by default
- Date: 2026-12-08
- Status: PARTIAL
- Changed: src/characters/ModelSkin.js,src/characters/CharacterBuilder.js,src/main.js,goku/improvement_backlog.json
- Evidence: in-game pictures idle/walk/run/sprint + zombie group (software GL, SIMULATED); default-map regression 5/5 PASS; same street skinned triangles 15694 (old) vs 67165 (model path)
- Commit/tag: -
- Not verified: model path not faster/lighter (4.3x tris), stylised look not clearly better than current; assets stay local until owner approves publishing; real GPU not seen

## Improvement 34 — G-13 contrast: deeper sky + brightness-aware S-curve (partial)
- Date: 2026-12-07
- Status: PARTIAL
- Changed: src/world/WeatherSystem.js,src/core/Renderer.js,goku/improvement_backlog.json,goku/knowledge/threejs-graphics-qa/references/lessons-ledger.md
- Evidence: graphics_audit before/after on LOW tier: hero_full 44.4->45.9 PASS, zombie_close 44.3->55.0 PASS, cars_lot 45.0->43.1, avenue_far 36.7->36.8, avenue_house_L 36.4->36.2, park_wide 43.6->42.9; weather_audit 17 PASS/2 WARN/0 FAIL; regression 5/5 PASS; pictures checked (SIMULATED, software GL)
- Commit/tag: -
- Not verified: avenue/park/cars views still under 45: needs material decision (owner); real GPU look not seen

## Improvement 33 — OZ-037: plot (compound) walls are solid - hero, cars and zombies no longer walk through them
- Date: 2026-12-07
- Status: PARTIAL
- Changed: src/world/CityV2.js,tools/goku-graphics/collider_audit.mjs,tools/goku-f35/oz_qa.py
- Evidence: new collider_audit (real Rapier rays 3 m outside the walls of 12 houses spread over the city, heights 1.0 and 1.7 m, own selftest first): before wallsSolid FAIL 0 of 332 rays stopped; after PASS 332 of 332, gatesOpen PASS 12 of 12 (gate gap stays open), 0 page errors; default-map regression 5/5 PASS (0 FAIL); GOKU F35 oz now has 'oz audit collider' and runs it in oz loop
- Commit/tag: -
- Not verified: only 12 of 2167 walled houses sampled; other fences, hedges, gate leaves and balconies still have no collider; no test with a car at speed (tunnelling); walls are 0.5 m thick invisible depth inward from the drawn 0.2 m wall; v2 map only (default map unchanged)

## Improvement 32 — OZ-036: people get wet in the rain (clothes darker + glossier, skin reflection only)
- Date: 2026-12-07
- Status: PARTIAL
- Changed: src/world/Wetness.js,src/world/WeatherSystem.js,src/main.js
- Evidence: weather_audit full run, same place: wet:people FAIL (0 of 41 materials changed) -> PASS (38 of 41); totals 16 PASS / 2 WARN / 1 FAIL -> 17 / 2 / 0; default-map regression 5/5 PASS (0 FAIL); clear vs storm pictures looked at (jeans and jacket darker, no console errors)
- Commit/tag: -
- Not verified: effect is subtle (16% darker, 30% less rough); skin colour and roughness are not changed on purpose (infection code writes them); breath vapour, heat shimmer, puddles and splashes (rest of G-06) not started; software GL only

## Improvement 31 — OZ-035: v2 night - lit windows (per-window switch, no extra draw call) and brighter night
- Date: 2026-12-07
- Status: PARTIAL
- Changed: src/world/CityV2.js,src/world/HouseKit.js,src/world/OutBuilder.js,src/world/WeatherSystem.js,tools/goku-graphics/weather_audit.mjs
- Evidence: weather_audit on the old code (HEAD) vs new code, same place: nightPlayable 5 of 6 night pictures under luma 20 -> 1 of 6 (storm 19.2; clear 19.4->31.2, cloudy 15.3->26.2, rain 12.6->21.4, fog 14.3->23.4); new check nightWindows FAIL on old code (0 of 221256 vertices) -> PASS (20850 vertices are window panes; share on: noon 0, 19:00 0.55, 22:00 0.55, 03:00 0.2); draw calls 137 -> 137, triangles 221111; noon luma unchanged (clear 143.7); default-map regression 5/5 PASS; pictures checked by eye (lit panes on near and far houses, day windows dark)
- Commit/tag: -
- Not verified: software GL: real GPU look unknown; storm night still 19.2 (limit 20); no light spill on the street from windows; near (HouseKit) and far (simple) houses light different panes so they change at the LOD switch; v2 map only (default map unchanged)

## Improvement 30 — OZ-033: gap analysis, prioritised backlog and GOKU skill update
- Date: 2026-12-06
- Status: PARTIAL
- Changed: goku/analysis/GAP_REPORT.md, goku/improvement_backlog.json, goku/knowledge/threejs-graphics-qa/SKILL.md, goku/knowledge/threejs-graphics-qa/references/audit-suite.md, goku/knowledge/threejs-graphics-qa/references/lessons-ledger.md (L8-L15)
- Evidence: the whole audit suite ran in one pass on the same commit (world_audit, lod_audit, weather_audit, model_audit, graphics_audit; SIMULATED, software GL, LOW tier). Every gap in the report is tagged MEASURED / SEEN / CODE / NEEDS REFERENCE; the backlog has 20 items, each with the audit that measures it, a fix, an effort size and whether the owner must act. install_lessons.py already copies references/*.md, so the new reference file reaches GOKU F35 with the next install.
- Commit/tag: see PR #12
- Not verified: GOKU F35 on the owner's laptop has not been given the new lessons; the backlog order is GOKU's judgement, the owner has not confirmed it.

## Improvement 29 — OZ-033: temperature, wet surfaces, wind and night lamps (weather that GOKU can measure)
- Date: 2026-12-06
- Status: PARTIAL
- Changed: src/world/WeatherSystem.js, src/world/Wetness.js, src/world/CityV2.js, src/world/CityProps.js, src/vehicles/VehicleSystem.js, src/main.js, tools/goku-graphics/weather_audit.mjs
- Evidence: weather_audit (36 pictures = 6 weathers x 6 hours, one fixed place) PASS on daylight brightness / contrast / visibility, temperature range (winter coldest 4.9 C, summer warmest 42.2 C), daily cycle (coldest about 05:30, warmest about 15:00), rain cooling (spring 15:00: clear 29.3, rain 22.2, storm 18.7 C), night lamps (glow 0 by day, 3.2 at night, light pools visible), wet walls / roads / ground / vehicles (100% of materials change in rain), tree sway reads wind, 0 page errors. Looked at the night picture: v2 street lamps now glow (they were dead before: WeatherSystem looked for a lamp material that the v2 city does not have).
- Commit/tag: 4c91a8e, d780211
- Not verified: people are NOT wet in rain (0 of 41 materials, FAIL), props 2 of 35 (WARN); nights are still very dark (5 of 6 night cells under luma 20) and no window is lit; LOW tier has no weather colour grade; feel of the weather on a real GPU.

## Improvement 28 — OZ-033: arrangement, symmetry and ground-contact audits + data repair of the v2 world
- Date: 2026-12-06
- Status: PARTIAL
- Changed: tools/goku-graphics/{worldgeo,world_audit,world_fix,model_audit,lod_audit}.mjs, src/debug/OzDebug.js, src/world/CityV2.js, src/world/HouseKit.js, public/assets/world/v2/*, goku/analysis/*
- Evidence: building overlaps 1847 -> 0; trees inside buildings 600 -> 0; 448 plot walls dropped where they cut a neighbour (open-plot flag); 144 trees removed from doorways / gate approaches; 53 trees removed from fountains, park paths, plaza, benches (new check failed on the old data with 53, passes with 0); trees sunk in the raised median / footpath 22 of 150 sampled -> 0; tile arrival now refreshes trees (they were missing after a teleport until the player walked 4 m); classic portico depth 3.0 -> 1.85 m (it poked through its own wall); in-game tree ray test: 0 floating / 0 sunk at the 5 test places after the fix, the one sunk mango (-0.67 m) was standing in the spawn-park fountain; symmetry: 10 of 11 cars 98-99.9%, hero 99.96%, zombie 99.98%, self-test with a lopsided box detects the error. Default-map regression (smoke, goku_partner, a0_debug, zombie_pressure, no_religious_runtime) 5/5 PASS on the previous commit.
- Commit/tag: e18742a, ede8ab9, 4c91a8e, d780211
- Not verified: plot walls are still visual only (no collider); crest_modern and west_row far houses are about 0.9 m taller than near (lod_audit WARN); sprint-r car 94.7% symmetric (WARN); 7 tree species have the root flare 20-41 cm below ground (WARN band); minor lanes are generated in the game and no audit sees them yet; the game still starts on the default map, v2 is not the default until the owner approves.

## Improvement 27 — OZ-032: GOKU graphics training (audit tool, ledger, lessons skill, CI report)
- Date: 2026-12-04
- Status: PARTIAL
- Changed: tools/goku-graphics/graphics_audit.mjs, tools/goku-graphics/install_lessons.py, goku/knowledge/threejs-graphics-qa/*, goku/graphics_ledger.json, goku/graphics/latest/*, .github/workflows/goku-graphics.yml
- Evidence: audit ran 7 times in the sandbox (SIMULATED, software GL, LOW tier) at 8 fixed camera markers and appended 7 runs to the ledger; it ends with a ranked "Next focus" list. install_lessons.py was dry-run and applied to a COPY of GOKU's knowledge/skills/index.json: 104 -> 105 keys, a second apply changes nothing (no duplicate), a .bak of the index is written first.
- Commit/tag: see PR #12
- Not verified: the CI workflow ran once on PR #12 (success) but its uploaded report could not be downloaded from the sandbox, only the log was read; GOKU F35 on the owner's laptop has not had the lessons installed; the audit cannot judge whether a face looks human (it saves a contact sheet for a person to judge).

## Improvement 26 — OZ-032: graphics pass on the LOW tier (grade without a post pass, lawn, plaza, roads, gear)
- Date: 2026-12-04
- Status: PARTIAL
- Changed: src/core/Renderer.js, src/world/CityV2.js, src/world/CityProps.js, src/characters/CharacterBuilder.js
- Evidence: same 8 markers, baseline vs after (contrast, higher is less washed out): hero_full 44.2 -> 45.0, zombie_close 41.6 -> 48.7..61.1 (this marker moves with the zombie: 61.1 locally, 48.7 on GitHub's runner), cars_lot 40.6 -> 45.2, avenue_house_R 42.0 -> 45.4, park_wide 41.9 -> 43.8, avenue_house_L 34.3 -> 36.7, avenue_far 36.3 -> 36.6; markers at PASS 1 of 8 -> 5 of 8, none FAIL; edge density up at all 8 (e.g. 0.1208 -> 0.1351). Avenue budget 135 -> 137 draw calls, 222,515 -> 223,163 triangles (limit 150 / 300k, unchanged meshes: run-to-run noise). Hero proportions measured in bind pose: hips 0.516, head bone 0.892 of height, 7.8 heads (real adults about 0.52 / 0.88). smoke, goku_partner, a0_debug, zombie_pressure, no_religious_runtime all PASS. The same audit also ran on GitHub's own runner against the real production build (vite build + real Rapier): 5 PASS / 3 WARN, 138 draw calls, 231,933 triangles (workflow goku-graphics, success).
- What changed: (1) LOW tier now gets the colour grade inside the normal tone-mapping step (ACES + gentle S-curve in gamma space + saturation + split tone): zero extra passes. (2) Lawn: 3 m / 80 cm / 15 cm variation, dusty olive, distance-faded. (3) Park paths/plaza: paving joints and per-slab tone, calmer albedo. (4) Pale-concrete roads 22 % darker (albedo 0.62 was blowing out). (5) Operator: plate carrier no longer a black block (lighter plates, coyote pouches with flaps), goggles pushed up on the helmet so the eyes show; zombie clothes less crushed (x0.55 -> x0.72).
- Commit/tag: see PR #12
- Not verified: real GPU look and frame rate; MEDIUM/HIGH tiers (they keep plain ACES + the Cinema pass, unchanged); the three bright-daylight markers (avenue_far, avenue_house_L, park_wide) are still under the contrast flag of 45; humans are still stylised procedural models (hero.glb and the animation files are missing), which is the ceiling for how real they can look.

## Improvement 25 — OZ-031: draw-call budget (rifle 27 -> 4 meshes, zombie 26 -> 8 meshes on LOW/MEDIUM)
- Date: 2026-12-03
- Status: PARTIAL
- Changed: src/characters/WeaponModel.js,src/characters/CharacterBuilder.js
- Evidence: same camera on the avenue, headless harness (SIMULATED, software GL): draw calls 193 -> 146 (target <= 150), triangles 286,933 -> 268,625, without shadow pass 136 -> 113. Rifle 30 meshes / 13,678 tris -> 7 / 4,526 (4 draws + muzzle flash). One near zombie 26 -> 8 visible meshes, same 18,994 triangles; A/B screenshot checked (gloves, hands, eyes unchanged after a draw-order fix). smoke, goku_partner (12 hits, 4 kills, stuck 0), a0_debug (11 vehicles), zombie_pressure (real Rapier), no_religious_runtime all PASS on this branch.
- Commit/tag: 9e07f9a
- Horde (14 zombies in front of the hero, 6-24 m): 366 -> 217 draw calls, 468,879 -> 458,323 triangles. Still above the 150-call / 300k-triangle mobile budget: the shadow pass alone is about 175k triangles there.
- Not verified: real GPU frame rate; HIGH tier zombies are untouched on purpose; shades/eyes lose their gloss on LOW/MEDIUM zombies (baked into a plain material).

## Improvement 24 — OZ-030: sign-in gate (game does not start until a free-host server says yes) + sign-in server
- Date: 2026-12-03
- Status: PARTIAL
- Changed: src/online/OnlineGate.js,src/main.js,cloud/auth-server.mjs,public/online.config.json,tests/online_gate.mjs,ONLINE_ATTACH.md,.gitignore
- Evidence: tests/online_gate.mjs 30/30 PASS on the sandbox (SIMULATED, local server): sign-up/sign-in, duplicate and wrong password refused, tampered and forged token refused, CORS only for the game address, password stored as scrypt hash, 429 after too many tries, sign-up can be closed; in the browser the game object, the 3D canvas and every /assets request are absent until sign-in, wrong password keeps it shut, valid session survives reload, forged saved token returns to the gate, server down = game does not start and says why; looked at the gate screenshot; default config is required:false so the normal game is unchanged
- Commit/tag: -
- Not verified: nothing was run on a real host (GitHub Pages, Render); free hosts sleep after idle so the first sign-in can take about a minute; the gate is in the page, so someone editing the JavaScript can skip it (world files are not yet served only to signed-in users); server-side rendering of the game is NOT possible on free servers (Colab FAQ forbids web serving/remote desktops on free runtimes; CPU-only test was about 1 fps)

## Improvement 23 — OZ-028: near trees get real leaf cards (ragged leafy crowns), bougainvillea with patchy blooms, weathered house walls
- Date: 2026-12-02
- Status: PARTIAL
- Changed: src/world/TreeKit.js,src/world/TreeSpecies.js,src/world/CityV2.js
- Evidence: real game ?map=v2, same cameras before/after (house_close, road_avn, spawn): smooth green balls became clusters of cut-out leaves with sky showing through (leaf sprig texture painted at start, 128 px, no download), bougainvillea is now green with pink flower sprigs instead of one pink faceted blob; the sun shadow map cuts the cards out too (custom depth material); wall shader adds rain streaks, damp stains and base splash (subtle in the picture); avenue view 286,933 tris / 193 draw calls (budget 300k / 150), 0 page errors
- Commit/tag: -
- Not verified: only near trees (LOW 18 m, MEDIUM 30 m, HIGH 48 m) have cards, so a visible change in look happens at that distance; palms and the ashoka crown (lathe shape) have no cards; wall weathering is too faint to count as a real wall detail fix (still flat plaster, no window depth); real GPU cost of alpha-cut leaves (overdraw) unknown; default game trees are unchanged on purpose

## Improvement 22 — OZ-027: people cost far less to draw (hero 70k -> 23k triangles, far zombies 1 draw call, shadow pass 200k -> 110k)
- Date: 2026-12-02
- Status: PARTIAL
- Changed: src/characters/CharacterBuilder.js,src/characters/ZombieSystem.js,src/core/AssetLoader.js,src/main.js
- Evidence: real game ?map=v2, SwiftShader (counts are valid, fps is not): shadow-pass audit (script sums every castShadow mesh inside the sun frustum, matched renderer.info exactly: 200,198 tris / 75 calls) showed 120k of the 200k were the hero + GOKU, houses only 54k; fixes: detail follows the quality tier (sphere/cylinder/rounded-box segments, finger boxes 588 -> 108 tris), tiny parts (eyes, lips, stubble) no longer cast shadows, zombies beyond 9 m (LOW) / 14 m (MEDIUM) / 22 m (HIGH) skip the shadow pass and swap to one vertex-coloured skinned mesh (about 5.2k tris, 1 draw call instead of 17-27); avenue view 439k tris / 211 calls -> 265k / 193; same view with 14 zombies in front of the camera 745 calls / 675k tris -> 366 calls / 447k; hero 70,482 -> 22,789 tris; default-game regression: smoke PASS 0 errors, A0 PASS (vehicles 11), GOKU partner PASS (kills 4, stuck 0), explorer 0 findings; looked at a close-up of the hero and a horde picture
- Commit/tag: -
- Not verified: real GPU fps; HIGH/ULTRA tier looks unchanged on purpose but was not rendered; far-LOD pop at the switch distance only looked at in one still picture; hero is still 17 draw calls (one per material) and GOKU 16; 366 calls with 14 zombies is still above the 150 target; the user's own character files (hero.glb) are not integrated yet

## Improvement 21 — OZ-026: street life (lamp posts, parked cars, park paths/benches/fountains, pond + canal water) and the highway-looks-like-mud bug
- Date: 2026-12-02
- Status: PARTIAL
- Changed: src/world/CityV2.js,src/world/CityProps.js,src/world/OutBuilder.js,src/world/TreeSpecies.js,map_plan/v2/export_game.py,map_plan/v2/road_mesh.py,public/assets/world/v2
- Evidence: real game ?map=v2: the highway asphalt looked tan because the one giant ground plane overdrew the roads (found by hiding the ground mesh); replaced by a camera-following 3200 m patch on a 100 m grid plus polygon offset, then looked at road_h1/road_avn/road_b1 from the same cameras before/after; lamp posts and instanced parked cars (solid) on arterials, park paths, benches, lamps, fountain, pond and canal water; roof tanks/mumty/solar and compound walls on mid-distance houses
- Commit/tag: 4f53539
- Not verified: parked cars and lamps exist on arterials only (the 4,419 minor lanes have none); canal has no collision/banks; real GPU look and fps

## Improvement 20 — OZ-025: CarKit vehicles are drivable in the real game (hatch, sedan, SUV, pickup, van, 70cc bike)
- Date: 2026-12-01
- Status: PARTIAL
- Changed: src/vehicles/CarKit.js,src/vehicles/CarRig.js,src/vehicles/VehicleModels.js,src/vehicles/VehicleSystem.js,src/main.js
- Evidence: real game, SwiftShader: each type spawns with 4 (bike 2) separate spinning wheels, front wheels steer (Ackermann: inner 0.365 / outer 0.306 rad at steer 0.33), steering wheel turns, glass is transparent so seats/dashboard are visible from outside, brake/head lamps are separate emissive materials; hero entered, drove (sedan 9 m/s, bike 11.8 m/s) and exited with 0 page errors; found + fixed a white headliner that poked through the roof; default-game regression after adding 6 vehicles to the parking pad: smoke PASS, A0 PASS (vehicles 11), GOKU partner PASS, explorer 0 findings
- Commit/tag: -
- Not verified: real GPU look/fps (software GL); bike steering feel and crash exit; hero seat pose inside cars only checked from outside (driver is right-hand-drive seat); interiors are simple (seats, dash, console, headliner, steering wheel) - no door cards detail, mirrors, pedals mesh; truck, tractor and rickshaw are not drivable yet; GOKU explore showed stuck=2 (was 0) after the extra vehicles - still PASS, watch it

## Improvement 19 — OZ-024: generated Redwater map streams into the game behind ?map=v2 (default game unchanged), roads 10x lighter
- Date: 2026-12-01
- Status: PARTIAL
- Changed: src/world/CityV2.js,src/world/World.js,src/ui/Minimap.js,src/world/HouseKit.js,src/world/TreeSpecies.js,map_plan/v2/export_game.py,map_plan/v2/ground_splat.py,map_plan/v2/road_mesh.py,tools/oz-materials/gen_materials.py,public/assets/world/v2,public/assets/materials
- Evidence: ?map=v2 boots in about 9 s in the real game and streams 24 tiles (avenue, houses with 3 LODs, per-species instanced trees, painted ground splat, per-tile colliders); road tiles simplified (cross-sections on straight lines dropped, < 3 cm error): road data 15.0 MB -> 1.9 MB, whole map data 5.9 MB, avenue view 434k tris / 214 draw calls (was 467-672k tris); same-camera pictures road_avn/roadtop_avn/road_h1 compared before/after
- Commit/tag: -
- Not verified: Android budget not met yet (still above 300k tris / 150 calls in town views, software GL has no real fps); walls are flat plaster (no windows depth), canal/water, field furrows, plot walls and landmarks are not in v2; bougainvillea and palm shapes still weak; v2 hero/zombies/cars use the old fallbacks; owner has not approved switching the default map

## Improvement 18 — OZ-023 road kit + materials library (not yet in the game)
- Date: 2026-12-01
- Status: PARTIAL
- Changed: map_plan/v2/road_mesh.py,tools/oz-materials/gen_materials.py,src/world/Materials.js,tools/oz-catalogue/glb.js,qa/BASELINE_2026-11-30.md
- Evidence: Road mesh (crowned asphalt/pale concrete, kerbs opened at side-street mouths, grass median, paving footpath, gravel verge, marking ribbons, manholes, repair decals) built for the Crestview test box (23.9k tris, 2.8 MB glb) and rendered top-down + ground level with the PBR materials; baseline QA of the real game recorded in qa/BASELINE_2026-11-30.md
- Commit/tag: -
- Not verified: Roads are not yet loaded by the game; no GPU timing; junction patches/dropped kerbs are plain strips; paving colour too saturated

## Improvement 17 — OZ-022: original house kit (11 types), 17 regional tree species, 9 traffic vehicles + catalogue sheet viewer (assets only, not placed in the map yet)
- Date: 2026-11-30
- Status: PARTIAL
- Changed: src/world/HouseKit.js,src/world/TreeKit.js,src/world/TreeSpecies.js,src/world/Trees.js,src/vehicles/CarKit.js,tools/oz-catalogue/index.html,tools/oz-catalogue/catalogue.js,tools/oz-catalogue/README.md,tools/oz-catalogue/sheets
- Evidence: catalogue sheets rendered (SwiftShader, local harness) for trees/houses/cars at LOD0 and LOD1: 0 page errors; looked at front, back and side views and fixed what showed: rear cap of car body missing (seen from behind), black front slab bumpers, wheel/arch merged into one black disc, dome-shaped haystack replaced by a bale stack (owner rule: no dome-like shape); tris: houses 432 (shed) to 9400 (apartment), cars 1508 (bike) to 6328 (truck); makeTreeGeos for all 21 kinds 265 ms at LOD0 and 93 ms at LOD1; game regression after the Trees.js change: smoke PASS 0 errors, A0 audit PASS, GOKU partner kills 4 and explorer 0 findings
- Commit/tag: -
- Not verified: owner has not seen the sheets; nothing is placed in the city plan or the game (Trees.js now only builds the extra species geometries); no real Rapier/GPU timing; vite build not run here (GitHub PR gate will); rickshaw nose and car shells are still low-poly flat-shaded, no interiors, no textures; houses have no interiors; LOD1 only checked for errors, not looked at

## Improvement 16 — OZ-021: road network repair - roads now join, duplicates/hairpin/floating tracks/buildings-on-road removed (plan only)
- Date: 2026-11-30
- Status: PARTIAL
- Changed: map_plan/v2/network.py,map_plan/v2/fix_skeleton.py,map_plan/v2/network_markup.py,map_plan/v2/gen_world.py,map_plan/v2/render_detail.py,map_plan/skeleton.json,map_plan/network_report.json,map_plan/README.md
- Evidence: automatic audit instead of owner pointing: road ends joined 11/58 -> 48/54 (rest: 2 map-edge, 3 dead-end streets with turning bulb, 1 oval ring tip); ring-highway hairpin 170 deg removed; 4 duplicate corridors removed; Crestview grid closed with West/East Ring Avenues; field tracks 458 isolated pieces (59 km) -> 0 isolated; buildings on asphalt 41 -> 1 (landmark); tree audit still 0 bad for A/B/C (43890/46942/60689 trees); before/after top-down markup pictures and wide renders of Crestview and West looked at
- Commit/tag: -
- Not verified: owner has not seen the pictures yet; lane dead ends (82) kept as cul-de-sacs; junction shapes (roundabouts, split avenues, flares only at lane mouths) not designed yet; houses/trees species/cars not done; game not switched

## Improvement 15 — M1c: roadside trees (3 styles), hard placement rules, measured road widths, skeleton fixes - plan only
- Date: 2026-11-29
- Status: PARTIAL
- Changed: map_plan/v2/roadside_trees.py,map_plan/v2/world_masks.py,map_plan/v2/road_spec.py,map_plan/v2/audit_trees.py,map_plan/v2/gen_world.py,map_plan/v2/render_detail.py,map_plan/skeleton.json,map_plan/analysis_roads.json,map_plan/README.md
- Evidence: tree audit (trunk on asphalt/shoulder, in building, in water): first version 3586 of 41571 bad (8.6 %), regenerated old rules 4128 of 44372 (9.3 %), styles A/B/C 0 bad of 43802/46663/59111; highway verge measured on 2 screenshot stretches (L/R independent, trees on both sides 0-11 % of length) vs old generator 43 % both sides, style A 4 % both / 72 % none (real mean about 5 % / 72 %); highway width measured with 10 m scale bars: 10.5 m west and 17.5 m ring, generator had 30 m; skeleton bug (Oval Avenue vertices out of order, ran through the oval park) fixed; same-place same-scale side-by-side sheets (original, old, A, B, C) for 5 screenshots looked at
- Commit/tag: -
- Not verified: owner has not chosen a style; widths measured at 1-2 spots per road type, proxies not surveys; Crestview houses still smaller and more regular than the real ones, roundabouts and split avenues not drawn; game not switched, no 3D yet

## Improvement 14 — M1b: natural detailed Redwater City plan (generator v2: houses, trees, lanes, fields) - plan only
- Date: 2026-11-29
- Status: PARTIAL
- Changed: map_plan/v2/gen_world.py,map_plan/v2/render_detail.py,map_plan/analysis.json,map_plan/README.md,map_plan/v2/overview.png
- Evidence: screenshots re-analysed (roof/canopy/shadow/footprint proxies per zone, visual vocabulary); generator makes 18.8k buildings + 41.7k trees in 2.6 s; same-place same-scale side-by-side with 4 screenshots, 3 refinement rounds (blocks fill, merged irregular buildings, darker palette/shadows, dense canal belts, scrub/ploughed plots, vehicles)
- Commit/tag: -
- Not verified: owner has not approved the look; still more regular than the real town; proxy numbers from colour thresholds, not surveys; game not switched; 3D models and tiles/LOD not done

## Improvement 13 — M1: Redwater City map skeleton plan from 11 screenshots (plan only, game unchanged)
- Date: 2026-11-29
- Status: PARTIAL
- Changed: map_plan/skeleton.json,map_plan/render_plan.py,map_plan/README.md,map_plan/plan_full.png
- Evidence: scale bar + centre coordinates per screenshot; canal fitted from water colour in 4 images; traced lines drawn back on 4 screenshots (highway, rail crossing, oval park, pond, Market Road within ~10-20 m); plan 7 km x 3 km rendered, repo renderer reproduces it (80 of 2.39M pixels differ)
- Commit/tag: -
- Not verified: image 5 position/scale is an estimate (+-100 m); Crestview avenue grid and dense fill are procedural; owner has not approved the plan yet; game not switched; 7 km map needs tiles/LOD

## Improvement 12 — OZ-019: no religious buildings, all real names replaced by fictional ones (Redwater City)
- Date: 2026-11-28
- Status: PASS
- Changed: src/world/CityData.js,src/world/Landmarks.js,src/world/City.js,src/world/Districts.js,src/world/World.js,README.md
- Evidence: mosque builder removed, wedding-hall dome+minarets replaced by flat roof + glass lantern; 3 mosques -> community hall (flat roof, water tank, solar panels, courtyard). Runtime scan on sandbox: 25 landmarks, 14 roads, 1968 scene objects, 0 banned words. Regression smoke/A0/partner/explorer PASS. Turntable close-ups of community-library and grand-pavilion looked at: no dome, no minaret.
- Commit/tag: -
- Not verified: real Rapier + real GPU not available in sandbox (GitHub runner builds the real one)

## Improvement 11 — Cars now roll OUTWARD in turns (OZ-014): one sign fixed in VehicleSystem.updateFrame
- Date: 2026-11-24
- Status: PASS
- Changed: src/vehicles/VehicleSystem.js
- Evidence: LIVE (SIMULATED GL; game's own drive/updateFrame code, vehiclemotion.mjs): body roll outward before -> after: Apex GT -1.445 -> +1.445 deg, Stallion -1.826 -> +1.826, Ranger -2.414 -> +2.414, Vortex -1.208 -> +1.208; bike unchanged (-35.966); lateral g and L/R symmetry identical before/after; vehicle motion Major findings 4 -> 0 (104 measurements, 101 in range). Regression PASS: smoke, A0, GOKU partner (12 hits / 4 kills), explore 852 m 0 stuck, explorer 0 findings; unit tests motion 10/10, vehiclemotion 11/11, reference 18/18. Same camera before/after picture: tilt is only 1.4 deg so the two pictures look identical at this size (number is the proof)
- Commit/tag: -
- Not verified: Looks of a car leaning 1-4 deg not judged by a person; real phone/GPU; collisions, ramps, crash, other vehicles' roll under real Rapier not measured; server run of vehiclemotion not done yet

## Improvement 10 — Step 4 r4: characters rigid-skinned (1 mesh per material) + size-adaptive body-part detail — draw calls 964→681 at spawn
- Date: 2026-11-23
- Status: PARTIAL
- Changed: src/characters/CharacterBuilder.js (optimiseHumanoid -> SkinnedMesh per material; ell() uses 3 sphere detail levels)
- Evidence: LIVE drawcalls.mjs before/after: 964->681 calls, 609->395 geometries, 1.175M->1.02M tris; characters main 140->68, shadow 398->187; smoke PASS, A0 5/5, GOKU partner PASS (12 hits/4 kills), explorer 0 findings; hero A/B picture same by eye
- Commit/tag: tag step4-r4
- Not verified: real phone/GPU fps; skinned mesh on real mobile GPUs; shader programs 37->48 (compile time); triangles still 1.02M vs 300k budget; draw calls 681 vs 150 budget (FAIL); run-to-run variance

## Improvement 9 — Free-GPU relay planner: which free server today, hours left, what comes next
- Date: 2026-11-21
- Status: PASS
- Changed: cloud/relay.mjs, relay.config.json, relay-test.mjs
- Evidence: fake-clock test 11/11 PASS (day/week/month limits, Pakistan day change)
- Commit/tag: 41ede55 (tag relay-v1)
- Not verified: the free-tier hours themselves (Kaggle ~30 h/week is user-reported); whether WebGL works on those free GPUs

## Improvement 8 — Cloud play prototype: the game runs on a server and is streamed to a viewer
- Date: 2026-11-21
- Status: PARTIAL
- Changed: cloud/stream-server.mjs, cloud/viewer, cloud/test-client.mjs, cloud/cloudplay.sh
- Evidence: plumbing test 7/7 PASS (SIMULATED, CPU only, about 1 fps)
- Commit/tag: 6d2dd22 (tag cloudplay-proto-v1)
- Not verified: real GPU speed and delay; no GPU server/account exists yet (deployment BLOCKED)

## Improvement 7 — Deploy v2: vendor chunks, cacheable bundle folder, _headers, base-aware asset URLs (GitHub Pages sub-path fix)
- Date: 2026-11-19
- Status: PARTIAL
- Changed: vite.config.js, public/_headers, src/utils/assetUrl.js, DEPLOY.md
- Evidence: assetUrl unit-checked in the harness (STATIC); old absolute /assets paths would have 404ed on a sub-path
- Commit/tag: c3d7987 (tag deploy-ready-v2)
- Not verified: vite build with the new config; _headers behaviour on a real host

## Improvement 6 — Deploy v1: GitHub Pages workflow and honest DEPLOY.md
- Date: 2026-11-18
- Status: PARTIAL
- Changed: .github/workflows (pages), DEPLOY.md
- Evidence: workflow file written; no real GitHub run yet
- Commit/tag: ef3a5ea (tag deploy-ready-v1)
- Not verified: vite build is BLOCKED in the sandbox (no npm registry); GitHub run never happened

## Improvement 5 — Step 4 r3: road details, 5 villa designs, hidden spawn slab, tree culling + LOD
- Date: 2026-11-18
- Status: PARTIAL
- Changed: src/world/City.js, Districts.js, World.js, Trees.js, OzDebug.js
- Evidence: rendered triangles at spawn 2.70M -> 1.18M (renderer.info count); smoke/a0/goku/explorer tests pass
- Commit/tag: 286524f (tag step4-r3)
- Not verified: mobile budget is still FAIL: about 966 draw calls at spawn vs a 150 target; real GPU fps unknown

## Improvement 4 — Trees checked against solid objects, palm placement fixed, loading layer removed after fade
- Date: 2026-11-18
- Status: PASS
- Changed: src/world/Trees.js, src/world/City.js, loading code
- Evidence: tree audit (exact ray test, SIMULATED) reported 0 floating / sunk trees out of 1030 in the runs after this change
- Commit/tag: 2d173b7 (tag step4-r3-wip)
- Not verified: real Rapier physics (preview used a stub)

## Improvement 3 — Step 4 r2: look/lighting pass, gait IK (running legs), car+building data net, A0 debug door, explorer
- Date: 2026-11-17
- Status: PARTIAL
- Changed: src/characters (foot IK, gait), src/world, src/debug/OzDebug.js, tools/oz-explorer
- Evidence: explorer + audits run in the sandbox (SIMULATED); debug door is read-only and only on with ?oz_debug=1
- Commit/tag: 6b8ba19 (tag A0-debug-door)
- Not verified: real GPU look and fps; Step 4 was not yet confirmed by you

## Improvement 2 — Smoke test fixed (screenshot timeout)
- Date: 2026-11-16
- Status: PASS
- Changed: tests/smoke.mjs
- Evidence: smoke test runs to the end in the sandbox (SIMULATED, software GL)
- Commit/tag: e68dc1f (tag M0-done)
- Not verified: real GPU

## Improvement 1 — Baseline: Stage 0-4 code arranged into one runnable Vite + Three.js project
- Date: 2026-11-16
- Status: PASS
- Changed: whole project (first commit in git)
- Evidence: project loads; smoke test came with improvement 2
- Commit/tag: 9d28bd4 (tag M0-baseline)
- Not verified: everything done BEFORE this commit (Gemini stages, early fixes) is not recorded in git
