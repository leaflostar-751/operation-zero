# Goku 21 — improvements 1 to 21 (cumulative)

This file replaces "Goku 20". Everything done so far is listed here, newest first. Older entries are copied unchanged.

## Improvement 21 — collider_audit: wait for Rapier's query pipeline (CI said 55%, local 100%)
- Date: 2026-12-07
- Status: PASS
- Changed: tools/goku-graphics/collider_audit.mjs,goku/knowledge/threejs-graphics-qa/references/lessons-ledger.md
- Evidence: mechanism test: new collider invisible to castRay until updateSceneQueries (null, null, 4 m); local run after fix 332/332 solid, 12/12 gates; GitHub goku-oz run 47769848822 after the fix: oz audit collider PASS 5 / WARN 0 / FAIL 0 (SIMULATED, software GL)
- Commit/tag: -
- Not verified: nothing left open for this item

## Improvement 20 — OZ-037: GOKU oz skill runs the new collider audit (oz audit collider, part of oz loop)
- Date: 2026-12-07
- Status: PARTIAL
- Changed: tools/goku-f35/oz_qa.py,tools/goku-graphics/collider_audit.mjs
- Evidence: the audit ran standalone on the old code (FAIL 0 of 332) and the new code (PASS 332 of 332) with its own selftest; then GOKU itself ran it through its router on the simulated laptop (try_handle 'oz audit collider ...'): PASS 5 / WARN 0 / FAIL 0, remembered in memory/oz_runs.jsonl
- Commit/tag: -
- Not verified: not on the owner's laptop; installer bundle must be sent again

## Improvement 19 — OZ-034: GOKU F35 'oz' skill - GOKU itself runs the game audits, re-checks them with its own code, remembers runs, picks the next job, repairs world data, compares pictures
- Date: 2026-12-06
- Status: PARTIAL
- Changed: tools/goku-f35/oz_qa.py,tools/goku-f35/install_oz_addon.py,.github/workflows/goku-oz.yml,goku/improvement_backlog.json,goku/analysis/GAP_REPORT.md
- Evidence: through GOKU's own router (brain.task_agent.try_handle): oz selftest 11/11 (planted overlap, tree-in-house, tree-in-fountain, tree-on-road, house-on-road and a blurred picture are all caught); GOKU's independent Python world check equals the JS audit exactly on the OLD faulty data (1847 overlaps, 600 trees in houses, 53 in park features, 11 on roads, 1 house on road) and on the current data (0); faults planted on a goku/ branch were found, repaired with oz fix world apply confirm and re-audited BETTER (overlap 1->0, tree-in-house 1->0, tree-in-fountain 1->0); apply is refused on a non-goku branch; picture facts agree with the JS audit on 8 screenshots (entropy +-0.02, edges +-0.002, contrast +-0.5); oz loop ran world, verify, model, lod, weather, graphics in 264 s: world 16/2/0, model 39/8/0, lod 4/2/0, weather 15/2/1, graphics 4/4/0 (PASS/WARN/FAIL); F35 hidden suite still 20/20 OK with the add-on; first GitHub run of goku-oz (success) ran the same loop in the cloud: world 16/2/0, model 38/9/0, lod 4/2/0, weather 15/2/1, graphics 5/3/0 and exposed that model_audit's symmetry self-test was skipped there (import('three') fails in a production build) - fixed, re-run locally PASS (99.84% -> 97.96%)
- Commit/tag: -
- Not verified: not run on the owner's laptop; GitHub run of goku-oz not seen yet; oz cannot write Three.js code (F35's own 0.5B model cannot; online free model chain or a person needed); browser audits need Node + Playwright + a running game and are meant for the cloud, not the 4 GB laptop; picture compare needs GROUND-LEVEL real photos (the Google screenshots are aerial); wet people, night darkness, humans still open (see backlog)

## Improvement 18 — OZ-034: one-click GOKU F35 installer (replaces the old GOKU, keeps learning data) + upgrade tool knows the oz hook
- Date: 2026-12-06
- Status: PARTIAL
- Changed: tools/goku-upgrade/install_f35.py,tools/goku-upgrade/INSTALL_GOKU_F35.cmd,tools/goku-upgrade/goku_upgrade.py
- Evidence: SIMULATED laptop = GOKU F24b unzipped + one extra learning file: installer found the folder, dry-run, apply: 45 code files replaced (old copy in a backup zip), 133 added, 3 kept as yours, 1208 of 1208 learning files byte-identical afterwards (16 new F35 data files added), second run 0 changes and no new backup; after two code files were edited by hand the third run replaced them and put the oz hook back; F35 own hidden suite (seed 4242) 20/20 OK on the pristine and on the patched copy
- Commit/tag: -
- Not verified: not run on the owner's real Windows laptop (no link to it from here); the .cmd launcher is untested on Windows; F35's pytest router tests need win32 modules and cannot run on Linux

## Improvement 17 — OZ-029: GOKU StageF35 received, checked, and a safe upgrade tool for your laptop
- Date: 2026-12-03
- Status: PARTIAL
- Changed: tools/goku-upgrade/goku_upgrade.py
- Evidence: zip opened in a fresh folder (7,111 files, 75.8 MB, no unsafe paths); all Python code compiles (exit 0); the shipped MANIFEST_SHA256.json is OUT OF DATE (only 23 of 416 entries match, 73 listed files missing) so it proves nothing about integrity; new since F24b: F25-F35 modules (online provider chain f27, accounts board f28, blockers f28, offload kit f35, game post-process f35, perception on synthetic shapes f32); upgrade tool run on a copy of the previous GOKU: dry-run shows ADD 133 / UPDATE 45 / KEPT_YOURS 2 / SKIPPED 1,281 (debris, junk names like "C:\\reports"); apply wrote 178 files, each re-read with matching SHA-256; learning data (memory/, knowledge/, data/, state/, training/, root ledgers) 1,232 files before and 0 changed after; a memory file grown after the zip was made and a new file in knowledge/ both survived; second apply changed nothing and made no backup; replaced code is saved in a backup zip next to the folder, nothing deleted
- Commit/tag: -
- Not verified: not installed on your laptop (no link to it from here); GOKU's own test suite was not run (Windows-only parts); F35 game post-process only handles HTML5 canvas games, so it does nothing for the 3D OPERATION ZERO; F32 perception works on generated flat-colour shapes, not on game screenshots; F27 sends prompt text only (never images), so GOKU still cannot look at a game picture by itself

## Improvement 16 — OZ-021: network audit (network.py) available as a GOKU map check
- Date: 2026-11-30
- Status: PARTIAL
- Changed: map_plan/v2/network.py,map_plan/v2/network_markup.py
- Evidence: audit counts unattached road ends, lane/track gaps, isolated pieces, kinks, buildings on asphalt; run before/after on the Redwater plan: 11/58 -> 48/54 road ends joined
- Commit/tag: -
- Not verified: not wired into the GOKU workflow; checks plan data only, not the 3D game

## Improvement 15 — OZ-020: tree/road/building/water placement audit (audit_trees.py) available as a GOKU map check
- Date: 2026-11-29
- Status: PARTIAL
- Changed: map_plan/v2/audit_trees.py,map_plan/v2/world_masks.py
- Evidence: audit counts trunks on asphalt/shoulder/footpath, inside buildings, in water per tree origin; run on 4 worlds: 4128 bad (old rules) vs 0 (A,B,C)
- Commit/tag: -
- Not verified: not wired into the GOKU workflow yet; checks the plan data, not the 3D game

## Improvement 14 — OZ-019: GOKU scan for religious buildings and real place names (static + runtime)
- Date: 2026-11-28
- Status: PASS
- Changed: scripts/no_religious_scan.mjs,scripts/no_religious_scan.test.mjs,tests/no_religious_runtime.mjs,goku_knowledge/banned_names.json,.github/workflows/goku-qa.yml
- Evidence: scan unit test 11/11 PASS (plurals caught, abdomen not flagged); repo scan 0 hits in 52 files; runtime scan PASS on sandbox; wired into qa + gate game-test steps of goku-qa.yml
- Commit/tag: -
- Not verified: runner run of the new step not seen yet (needs the PR to run)

## Improvement 13 — Server verification (run #2, REAL): A0 PASS, zombie pressure PASS on real Rapier, hero-foot Major gone, zombie sheets, vehicle Major 0
- Date: 2026-11-24
- Status: PASS
- Changed: GOKU_AUDIT_BLUEPRINT.md
- Evidence: GitHub run #2 (REAL, 17 min 21 s, success; gate on PR #4 5.1 min): A0 read-only PASS (hero drift 0.0005 m), partner 12 hits/4 kills, explore 852 m 0 stuck, zombie pressure max hero y 0.20 m (limit 0.5) with real Rapier, motion 146 measurements 0 Major, vehicles 104 measurements 0 Major (3 Minor), REPORT Major 4 -> 3 (only the 3 performance cells), turntable 8 sheets incl. 2 zombies + GOKU
- Commit/tag: -
- Not verified: Remaining Major = performance (893/321/430 draw calls vs 150; 1.11M/557k/619k triangles vs 300k); landmarks and Sprint-R sheets not done in the 600 s budget; real GPU/phone fps; deep mode, schedule and scoreboard not run yet (need merge to main)

## Improvement 12 — Online work, not idle hours: deep night audit (mode=deep, 03:07 PKT), PR gate (comments numbers on every pull request), online minutes scoreboard
- Date: 2026-11-24
- Status: PARTIAL
- Changed: .github/workflows/goku-qa.yml,scripts/online_ledger.mjs,scripts/online_ledger.test.mjs,scripts/gate_summary.mjs,tools/oz-explorer/turntable.mjs,DAILY_SERVER_PLAN.md
- Evidence: Unit tests: online_ledger 5/5; gate_summary tested on fake + real motion/vehicle files (counts, FAIL on failing unit/game test); workflow YAML parses (3 jobs: guard, qa, gate; triggers: dispatch, schedule x3, pull_request). Run #1 (REAL, main): 15 min 33 s
- Commit/tag: -
- Not verified: The new workflow parts (deep mode, PR gate comment, scoreboard step, expressions) have NOT run on GitHub yet; schedule only works from main (needs merge); deep duration is an ESTIMATE; PR comment permission unverified

## Improvement 11 — Motion checks: motion.mjs (hero/GOKU gait + blends) and vehiclemotion.mjs (all-direction driving) + HUMAN_AND_MOTION_BRIEF
- Date: 2026-11-24
- Status: PARTIAL
- Changed: tools/oz-explorer/motion.mjs,tools/oz-explorer/vehiclemotion.mjs,tools/oz-explorer/motion.test.mjs,tools/oz-explorer/vehiclemotion.test.mjs,goku_knowledge/references.json,goku_knowledge/HUMAN_AND_MOTION_BRIEF.md,goku_knowledge/README.md,.github/workflows/goku-qa.yml
- Evidence: Unit tests: motion 10/10, vehiclemotion 11/11, reference 18/18, daily_guard 10/10, improvement 11/11. LIVE in sandbox (SIMULATED GL, game's own clips and drive code): motion 146 measurements (planted 30% thigh stretch detected as 0.30), 16 Minor outside typical range (locked knee 0.999, slow-walk foot skating, crouch-walk both feet in air 10.5%); vehicles 104 measurements, 4 Major: all 4 cars lean INTO turns (-1.2..-2.4 deg, OZ-014). No game file changed
- Commit/tag: -
- Not verified: Clip only: foot IK, weapon-hold arm IK, muscle taper, joint gaps, clothing clipping not measured; vehicles measured in flat free space only (no crash, ramp, slope, driver pose, camera); ranges are ESTIMATE textbook values; server run of both tools not done yet

## Improvement 10 — Run #1 follow-ups: A0 tolerance, standing-hero foot check, turntable zombies+partner order, zombie-pressure test
- Date: 2026-11-24
- Status: PARTIAL
- Changed: tests/a0_debug.mjs,tools/oz-explorer/reference.mjs,tools/oz-explorer/reference.test.mjs,tools/oz-explorer/turntable.mjs,tests/zombie_pressure.mjs,.github/workflows/goku-qa.yml,GOKU_AUDIT_BLUEPRINT.md
- Evidence: Sandbox (SIMULATED): regression smoke PASS, A0 5/5 (drift 0.00000 m), GOKU partner PASS, explorer 0 findings; reference test 18/18; standing hero foot 0.062 m; turntable 4/4 character sheets (zombies no longer skipped); zombie_pressure runs and prints UNVERIFIED under stub physics (hero y 1.8 m). GitHub run #1 (REAL, 15 min 33 s): vite build PASS, A0 1 FAIL, hero foot 0.228 Major
- Commit/tag: -
- Not verified: Server run after these fixes not done yet: A0 on real Rapier, hero foot on server, zombie_pressure on real Rapier (OZ-011), turntable zombie sheets on server

## Improvement 9 — Per-pass draw-call accounting, reference check works with skinned characters, permission policy
- Date: 2026-11-23
- Status: PASS
- Changed: tools/oz-explorer/drawcalls.mjs (main vs shadow pass), reference.mjs (foot box from skinned vertices), turntable.mjs (screenshot timeout), GOKU_PERMISSIONS.md
- Evidence: per-pass total 928 vs measured 966 (4%); QA after fix: 11 false knee-wrong-way findings removed (22->10 findings); reference test 16/16
- Commit/tag: tag step4-r4
- Not verified: never run on real GitHub; GOKU still cannot change code itself

## Improvement 8 — Audit blueprint (phases 1-8), corrected audit master prompt, draw-call owner tool
- Date: 2026-11-21
- Status: PARTIAL
- Changed: GOKU_AUDIT_BLUEPRINT.md, goku_knowledge/AUDIT_MASTER_PROMPT.md, tools/oz-explorer/drawcalls.mjs, DAILY_SERVER_PLAN.md
- Evidence: drawcalls.mjs run twice LIVE (969/965 calls, 1.18M tris, 571/587 material objects); repo has 0 GLB/texture files (STATIC); 3 of 5 vehicles + 2 landmarks looked at
- Commit/tag: tag audit-v1
- Not verified: vortex + sprint-r + 492 houses not looked at; AAA comparison NOT_DONE (no reference pictures); real GPU fps; shareable-material count; never run on real GitHub

## Improvement 7 — GOKU ghoomna (turntable 360° inspection) + ground-contact check; inspection round 1
- Date: 2026-11-21
- Status: PARTIAL
- Changed: tools/oz-explorer/turntable.mjs (new), reference.mjs + references.json (feet-on-ground check), goku-qa.yml (turntable step), GOKU_INSPECTION_ROUND_1.md, inspection-round-1/*.jpg
- Evidence: reference test 16/16 PASS; LIVE measure: ground-contact 5/5 in range; 8 contact sheets looked at; --maxSeconds budget tested (NOT_DONE written, not hidden)
- Commit/tag: tag turntable-v1
- Not verified: never run on real GitHub; GPU speed; faces/stairs/doors/car-vs-photo not measurable; GOKU cannot fix code itself

## Improvement 6 — Real-world reference check (knowledge pack v1): vehicle sizes, character proportions, joint bending, building storey height
- Date: 2026-11-21
- Status: PARTIAL
- Changed: goku_knowledge/references.json, tools/oz-explorer/reference.mjs, goku_qa.mjs
- Evidence: compare logic 14/14 PASS; measured 110 values inside the running game (SIMULATED run): 12/12 human proportions and 40/40 joint values in range (no knee/elbow bends the wrong way in any of 10 clips), 2 vehicle values outside (Ranger 4x4 is 2.07 m tall, typical max 2.0 m), 6 landmark storey heights APPROX outside; planted faults 3/3 detected
- Commit/tag: tag knowledge-v1
- Not verified: faces, stairs/doors, car look vs real photos, clothing clipping are NOT measurable yet; ranges are typical values, not a specific car model

## Improvement 5 — Cumulative improvement files (improvement N holds 1..N and replaces N-1) + GitHub branch replace mode with a data-loss guard
- Date: 2026-11-21
- Status: PASS
- Changed: scripts/improvement.mjs, verify_cumulative.mjs, publish_reports.sh, improvements/
- Evidence: improvement tool 11/11, publish + guard 13/13 PASS (local bare repo, SIMULATED)
- Commit/tag: tag knowledge-v1
- Not verified: never run against a real GitHub repo; GitHub may still serve old commits by exact SHA for a while

## Improvement 4 — Daily server QA: evening guard, latest/game + latest/goku folders, screenshot eyes, GOKU trend + calendar
- Date: 2026-11-21
- Status: PARTIAL
- Changed: scripts/daily_guard.mjs, tools/oz-explorer/eyes.mjs, goku_qa.mjs, workflow
- Evidence: guard 10/10, publish 8/8, eyes 7/7 PASS; goku_qa end-to-end x3 with 3/3 self-test (SIMULATED)
- Commit/tag: 20d8596 (tag daily-v1)
- Not verified: real GitHub schedule (can be delayed or dropped); pixel flags are heuristics, art quality needs a person

## Improvement 3 — GOKU QA: report, persistent bug ledger, self-test with planted faults, online workflow (reports branch only)
- Date: 2026-11-19
- Status: PARTIAL
- Changed: tools/oz-explorer/goku_qa.mjs, scripts/publish_reports.sh, .github/workflows/goku-qa.yml
- Evidence: self-test: planted floating tree and ground hole were both detected (SIMULATED)
- Commit/tag: ccec9cb (tag goku-qa-v1)
- Not verified: the GitHub workflow has never run on GitHub

## Improvement 2 — GOKU partner: A* path finding (NavGrid), pace matching, safer wall margins
- Date: 2026-11-18
- Status: PASS
- Changed: src/ai/GokuPartner.js, src/ai/NavGrid.js
- Evidence: goku tests pass (SIMULATED); stuck/gave-up counters are reported every QA run
- Commit/tag: 2d173b7 (tag step4-r3-wip)
- Not verified: partner only walks and fights: no driving

## Improvement 1 — GOKU partner player inside the game + goku-merge tool + tests
- Date: 2026-11-18
- Status: PASS
- Changed: src/ai/GokuPartner.js, tools/goku-merge, tests/goku_partner.mjs
- Evidence: goku test passes in the sandbox (SIMULATED)
- Commit/tag: 73eb20e (tag goku-partner-v1)
- Not verified: the Windows GOKU agent is a separate program and is not connected to the game
