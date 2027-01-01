# GOKU collider audit: GOKU F35 oz

12 of 2167 walled houses sampled, commit 23e8645, 2026-12-07T01:05:30.911Z. Real Rapier rays, 3 m outside each wall.

| check | status | numbers |
|---|---|---|
| selftest | PASS | ray 0.2 m from the house wall -> hit 0.2 m = solid (must be solid, 0.2 m); ray 60 m above the roofs -> nothing = miss (must be miss) |
| wallsSolid | PASS | 332 of 332 wall rays are stopped by the wall (100%) over 12 houses; 76 rays were stopped earlier by something else (tree, lamp, car, neighbour) and are not counted; by side: left 92/92, right 72/72, back 120/120, front 48/48 |
| gatesOpen | PASS | 12 of 12 gates let a ray through (a closed gate = nobody can enter the plot) |
| housesLoaded | PASS | 12 of 12 sampled houses had their colliders streamed in |
| consoleErrors | PASS | 0 page errors |

Versus previous run:

Not measured: tunnelling of fast cars through thin walls, roofs, balconies, other kinds of fence.