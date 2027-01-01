// Day / night split shared by the townsfolk (go home, come out) and the zombie system (night spawns).
/** 'day' | 'dusk' | 'night' | 'dawn' from the game hour */
export function phaseOf(h) {
  if (h >= 20 || h < 5.5) return 'night';
  if (h >= 17.5) return 'dusk';
  if (h < 6.5) return 'dawn';
  return 'day';
}
/** 0 in daylight .. 1 at full night, smooth (18:30 - 20:30 in, 05:00 - 06:30 out) */
export function nightLevel(h) {
  if (h >= 20.5 || h < 5.0) return 1;
  if (h >= 18.5) return (h - 18.5) / 2.0;
  if (h < 6.5) return 1 - (h - 5.0) / 1.5;
  return 0;
}
