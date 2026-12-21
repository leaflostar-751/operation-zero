// Every townsperson gets a DIFFERENT job each game day (seeded by day number and the person), and the job decides where they stand
// and what they say when the hero talks to them (E). Anchors are resolved by Townsfolk against the real map.
export const ROLES = [
  { key: 'dukaandar', name: 'Dukaandar', anchor: 'shop', duties: ['dukaan khol raha hai', 'saman ginta hai', 'gaahak ka intezaar'], lines: ['Dukaan khuli hai. Zombies ki wajah se maal kam hai.', 'Aaj kal sirf zaroori cheezein bik rahi hain.'] },
  { key: 'kisaan', name: 'Kisaan', anchor: 'farm', duties: ['khet dekh raha hai', 'paani laga raha hai', 'fasal bacha raha hai'], lines: ['Raat ko zombies fasal roundte hain. Din mein kaam nipta leta hoon.', 'Jadi-bootiyan khet ke kinare milti hain.'] },
  { key: 'chowkidar', name: 'Chowkidar', anchor: 'lab', duties: ['lab ka pehra', 'gali ka gasht', 'raat ki taiyari'], lines: ['Main raat ko lab ke aas-paas rehta hoon. Tu bhi zyada door mat jana.', 'Zombies andhere mein tez ho jaate hain, haan.'] },
  { key: 'courier', name: 'Courier', anchor: 'far_home', duties: ['khat pahuncha raha hai', 'dawai ka dabba le ja raha hai', 'khabar de raha hai'], lines: ['Mohalle mohalle khabar pahunchata hoon. Aaj teen ghar zombies ne ghere hain.', 'Raste mein kuch crate dekhe, dawai wale lagte the.'] },
  { key: 'doctor', name: 'Doctor', anchor: 'lab', duties: ['marizon ko dekh raha hai', 'dawai ginta hai', 'namoona jaanch raha hai'], lines: ['Antidote ke liye zombie ke namoone, ek base, ek catalyst aur ek stabilizer chahiye.', 'APEX ka kaam theek hai. Lab mein usay waqt do.'] },
  { key: 'mazdoor', name: 'Mazdoor', anchor: 'apartment', duties: ['deewar thik kar raha hai', 'darwaza mazboot kar raha hai', 'malba hata raha hai'], lines: ['Darwaze mazboot kar raha hoon taake raat ko andar koi na aaye.', 'Meri talash mein na aana, kaam bohot hai.'] },
  { key: 'forager', name: 'Jadi-booti wala', anchor: 'park', duties: ['jadi-bootiyan chun raha hai', 'phool-patte dhoond raha hai', 'bagh mein ghoom raha hai'], lines: ['Bagh mein asal cheez milti hai. Dawai ki ek cheez dawakhane mein hai, doosri petrol store mein.', 'Ilaaj ke liye teen cheezein chahiye; main sirf rasta bata sakta hoon.'] },
  { key: 'student', name: 'Talib-e-ilm', anchor: 'any_home', duties: ['kitaab padh raha hai', 'dost ka intezaar', 'school ka saman le ja raha hai'], lines: ['Mere school ke store mein kuch namak jaisa saman tha. Shayad kaam aaye.', 'Zombies na ho to aaj imtihan tha.'] }
];

export function hash(a, b = 0) { let h = (Math.imul(a | 0, 2654435761) ^ Math.imul((b | 0) + 0x9e3779b9, 1597334677)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 2246822519) >>> 0; h ^= h >>> 13; return h >>> 0; }
export function roleFor(day, seed) { return ROLES[hash(day, seed) % ROLES.length]; }
export function dutyFor(role, day, seed) { return role.duties[hash(day * 7 + 1, seed) % role.duties.length]; }
export function lineFor(role, day, seed) { return role.lines[hash(day * 13 + 5, seed) % role.lines.length]; }
