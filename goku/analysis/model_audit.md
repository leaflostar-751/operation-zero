# GOKU model audit: park fix lap OZ-033

2026-12-06T02:26:45.192Z

| check | status | numbers |
|---|---|---|
| symmetry:apex-gt | PASS | 99.84% of surface voxels have a mirror partner; biggest mismatch near x=0.33 y=0.36 z=0.34 (mesh) |
| symmetry:stallion | PASS | 99.85% of surface voxels have a mirror partner; biggest mismatch near x=0.34 y=0.43 z=0.33 (mesh) |
| symmetry:ranger | PASS | 98.96% of surface voxels have a mirror partner; biggest mismatch near x=0.4 y=2.05 z=-0.71 (mesh) |
| symmetry:vortex | PASS | 99.87% of surface voxels have a mirror partner; biggest mismatch near x=0.4 y=1.06 z=0.18 (mesh) |
| symmetry:sprint-r | WARN | 94.71% of surface voxels have a mirror partner; biggest mismatch near x=-0.21 y=0.36 z=-0.65 (mesh) |
| symmetry:hatch | PASS | 98.11% of surface voxels have a mirror partner; biggest mismatch near x=0.58 y=0.67 z=-0.62 (mesh) |
| symmetry:sedan | PASS | 98.35% of surface voxels have a mirror partner; biggest mismatch near x=0.75 y=0.69 z=0.19 (mesh) |
| symmetry:suv | PASS | 99.01% of surface voxels have a mirror partner; biggest mismatch near x=-0.39 y=0.92 z=0.68 (mesh) |
| symmetry:pickup | PASS | 98.13% of surface voxels have a mirror partner; biggest mismatch near x=0.87 y=1.1 z=-1.67 (mesh) |
| symmetry:van | PASS | 98.45% of surface voxels have a mirror partner; biggest mismatch near x=-0.38 y=1.04 z=1 (mesh) |
| symmetry:bike70 | PASS | 95.9% of surface voxels have a mirror partner; biggest mismatch near x=0.13 y=0.35 z=-0.37 (mesh) |
| symmetry:hero | PASS | 99.96% matched; biggest mismatch near x=0.14 y=1.66 z=0.12 (mesh) (rifle/holster/damage are deliberate asymmetry) |
| symmetry:zombie | PASS | 99.98% matched; biggest mismatch near x=0.19 y=1.02 z=0.08 (mesh) (rifle/holster/damage are deliberate asymmetry) |
| ground:apex-gt | PASS | lowest point 0 m above the car's own origin height |
| ground:stallion | PASS | lowest point 0 m above the car's own origin height |
| ground:ranger | PASS | lowest point 0 m above the car's own origin height |
| ground:vortex | PASS | lowest point 0 m above the car's own origin height |
| ground:sprint-r | PASS | lowest point 0 m above the car's own origin height |
| ground:hatch | PASS | lowest point -0.04 m above the car's own origin height |
| ground:sedan | PASS | lowest point -0.05 m above the car's own origin height |
| ground:suv | PASS | lowest point -0.06 m above the car's own origin height |
| ground:pickup | PASS | lowest point -0.06 m above the car's own origin height |
| ground:van | PASS | lowest point -0.05 m above the car's own origin height |
| ground:bike70 | PASS | lowest point 0 m above the car's own origin height |
| treebase:neem | WARN | lowest point of the model is -0.23 m from the ground it is planted on (10.4 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:shisham | PASS | lowest point of the model is -0.14 m from the ground it is planted on (12.7 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:kikar | PASS | lowest point of the model is -0.19 m from the ground it is planted on (7.6 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:eucalyptus | PASS | lowest point of the model is -0.04 m from the ground it is planted on (16.3 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:ashoka | PASS | lowest point of the model is -0.1 m from the ground it is planted on (11.1 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:datepalm | PASS | lowest point of the model is -0.2 m from the ground it is planted on (12.1 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:fanpalm | PASS | lowest point of the model is 0 m from the ground it is planted on (13.2 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:banyan | WARN | lowest point of the model is -0.38 m from the ground it is planted on (12.4 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:mango | WARN | lowest point of the model is -0.22 m from the ground it is planted on (11 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:poplar | PASS | lowest point of the model is -0.1 m from the ground it is planted on (19.2 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:gulmohar | WARN | lowest point of the model is -0.24 m from the ground it is planted on (8.1 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:amaltas | WARN | lowest point of the model is -0.24 m from the ground it is planted on (7.6 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:bougain_m | PASS | lowest point of the model is -0.16 m from the ground it is planted on (2.4 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:bougain_w | PASS | lowest point of the model is -0.02 m from the ground it is planted on (2.4 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:hedge | WARN | lowest point of the model is -0.41 m from the ground it is planted on (1.7 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:bamboo | PASS | lowest point of the model is -0.01 m from the ground it is planted on (8 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| treebase:dead | WARN | lowest point of the model is -0.24 m from the ground it is planted on (7.9 m tall; roots / flare buried up to 20 cm is right, 20-45 cm is deep, above ground = floating, below 45 cm = buried) |
| selftest:symmetry-detects-a-lopsided-box | PASS | score 99.84% -> 97.92% after bolting a box on one side; hotspot [1.06,0.87,0.23] vs box [0.97,0.9,0] |
| trees@0,4 | PASS | 85 trees ray-tested: 0 floating/sunk beyond 15 cm (0 with no surface), worst gap 0 m, 0 inside solids |
| trees@336,34 | PASS | 150 trees ray-tested: 0 floating/sunk beyond 15 cm (0 with no surface), worst gap 0 m, 0 inside solids |
| trees@-900,300 | PASS | 29 trees ray-tested: 0 floating/sunk beyond 15 cm (0 with no surface), worst gap 0 m, 0 inside solids |
| trees@600,-300 | PASS | 164 trees ray-tested: 0 floating/sunk beyond 15 cm (0 with no surface), worst gap 0 m, 0 inside solids |
| trees@-1400,700 | PASS | 50 trees ray-tested: 0 floating/sunk beyond 15 cm (0 with no surface), worst gap 0 m, 0 inside solids |

Previous run is in model_audit_ledger.json (compare the summary entries).

Not measured: surface quality, wheel travel under load, whether a part is "pretty". Symmetry is geometric only.