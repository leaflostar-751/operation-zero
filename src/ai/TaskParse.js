// TASK PARSE: reads a normalised sentence (see TextNorm.js) and says WHAT the player asked GOKU / APEX / the hero to DO.
// Pure function, no game objects, so it can be tested with plain node (tests/task_parse.mjs).
//   exercises  pushup / pullup / squat / situp (+ how many), or a whole circuit for "exercise karo"
//   hunt       "zombies mar do"
//   house      "ye ghar bomb se uda do" (bomb) / "ghar redesign kar do" (pull down and rebuild)
//   stop       "ruk jao", "bas karo"
//   ask        "kya kar rahe ho", "kitne pushup hue", "muscles kitne bane"
// A sentence can hold several steps ("pehle zombies mar do phir 10 pushups") and they keep their order.

export const KINDS = ['pushup', 'pullup', 'squat', 'situp'];
export const DEFAULT_REPS = { pushup: 10, pullup: 5, squat: 12, situp: 10 };
export const MAX_REPS = 60;

const KIND_RX = {
  pushup: /\b(push ?ups?\w*|pus ?ups?|pushap\w*|dands?)\b/g,
  pullup: /\b(pull ?ups?\w*|chin ?ups?\w*|pul ?ups?\w*)\b/g,
  squat: /\b(squats?|baithak\w*)\b/g,
  situp: /\b(sit ?ups?\w*|crunch\w*)\b/g
};
const GENERIC = /\b(exercises?|excercises?|exersises?|warzish|warzesh|kasrat|workout|work out|gym|fitness|training|musel|muscle|muscles|body bana\w*)\b/;
const NUM = { ek: 1, one: 1, do: 2, two: 2, teen: 3, three: 3, char: 4, chaar: 4, four: 4, panch: 5, paanch: 5, five: 5, chhe: 6, che: 6, chhah: 6, six: 6, saat: 7, seven: 7, aath: 8, eight: 8, nau: 9, nine: 9, das: 10, ten: 10, gyarah: 11, barah: 12, twelve: 12, pandrah: 15, fifteen: 15, bees: 20, twenty: 20, pachees: 25, tees: 30, thirty: 30, chalis: 40, forty: 40, pachas: 50, fifty: 50, sau: 100, hundred: 100 };
const UNIT = /^(baar|bar|times|time|reps?|set|sets|wale|wali)$/;

const BOMB = /\b(bo{1,2}mb\w*|bam|bamb|blast|dhamaka|dhamake|explo\w*|dynamite|tnt)\b/;
const DEMO = /\b(tabah\w*|tabaah\w*|taba|tabaa|barbad\w*|uda|udao|udado|udaa|udana|ura|urao|gira|girao|girado|girana|dha|dhaa|dhado|demolish|destroy|todo|tod|todna|mita|mitao|nest|khatam)\b/;
const REDES = /\b(re ?desig\w*|naya design|naye design|nayi design|dobara|dubara|rebuild|re build|naya bana\w*|naye sire|badal|badlo|badalna|renovat\w*|makeover|nayi shakal|naya roop|naya rang|naya ghar)\b/;
const HOUSE = /\b(ghar|gher|house|houses|makaan|makan|building|imarat|kothi|haveli|bungalow|flat|dukaan|dukan|shop)\b/;
const ZOMBIE = /\b(zombie|zombies|zombi|zombis|zombiyon|zomby|zombiyan|zombiyo)\b/;
const KILL = /\b(mar|maar|maaro|maro|marna|maarna|khatam|khatm|saaf|safaya|kill|shoot|hunt|nipta\w*|nipat\w*|goli|fire|uda|udao|ura|eliminate|clear)\b/;
const STOP = /\b(ruk jao|rukjao|ruko|ruk|rukna|bas kar|bas karo|bas ab|ab bas|band kar|band karo|stop|chhod do|chod do|rehne do|cancel|mat karo|mat kar|mat karna)\b/;
const IMPER = /\b(kar|karo|kro|krdo|karwa|karao|karwao|karna|karen|kare|karde|laga|lagao|lagana|lagado|shuru|start|chalo|chal|do|de|dena|bana|banao|maar|mar|maro|uda|udao|gira|girao|tod|todo|badlo|badal|nipta\w*|nikal|jao|kardo|kro|krna)\b/;
const QUESTION = /\?|\b(kya|kyun|kyu|kaise|kaisay|kab|kitn\w*|kaun|kon|kahan|kidhar)\b/;
const STATUS = /\b(kya kar rah\w*|kya kr rah\w*|kaam kahan|ab tak|progress|status)\b|\bkitn\w*\b.*\b(ho gay\w*|hue|hui|hua|kiye|kiya|mare|mari|bache|baqi|bane|bani)\b/;
const MUSCLE = /\b(muscle|muscles|musel|taqat|strength|fitness|bicep|biceps|seena|chest)\b/;
const BOTH = /\b(dono|donon|both|teeno|tino|tum sab|aap sab|tum sabhi|aap sabhi|everyone)\b/;
const SEQ = /\b(?:phir|fir|uske baad|us ke baad|uske bad|then|baad mein|aur phir|iske baad|is ke baad)\b/;
const OR = /\b(?:ya|or|aur|and)\b|,|(?=\b(?:ye|wo|woh|us|is|iss|uss) wala\b)/;   // a new house task starts at "ya", "aur" or "ye wala ..."

const numWord = (w) => (w === undefined ? null : /^\d{1,3}$/.test(w) ? +w : NUM[w] ?? null);

/** number written right before or after the exercise word ("10 pushups", "pushups 10", "das pushups", "do baar") */
function repsAround(t, m) {
  const bw = t.slice(0, m.index).trim().split(' '), before = bw.pop();
  if (before === 'do' && /^(kar|kr|ker|karo|laga|lagao|de|dena|bana|banao|kardo|karwa)$/.test(bw[bw.length - 1] || '')) return numAfter(t, m);   // "kar do pushups": that "do" means "please"
  const n = numWord(before);
  return n !== null ? n : numAfter(t, m);
}
function numAfter(t, m) {
  const after = t.slice(m.index + m[0].length).trim().split(' ');
  const n = numWord(after[0]);
  if (n !== null && (after[0] !== 'do' || UNIT.test(after[1] || ''))) return n;
  return null;
}

function parsePart(part) {
  const steps = [];
  let capped = false;
  // ---- exercises, in the order they are written
  const found = [];
  for (const k of KINDS) { const rx = new RegExp(KIND_RX[k].source, 'g'); let m; while ((m = rx.exec(part))) found.push({ kind: k, index: m.index, m }); }
  found.sort((a, b) => a.index - b.index);
  const globalReps = (() => { const g = part.match(/\b(\d{1,3})\s*(baar|bar|times|reps?|set|sets|wale|wali)\b/); return g ? +g[1] : null; })();
  const seen = new Set();
  const ex = [];
  for (const f of found) {
    if (seen.has(f.kind)) continue; seen.add(f.kind);
    let n = repsAround(part, f.m); if (n === null) n = globalReps; if (n === null) n = DEFAULT_REPS[f.kind];
    if (n > MAX_REPS) { n = MAX_REPS; capped = true; } if (n < 1) n = 1;
    ex.push({ type: 'exercise', kind: f.kind, reps: n });
  }
  if (!ex.length && GENERIC.test(part) && !MUSCLE_ONLY(part)) {
    let n = globalReps; if (n !== null && n > MAX_REPS) { n = MAX_REPS; capped = true; }
    for (const k of KINDS) ex.push({ type: 'exercise', kind: k, reps: n || DEFAULT_REPS[k] });
  }
  steps.push(...ex);
  // ---- zombies
  if (ZOMBIE.test(part) && KILL.test(part) && !(HOUSE.test(part) && (BOMB.test(part) || REDES.test(part)))) {
    steps.push({ type: 'hunt', radius: /\b(sab|sabhi|saare|sare|all|tamam|har)\b/.test(part) ? 150 : 90 });
  }
  // ---- houses: "ya" / "or" start a new house task ("redesign this one, or bomb that one")
  for (const seg of part.split(OR)) {
    const hasHouse = HOUSE.test(seg) || (HOUSE.test(part) && !ZOMBIE.test(seg));
    if (!hasHouse) continue;
    if (BOMB.test(seg)) steps.push({ type: 'house', act: 'bomb' });
    else if (REDES.test(seg)) steps.push({ type: 'house', act: 'redesign' });
    else if (DEMO.test(seg) && !ZOMBIE.test(seg)) steps.push({ type: 'house', act: 'bomb' });
  }
  return { steps, capped };
}
// "muscle" alone is a question about the body, not a request for a workout
function MUSCLE_ONLY(part) { return /\b(muscle|muscles|musel)\b/.test(part) && !/\b(exercise|workout|gym|kasrat|warzish|training|bana\w*)\b/.test(part); }

// the way people really type: "ker da" = "kar do", "samnan" = "saamne"
function fixTypos(t) {
  return t.replace(/\bker\b/g, 'kar').replace(/\bkerna\b/g, 'karna').replace(/\bkera\b/g, 'kar').replace(/\bkr\b/g, 'kar').replace(/\bda\b/g, 'do').replace(/\bdalo\b/g, 'do')
    .replace(/\b(samnan|samnay|samney|saamnay|saamnan|saamne|samne)\b/g, 'samne').replace(/\bya wala\b/g, 'ye wala');
}

export function parseTasks(t) {
  t = fixTypos(String(t || '').trim());
  const out = { steps: [], capped: false, stop: false, ask: null, imperative: IMPER.test(t), questionish: QUESTION.test(t), who: { named: [], both: false, heroJoin: false, heroOnly: false }, hasNoun: false };
  for (const part of t.split(SEQ)) { const r = parsePart(part); out.steps.push(...r.steps); out.capped = out.capped || r.capped; }
  out.hasNoun = out.steps.length > 0 || ZOMBIE.test(t) || HOUSE.test(t) || GENERIC.test(t);
  out.stop = STOP.test(t);
  if (MUSCLE.test(t) && !out.steps.length && (out.questionish || /\b(dikha|dikhao|batao|bata)\b/.test(t))) out.ask = 'muscle';
  else if (STATUS.test(t) && (out.hasNoun || /kya kar rah|kya kr rah/.test(t))) out.ask = 'status';
  // ---- who
  if (/\bgoku\b/.test(t)) out.who.named.push('goku');
  if (/\bapex\b/.test(t)) out.who.named.push('apex');
  out.who.both = BOTH.test(t) || out.who.named.length === 2;
  out.who.heroJoin = /\b(mere (saath|sath|sang)|saath saath|sath sath|hum sab|hum teeno|main bhi|mai bhi|mein bhi|mujhe bhi)\b/.test(t);
  out.who.heroOnly = !out.who.heroJoin && !out.who.named.length && !out.who.both &&
    (/\b(main|mai|mein)\b.*\b(karun|karu|karunga|karungi|krun|kru|karta|karti)\b/.test(t) || /\b(mujhe|mujhay|mujhko)\b.*\b(karna hai|karni hai|karna chahta|karne do|karne dena)\b/.test(t));
  return out;
}

/** which people do an exercise / hunt, given the open chat page: ['goku'|'apex'|'hero', ...] */
export function resolveWho(p, page) {
  if (p.who.heroOnly) return ['hero'];
  let w = p.who.both ? ['goku', 'apex'] : p.who.named.length ? [...p.who.named] : [page];
  if (p.who.heroJoin) w = [...w, 'hero'];
  return w;
}
