# GOKU weather audit: GOKU F35 oz

36 pictures (6 weathers x 6 hours) at one fixed place, commit 8a4cde7, 2026-12-06T13:19:06.336Z. Contact sheet: goku/analysis/weather/weather_matrix.jpg

| check | status | numbers |
|---|---|---|
| daylightBrightness | PASS | every daytime cell is bright enough (mean luma >= 30) |
| daylightContrast | PASS | every daytime cell has contrast >= 20 |
| nightPlayable | WARN | 5 of 6 night cells very dark (mean luma < 20; < 8 is unplayable): clear@22=19.4, cloudy@22=15.3, rain@22=12.6, storm@22=11.3, fog@22=14.3 |
| visibility | PASS | visibility >= 60 m everywhere |
| weatherDiffersFromClear | PASS | peak daytime luma per preset: clear 143.7, cloudy 123.3, rain 108.2, storm 96, fog 119.7, dust 121.5 |
| tempRange | PASS | winter coldest 4.9 C, summer warmest 42.2 C (Gujranwala: winter nights ~5 C, summer afternoons ~42 C) |
| tempDailyCycle | PASS | coldest around 05:30, warmest around 15:00, cooler at night, in every season |
| rainCools | PASS | 15:00 spring: clear 29.3, rain 22.2, storm 18.7, dust 30.3 C |
| temperatureChangesLook | PASS | summer vs spring afternoon: fog 0.467/0.585/0.712 d=0.0013 -> 0.589/0.631/0.647 d=0.00162; winter dawn fog 0.454/0.539/0.647 d=0.00152 |
| nightLamps | PASS | lamp glow day 0 / night 3.2, light pools visible at night: true |
| wet:walls+roofs | PASS | 1 of 1 materials change in the rain (100%) |
| wet:roads | PASS | 5 of 5 materials change in the rain (100%) |
| wet:ground | PASS | 1 of 1 materials change in the rain (100%) |
| wet:vehicles | PASS | 112 of 112 materials change in the rain (100%) |
| wet:people | FAIL | 0 of 41 materials change in the rain (0%) |
| wet:props/other | WARN | 2 of 35 materials change in the rain (6%) |
| wind:trees | PASS | tree shader reads the wind (uWind 0.25 -> 1) |
| consoleErrors | PASS | 0 page errors |

Versus previous run:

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
| clear | 79.4 / 52.4 / 1331 | 139.4 / 38 / 1331 | 143.7 / 39.1 / 1331 | 133.9 / 46.7 / 1331 | 37.9 / 41.1 / 1145 | 19.4 / 17.7 / 986 |
| cloudy | 69.2 / 50 / 783 | 118.6 / 38.4 / 783 | 123.3 / 37.4 / 783 | 113.3 / 44.4 / 783 | 22 / 24.2 / 674 | 15.3 / 14.8 / 580 |
| rain | 63.5 / 46.4 / 474 | 103.1 / 39.2 / 475 | 108.2 / 36.3 / 475 | 104.9 / 44.1 / 475 | 15.5 / 18 / 409 | 12.6 / 14.1 / 352 |
| storm | 60 / 44.5 / 370 | 92.4 / 40.3 / 370 | 96 / 37 / 370 | 95.3 / 44.2 / 370 | 12.8 / 15.9 / 318 | 11.3 / 13.8 / 274 |
| fog | 68.7 / 50.4 / 166 | 114.9 / 40.3 / 166 | 119.7 / 37.9 / 166 | 112 / 46 / 166 | 29.2 / 30.6 / 143 | 14.3 / 14.1 / 123 |
| dust | 70.1 / 49.5 / 222 | 117.1 / 35.4 / 222 | 121.5 / 34.7 / 222 | 112.8 / 42.6 / 222 | 38.1 / 40.3 / 191 | 37 / 27.4 / 164 |

Not measured: whether it feels like real weather; LOW tier has no weather colour grade (post pass is off), so only sky, fog and light respond there.