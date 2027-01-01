# Audit recipe - how to read each number

| Metric | What it is | Healthy | Trap |
|---|---|---|---|
| entropyBits | Shannon entropy of the 8x8x8 colour histogram of a 320x180 downsample | >= 3.0 (good scenes 4+) | A busy HUD adds entropy; compare the same marker run to run |
| dominantShare | share of pixels in the single most common colour bin | <= 0.60 | Big sky or lawn legitimately sits at 0.2-0.3 |
| edgeDensity | share of pixels with Sobel gradient > 96 | >= 0.04 (current game 0.12-0.24) | Noise textures raise it without adding real detail |
| contrast | standard deviation of luminance | >= 45 | **Rises when you crush shadows to black.** Always look at the picture before keeping a "better" contrast |
| drawCalls / triangles | `renderer.info.render` at the avenue marker after the streamed city loaded | <= 150 / <= 300k | Varies by 1-2 calls and ~1-9k tris run to run (streaming, zombies); treat < 3 % as noise |
| hipsShare / headBoneShare | bind-pose bone heights / body height | ~0.52 / ~0.88 | Measure the bind pose; an animated crouch gives nonsense (0.16) |
| missingAssets | optional files the game asked for and got 404 | informational | These are the ceiling on realism (hero.glb, animations) |

## Known audit artefacts (not game bugs)
- The grey wedge at the bottom of `avenue_far` is the first-person rifle viewmodel seen through the detached
  debug camera. The raycast from that pixel hits only the median grass.
- GOKU (the partner) walks into the `zombie_close` shot: the audit hides GOKU and the hero for that marker.
- Headless Chromium reports LOW tier (few cores) - that is the tier we want to test first.

## Running it in CI
`.github/workflows/goku-graphics.yml` builds the game with `npm run build`, serves `vite preview`, runs the audit
and uploads `goku/graphics/latest` as a workflow artifact on every pull request that touches `src/**`.
It only reports; it never pushes.
