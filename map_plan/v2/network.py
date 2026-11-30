"""Road-network audit + auto-fix for the Redwater City plan.   python3 network.py audit [world.pkl] | fix [in.pkl] [out.pkl]
Finds what the owner sees as 'road does not attach naturally' and 'junk':
  lane / track ends that stop short of the road (gap), isolated lane or track pieces (islands), tiny and duplicate lanes,
  lanes through buildings or water, buildings on asphalt, skeleton road ends that miss the road they should join, kinks.
fix() repairs the repairable ones (extend to asphalt edge, connect or delete islands, drop buildings on asphalt)."""
import pickle, sys, os, math, json, collections, copy, numpy as np, cv2
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from world_masks import Masks
from road_spec import width_profile

MAXGAP = 70.0      # a lane end this close to a road (no building/water in between) is a broken junction, not a cul-de-sac


def kk(p): return (round(p[0], 2), round(p[1], 2))
def length(a, b): return math.hypot(b[0] - a[0], b[1] - a[1])


def ray(M, pts, dirs, target, maxd=MAXGAP, step=1.0):
    """first distance along each ray where `target` mask is true; blocked = building/water met before the hit"""
    ss = np.arange(0.5, maxd, step); X = pts[:, 0, None] + dirs[:, 0, None] * ss; Z = pts[:, 1, None] + dirs[:, 1, None] * ss
    i, j = M.ij(X, Z); ok = (i >= 0) & (j >= 0) & (i < M.H) & (j < M.W); ii = np.clip(i, 0, M.H - 1); jj = np.clip(j, 0, M.W - 1)
    hit = target[ii, jj] & ok; has = hit.any(1); first = np.where(has, hit.argmax(1), len(ss) - 1)
    blk = (M.build | M.water)[ii, jj] & ok; cum = np.cumsum(blk, axis=1)
    blocked = has & (cum[np.arange(len(pts)), first] > 0)
    i0, j0 = M.ij(pts[:, 0], pts[:, 1]); i0 = np.clip(i0, 0, M.H - 1); j0 = np.clip(j0, 0, M.W - 1)
    touch = target[i0, j0]
    return touch, has, ss[first], blocked


def attached_comps(M, items, cid, target, r=2.5):
    """components with ANY node (not only free ends) on or within r m of `target` - a track that crosses a road is attached"""
    near = cv2.distanceTransform((~target).astype(np.uint8), cv2.DIST_L2, 3) <= r; ok = set()
    for i, it in enumerate(items):
        for p in (it[0], it[1]):
            ii, jj = M.ij(p[0], p[1])
            if 0 <= ii < M.H and 0 <= jj < M.W and near[ii, jj]: ok.add(cid[i])
    return ok


def comps(items, ends):
    """union-find over segments that share an end point; returns component id per item"""
    par = list(range(len(items)))
    def f(x):
        while par[x] != x: par[x] = par[par[x]]; x = par[x]
        return x
    d = {}
    for i, it in enumerate(items):
        for e in ends(it):
            k = kk(e)
            if k in d: par[f(i)] = f(d[k])
            else: d[k] = i
    return [f(i) for i in range(len(items))]


def endpoint_table(segs):
    deg = collections.Counter()
    for s in segs:
        deg[kk(s[0])] += 1; deg[kk(s[1])] += 1
    return deg


def free_ends(segs, deg):
    """list of (seg index, which end 0/1, point, outward unit direction) for degree-1 ends"""
    out = []
    for i, s in enumerate(segs):
        a, b = s[0], s[1]; L = length(a, b) or 1; u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
        if deg[kk(a)] == 1: out.append((i, 0, a, (-u[0], -u[1])))
        if deg[kk(b)] == 1: out.append((i, 1, b, u))
    return out


def audit(D, M, verbose=True):
    R = collections.OrderedDict(); issues = collections.defaultdict(list)
    lanes = D['lanes']; deg = endpoint_table(lanes); fe = free_ends(lanes, deg)
    pts = np.array([f[2] for f in fe]); dirs = np.array([f[3] for f in fe])
    touch, has, dist, blocked = ray(M, pts, dirs, M.road_only)
    kinds = collections.Counter()
    for f, t, h, d_, b in zip(fe, touch, has, dist, blocked):
        if t: k = 'touching_road'
        elif h and not b: k = 'gap_to_road'
        elif h and b: k = 'blocked_by_building_or_water'
        else: k = 'dead_end'
        kinds[k] += 1
        if k != 'touching_road': issues[k].append((f[2], float(d_) if h else None))
    R['lane_free_ends'] = dict(kinds); R['lane_free_ends']['total'] = len(fe)
    gaps = [i[1] for i in issues['gap_to_road']]
    if gaps: R['lane_gap_m'] = dict(mean=round(float(np.mean(gaps)), 1), median=round(float(np.median(gaps)), 1), p90=round(float(np.percentile(gaps, 90)), 1), max=round(float(max(gaps)), 1))
    # islands: lane components with no end touching a road and no fixable gap
    cid = comps(lanes, lambda l: (l[0], l[1])); att = collections.defaultdict(bool); tot = collections.Counter()
    for f, t, h, d_, b in zip(fe, touch, has, dist, blocked):
        if t or (h and not b): att[cid[f[0]]] = True
    for c in attached_comps(M, lanes, cid, M.road_only): att[c] = True
    for i, l in enumerate(lanes): tot[cid[i]] += length(l[0], l[1])
    isl = [c for c in tot if not att[c]]
    R['lane_components'] = len(tot); R['lane_islands'] = dict(count=len(isl), lanes=int(sum(1 for i in range(len(lanes)) if cid[i] in isl)), metres=round(float(sum(tot[c] for c in isl))))
    for i, l in enumerate(lanes):
        if cid[i] in isl: issues['island_lane'].append((l[0], l[1]))
    # tiny, duplicate, lanes through buildings / water
    tiny = [i for i, l in enumerate(lanes) if length(l[0], l[1]) < 6]; R['tiny_lanes'] = len(tiny)
    seen = collections.Counter(tuple(sorted((kk(l[0]), kk(l[1])))) for l in lanes); R['duplicate_lanes'] = int(sum(v - 1 for v in seen.values() if v > 1))
    mid = np.array([((l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2) for l in lanes]); i, j = M.ij(mid[:, 0], mid[:, 1]); i = np.clip(i, 0, M.H - 1); j = np.clip(j, 0, M.W - 1)
    R['lanes_through_building'] = int(M.build[i, j].sum()); R['lanes_through_water'] = int(M.water[i, j].sum())
    # field tracks
    tr = [(a, b) for a, b, w in D['tracks']]; tdeg = endpoint_table(tr); tfe = free_ends(tr, tdeg)
    tp = np.array([f[2] for f in tfe]); td = np.array([f[3] for f in tfe]); tgt = M.road_only | M.core
    t_touch, t_has, t_dist, t_blk = ray(M, tp, td, tgt, maxd=90.0)
    tcid = comps(tr, lambda s: (s[0], s[1])); tatt = collections.defaultdict(bool); ttot = collections.Counter()
    for f, t, h, b in zip(tfe, t_touch, t_has, t_blk):
        if t or (h and not b): tatt[tcid[f[0]]] = True
    for c in attached_comps(M, tr, tcid, tgt): tatt[c] = True
    for q, s in enumerate(tr): ttot[tcid[q]] += length(*s)
    # a track that hits a road/lane at a LATER lattice node still attaches: use end-touch only (strict)
    tisl = [c for c in ttot if not tatt[c]]
    R['tracks'] = dict(segments=len(tr), components=len(ttot), isolated_components=len(tisl), isolated_segments=int(sum(1 for q in range(len(tr)) if tcid[q] in tisl)), isolated_metres=round(float(sum(ttot[c] for c in tisl))))
    for q, s in enumerate(tr):
        if tcid[q] in tisl: issues['island_track'].append(s)
    # buildings on asphalt (roads + lanes) and in water
    asph = M.road_only | M.core; bad_b = []; wat_b = 0
    for bi, b in enumerate(D['buildings']):
        Q = b['q']; fr = 0; n = 0
        for u in (.15, .5, .85):
            for v in (.15, .5, .85):
                x = (1 - u) * (1 - v) * Q[0][0] + u * (1 - v) * Q[1][0] + u * v * Q[2][0] + (1 - u) * v * Q[3][0]; z = (1 - u) * (1 - v) * Q[0][1] + u * (1 - v) * Q[1][1] + u * v * Q[2][1] + (1 - u) * v * Q[3][1]
                ii, jj = M.ij(x, z); n += 1
                if 0 <= ii < M.H and 0 <= jj < M.W:
                    fr += asph[ii, jj]
                    if M.water[ii, jj]: wat_b += 1
        if fr / n > 0.2: bad_b.append(bi); issues['building_on_asphalt'].append(Q[0])
    R['buildings_on_asphalt'] = len(bad_b); R['building_points_in_water'] = wat_b
    # skeleton roads: ends that miss the road they should join, kinks
    ends = []; kinks = []
    allp = {k: np.array(p, float) for k, n, c, p in D['roads']}
    for k, n, c, p in D['roads']:
        if c in ('rail', 'channel', 'track'): continue
        P = allp[k]
        for e in (0, -1):
            a = P[e]; b = P[1] if e == 0 else P[-2]; u = a - b; u /= np.linalg.norm(u) + 1e-9
            best = None
            for k2, n2, c2, p2 in D['roads']:
                if k2 == k or c2 in ('rail', 'channel', 'track'): continue
                hw2 = float(np.max(width_profile(k2, c2, p2))) / 2; Q = allp[k2]
                for s0, s1 in zip(Q[:-1], Q[1:]):
                    # distance from a to segment, and ray intersection distance
                    v = s1 - s0; t = np.clip(np.dot(a - s0, v) / (np.dot(v, v) + 1e-9), 0, 1); dd = float(np.linalg.norm(a - (s0 + v * t)))
                    if dd <= hw2 + 1.0: best = ('attached', 0.0, k2); break
                    den = u[0] * (-v[1]) - u[1] * (-v[0])
                    if abs(den) > 1e-9:
                        r = a - s0; tt = (r[0] * (-v[1]) - r[1] * (-v[0])) / den * -1; ss_ = (u[0] * r[1] - u[1] * r[0]) / den * -1
                        if 0 < tt < 120 and 0 <= ss_ <= 1:
                            g = tt - hw2
                            if best is None or (best[0] != 'attached' and g < best[1]): best = ('gap', g, k2)
                if best and best[0] == 'attached': break
            ends.append((k, e, best))
        for i in range(1, len(P) - 1):
            v1 = P[i] - P[i - 1]; v2 = P[i + 1] - P[i]; ang = math.degrees(math.acos(np.clip(np.dot(v1, v2) / (np.linalg.norm(v1) * np.linalg.norm(v2) + 1e-9), -1, 1)))
            if ang > 50: kinks.append((k, i, round(ang)))
    R['road_ends'] = dict(total=len(ends), attached=sum(1 for e in ends if e[2] and e[2][0] == 'attached'), gap=[(e[0], e[1], round(e[2][1], 1), e[2][2]) for e in ends if e[2] and e[2][0] == 'gap'], free=[(e[0], e[1]) for e in ends if not e[2]])
    R['road_kinks_over_50deg'] = kinks
    R['_issues'] = {k: v for k, v in issues.items()}; R['_bad_buildings'] = bad_b
    if verbose: print(json.dumps({k: v for k, v in R.items() if not k.startswith('_')}, indent=1, default=str))
    return R


def fix(D, M):
    """returns (D2, log).  Order: extend broken junction ends -> connect/delete islands -> delete junk -> rebuild masks -> drop buildings on asphalt"""
    D2 = dict(D); lanes = [tuple(l) for l in D['lanes']]; log = collections.Counter()
    deg = endpoint_table(lanes); fe = free_ends(lanes, deg)
    pts = np.array([f[2] for f in fe]); dirs = np.array([f[3] for f in fe]); touch, has, dist, blocked = ray(M, pts, dirs, M.road_only)
    for f, t, h, d_, b in zip(fe, touch, has, dist, blocked):
        if t or not h or b: continue
        i, w, p, u = f; a, bb, wd, cl = lanes[i]; q = (p[0] + u[0] * (d_ + 1.0), p[1] + u[1] * (d_ + 1.0))
        lanes[i] = (q, bb, wd, cl) if w == 0 else (a, q, wd, cl); log['lane_ends_extended_to_road'] += 1
    # islands (recomputed after the extension)
    deg = endpoint_table(lanes); fe = free_ends(lanes, deg); pts = np.array([f[2] for f in fe]); dirs = np.array([f[3] for f in fe])
    touch, has, dist, blocked = ray(M, pts, dirs, M.road_only); cid = comps(lanes, lambda l: (l[0], l[1])); att = collections.defaultdict(bool)
    for f, t, h, b in zip(fe, touch, has, blocked):
        if t: att[cid[f[0]]] = True
    for c in attached_comps(M, lanes, cid, M.road_only): att[c] = True
    keep = []
    for i, l in enumerate(lanes):
        if not att[cid[i]]:
            # try the nearest road in any direction from the component's free ends within 140 m (straight connector)
            log['island_lanes_removed'] += 1; continue
        keep.append(l)
    lanes = keep
    seen = set(); out = []
    for l in lanes:
        key = tuple(sorted((kk(l[0]), kk(l[1]))))
        if key in seen: log['duplicate_lanes_removed'] += 1; continue
        seen.add(key)
        if length(l[0], l[1]) < 6: log['tiny_lanes_removed'] += 1; continue
        out.append(l)
    lanes = out
    # lanes through buildings/water (midpoint)
    out = []
    for l in lanes:
        mx, mz = (l[0][0] + l[1][0]) / 2, (l[0][1] + l[1][1]) / 2; ii, jj = M.ij(mx, mz)
        if 0 <= ii < M.H and 0 <= jj < M.W and (M.build[ii, jj] or M.water[ii, jj]): log['lanes_through_building_or_water_removed'] += 1; continue
        out.append(l)
    lanes = out; D2['lanes'] = lanes
    # field tracks: every connected piece must reach a road or lane. Extend its shortest free end (<= 700 m, nothing in the way); delete pieces that cannot.
    tr = [tuple(t) for t in D['tracks']]; tgt = M.road_only | M.core
    segs = [(a, b) for a, b, w in tr]; tcid = comps(segs, lambda s: (s[0], s[1])); tdeg = endpoint_table(segs); tfe = free_ends(segs, tdeg)
    byc = collections.defaultdict(list)
    for f in tfe: byc[tcid[f[0]]].append(f)
    tp = np.array([f[2] for f in tfe]); td = np.array([f[3] for f in tfe]); t_touch, t_has, t_dist, t_blk = ray(M, tp, td, tgt, maxd=700.0, step=2.0)
    info = {id(f): (t, h, d_, b) for f, t, h, d_, b in zip(tfe, t_touch, t_has, t_dist, t_blk)}
    remove = set(); ext = []; good = attached_comps(M, tr, tcid, tgt)
    for c in set(tcid):
        fl = byc.get(c, [])                                                 # closed loops have no free end at all
        if c in good or any(info[id(f)][0] for f in fl): continue          # a node already touches a road/lane
        cand = [(info[id(f)][2], f) for f in fl if info[id(f)][1] and not info[id(f)][3]]
        if cand: d_, f = min(cand, key=lambda x: x[0]); ext.append((f, d_)); log['track_pieces_attached_by_extension'] += 1
        else: remove.add(c)
    for f, d_ in ext:
        i, w, p, u = f; a, bb, wd = tr[i]; q = (p[0] + u[0] * (d_ + 0.5), p[1] + u[1] * (d_ + 0.5)); tr[i] = (q, bb, wd) if w == 0 else (a, q, wd)
    nt = []
    for q, t in enumerate(tr):
        if tcid[q] in remove: log['isolated_track_segments_removed'] += 1; continue
        nt.append(t)
    D2['tracks'] = nt
    # buildings on asphalt: rebuild masks with the new lanes first
    M2 = Masks(D2, with_signed=False); asph = M2.road_only | M2.core; nb = []
    for b in D['buildings']:
        Q = b['q']; fr = 0; n = 0
        for u in (.15, .5, .85):
            for v in (.15, .5, .85):
                x = (1 - u) * (1 - v) * Q[0][0] + u * (1 - v) * Q[1][0] + u * v * Q[2][0] + (1 - u) * v * Q[3][0]; z = (1 - u) * (1 - v) * Q[0][1] + u * (1 - v) * Q[1][1] + u * v * Q[2][1] + (1 - u) * v * Q[3][1]
                ii, jj = M2.ij(x, z); n += 1
                if 0 <= ii < M2.H and 0 <= jj < M2.W: fr += asph[ii, jj]
        if fr / n > 0.2 and b['kind'] != 'landmark': log['buildings_on_asphalt_removed'] += 1; continue
        nb.append(b)
    D2['buildings'] = nb
    return D2, dict(log)


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else 'audit'; src = sys.argv[2] if len(sys.argv) > 2 else os.path.join(HERE, 'world_v2.pkl')
    D = pickle.load(open(src, 'rb')); M = Masks(D, with_signed=False)
    if cmd == 'audit':
        R = audit(D, M); json.dump({k: v for k, v in R.items() if not k.startswith('_')}, open(os.path.join(HERE, 'network_audit.json'), 'w'), indent=1, default=str)
    else:
        out = sys.argv[3] if len(sys.argv) > 3 else src
        print('BEFORE'); R0 = audit(D, M, verbose=False); D2, log = fix(D, M); print('FIX LOG', json.dumps(log))
        pickle.dump(D2, open(out, 'wb')); M2 = Masks(D2, with_signed=False); print('AFTER'); R1 = audit(D2, M2)
