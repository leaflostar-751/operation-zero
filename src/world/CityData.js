/**
 * Redwater City layout (fictional names), traced from the owner's reference map screenshot (1286 x 583 px).
 * Pixel -> game metres:  x = (px - 1050) * K,  z = (py - 300) * K   (north = -z, east = +x)
 * The spawn / proving ground (game origin) sits on the open land east of the canal.
 * K = 0.7 m per pixel (compact version of the map: ~0.85 km x 0.6 km; roads and buildings keep real-world sizes).
 */
export const K = 0.7;
export const ORIGIN_PX = [1050, 300];
export const px = (x, y) => [(x - ORIGIN_PX[0]) * K, (y - ORIGIN_PX[1]) * K];
const P = (pts) => pts.map(([x, y]) => px(x, y));

export const MAP_BOUNDS = { minX: -840, maxX: 270, minZ: -330, maxZ: 330 };

/** type: highway (dual carriageway + median) | main (2 lanes + centre line) | street (lane) */
export const ROADS = [
  { name: 'Ring Highway', type: 'highway', w: 22, pts: P([[372, -120], [400, 0], [445, 290], [470, 470], [495, 583], [520, 700]]) },
  { name: 'North Bypass', type: 'highway', w: 20, pts: P([[300, 500], [470, 470], [600, 442], [700, 425], [760, 395], [790, 330], [820, 200], [850, 100], [875, -20], [890, -120]]) },
  { name: 'Quarry Road', type: 'main', w: 12, pts: P([[190, -80], [150, 0], [100, 120], [0, 320], [-70, 440]]) },
  { name: 'Maple Road', type: 'main', w: 10, pts: P([[205, -120], [205, 0], [205, 583], [205, 720]]) },
  { name: 'Crestview Boulevard', type: 'main', w: 12, pts: P([[540, 100], [700, 100], [850, 96], [930, 100], [1000, 112], [1400, 138]]) },
  { name: 'Willow Road', type: 'main', w: 10, pts: P([[790, 520], [1000, 520], [1290, 525]]) },
  { name: 'Quarter Link North', type: 'street', w: 7, pts: P([[0, 150], [205, 150], [385, 148]]) },
  { name: 'Quarter Link South', type: 'street', w: 7, pts: P([[-60, 420], [205, 425], [470, 420]]) },
  { name: 'Alder Road', type: 'street', w: 7, pts: P([[545, -120], [550, 200], [560, 450], [565, 720]]) },
  { name: 'Central Road', type: 'street', w: 7, pts: P([[650, -120], [655, 200], [650, 430]]) },
  { name: 'Market Road', type: 'street', w: 7, pts: P([[560, 290], [760, 300]]) },
  { name: 'Ridge Road', type: 'street', w: 7, pts: P([[470, 215], [740, 225]]) },
  { name: 'Campus Road', type: 'street', w: 7, pts: P([[300, 200], [372, 205]]) },
  { name: 'Farm Road', type: 'street', w: 6, pts: P([[930, 300], [1100, 340], [1290, 455]]) }
];

export const CANAL = {
  name: 'Redwater Canal',
  w: 34,
  pts: P([[925, -120], [905, 0], [885, 120], [855, 260], [825, 350], [795, 420], [755, 500], [725, 583], [695, 720]])
};
/** crossing points where the canal wall opens (bridges) */
export const BRIDGES = [{ name: 'Redwater Bridge', at: px(886, 100), len: 70 }];

export const MINOR_CANALS = [
  { name: 'Alder Channel', w: 5, pts: P([[520, -120], [545, 0], [548, 100], [550, 200], [556, 300], [560, 420]]) },
  { name: 'Reed Channel', w: 4, pts: P([[880, 232], [860, 300], [840, 380], [800, 470], [775, 583]]) }
];

/**
 * Districts (pixel rectangles). type: colony = lanes + attached houses, villa = gated high-society plots,
 * factory = walled industrial compounds, village = sparse farmhouses.
 */
export const ZONES = [
  { name: 'Foundry Row', type: 'factory', rect: [-100, -125, 345, 330] },
  { name: 'West Quarter', type: 'colony', rect: [-100, 345, 380, 740], dens: 0.96 },
  { name: 'Old Quarter', type: 'colony', rect: [440, -130, 800, 740], dens: 0.96 },
  { name: 'Crestview Estates', type: 'villa', rect: [940, -130, 1400, 215], dens: 1 },
  { name: 'Harvest Village', type: 'village', rect: [940, 330, 1400, 740], dens: 0.12 }
];

export const LANDMARKS = [
  { id: 'general-hospital', kind: 'hospital', name: 'Redwater General Hospital', at: px(402, 36), w: 60, d: 20, floors: 5, yaw: 0 },
  { id: 'skyline-hotel', kind: 'hotel', name: 'Skyline Hotel', at: px(412, 146), w: 30, d: 30, floors: 12, yaw: 0 },
  { id: 'summit-univ', kind: 'university', name: 'Summit University', at: px(335, 205), w: 64, d: 42, floors: 3, yaw: 0 },
  { id: 'elm-park', kind: 'park', name: 'Elm Park', at: px(425, 285), w: 84, d: 56, floors: 0, yaw: 0 },
  { id: 'eye-hospital', kind: 'hospital', name: 'Clearview Eye Hospital', at: px(745, 292), w: 44, d: 18, floors: 4, yaw: 0 },
  { id: 'grand-pavilion', kind: 'wedding', name: 'Grand Pavilion', at: px(160, 430), w: 46, d: 34, floors: 3, yaw: 0 },
  { id: 'royal-pavilion', kind: 'wedding', name: 'Royal Pavilion', at: px(212, 560), w: 44, d: 32, floors: 3, yaw: 0 },
  { id: 'meadow-park', kind: 'park', name: 'Meadow Park', at: px(1235, 262), w: 80, d: 60, floors: 0, yaw: 0 },
  { id: 'dairy-farm', kind: 'farm', name: 'Green Acre Dairy Farm', at: px(1260, 520), w: 100, d: 66, floors: 1, yaw: 0 },
  { id: 'crestview-gate', kind: 'gate', name: 'Crestview Estates', at: px(930, 102), w: 30, d: 4, floors: 1, yaw: 0 },
  { id: 'community-library', kind: 'community', name: 'Community Library', at: px(500, 120), w: 30, d: 30, floors: 1 },
  { id: 'health-post', kind: 'community', name: 'Health Post', at: px(40, 470), w: 30, d: 30, floors: 1 },
  { id: 'market-hall', kind: 'community', name: 'Market Hall', at: px(610, 365), w: 30, d: 30, floors: 1 },
  { id: 'school-1', kind: 'school', name: 'Riverside High School', at: px(360, 520), w: 56, d: 30, floors: 2 },
  { id: 'school-2', kind: 'school', name: 'Pine Ridge Academy', at: px(1010, 40), w: 46, d: 28, floors: 2 },
  { id: 'fuel-ring', kind: 'petrol', name: 'Redwater Fuel Stop', at: px(468, 330), w: 28, d: 20, floors: 1 },
  { id: 'fuel-bypass', kind: 'petrol', name: 'Northline Fuel', at: px(720, 430), w: 28, d: 20, floors: 1 },
  { id: 'spice-corner', kind: 'shop', name: 'Spice Corner', at: px(772, 374), w: 12, d: 12, floors: 2, color: '#d9542b' },
  { id: 'terrace-grill', kind: 'shop', name: 'Terrace Grill Rooftop', at: px(470, 541), w: 16, d: 13, floors: 3, color: '#b8862b' },
  { id: 'lantern-cafe', kind: 'shop', name: 'Lantern Cafe', at: px(902, 204), w: 12, d: 11, floors: 2, color: '#6a3d8f' },
  { id: 'quick-bite', kind: 'shop', name: 'Quick Bite', at: px(1204, 240), w: 12, d: 10, floors: 2, color: '#c2331f' },
  { id: 'corner-bites', kind: 'shop', name: 'Corner Bites', at: px(1108, 330), w: 11, d: 10, floors: 2, color: '#1c6fb0' },
  { id: 'atlas-store', kind: 'shop', name: 'Atlas Store', at: px(1060, 250), w: 16, d: 12, floors: 3, color: '#2b3d6b' },
  { id: 'indigo-boutique', kind: 'shop', name: 'Indigo Boutique', at: px(1170, 353), w: 12, d: 10, floors: 2, color: '#0e7c86' },
  { id: 'iron-yard-gym', kind: 'shop', name: 'Iron Yard Gym', at: px(1000, 235), w: 18, d: 14, floors: 2, color: '#222222' }
];
