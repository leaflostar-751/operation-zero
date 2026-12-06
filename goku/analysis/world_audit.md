# GOKU world audit: park features lap OZ-033

17358 buildings, 42643 trees, 29 arterial roads, 9 house types, 17 tree species. 2026-12-06T02:24:32.447Z

| check | status | numbers |
|---|---|---|
| buildingOverlap | PASS | 0 overlapping pairs (0 deeper than 1 m) |
| buildingOnRoad | PASS | 0 buildings reach into an arterial carriageway |
| buildingTouchingKerb | PASS | 0 buildings within 1 m of the kerb |
| buildingInCanal | PASS | 0 buildings in the canal |
| buildingInPark | PASS | 0 in parks, 0 in water |
| treeOnRoad | PASS | 0 trees stand in an arterial carriageway |
| treeInsideBuilding | PASS | 0 trees inside a building footprint |
| treeInCanal | PASS | 0 trees standing in the canal water |
| treeOnPlotWall | PASS | 0 trees stand on a compound wall line |
| treeInEntrance | PASS | 0 trees stand in a house entrance / gate approach |
| treeInParkFeature | PASS | 0 trees stand in a fountain / on a park path, plaza, bench or lamp spot {} |
| treeInPondWater | PASS | 0 trees stand in pond water |
| plotWallOnRoad | PASS | 0 compound walls reach into an arterial carriageway |
| houseInsidePlotWall | PASS | 0 house footprints cut through a neighbour's compound wall |
| treesOnSameSpot | PASS | 0 tree pairs closer than 50 cm |
| alignmentRoads | WARN | 69.4% of buildings near an arterial are within 10 deg of its direction |
| alignmentBlocks | PASS | 94.4% are within 10 deg of their nearest neighbour |
| emptiness | WARN | 34% of built-up 50 m cells hold nothing (bare ground) |

Versus previous run:
- overlapPairs: 0 -> 0
- onRoad: 0 -> 0
- kerb: 0 -> 0
- treeOnRoad: 0 -> 0
- treeInBuilding: 0 -> 0
- sameSpot: 0 -> 0
- treeOnPlotWall: 0 -> 0
- treeInEntrance: 0 -> 0
- plotWallOnRoad: 0 -> 0
- houseInPlotWall: 0 -> 0
- roadAlign10: 69.4 -> 69.4
- blockAlign10: 94.4 -> 94.4
- barePct: 34 -> 34

Setback of buildings from the kerb: median 24.6 m, 5 under 3 m, 854 over 25 m (of 1733).

Worst cases (x, z in metres):

Not measured: whether the arrangement looks pretty or real; minor lanes (they are generated in the game, not stored in the data).