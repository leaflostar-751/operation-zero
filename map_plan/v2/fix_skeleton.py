"""One-off data repair of skeleton.json so that roads really join (run once; it refuses to run twice).
 1. remove duplicated corridors (V6a lies on Garden Road, S2a lies 20 m beside the grid avenue AVN1) and put AVN1 on the traced axis
 2. close the Crestview grid: West and East Ring Avenues; grid avenues end on the boundary roads instead of in open space
 3. every other road end: trim an overshoot or extend (<= 260 m) to the road it should join; ends with nothing near stay as dead ends
 python3 fix_skeleton.py            (writes ../skeleton.json and prints a log)"""
import json, os, math, sys, copy
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); SK = os.path.join(HERE, '..', 'skeleton.json')
S = json.load(open(SK)); R = S['roads']
if 'AVW' in R: sys.exit('already repaired')
log = []
def P(k): return [list(map(float, p)) for p in R[k]['pts']]
def setp(k, pts): R[k]['pts'] = [[round(p[0], 1), round(p[1], 1)] for p in pts]

# ---- 1. duplicates
for k in ('V6a', 'S2a'):
    del R[k]; log.append(f'removed duplicate corridor {k}')
setp('AVN1', [(2855, -120), (2855, 2020)]); log.append('AVN1 moved to the traced avenue axis x=2855')

# ---- 2. close the Crestview grid
def z_on(k, x):                                   # z of road k at x (linear)
    p = P(k)
    for a, b in zip(p[:-1], p[1:]):
        if min(a[0], b[0]) <= x <= max(a[0], b[0]) and a[0] != b[0]: return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0])
# Garden Road (OV_E) runs on to the east boundary
pe = P('OV_E'); pe.append((3470.0, pe[-1][1] - 6)); setp('OV_E', pe)
for k, x in (('AVN0', 2420), ('AVN1', 2855), ('AVN2', 3340)):
    zs = z_on('OV_E', x); setp(k, [(x, zs), (x, 2000)]); log.append(f'{k} now runs from Garden Road (z={zs:.0f}) to AVE3 (z=2000)')
R['AVW'] = dict(R['AVE0'], name='West Ring Avenue', pts=[[1500, round(z_on('OV_E', 1530) + 0, 1)], [1500, 2000]])
R['AVE_R'] = dict(R['AVE0'], name='East Ring Avenue', pts=[[3470, round(z_on('OV_E', 3469) or 55, 1)], [3470, 2000]])
setp('AVW', [(1500, 85), (1500, 2000)]); setp('AVE_R', [(3470, round(z_on('OV_E', 3469) or 50)), (3470, 2000)])
pe = P('OV_E'); pe[0] = (1500.0, 86.0); setp('OV_E', pe)                 # starts on the west ring avenue
for k in ('AVE0', 'AVE1', 'AVE2', 'AVE3'): setp(k, [(1500, P(k)[0][1]), (3470, P(k)[0][1])])
log.append('added West/East Ring Avenues, grid avenues end on them')

# ---- 2b. joins that need a decision (traced roads that must meet)
zo = z_on('OV_E', 1953); setp('OV', [(1953, zo), (1952, 152)]); log.append('Oval Avenue North: from Garden Road to the oval ring top (it no longer starts in open space)')
b1 = P('BR1'); m0 = P('MKT')[0]; b1[-1] = m0; setp('BR1', b1); log.append('Bridge Road joined to Market Road start')
for k in ('B1w', 'B1e'): del R[k]; log.append(f'removed {k}: it ran 50-80 m beside the ring highway / West Ring Avenue (traced from the estimated image, redundant)')
bb = P('B1'); k_ = max(i for i, p in enumerate(bb) if p[0] <= 3470); a_, b_ = bb[k_], bb[k_ + 1]; q = (3470.0, a_[1] + (b_[1] - a_[1]) * (3470 - a_[0]) / (b_[0] - a_[0])); setp('B1', bb[:k_ + 1] + [q]); log.append('Crestview Boulevard ends on East Ring Avenue')

# ---- 3. generic attach: trim overshoot / extend short of the road they should join
def segs_of(skip):
    out = []
    for k, r in R.items():
        if k == skip or r['cls'] in ('rail', 'channel', 'track'): continue
        p = P(k)
        for a, b in zip(p[:-1], p[1:]): out.append((k, np.array(a), np.array(b)))
    return out
def hwid(k):
    from road_spec import width_profile
    return float(np.max(width_profile(k, R[k]['cls'], P(k)))) / 2
def fix_end(k, e, maxext=260.0, maxtrim=90.0):
    p = P(k); a = np.array(p[e]); b = np.array(p[1] if e == 0 else p[-2]); u = a - b; L = np.linalg.norm(u); u /= L
    best = None
    for k2, s0, s1 in segs_of(k):
        v = s1 - s0; den = u[0] * v[1] - u[1] * v[0]
        if abs(den) < 1e-9: continue
        r = s0 - a; t = (r[0] * v[1] - r[1] * v[0]) / den; s = (r[0] * u[1] - r[1] * u[0]) / den
        if 0 <= s <= 1 and -maxtrim <= t <= maxext:
            # already attached (end lies on the other road's asphalt)? then leave it
            d = np.linalg.norm(a - (s0 + v * np.clip(np.dot(a - s0, v) / np.dot(v, v), 0, 1)))
            if d <= hwid(k2) + 1.0: return 'attached', k2
            if best is None or abs(t) < abs(best[0]): best = (t, k2, a + u * t)
    if best is None: return 'free', None
    t, k2, q = best
    if t < 0:                                   # overshoot: cut back (drop vertices that lie beyond the crossing)
        pts = p if e == -1 else p[::-1]
        while len(pts) > 2 and np.linalg.norm(np.array(pts[-2]) - q) < 1e-6 or (len(pts) > 2 and np.dot(np.array(pts[-1]) - q, np.array(pts[-1]) - np.array(pts[-2])) > 0 and np.linalg.norm(np.array(pts[-2]) - np.array(pts[-1])) < abs(t)):
            pts = pts[:-1]; t += np.linalg.norm(np.array(pts[-1]) - np.array(pts[-2])) if False else 0; break
        pts = pts[:-1] + [tuple(q)]
        p = pts if e == -1 else pts[::-1]
    else:
        p = p + [tuple(q)] if e == -1 else [tuple(q)] + p
    setp(k, p); return ('trimmed' if t < 0 else 'extended', k2)
for k in list(R.keys()):
    if R[k]['cls'] in ('rail', 'channel', 'track') or k in ('H1', 'OV', 'BR1', 'B1'): continue
    for e in (0, -1):
        st, k2 = fix_end(k, e); log.append(f'{k} end {e}: {st}' + (f' -> {k2}' if k2 else ''))
S['roads'] = R; json.dump(S, open(SK, 'w'), indent=1); print('\n'.join(log))
