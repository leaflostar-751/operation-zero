# OZ catalogue — procedural trees, houses and vehicles

Contact-sheet viewer for the original assets of OPERATION ZERO (nothing is copied from a real building, brand or photo).

Open (Vite dev server): `/tools/oz-catalogue/index.html?set=trees|houses|cars&cols=6&cell=300`
Options: `view=0` front 3/4, `view=1` back 3/4, `view=2` side; `only=neem,mango`; `lod=1` far version. `window.__done` is set when drawn.

| set | file | what |
|---|---|---|
| trees | `src/world/Trees.js` (original 4 kinds) + `src/world/TreeSpecies.js` (17 regional species) + `TreeKit.js` | neem, shisham, kikar, safeda, ashok, khajoor, fan palm, bargad, mango, poplar, gulmohar, amaltas, 2 bougainvillea, hedge, bamboo, dead tree. One merged vertex-coloured geometry per species, `makeTreeGeos(lod)` returns all kinds so `buildTreeInstances` works unchanged. `SPECIES_META` has real height/width/trunk radius. |
| houses | `src/world/HouseKit.js` | `buildHouse(type, {w,d,floors,seed,lod,plot})`: west_row, old_haveli, shop_row, crest_modern, crest_classic, bungalow, apartment, grey_structure, farmhouse, farm_shed, haystack (bale stack). Walls are boxes around real window/door holes (recessed glass, frames, sills), slab bands, parapets, balconies, tanks, solar, AC units, scaffolding, boundary wall + gate. `HOUSE_TYPES` lists the district and size range of each type. No religious building and no dome-shaped part exists in the kit. |
| cars | `src/vehicles/CarKit.js` | `buildCar(type, {paint, lod})`: hatch, sedan, suv, pickup, van (lofted shells from a side profile + plan taper, real L/W/H/wheelbase), rickshaw, bike70, truck, tractor. Paint is baked into the vertex colours. |

Local check without Vite: serve the repo with an import map for `three` (see the scratch harness in the session notes) and run Playwright; the sheets in `sheets/` were made that way (SwiftShader, so slow but deterministic).

Not done yet: nothing here is placed in the city plan or the running game; district-to-type mapping, lot sizes, instancing buckets and LODs for 7 km of map belong to Step 4.
