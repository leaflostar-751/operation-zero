// Mission chain for the antidote story. Each mission has 1-3 objectives that are measured from the running game
// (counters since the mission became active); finishing one pays cash, can unlock shop tiers, and the next one starts.
const CHAIN = [
  { id: 'm1', title: 'Pehla Namoona', brief: 'Zombies maaro aur unke girae hue hare vials (namoone) uthao. APEX ko 3 namoone chahiye.', obj: [{ t: 'samples', n: 3, label: '3 namoone (vial) uthao' }], reward: { cash: 120 }, say: [['apex', 'Namoone mil gaye. Ab dawai ke teen hisse chahiye: Base, Catalyst, Stabilizer.']] },
  { id: 'm2', title: 'Dawai ka Saaman', brief: 'Teen crates mohalle ke ghron ke saamne hain (roshni ki lakeer dikhegi). Kisi se baat karke rasta bhi poochho (E).', obj: [{ t: 'ing', n: 3, label: '3 crates uthao (Base, Catalyst, Stabilizer)' }, { t: 'talk', n: 1, label: 'Kisi se baat karo (E)' }], reward: { cash: 200 }, say: [['goku', 'Teeno cheezein mil gayin. Lab ki taraf chalo.']] },
  { id: 'm3', title: 'Lab Chalao', brief: 'Lab (hara beacon) mein jao aur E dabao. Antidote banane ke dauran APEX lab ke paas rahegi.', obj: [{ t: 'reachLab', n: 1, label: 'Lab tak pahuncho' }, { t: 'synthStarted', n: 1, label: 'Antidote banana shuru karo (E)' }], reward: { cash: 100 }, say: [['apex', 'Shuru ho gaya. Ab hifazat tumhara kaam hai.']] },
  { id: 'm4', title: 'Hifazat', brief: 'Antidote 3 ghante mein tayyar hota hai. Tab tak raat ko lab ke aas-paas zombies roko.', obj: [{ t: 'doses', n: 2, label: '2 dose tayyar hon' }, { t: 'nightKills', n: 4, label: 'Raat mein 4 zombie maaro' }], reward: { cash: 250, unlock: 'armory_2' }, say: [['goku', 'Hifazat poori. Armory ka agla darja khul gaya.']] },
  { id: 'm5', title: 'Pehla Ilaaj', brief: 'Kisi zombie ke qareeb jao (3 meter) aur E dabao. Wo wapas insaan ban jayega.', obj: [{ t: 'cured', n: 1, label: '1 zombie theek karo' }], reward: { cash: 300 }, say: [['apex', 'Ilaaj kaam karta hai!'], ['goku', 'Ab shehar ko bachana hai.']] },
  { id: 'm6', title: 'Shehar ko Batao', brief: 'Logon se baat karo (E) aur 3 zombie theek karo. Har din logon ka kaam alag hota hai.', obj: [{ t: 'talk', n: 4, label: '4 logon se baat karo' }, { t: 'cured', n: 3, label: '3 zombie theek karo' }], reward: { cash: 500, unlock: 'armory_3' }, say: [['apex', 'Shehar ko khabar ho gayi.']] },
  { id: 'm7', title: 'Poora Ilaaj', brief: 'Raat ko zombies zyada hote hain. 10 zombie theek karo aur 2 raatein bacho.', obj: [{ t: 'cured', n: 10, label: '10 zombie theek karo' }, { t: 'nights', n: 2, label: '2 raatein bacho' }], reward: { cash: 1500, unlock: 'garage_pro' }, say: [['goku', 'Mission poora. Naye kaam tab milenge jab naya hissa banega.']] }
];

export class Missions {
  constructor(story) { this.story = story; this.chain = CHAIN; this.reachedLab = false; if (!this.story.s.missionBase) this.story.s.missionBase = this.snapshot(); }
  snapshot() { const s = this.story.s, t = s.totals; return { samples: t.samples, ing: t.ing, talk: t.talks, synthStarted: t.synthStarted, doses: t.doses, nightKills: t.nightKills, cured: s.cured, nights: t.nights, reachLab: 0 }; }
  value(type) {
    if (type === 'reachLab') return this.reachedLab ? 1 : 0;
    const base = this.story.s.missionBase || {}; const now = this.snapshot(); return Math.max(0, (now[type] || 0) - (base[type] || 0));
  }
  current() { const m = this.chain[this.story.s.mission]; if (!m) return null; return { ...m, obj: m.obj.map((o) => { const have = Math.min(o.n, this.value(o.t)); return { ...o, have, done: have >= o.n }; }), index: this.story.s.mission, total: this.chain.length }; }
  update() {
    const st = this.story, m = this.chain[st.s.mission]; if (!m) return;
    if (!this.reachedLab && st.lab && st.dist2lab(st.hero.position) < 6) this.reachedLab = true;
    const cur = this.current(); if (!cur || !cur.obj.every((o) => o.done)) return;
    if (m.reward.cash) st.wallet && st.wallet.add(m.reward.cash, 'mission');
    if (m.reward.unlock && !st.s.unlocks.includes(m.reward.unlock)) st.s.unlocks.push(m.reward.unlock);
    st.toast(`Mission poora: ${m.title} (+$${m.reward.cash}${m.reward.unlock ? ', ' + m.reward.unlock + ' khula' : ''})`, 'good');
    if (m.say) st.scene2(m.say);
    st.s.mission++; this.reachedLab = false; st.s.missionBase = this.snapshot(); st.save();
  }
}
