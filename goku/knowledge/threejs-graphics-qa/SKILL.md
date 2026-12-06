---
name: threejs-graphics-qa
description: >
  Measure and improve the look of a Three.js game with numbers, not opinions. Runs a fixed-camera
  graphics audit (colour entropy, contrast, edge density, draw calls, triangles, human proportions,
  missing assets), keeps a ledger so every run is compared with the last, and ends each run with a
  ranked "next focus" list. Use when the user says graphics are bad / washed out / flat / missing
  detail / not proper, when a change might have hurt visuals or performance, or when asked to keep
  improving the game's graphics continuously. Written for OPERATION ZERO (Vite + Three.js r170).
---

# Three.js graphics QA (GOKU)

## The loop (one lap = one fix)
1. **Run the audit** (needs the game running with `?oz_debug=1&map=v2`):
   `node tools/goku-graphics/graphics_audit.mjs --url "<game url>?oz_debug=1&map=v2" --label "<what changed>"`
   It writes `goku/graphics/latest/{contact_sheet.jpg,graphics_report.md,*.png}` and appends one run to
   `goku/graphics_ledger.json`. The report ends with **Next focus (worst first)**.
2. **Pick the first item only.** One variable per fix; never batch.
3. **Look at the contact sheet yourself** (or ask the owner). Numbers catch flat/empty/over-budget scenes;
   they cannot tell if a face looks human. Never claim "looks real" from numbers.
4. **Fix the root cause**, re-run the audit from the same markers, read the "vs previous run" column.
5. **Keep** the fix only if the number moved the right way AND the picture is not worse.
   **Revert** otherwise (a better number with a worse picture is a reverted fix - see lessons 2 and 8).
6. Commit on a `goku/<id>` branch, never on main. Append what you learned to `references/lessons-ledger.md`.

## The audit suite (beyond the picture audit)
Six audits answer six different questions: picture richness, arrangement, symmetry + ground contact, LOD parity, weather x time x temperature.
Read `references/audit-suite.md` for commands and limits. Start every lap with the owner's question: if it is "is X symmetric / arranged / on the ground /
right for the weather", run the audit that owns that question, not the picture audit. After a fix, re-run the same audit and read its "versus previous run".
The prioritised list of what is still missing is `goku/improvement_backlog.json`; its first item with `needs_owner: false` and status `open` is the next lap.

## Fixed markers (do not move them - comparisons depend on them)
hero_full, hero_face, zombie_close, cars_lot, park_wide, avenue_far, avenue_house_L, avenue_house_R.

## Thresholds (from the project's QA skill; they flag, a human decides)
- one colour > 60 % of pixels, or colour entropy < 3 bits: FAIL (flat / empty)
- edge density < 0.04: primitive-dominant; luminance contrast < 45: washed out (WARN)
- mobile budget at the avenue: <= 150 draw calls, <= 300k triangles, <= 1 shadow light
- human proportions: hips ~0.52 of height, head bone ~0.88, ~7.7 heads tall (bind pose, not animated)
- Software GL in the sandbox: FPS is invalid, draw calls and triangles are valid.

## Rules that never bend
- Evidence before claims: say what ran and what you saw. If you could not run it, say so.
- The LOW tier is the real target (phones, 4 GB laptops): always audit LOW first; it has no post-processing.
- Do not hide ugliness with fog, bloom or grain. Fix the geometry, then material, then light.
- No real assets are added without the owner choosing a licence-safe source (CC0 / his own). Say so when procedural
  humans are the ceiling.
- Google imagery is layout reference only and is never committed. All place names stay fictional. No religious-type
  buildings.

See `references/lessons-ledger.md` for what has already been learned (with numbers) and `references/audit-recipe.md`
for how to read each metric.
