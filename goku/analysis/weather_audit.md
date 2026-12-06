# GOKU weather audit: weather audit 2 (wet strengths per surface, night check)

36 pictures (6 weathers x 6 hours) at one fixed place, commit 4c91a8e, 2026-12-05T15:27:27.218Z. Contact sheet: goku/analysis/weather/weather_matrix.jpg

| check | status | numbers |
|---|---|---|
| daylightBrightness | PASS | every daytime cell is bright enough (mean luma >= 30) |
| daylightContrast | PASS | every daytime cell has contrast >= 20 |
| nightPlayable | WARN | 5 of 6 night cells very dark (mean luma < 20; < 8 is unplayable): clear@22=18.9, cloudy@22=14.8, rain@22=12.1, storm@22=10.9, fog@22=13.8 |
| visibility | PASS | visibility >= 60 m everywhere |
| weatherDiffersFromClear | PASS | peak daytime luma per preset: clear 144, cloudy 123.4, rain 108.4, storm 96, fog 119.9, dust 121.6 |
| tempRange | PASS | winter coldest 4.9 C, summer warmest 42.2 C (Gujranwala: winter nights ~5 C, summer afternoons ~42 C) |
| tempDailyCycle | PASS | coldest around 05:30, warmest around 15:00, cooler at night, in every season |
| rainCools | PASS | 15:00 spring: clear 29.3, rain 22.2, storm 18.7, dust 30.3 C |
| temperatureChangesLook | PASS | summer vs spring afternoon: fog 0.467/0.585/0.712 d=0.0013 -> 0.589/0.631/0.647 d=0.00162; winter dawn fog 0.454/0.539/0.647 d=0.00152 |
| wet:walls+roofs | PASS | 1 of 1 materials change in the rain (100%) |
| wet:roads | PASS | 5 of 5 materials change in the rain (100%) |
| wet:ground | PASS | 1 of 1 materials change in the rain (100%) |
| wet:vehicles | PASS | 112 of 112 materials change in the rain (100%) |
| wet:people | FAIL | 0 of 41 materials change in the rain (0%) |
| wet:props/other | FAIL | 0 of 33 materials change in the rain (0%) |
| wind:trees | PASS | tree shader reads the wind (uWind 0.25 -> 1) |
| consoleErrors | PASS | 0 page errors |

Versus previous run:
- nightPlayable: PASS -> WARN
- wet:props/other: WARN -> FAIL

## Temperature the game computes (C, clear sky)

| season | 03h | 05:30 | 09h | 12h | 15h | 18h | 22h |
|---|---|---|---|---|---|---|---|
| winter | 5.8 | 4.9 | 8.9 | 15.2 | 18.3 | 16.9 | 11.9 |
| spring | 16.8 | 15.9 | 19.9 | 26.2 | 29.3 | 27.9 | 22.9 |
| summer | 28.9 | 27.9 | 32.2 | 39 | 42.2 | 40.8 | 35.4 |
| monsoon | 26.5 | 25.9 | 28.5 | 32.5 | 34.5 | 33.6 | 30.4 |
| autumn | 16 | 14.9 | 19.5 | 26.7 | 30.2 | 28.6 | 23 |

Weather at 15:00 in spring: clear 29.3 C, cloudy 26.1 C, rain 22.2 C, storm 18.7 C, fog 26.3 C, dust 30.3 C

## Picture numbers (mean luma / contrast / visibility m)

| weather | 6.5h | 9h | 12h | 15h | 18.5h | 22h |
|---|---|---|---|---|---|---|
| clear | 79.6 / 52.3 / 1331 | 139.5 / 37.7 / 1331 | 144 / 38.5 / 1331 | 134.1 / 46.4 / 1331 | 37.3 / 41 / 1145 | 18.9 / 17 / 986 |
| cloudy | 69.3 / 49.9 / 783 | 118.9 / 38 / 783 | 123.4 / 37.2 / 783 | 113.6 / 44.1 / 783 | 21.5 / 24 / 674 | 14.8 / 14.1 / 580 |
| rain | 63.7 / 46.4 / 474 | 102.9 / 39.1 / 475 | 108.4 / 36 / 475 | 104.8 / 43.8 / 475 | 15.1 / 17.6 / 409 | 12.1 / 13.3 / 352 |
| storm | 59.8 / 44.4 / 370 | 92.5 / 40.2 / 370 | 96 / 36.9 / 370 | 95.5 / 44 / 370 | 12.3 / 15.3 / 318 | 10.9 / 13 / 274 |
| fog | 68.8 / 50.3 / 166 | 115 / 40.1 / 166 | 119.9 / 37.6 / 166 | 112.2 / 45.8 / 166 | 28.7 / 30.4 / 143 | 13.8 / 13.2 / 123 |
| dust | 70.2 / 49.4 / 222 | 117.3 / 35.1 / 222 | 121.6 / 34.4 / 222 | 113.2 / 42.4 / 222 | 37.3 / 40 / 191 | 36.6 / 27.2 / 164 |

Not measured: whether it feels like real weather; LOW tier has no weather colour grade (post pass is off), so only sky, fog and light respond there.