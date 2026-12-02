"""Export the generated world (world_v2_<variant>.pkl) into game tiles.
   python3 export_game.py world_v2_A.pkl ../../public/assets/world/v2
Game coordinates: x east, z SOUTH (north = -z, so the minimap and the satellite reference agree), origin = spawn (centre of Oval Gardens).
Per 250 m tile:  t_<ix>_<iz>.json  buildings [x,z,rotY,w,d,floors,type,seed], trees [x,z,species,scale,rot]
                 r_<ix>_<iz>.bin   baked road mesh (road_mesh.py: crowned surface, kerbs, median, paving, markings), one sub-mesh per material
index.json       tile list, roads (for the minimap), canal, spawn."""
import sys, os, json, math, pickle, struct, time
import numpy as np
from scipy.spatial import cKDTree
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import road_mesh as RM
import ground_splat
from road_spec import width_profile

TS = 250.0
TYPES = ['west_row', 'old_haveli', 'shop_row', 'crest_modern', 'crest_classic', 'bungalow', 'apartment', 'grey_structure', 'farmhouse', 'farm_shed']
RANGE = {'west_row': ((5.5, 8), (11, 15)), 'old_haveli': ((4.8, 6.4), (9, 13)), 'shop_row': ((13, 15), (10, 12)), 'crest_modern': ((10, 14), (15, 19)), 'crest_classic': ((12, 15), (16, 20)),
         'bungalow': ((10, 12), (13, 16)), 'apartment': ((14, 18), (12, 15)), 'grey_structure': ((8, 11), (12, 15)), 'farmhouse': ((10, 13), (7, 9)), 'farm_shed': ((8, 11), (4.5, 6))}
# species (TreeSpecies.js keys) by plan source; weights are cumulative-free lists
SP = {
    ('plot', 'west'): (['neem', 'mango', 'kikar', 'shisham', 'banyan', 'datepalm', 'ashoka'], [4, 3, 3, 3, 1, 2, 1]),
    ('plot', 'crest'): (['neem', 'ashoka', 'gulmohar', 'amaltas', 'datepalm', 'fanpalm', 'mango'], [3, 3, 2, 2, 2, 2, 1]),
    ('median', 'crest'): (['ashoka', 'fanpalm', 'datepalm', 'amaltas'], [4, 3, 2, 1]), ('median', 'west'): (['ashoka', 'fanpalm', 'neem'], [3, 2, 1]),
    ('road', 'any'): (['shisham', 'eucalyptus', 'neem', 'kikar', 'poplar', 'mango'], [4, 3, 3, 3, 2, 1]),
    ('canalbelt', 'any'): (['shisham', 'eucalyptus', 'kikar', 'poplar', 'bamboo', 'neem'], [4, 3, 3, 2, 2, 1]),
    ('fieldline', 'any'): (['poplar', 'eucalyptus', 'shisham', 'kikar'], [4, 3, 3, 2]),
    ('farm', 'any'): (['neem', 'mango', 'banyan', 'shisham', 'kikar'], [3, 3, 1, 3, 2]),
    ('park', 'any'): (['neem', 'gulmohar', 'amaltas', 'mango', 'fanpalm', 'shisham', 'ashoka'], [3, 2, 2, 2, 2, 2, 1]),
    ('channel', 'any'): (['bamboo', 'kikar', 'shisham'], [3, 3, 2]), ('rail', 'any'): (['kikar', 'dead', 'shisham'], [4, 1, 2]), ('landmark', 'any'): (['ashoka', 'fanpalm', 'neem'], [3, 2, 2]),
}
BUSH = {'crest': (['hedge', 'bougain_m', 'bougain_w'], [5, 2, 2]), 'west': (['bougain_m', 'hedge', 'bougain_w', 'bamboo'], [3, 3, 2, 1]), 'any': (['kikar', 'hedge', 'bougain_m'], [3, 3, 1])}
SPECIES = ['neem', 'shisham', 'kikar', 'eucalyptus', 'ashoka', 'datepalm', 'fanpalm', 'banyan', 'mango', 'poplar', 'gulmohar', 'amaltas', 'bougain_m', 'bougain_w', 'hedge', 'bamboo', 'dead']
HMETA = {'neem': 10, 'shisham': 13, 'kikar': 7, 'eucalyptus': 16, 'ashoka': 11, 'datepalm': 11, 'fanpalm': 14, 'banyan': 12, 'mango': 11, 'poplar': 18, 'gulmohar': 9, 'amaltas': 8, 'bougain_m': 2.4, 'bougain_w': 2.4, 'hedge': 1.1, 'bamboo': 7, 'dead': 7}


def pick(rng, spec):
    names, w = spec; w = np.array(w, float); return names[int(rng.choice(len(names), p=w / w.sum()))]


def main():
    pkl, out = sys.argv[1], sys.argv[2]; os.makedirs(out, exist_ok=True)
    for f in os.listdir(out):
        if f.startswith(('t_', 'r_')) or f in ('index.json', 'ground.png'): os.remove(os.path.join(out, f))
    t0 = time.time(); D = pickle.load(open(pkl, 'rb')); rng = np.random.default_rng(2026)
    oc = np.array(D['parks']['oval']['pts']).mean(0); S = (float(oc[0]), -float(oc[1]))
    tf = lambda x, z: (float(x) - S[0], -float(z) - S[1])
    tfp = lambda pts: [tf(p[0], p[1]) for p in pts]
    D2 = {'roads': [(k, n, c, tfp(pts)) for k, n, c, pts in D['roads']], 'lanes': [(tf(*l[0]), tf(*l[1]), l[2], l[3]) for l in D['lanes']], 'tracks': [(tf(*t[0]), tf(*t[1]), t[2]) for t in D['tracks']]}
    tile = lambda x, z: (int(math.floor(x / TS)), int(math.floor(z / TS)))
    tiles = {}
    T = lambda key: tiles.setdefault(key, {'b': [], 't': []})
    # ---- nearest road/lane (for facing the front of every building toward its street)
    samp = []
    def sample(p0, p1, step=5.0):
        L = math.hypot(p1[0] - p0[0], p1[1] - p0[1]); n = max(1, int(L / step))
        for i in range(n + 1): samp.append((p0[0] + (p1[0] - p0[0]) * i / n, p0[1] + (p1[1] - p0[1]) * i / n))
    for k, n, c, pts in D2['roads']:
        if c in ('channel', 'rail'): continue
        for a, b in zip(pts[:-1], pts[1:]): sample(a, b)
    for p0, p1, w, col in D2['lanes']: sample(p0, p1)
    kd = cKDTree(np.array(samp))
    # ---- buildings
    cnt = {}
    for b in D['buildings']:
        if b['kind'] == 'landmark': continue
        q = [tf(*p) for p in b['q']]; c = np.mean(q, axis=0)
        a = np.array(q[1]) - np.array(q[0]); bb = np.array(q[2]) - np.array(q[1]); e0, e1 = float(np.hypot(*a)), float(np.hypot(*bb))
        if e0 < 2 or e1 < 2: continue
        a /= e0; bb /= e1
        _, i = kd.query(c); v = np.array(samp[i]) - c; v /= max(1e-6, np.hypot(*v))
        cands = [(a, e0, e1), (-a, e0, e1), (bb, e1, e0), (-bb, e1, e0)]   # (front direction, depth, width)
        f, d, w = max(cands, key=lambda t: float(t[0] @ v))
        zone, fl = b['zone'], int(b['fl'])
        if b['kind'] == 'shed': ty = 'farm_shed'
        elif zone == 'crest':
            ty = 'apartment' if fl >= 4 else ('grey_structure' if fl == 3 and rng.random() < 0.5 else pick(rng, (['crest_modern', 'crest_classic', 'bungalow'], [4, 4, 2])))
        elif zone == 'old': ty = 'old_haveli' if fl <= 3 else 'west_row'
        else: ty = 'apartment' if fl >= 5 else ('shop_row' if fl <= 2 and w > 11 and rng.random() < 0.35 else 'west_row')
        (w0, w1), (d0, d1) = RANGE[ty]
        w = float(min(max(w, w0 * 0.8), w1 * 1.2)); d = float(min(max(d, d0 * 0.8), d1 * 1.2))
        floors = fl if ty in ('west_row', 'old_haveli', 'shop_row', 'apartment', 'grey_structure') else (1 if ty in ('farm_shed', 'farmhouse') else 2)
        rot = math.atan2(f[0], f[1])
        T(tile(*c))['b'].append([round(float(c[0]), 2), round(float(c[1]), 2), round(rot, 3), round(w, 2), round(d, 2), floors, TYPES.index(ty), int(rng.integers(1, 9999))])
        cnt[ty] = cnt.get(ty, 0) + 1
    # ---- trees (cleared around the spawn lawn so the test vehicles/zombies have room)
    clear = (0.0, 12.0, 48.0); nT = 0
    for x, z, h, kind, ph, src in D['trees']:
        x, z = tf(x, z)
        if math.hypot(x - clear[0], z - clear[1]) < clear[2]: continue
        zone = 'crest' if x + S[0] > 1400 else 'west'
        if kind == 'bush': sp = pick(rng, BUSH.get(zone, BUSH['any']))
        else:
            spec = SP.get((src, zone)) or SP.get((src, 'any')) or SP[('road', 'any')]; sp = pick(rng, spec)
        sc = float(min(1.6, max(0.55, (h if h > 1.0 else HMETA[sp]) / HMETA[sp])))
        T(tile(x, z))['t'].append([round(x, 2), round(z, 2), SPECIES.index(sp), round(sc, 2), round(float(ph) * 6.2832 % 6.2832, 2)]); nT += 1
    # ---- road tiles (baked)
    road_tiles = {}
    keys_for_road = set(tiles.keys())
    def seg_tiles(p0, p1):
        L = math.hypot(p1[0] - p0[0], p1[1] - p0[1]); n = max(1, int(L / 40))
        for i in range(n + 1): keys_for_road.add(tile(p0[0] + (p1[0] - p0[0]) * i / n, p0[1] + (p1[1] - p0[1]) * i / n))
    for k, n, c, pts in D2['roads']:
        if c in ('channel', 'rail'): continue
        for a, b in zip(pts[:-1], pts[1:]): seg_tiles(a, b)
    for p0, p1, w, col in D2['lanes']: seg_tiles(p0, p1)
    for p0, p1, w in D2['tracks']: seg_tiles(p0, p1)
    nbytes = 0
    for key in sorted(keys_for_road):
        ix, iz = key; m = 4.0
        # bake in PLAN coordinates (road_mesh thresholds like 'Crestview = x > 1400' use them), then move to game space when writing
        box = [ix * TS - m + S[0], -((iz + 1) * TS + m) - S[1], (ix + 1) * TS + m + S[0], -(iz * TS - m) - S[1]]
        mesh, st = RM.bake(D, box, 3.0, seed=(ix + 100) * 1000 + (iz + 100))
        if not any(b.P for b in mesh.b.values()): continue
        nbytes += write_road(os.path.join(out, f'r_{ix}_{iz}.bin'), mesh, S); road_tiles[key] = 1; T(key)
    # ---- files
    index = {'tile': TS, 'spawn': {'x': 0, 'z': 4, 'yaw': 0}, 'origin_plan': {'x': round(S[0], 2), 'z_plan': round(-S[1], 2)}, 'types': TYPES, 'species': SPECIES, 'tiles': {}, 'roads': [], 'canal': None}
    for (ix, iz), v in tiles.items():
        fn = f't_{ix}_{iz}.json'; json.dump({'b': v['b'], 't': v['t']}, open(os.path.join(out, fn), 'w'), separators=(',', ':'))
        index['tiles'][f'{ix}_{iz}'] = [len(v['b']), len(v['t']), 1 if (ix, iz) in road_tiles else 0]
    TYPE_MAP = {'highway': 'highway', 'avenue': 'main', 'street': 'street', 'track': 'street'}
    for k, n, c, pts in D['roads']:
        if c in ('channel', 'rail'): continue
        P = tfp(pts); w = float(np.mean(width_profile(k, c, pts)))
        index['roads'].append({'id': k, 'name': n, 'type': TYPE_MAP.get(c, 'street'), 'w': round(w, 1), 'pts': [[round(a, 1), round(b, 1)] for a, b in P]})
    index['minor'] = [{'id': k, 'w': 6.0, 'pts': [[round(a, 1), round(b, 1)] for a, b in tfp(pts)]} for k, n, c, pts in D['roads'] if c == 'channel']
    can = D['canal']; cp = [tf(x, z) for x, z, w in can]; index['canal'] = {'w': round(float(np.mean([w for x, z, w in can])), 1), 'pts': [[round(a, 1), round(b, 1)] for a, b in cp[::6]]}
    index['parks'] = []
    for pid, pk in D['parks'].items():
        if pk['kind'] in ('park', 'water'):
            q = tfp(pk['pts'][::(2 if len(pk['pts']) > 24 else 1)]); index['parks'].append({'id': pid, 'name': pk['name'], 'kind': pk['kind'], 'pts': [[round(a, 1), round(b, 1)] for a, b in q]})
    sp = ground_splat.make(D, os.path.join(out, 'ground.png'))
    index['splat'] = {'file': 'ground.png', 'x0': round(sp['xmin'] - S[0], 1), 'z0': round(-sp['zmax'] - S[1], 1), 'w': sp['w'], 'h': sp['h']}
    json.dump(index, open(os.path.join(out, 'index.json'), 'w'), separators=(',', ':'))
    tot = sum(os.path.getsize(os.path.join(out, f)) for f in os.listdir(out))
    print(json.dumps({'sec': round(time.time() - t0, 1), 'tiles': len(tiles), 'buildings': sum(cnt.values()), 'by_type': cnt, 'trees': nT, 'road_tiles': len(road_tiles), 'road_MB': round(nbytes / 1e6, 2), 'total_MB': round(tot / 1e6, 2)}))


def write_road(path, mesh, S):
    mats = []; blobs = []
    pad = lambda b: b + b'\0' * (-len(b) % 4)
    for name, b in mesh.b.items():
        if not b.P: continue
        P = np.concatenate(b.P).astype('<f4'); P[:, 0] -= S[0]; P[:, 2] = -P[:, 2] - S[1]             # plan (x east, z north) -> game (x east, z south, origin = spawn)
        Nn = np.concatenate(b.N).copy(); Nn[:, 2] = -Nn[:, 2]; N = np.clip(np.round(Nn * 127), -127, 127).astype('i1'); UV = np.concatenate(b.UV).astype('<f4')
        I = np.concatenate(b.I)[:, [0, 2, 1]]                                                          # the z flip mirrors the mesh: keep faces pointing up
        wide = len(P) >= 65535; I = I.astype('<u4' if wide else '<u2')
        mats.append({'n': name, 'v': int(len(P)), 'i': int(I.size), 'wide': int(wide)}); blobs += [pad(P.tobytes()), pad(N.tobytes()), pad(UV.tobytes()), pad(I.tobytes())]
    hdr = pad(json.dumps({'mats': mats}, separators=(',', ':')).encode())
    with open(path, 'wb') as f:
        f.write(b'OZR1'); f.write(struct.pack('<I', len(hdr))); f.write(hdr)
        for bl in blobs: f.write(bl)
    return os.path.getsize(path)


if __name__ == '__main__':
    main()
