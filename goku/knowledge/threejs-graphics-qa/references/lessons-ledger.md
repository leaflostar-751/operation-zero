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
