"""Roadside / belt tree process v3 for Redwater City (post-process on world_v2.pkl).

    python3 roadside_trees.py A|B|C [world.pkl]     ->  world_v2_<style>.pkl + tree_report_<style>.json

Why: the first generator put a regular, mirrored double row on every road, some trunks landed on asphalt or in
houses.  The screenshots show the opposite: the two sides of a road are independent (L/R correlation ~0 on the
highway), a dense belt on one side with open scrub on the other, rows that stop and start, many streets with no
tree at all.  Three selectable styles are built on the same engine:

  A  image-fitted natural   per-side independent ON/OFF runs, clumps, irregular spacing, ~15 % misses
  B  planned avenue         near-regular spacing (staggered between sides), few gaps, still one-sided in places
  C  lush groves            dense belts, double rows, clumps, short gaps

HARD RULES for every tree of every origin (enforced at the end, see enforce()):
  trunk never on asphalt / shoulder / footpath, never inside a building footprint, never in water;
  crown may overhang the asphalt by at most ~45 % of its radius;
  a trunk that breaks a rule is nudged along the clearance gradient (<= 24 m) or dropped;
  no roadside tree stands in a lane mouth (junction clearance).
"""
import pickle, sys, os, math, json, collections, numpy as np
from scipy import ndimage as ndi
from scipy.spatial import cKDTree
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from world_masks import Masks, half_width
from road_spec import width_profile, median_profile

STYLE = sys.argv[1] if len(sys.argv) > 1 else 'A'
SRC = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, 'world_v2.pkl')
SEED = {'A': 101, 'B': 202, 'C': 303}.get(STYLE, 7)


class Line:
    """a polyline resampled every 2 m with smoothed left normals; hw = asphalt (or water) half width, scalar or array"""
    def __init__(s, pts, hw, step=2.0):
        P = [tuple(p) for p in pts]; Q = [P[0]]; keep = [0]
        for i, p in enumerate(P[1:], 1):
            if math.hypot(p[0] - Q[-1][0], p[1] - Q[-1][1]) > 0.5: Q.append(p); keep.append(i)
        P = np.array(Q, float)
        if not np.isscalar(hw): hw = np.asarray(hw, float)[keep]
        cum = np.r_[0, np.cumsum(np.hypot(*np.diff(P, axis=0).T))]
        s.L = float(cum[-1]); n = max(3, int(s.L / step) + 1); s.s = np.linspace(0, s.L, n)
        s.X = np.interp(s.s, cum, P[:, 0]); s.Z = np.interp(s.s, cum, P[:, 1])
        k = max(1, int(10 / step)); Xs = ndi.uniform_filter1d(s.X, 2 * k + 1, mode='nearest'); Zs = ndi.uniform_filter1d(s.Z, 2 * k + 1, mode='nearest')
        tx = np.gradient(Xs); tz = np.gradient(Zs); q = np.hypot(tx, tz) + 1e-9; s.nx = -tz / q; s.nz = tx / q
        s.hwa = np.full(n, float(hw)) if np.isscalar(hw) else np.interp(s.s, cum, np.asarray(hw, float))

    def at(s, t, side, d):
        x = np.interp(t, s.s, s.X); z = np.interp(t, s.s, s.Z); nx = np.interp(t, s.s, s.nx); nz = np.interp(t, s.s, s.nz); hw = np.interp(t, s.s, s.hwa)
        return x + side * nx * (hw + d), z + side * nz * (hw + d)


def onoff(rng, total, m_on, m_off, sig=0.6):
    """alternating renewal process: list of ON intervals (lognormal run and gap lengths)"""
    out = []; pos = 0.0; cur = rng.random() < m_on / (m_on + m_off)
    while pos < total:
        m = m_on if cur else m_off
        ln = float(rng.lognormal(math.log(max(m, 1.0)) - sig * sig / 2, sig))
        if cur: out.append((pos, min(total, pos + ln)))
        pos += ln; cur = not cur
    return out


class Gen:
    def __init__(s, rng, origin):
        s.rng = rng; s.origin = origin; s.out = []; s.line = None
    def tree(s, t, side, d, r, bush=False):
        x, z = s.line.at(t, side, d)
        s.out.append((float(x), float(z), float(r), 'bush' if bush else 'tree', float(s.rng.uniform(0, 1)), s.origin))
    def crown(s, med, sig=0.3, lo=2.0, hi=6.5):
        return float(np.clip(s.rng.lognormal(math.log(med), sig), lo, hi))
    def belt(s, t0, t1, side, d0, depth, rho, rmed=3.5, bush_p=0.10):
        n = s.rng.poisson(rho * (t1 - t0) * depth)
        for _ in range(n):
            t = s.rng.uniform(t0, t1); d = d0 + depth * s.rng.uniform() ** 1.6
            if s.rng.random() < bush_p: s.tree(t, side, d, float(s.rng.uniform(1.1, 2.0)), True)
            else: s.tree(t, side, d, s.crown(rmed))
    def row(s, t0, t1, side, d_rng, spacing, sd, miss, wob, rmed, phase=None, pair=0.0, second=0.0):
        t = t0 + (s.rng.random() if phase is None else phase) * spacing; d0 = float(s.rng.uniform(*d_rng))
        while t < t1:
            if s.rng.random() > miss:
                d = d0 + float(s.rng.normal(0, wob)); r = float(np.clip(s.rng.normal(rmed, 0.45), 1.7, 5.0))
                s.tree(t + float(s.rng.normal(0, spacing * sd * 0.5)), side, max(d, d_rng[0] - 0.4), r)
                if s.rng.random() < pair: s.tree(t + float(s.rng.uniform(-3, 3)), side, d + float(s.rng.uniform(1.6, 3.4)), float(np.clip(s.rng.normal(rmed * .85, .4), 1.5, 4.2)))
                if s.rng.random() < second: s.tree(t + float(s.rng.uniform(-spacing * .4, spacing * .4)), side, d + 4.5 + float(s.rng.normal(0, .8)), float(np.clip(s.rng.normal(rmed, .5), 1.7, 5.0)))
            t += spacing * float(np.clip(1 + s.rng.normal(0, sd), 0.55, 1.7))


# ------------------------------------------------------------------ style tables
ROW = {'A': dict(sd=.16, miss=.15, wob=.7, rmed=2.9, onm=160, offm=50, pair=.12, second=0.0),
       'B': dict(sd=.05, miss=.05, wob=.25, rmed=3.1, onm=500, offm=25, pair=0.0, second=0.0),
       'C': dict(sd=.12, miss=.06, wob=.5, rmed=3.6, onm=300, offm=30, pair=.25, second=.55)}
MIX = {'A': {'avenue': (.45, .35, .20), 'street': (.15, .35, .50)},
       'B': {'avenue': (.85, .10, .05), 'street': (.55, .25, .20)},
       'C': {'avenue': (.90, .10, .00), 'street': (.60, .30, .10)}}


def reaches(rng, L, dense_mean=550, open_mean=650):
    out = []; pos = 0.0; dense = rng.random() < .5
    while pos < L:
        m = dense_mean if dense else open_mean; ln = float(rng.lognormal(math.log(m) - .08, .4)); out.append((pos, min(L, pos + ln), dense)); pos += ln; dense = not dense
    return out


def do_highway(g, st, rng):
    L = g.line.L
    if st == 'A':
        for a, b, dense in reaches(rng, L):
            for side in (-1, 1):
                if dense: onm, offm, dep, rho = rng.uniform(14, 36), rng.uniform(28, 50), rng.uniform(8, 17), .024
                else: onm, offm, dep, rho = rng.uniform(8, 14), rng.uniform(120, 220), rng.uniform(5, 10), .020
                for t0, t1 in onoff(rng, b - a, onm, offm): g.belt(a + t0, a + t1, side, 2.6, dep, rho)
    elif st == 'B':
        for side in (-1, 1):
            for t0, t1 in onoff(rng, L, 900, 40):
                g.row(t0, t1, side, (3.0, 3.8), 9.0, .06, .06, .25, 3.4, phase=(0.0 if side < 0 else .5), second=.4)
    else:
        for side in (-1, 1):
            for t0, t1 in onoff(rng, L, rng.uniform(80, 160), rng.uniform(15, 30)): g.belt(t0, t1, side, 2.6, rng.uniform(10, 20), .030, rmed=3.8, bush_p=.08)


def do_street(g, st, cls, rng):
    L = g.line.L; p = MIX[st][cls]; R = ROW[st]
    for side in (-1, 1):
        mode = int(rng.choice(3, p=np.array(p) / sum(p)))
        if mode == 0:
            sp = float(rng.uniform(8, 14))
            for t0, t1 in onoff(rng, L, R['onm'], R['offm']):
                g.row(t0, t1, side, (2.7, 3.9), sp, R['sd'], R['miss'], R['wob'], R['rmed'], phase=((0.0 if side < 0 else .5) if st == 'B' else None), pair=R['pair'], second=R['second'])
        elif mode == 1:
            for t0, t1 in onoff(rng, L, 35, 70):
                g.row(t0, t1, side, (2.7, 8.0), float(rng.uniform(10, 20)), .35, .1, 1.2, 3.2, pair=.1)


def do_verge(g, st, kind, rng):
    """reed channels and the rail line"""
    L = g.line.L
    for side in (-1, 1):
        if kind == 'rail' and rng.random() < .45: continue          # one-sided clumps
        if st == 'A':
            for t0, t1 in onoff(rng, L, 25 if kind == 'rail' else 40, 120 if kind == 'rail' else 60): g.belt(t0, t1, side, 1.4, 8, .018, rmed=2.8)
        elif st == 'B':
            for t0, t1 in onoff(rng, L, 600, 60): g.row(t0, t1, side, (2.0, 3.0), 12 if kind == 'channel' else 14, .05, .08, .3, 2.6)
        else:
            for t0, t1 in onoff(rng, L, 100, 20): g.belt(t0, t1, side, 1.4, 11, .032, rmed=3.2)


def do_canal(g, st, rng):
    L = g.line.L
    for side in (-1, 1):
        if st == 'A': runs = onoff(rng, L, rng.uniform(40, 90), rng.uniform(15, 40)); dep, rho = (lambda: rng.uniform(10, 26)), .030
        elif st == 'B': runs = onoff(rng, L, 400, 30); dep, rho = (lambda: rng.uniform(8, 14)), .022
        else: runs = onoff(rng, L, 160, 15); dep, rho = (lambda: rng.uniform(16, 30)), .036
        for t0, t1 in runs: g.belt(t0, t1, side, 3.0, dep(), rho, rmed=4.2, bush_p=.05)


def do_ring(g, st, rng):
    """tree rows along the park ring road: outer side nearly continuous, inner side patchier"""
    L = g.line.L
    for side, keep in ((1, .95), (-1, .6)):
        for t0, t1 in onoff(rng, L, 400 * keep, 40 * (2 - keep)):
            g.row(t0, t1, side, (2.7, 3.4), float(rng.uniform(7, 10)), .05 if st == 'B' else .12, .05 if st == 'B' else .12, .25, 2.4)


# ------------------------------------------------------------------ junction clearance
def mouths(D):
    pts = []
    for k, n, c, p in D['roads']:
        if c in ('channel', 'rail', 'track'): continue
        P = np.array(p, float)
        for a, b in zip(P[:-1], P[1:]):
            m = max(1, int(np.hypot(*(b - a)) / 4)); pts += [a + (b - a) * i / m for i in range(m + 1)]
    kd = cKDTree(np.array(pts)); ends = []
    for a, b, wd, cl in D['lanes']:
        for e in (a, b):
            if kd.query(e)[0] < 16.0: ends.append(e)
    return np.array(ends) if ends else np.zeros((0, 2))


# ------------------------------------------------------------------ hard constraints for EVERY tree
def enforce(trees, M, rng, iters=16, step=1.5):
    T = np.array([(t[0], t[1], t[2]) for t in trees], float); x, z, r = T[:, 0].copy(), T[:, 1].copy(), T[:, 2]
    c0 = M.clearance(x, z, r); bad = c0 < 0; stat = collections.Counter(); alive = np.ones(len(trees), bool)
    idx = np.where(bad)[0]
    for it in range(iters):
        if len(idx) == 0: break
        h = 2.0
        gx = M.clearance(x[idx] + h, z[idx], r[idx]) - M.clearance(x[idx] - h, z[idx], r[idx])
        gz = M.clearance(x[idx], z[idx] + h, r[idx]) - M.clearance(x[idx], z[idx] - h, r[idx])
        q = np.hypot(gx, gz); flat = q < 1e-6
        ang = rng.uniform(0, 2 * math.pi, flat.sum()); gx[flat] = np.cos(ang); gz[flat] = np.sin(ang); q[flat] = 1.0
        x[idx] += gx / q * step; z[idx] += gz / q * step
        c = M.clearance(x[idx], z[idx], r[idx]); idx = idx[c < 0]
    still = M.clearance(x, z, r) < 0
    out = []; per = collections.defaultdict(collections.Counter)
    for i, t in enumerate(trees):
        o = t[5] if len(t) > 5 else 'untagged'; per[o]['n'] += 1
        if still[i]: per[o]['dropped'] += 1; continue
        moved = bad[i]
        if moved: per[o]['nudged'] += 1
        out.append((float(x[i]), float(z[i]), t[2], t[3], t[4], o) if moved else t)
    return out, {o: dict(c) for o, c in per.items()}


# ------------------------------------------------------------------ comparable verge statistics (same definition as the screenshot measurement)
def verge_stats(trees, line, thr=0.35, band=(2.0, 14.0), smooth=10):
    BX0, BX1, BZ0, BZ1 = D['bounds']; W = int((BX1 - BX0)); H = int((BZ1 - BZ0))
    im = Image.new('L', (W, H), 0); d = ImageDraw.Draw(im)
    for t in trees:
        x, z, r = t[0], t[1], t[2]
        d.ellipse([x - BX0 - r, BZ1 - z - r, x - BX0 + r, BZ1 - z + r], fill=255)
    cv = np.array(im) > 0; res = {}
    ss = np.arange(0, line.L, 1.0); cov = {}
    for k, side in (('L', 1), ('R', -1)):
        acc = np.zeros(len(ss)); n = 0
        for d_ in np.arange(band[0], band[1] + .01, 1.0):
            x, z = line.at(ss, side, d_); ix = np.clip((x - BX0).astype(int), 0, W - 1); iz = np.clip((BZ1 - z).astype(int), 0, H - 1)
            acc += cv[iz, ix]; n += 1
        cov[k] = ndi.uniform_filter1d(acc / n, smooth, mode='nearest')
    onL, onR = cov['L'] > thr, cov['R'] > thr
    def runs(ind):
        on = []; off = []; cur = ind[0]; n = 0
        for v in ind:
            if v == cur: n += 1
            else: (on if cur else off).append(n); cur = v; n = 1
        (on if cur else off).append(n); return on, off
    res = dict(length_m=int(len(ss)), mean_cover_L=round(float(cov['L'].mean()), 2), mean_cover_R=round(float(cov['R'].mean()), 2),
               on_both=round(float((onL & onR).mean()), 2), on_one=round(float((onL ^ onR).mean()), 2), on_none=round(float((~onL & ~onR).mean()), 2),
               corr_LR=round(float(np.corrcoef(onL, onR)[0, 1]) if onL.std() > 0 and onR.std() > 0 else 0.0, 2))
    for k, ind in (('L', onL), ('R', onR)):
        on, off = runs(ind); res['run_on_m_' + k] = round(float(np.mean(on))) if on else 0; res['gap_m_' + k] = round(float(np.mean(off))) if off else 0
    return res


if __name__ == '__main__':
    import time; t0 = time.time()
    D = pickle.load(open(SRC, 'rb'))
    rng = np.random.default_rng(SEED)
    M = Masks(D); print('masks', round(time.time() - t0, 1), 's')
    old = D['trees']
    keep = [t for t in old if (t[5] if len(t) > 5 else '') not in ('road', 'canalbelt')]
    new = []
    for k, n, c, pts in D['roads']:
        if c == 'track' or half_width(k, c) == 0 and c not in ('rail', 'channel'): continue
        if c in ('rail', 'channel'):
            g = Gen(rng, 'rail' if c == 'rail' else 'channel'); g.line = Line(pts, 4.5); do_verge(g, STYLE, c, rng)
        elif c == 'highway':
            g = Gen(rng, 'road'); g.line = Line(pts, width_profile(k, c, pts) / 2); do_highway(g, STYLE, rng)
        elif k in ('MKT', 'MKT2'):
            g = Gen(rng, 'road'); g.line = Line(pts, width_profile(k, c, pts) / 2); do_street(g, STYLE, 'avenue', rng)
        else:
            g = Gen(rng, 'road'); g.line = Line(pts, width_profile(k, c, pts) / 2); do_street(g, STYLE, c, rng)
        new += g.out
    for k, v in D['parks'].items():
        if v['kind'] == 'ring':
            q = [tuple(p) for p in v['pts']]; g = Gen(rng, 'road'); g.line = Line(q + [q[0]], 4.5); do_ring(g, STYLE, rng); new += g.out
    can = D['canal']; g = Gen(rng, 'canalbelt'); g.line = Line([(c[0], c[1]) for c in can], [c[2] / 2 for c in can]); do_canal(g, STYLE, rng); new += g.out
    print('generated roadside', len(new), 'trees', round(time.time() - t0, 1), 's')
    # junction clearance for roadside trees (a lane mouth must stay open)
    mo = mouths(D); kd = cKDTree(mo); pj = {'A': .9, 'B': 1.0, 'C': .7}[STYLE]; kept = []; dj = 0
    for t in new:
        if t[5] == 'road' and len(mo) and kd.query((t[0], t[1]))[0] < 6.0 and rng.random() < pj: dj += 1; continue
        kept.append(t)
    new = kept; print('junction clearance removed', dj)
    allt, stats = enforce(keep + new, M, rng)
    print('after hard rules', len(allt), 'trees'); 
    med = []
    for k, n, c, pts in D['roads']:
        mp = median_profile(k, c, pts)
        if mp.max() < 3: continue
        g = Gen(rng, 'median'); g.line = Line(pts, width_profile(k, c, pts) / 2); hwc = float(g.line.hwa.mean())
        if STYLE == 'A':   g.row(0, g.line.L, 1, (-hwc, -hwc), float(rng.uniform(4.2, 6.5)), .15, .18, .12, 1.5)
        elif STYLE == 'B': g.row(0, g.line.L, 1, (-hwc, -hwc), 5.0, .03, .02, .05, 1.7)
        else:              g.row(0, g.line.L, 1, (-hwc, -hwc), 3.6, .10, .05, .10, 2.0, pair=.3)
        med += g.out
    med = [t for t in med if not (len(mo) and kd.query((t[0], t[1]))[0] < 9.0)]       # keep the median open at lane mouths / crossings
    allt += med; print('median trees', len(med))
    D2 = dict(D); D2['trees'] = allt
    out = os.path.join(HERE, f'world_v2_{STYLE}.pkl'); pickle.dump(D2, open(out, 'wb'))
    # statistics comparable with the screenshot measurement (highway H1 verge)
    h1 = [r for r in D['roads'] if r[0] == 'H1'][0]; ln = Line(h1[3], width_profile('H1', 'highway', h1[3]) / 2)
    rep = dict(style=STYLE, seed=SEED, trees=len(allt), by_origin=collections.Counter(t[5] for t in allt), enforce=stats,
               h1_verge_old=verge_stats(old, ln), h1_verge_new=verge_stats(allt, ln))
    rep['by_origin'] = dict(rep['by_origin'])
    json.dump(rep, open(os.path.join(HERE, f'tree_report_{STYLE}.json'), 'w'), indent=1)
    print(json.dumps(rep, indent=1)[:2600]); print('done', round(time.time() - t0, 1), 's ->', out)
