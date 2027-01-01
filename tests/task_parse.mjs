// Plain node test: does the chat parser understand what the player really typed?   node tests/task_parse.mjs
import { norm } from '../src/ai/TextNorm.js';
import { parseTasks, resolveWho } from '../src/ai/TaskParse.js';

let pass = 0, fail = 0;
const sig = (p) => p.steps.map((s) => s.type === 'exercise' ? `${s.kind}:${s.reps}` : s.type === 'hunt' ? `hunt:${s.radius}` : `${s.act}`).join(' | ');
function T(text, want, who) {
  const p = parseTasks(norm(text)); const got = sig(p); let ok = got === want;
  if (who) { const w = resolveWho(p, 'goku').join(','); ok = ok && w === who; }
  if (ok) pass++; else { fail++; console.log(`FAIL  "${text}"\n   want: ${want}${who ? '  who=' + who : ''}\n   got : ${got}  who=${resolveWho(p, 'goku').join(',')}`); }
}
// the user's own sentences
T('pushups laga pullups laga', 'pushup:10 | pullup:5');
T('ya wala house ko redesigin ker mara samnan ya wala house ko taba ker da boomb sa', 'redesign | bomb');
T('pahal zombies mar do', 'hunt:90');
T('pushupes or pullups k waqat body ma glitches', 'pushup:10 | pullup:5');   // a bug report: steps found, the brain decides (no imperative)
// plain commands
T('10 pushups karo', 'pushup:10');
T('kar do pushups', 'pushup:10');
T('do pushups karo', 'pushup:2');
T('pushups 20 kar do', 'pushup:20');
T('das pullups lagao', 'pullup:10');
T('pachas squats', 'squat:50');
T('200 pushups karo', 'pushup:60');
T('5 baar situps kar', 'situp:5');
T('exercise karo', 'pushup:10 | pullup:5 | squat:12 | situp:10');
T('workout shuru karo 8 baar', 'pushup:8 | pullup:8 | squat:8 | situp:8');
T('push-ups aur pull-ups karo', 'pushup:10 | pullup:5');
T('baithak laga do', 'squat:12');
// zombies / houses
T('zombies ko maar do', 'hunt:90');
T('sab zombies khatam kar do', 'hunt:150');
T('ye ghar bomb se uda do', 'bomb');
T('is ghar ko tabah kar do', 'bomb');
T('samne wala ghar redesign kar do', 'redesign');
T('ghar ko tod ke dobara bana do', 'redesign');
T('pehle zombies mar do phir 10 pushups', 'hunt:90 | pushup:10');
T('pehle zombies mar do phir ghar bomb se uda do', 'hunt:90 | bomb');
T('ghar bomb se uda do', 'bomb', 'goku');
// who
T('apex pushups karo', 'pushup:10', 'apex');
T('tum dono pushups karo', 'pushup:10', 'goku,apex');
T('mere saath pushups karo', 'pushup:10', 'goku,hero');
T('main pushups karun', 'pushup:10', 'hero');
// things that must NOT become tasks
T('pushups ke waqt body me glitch aa raha hai', 'pushup:10');   // steps exist, but see below: imperative is false
T('car ka door nahi khul raha', '');
T('zombie kab aate hain', '');
T('kitne zombies mare', '');
T('ghar bahut sundar hai', '');
console.log(`parser: ${pass} pass, ${fail} fail`);

// the decision the brain makes: command or just a remark?
function isCommand(text, bug) { const p = parseTasks(norm(text)); return p.steps.length > 0 && (p.imperative || !p.questionish) && !(bug && !p.imperative); }
const D = [['pushups laga pullups laga', false, true], ['pushupes or pullups k waqat body ma glitches', true, false], ['zombie kab aate hain', false, false], ['kitne zombies mare', false, false], ['10 pushups karo', false, true], ['pushups ke waqt glitch hai', true, false], ['ghar bomb se uda do', false, true], ['pushups karo aur glitch fix karna', true, true]];
for (const [tx, bug, want] of D) { const got = isCommand(tx, bug); if (got === want) pass++; else { fail++; console.log(`FAIL command? "${tx}" want ${want} got ${got}`); } }
// asks
for (const [tx, want] of [['kya kar rahe ho', 'status'], ['kitne pushups hue', 'status'], ['kitne zombies mare', 'status'], ['muscles kitne bane', 'muscle'], ['taqat dikhao', 'muscle'], ['10 pushups karo', null]]) {
  const got = parseTasks(norm(tx)).ask; if (got === want) pass++; else { fail++; console.log(`FAIL ask "${tx}" want ${want} got ${got}`); }
}
// stop
for (const [tx, want] of [['ruk jao', true], ['bas karo', true], ['pushups band karo', true], ['10 pushups karo', false]]) {
  const got = parseTasks(norm(tx)).stop; if (got === want) pass++; else { fail++; console.log(`FAIL stop "${tx}" want ${want} got ${got}`); }
}
console.log(`total: ${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
