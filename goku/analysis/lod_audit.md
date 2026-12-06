# GOKU LOD parity audit: LOD parity (far larger than near = pop)

2026-12-05T15:24:20.110Z

| house type | status | numbers |
|---|---|---|
| crest_modern | WARN | far (L1) larger than near (L0) by up to 0.86 m; near has up to 0.04 m of extra detail outside the far shape; top height differs up to 0.86 m (5 of 231 houses sampled) |
| grey_structure | PASS | far (L1) larger than near (L0) by up to 0.00 m; near has up to 3.20 m of extra detail outside the far shape; top height differs up to 0.55 m (5 of 155 houses sampled) |
| crest_classic | PASS | far (L1) larger than near (L0) by up to 0.00 m; near has up to 1.88 m of extra detail outside the far shape; top height differs up to 0.10 m (5 of 211 houses sampled) |
| bungalow | PASS | far (L1) larger than near (L0) by up to 0.00 m; near has up to 1.45 m of extra detail outside the far shape; top height differs up to 0.30 m (5 of 122 houses sampled) |
| old_haveli | PASS | far (L1) larger than near (L0) by up to 0.50 m; near has up to 3.20 m of extra detail outside the far shape; top height differs up to 3.20 m (5 of 40 houses sampled) |
| west_row | WARN | far (L1) larger than near (L0) by up to 0.91 m; near has up to 0.54 m of extra detail outside the far shape; top height differs up to 0.91 m (5 of 18 houses sampled) |

Versus previous run:
- lod:grey_structure: FAIL -> PASS
- lod:crest_classic: WARN -> PASS
- lod:bungalow: WARN -> PASS

Why it matters: near houses are built by HouseKit.js, mid / far ones by CityV2.simpleHouse. Differences show up as houses that pop in size, lose a portico or gain a taller wall when the player approaches.
