"""Road MESH builder (Blender-style kit, written as a script): real cross-sections + PBR materials -> a self-contained .glb
(opens in Blender / any glTF viewer: positions, normals, UVs in tile units, textures embedded).
   python3 road_mesh.py world_v2_A.pkl out.glb [--box x0 z0 x1 z1]
Cross-sections (metres, from the measured widths in road_spec.py):
  undivided road   crowned asphalt + gravel shoulders (2.25 m)
  dual carriageway asphalt with cross-fall, kerbed median (grass) 15 cm high, Crestview avenues: kerb + 2.5 m paving footpath
  street           crowned surface (pale concrete in Crestview, worn asphalt elsewhere), kerbs in Crestview, gravel verge
  lane / track     flat ribbon (concrete / asphalt / dirt)
  markings         centre dashes, lane dashes, edge lines, median edge (yellow); manhole covers; repair-patch decals
Each road class sits a few mm above the lower class so crossings do not z-fight; kerbs are opened where a lower road joins."""
import sys, os, json, math, struct, pickle, argparse
import numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from road_spec import width_profile, median_profile

TEXDIR = os.path.join(HERE, '..', '..', 'tools', 'oz-materials', 'out')
LIB = json.load(open(os.path.join(TEXDIR, 'materials.json')))['materials']
PAINT = {'paint_white': (0.80, 0.80, 0.78), 'paint_yellow': (0.78, 0.60, 0.10), 'paint_metal': (0.10, 0.10, 0.11), 'decal_dark': (0.07, 0.07, 0.075)}
LAYER = {'highway': 0.000, 'avenue': 0.010, 'street': 0.020, 'lane': 0.030, 'track': 0.024}


class Buf:
    def __init__(s): s.P = []; s.N = []; s.UV = []; s.I = []; s.n = 0; s.tris = 0



SIMPLIFY = True


def simplify_idx(A, B, uvA, uvB, eps=0.03, uv_eps=0.02):
    """indices of the cross-sections to keep (joint Douglas-Peucker over both edge polylines and their UVs)"""
    n = len(A); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(A, axis=0), axis=1))])
    if d[-1] < 1e-9: return np.arange(n)
    keep = {0, n - 1}; stack = [(0, n - 1)]
    while stack:
        i, j = stack.pop()
        if j - i < 2: continue
        k = np.arange(i + 1, j); t = ((d[k] - d[i]) / max(d[j] - d[i], 1e-9))[:, None]
        da = np.linalg.norm(A[k] - (A[i] + (A[j] - A[i]) * t), axis=1); db = np.linalg.norm(B[k] - (B[i] + (B[j] - B[i]) * t), axis=1)
        du = np.maximum(np.abs(uvA[k] - (uvA[i] + (uvA[j] - uvA[i]) * t)).max(axis=1), np.abs(uvB[k] - (uvB[i] + (uvB[j] - uvB[i]) * t)).max(axis=1))
        r = np.maximum(np.maximum(da, db) / eps, du / uv_eps); m = int(np.argmax(r))
        if r[m] > 1.0: keep.add(i + 1 + m); stack += [(i, i + 1 + m), (i + 1 + m, j)]
    return np.array(sorted(keep))


class Mesh:
    def __init__(s): s.b = {}
    def buf(s, m): return s.b.setdefault(m, Buf())

    def strip(s, mat, A, B, uvA, uvB, hint=None):
        """quad strip between polylines A (left) and B (right). hint = (n,3) outward direction, default up"""
        n = len(A)
        if n < 2: return
        if SIMPLIFY and n > 2:                                       # drop cross-sections that lie on the straight line between their neighbours (<3 cm off, UV linear)
            A = np.asarray(A, float); B = np.asarray(B, float); uvA = np.asarray(uvA, float); uvB = np.asarray(uvB, float)
            keep = simplify_idx(A, B, uvA, uvB)
            if len(keep) < n:
                A, B, uvA, uvB = A[keep], B[keep], uvA[keep], uvB[keep]
                if hint is not None: hint = np.asarray(hint)[keep]
                n = len(A)
        P = np.empty((2 * n, 3)); P[0::2] = A; P[1::2] = B
        UV = np.empty((2 * n, 2)); UV[0::2] = uvA; UV[1::2] = uvB
        i = np.arange(n - 1) * 2
        tri = np.concatenate([np.stack([i, i + 1, i + 3], 1), np.stack([i, i + 3, i + 2], 1)])
        p0, p1, p2 = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
        fn = np.cross(p1 - p0, p2 - p0)
        h = np.tile([0, 1, 0], (len(tri), 1)).astype(float) if hint is None else hint[tri[:, 0] // 2]
        flip = np.einsum('ij,ij->i', fn, h) < 0
        tri[flip] = tri[flip][:, [0, 2, 1]]; fn[flip] *= -1
        keep = np.linalg.norm(fn, axis=1) > 1e-9
        tri, fn = tri[keep], fn[keep]
        if not len(tri): return
        N = np.zeros_like(P); np.add.at(N, tri.ravel(), np.repeat(fn / np.linalg.norm(fn, axis=1, keepdims=True), 3, axis=0))
        L = np.linalg.norm(N, axis=1, keepdims=True); N = np.where(L > 0, N / np.maximum(L, 1e-9), [0, 1, 0])
        b = s.buf(mat); b.P.append(P); b.N.append(N); b.UV.append(UV); b.I.append(tri + b.n); b.n += len(P); b.tris += len(tri)

    def fan(s, mat, cx, y, cz, pts_r, uvscale=1.0):
        """flat polygon (decal) from radii list around centre"""
        k = len(pts_r); a = np.linspace(0, 2 * np.pi, k, endpoint=False)
        P = np.vstack([[cx, y, cz], np.stack([cx + np.cos(a) * pts_r, np.full(k, y), cz + np.sin(a) * pts_r], 1)])
        N = np.tile([0, 1, 0], (k + 1, 1)).astype(float); UV = np.vstack([[0.5, 0.5], np.stack([0.5 + np.cos(a) * 0.5, 0.5 + np.sin(a) * 0.5], 1)])
        tri = np.array([[0, 1 + (j + 1) % k, 1 + j] for j in range(k)])
        b = s.buf(mat); b.P.append(P); b.N.append(N); b.UV.append(UV); b.I.append(tri + b.n); b.n += len(P); b.tris += len(tri)


def stations(pts, step):
    pts = np.asarray(pts, float); seg = np.hypot(*np.diff(pts, axis=0).T); L = np.concatenate([[0], np.cumsum(seg)])
    n = max(2, int(math.ceil(L[-1] / step)) + 1); t = np.linspace(0, L[-1], n)
    C = np.stack([np.interp(t, L, pts[:, 0]), np.interp(t, L, pts[:, 1])], 1)
    S = C.copy()
    for _ in range(2): S[1:-1] = 0.25 * C[:-2] + 0.5 * C[1:-1] + 0.25 * C[2:]; C = S.copy()
    T = np.gradient(C, axis=0); T /= np.maximum(np.linalg.norm(T, axis=1, keepdims=True), 1e-9)
    Nl = np.stack([T[:, 1], -T[:, 0]], 1)                  # left of travel direction
    return C, Nl, t, L


class Road:
    def __init__(s, k, c, pts, step):
        s.k, s.c = k, c
        s.C, s.Nl, s.D, L = stations(pts, step)
        s.W = np.interp(s.D, L, width_profile(k, c, pts)); s.M = np.interp(s.D, L, median_profile(k, c, pts))
        s.crest = float(np.mean([p[0] for p in pts])) > 1400

    def P3(s, off, y):
        off = np.broadcast_to(off, (len(s.C),)); y = np.broadcast_to(y, (len(s.C),)).astype(float)
        return np.stack([s.C[:, 0] + s.Nl[:, 0] * off, y, s.C[:, 1] + s.Nl[:, 1] * off], 1)

    def hnorm(s, sign): return np.stack([s.Nl[:, 0] * sign, np.zeros(len(s.C)), s.Nl[:, 1] * sign], 1)


def seg_mask(x, z, boxes): return True


def build_road(m, r, join_test):
    n = len(r.C)
    if n < 2: return
    k, c = r.k, r.c; yo = LAYER[c if c in LAYER else 'street']
    A = r.D                                    # distance along
    def S(mat, oa, ya, ob, yb, kind='h', sign=1, mask=None):
        tile = LIB[mat]['tile']; oa = np.broadcast_to(oa, (n,)).astype(float); ob = np.broadcast_to(ob, (n,)).astype(float)
        ya = np.broadcast_to(ya, (n,)).astype(float); yb = np.broadcast_to(yb, (n,)).astype(float)
        a, b = r.P3(oa, ya), r.P3(ob, yb)
        if kind == 'h': uva = np.stack([A / tile, oa / tile], 1); uvb = np.stack([A / tile, ob / tile], 1); hint = None
        else: uva = np.stack([A / tile, ya / tile], 1); uvb = np.stack([A / tile, yb / tile], 1); hint = r.hnorm(sign)
        if mask is None: m.strip(mat, a, b, uva, uvb, hint)
        else:    # draw only the runs where mask is true (kerbs opened at side-street mouths)
            idx = np.where(mask)[0]
            if len(idx) < 2: return
            for run in np.split(idx, np.where(np.diff(idx) != 1)[0] + 1):
                if len(run) >= 2: m.strip(mat, a[run], b[run], uva[run], uvb[run], None if hint is None else hint[run])
    dirt_road = k in ('MKT', 'MKT2') or c == 'track'
    asph = 'concrete_pale' if r.crest else 'asphalt_worn'
    if k == 'H1' and float(np.mean(r.C[:, 0])) > 560: asph = 'asphalt_new'
    if k == 'H1':   # per-station choice: old asphalt in the west, new in the east
        pass
    hw = r.W / 2; hm = r.M / 2
    if dirt_road:
        S('dirt', hw, yo, -hw, yo)
        S('gravel', hw, yo, hw + 0.9, yo - 0.02); S('gravel', -hw, yo, -(hw + 0.9), yo - 0.02)
        return
    dual = bool(np.max(r.M) > 0.3)
    if dual:
        S('grass', -hm, yo + 0.15, hm, yo + 0.15)
        for s in (1, -1):
            S(asph, s * hm, yo + 0.03, s * hw, yo)                                   # carriageway, cross-fall to the outside
            S('concrete_pale', s * hm, yo + 0.03, s * hm, yo + 0.15, 'v', s)          # median kerb face
            kp = join_test(r, s * (hw + 0.4))                                           # kerb / footpath only where no side road joins
            if r.crest and c != 'highway':
                S('concrete_pale', s * hw, yo, s * hw, yo + 0.15, 'v', -s, kp)
                S('paving', s * hw, yo + 0.15, s * (hw + 2.5), yo + 0.15, 'h', 1, kp)
                S('gravel', s * (hw + 2.5), yo + 0.15, s * (hw + 3.3), yo, 'h', 1, kp)
            else:
                S('gravel', s * hw, yo, s * (hw + 2.25), yo - 0.03)
    else:
        crown = 0.04 if c == 'highway' else 0.03
        for s in (1, -1): S(asph, 0, yo + crown, s * hw, yo)
        if r.crest and c == 'street':
            for s in (1, -1):
                kp = join_test(r, s * (hw + 0.4))
                S('concrete_pale', s * hw, yo, s * hw, yo + 0.12, 'v', -s, kp)
                S('concrete_pale', s * hw, yo + 0.12, s * (hw + 0.2), yo + 0.12, 'h', 1, kp)
                S('gravel', s * (hw + 0.2), yo + 0.12, s * (hw + 1.4), yo - 0.02, 'h', 1, kp)
        else:
            sh = 2.25 if c in ('highway', 'avenue') else 1.4
            for s in (1, -1): S('gravel', s * hw, yo, s * (hw + sh), yo - 0.03)


def paint_line(m, r, off, width, mat, dash, gap, y_of):
    """marking ribbon at lateral offset `off` (array or scalar) using a fine station resample of the road"""
    n = len(r.C); off = np.broadcast_to(off, (n,)).astype(float)
    on = np.ones(n, bool) if dash is None else ((r.D % (dash + gap)) < dash)
    idx = np.where(on)[0]
    if len(idx) < 2: return
    a = r.P3(off + width / 2, y_of(off) + 0.006); b = r.P3(off - width / 2, y_of(off) + 0.006)
    uv = np.stack([r.D, np.zeros(n)], 1)
    for run in np.split(idx, np.where(np.diff(idx) != 1)[0] + 1):
        if len(run) >= 2: m.strip(mat, a[run], b[run], uv[run], uv[run] + [0, 1])


def markings(m, r, yo):
    c, k = r.c, r.k
    if c not in ('highway', 'avenue') or k in ('MKT', 'MKT2'): return
    hw = r.W / 2; hm = r.M / 2; dual = bool(np.max(r.M) > 0.3)
    if dual:
        cf = lambda off: yo + 0.03 * (1 - (np.abs(off) - hm) / np.maximum(hw - hm, 0.1))
        for s in (1, -1):
            paint_line(m, r, s * (hw - 0.3), 0.15, 'paint_white', None, 0, cf)
            paint_line(m, r, s * (hm + 0.35), 0.12, 'paint_yellow', None, 0, cf)
            paint_line(m, r, s * (hm + hw) / 2, 0.12, 'paint_white', 3.0, 6.0, cf)
    else:
        cf = lambda off: yo + (0.04 if c == 'highway' else 0.03) * (1 - np.abs(off) / hw)
        paint_line(m, r, 0, 0.12, 'paint_white', 3.0, 6.0, cf)
        for s in (1, -1): paint_line(m, r, s * (hw - 0.3), 0.12, 'paint_white', None, 0, cf)


def decals(m, r, yo, rng):
    """manhole covers and repair-patch / pothole decals along the carriageway"""
    n = len(r.C); i = 0; step = max(2, int(120 / max(1.0, r.D[1] - r.D[0])))
    for i in range(3, n - 3, step):
        off = (rng.random() - 0.5) * (r.W[i] - r.M[i]) * 0.6
        if abs(off) < r.M[i] / 2 + 1.0: off = r.M[i] / 2 + 2.5 * np.sign(off or 1)
        x = r.C[i, 0] + r.Nl[i, 0] * off; z = r.C[i, 1] + r.Nl[i, 1] * off
        if rng.random() < 0.5: m.fan('paint_metal', x, yo + 0.03 + 0.007, z, np.full(12, 0.33))
        else:
            rad = 0.5 + rng.random() * 0.9; ang = np.linspace(0, 2 * np.pi, 10, endpoint=False)
            m.fan('decal_dark', x, yo + 0.03 + 0.007, z, rad * (0.75 + 0.5 * rng.random(10)) * (1 + 0.4 * np.cos(ang * 2)))


# ------------------------------------------------------------------ glTF (.glb) writer, textures embedded
def write_glb(path, mesh, with_textures=True):
    bin_ = bytearray(); views = []; acc = []; images = []; textures = []; mats = []; nodes = []; meshes = []
    def add_view(data, target=None):
        while len(bin_) % 4: bin_.append(0)
        off = len(bin_); bin_.extend(data); v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
        if target: v['target'] = target
        views.append(v); return len(views) - 1
    img_idx = {}
    def tex(name, suf):
        key = (name, suf)
        if key not in img_idx:
            data = open(os.path.join(TEXDIR, f'{name}_{suf}.jpg'), 'rb').read()
            images.append({'bufferView': add_view(data), 'mimeType': 'image/jpeg'}); textures.append({'sampler': 0, 'source': len(images) - 1}); img_idx[key] = len(textures) - 1
        return img_idx[key]
    for name, b in mesh.b.items():
        if not b.P: continue
        P = np.concatenate(b.P).astype('<f4'); N = np.concatenate(b.N).astype('<f4'); UV = np.concatenate(b.UV).astype('<f4'); I = np.concatenate(b.I).astype('<u4')
        vp, vn, vu, vi = add_view(P.tobytes(), 34962), add_view(N.tobytes(), 34962), add_view(UV.tobytes(), 34962), add_view(I.tobytes(), 34963)
        base = len(acc)
        acc += [{'bufferView': vp, 'componentType': 5126, 'count': len(P), 'type': 'VEC3', 'min': P.min(0).tolist(), 'max': P.max(0).tolist()},
                {'bufferView': vn, 'componentType': 5126, 'count': len(N), 'type': 'VEC3'},
                {'bufferView': vu, 'componentType': 5126, 'count': len(UV), 'type': 'VEC2'},
                {'bufferView': vi, 'componentType': 5125, 'count': int(I.size), 'type': 'SCALAR'}]
        if name in PAINT:
            m = {'name': name, 'pbrMetallicRoughness': {'baseColorFactor': [*PAINT[name], 1.0], 'metallicFactor': 0.0, 'roughnessFactor': 0.6}}
        else:
            info = LIB[name]; a, n_, o = tex(name, 'a'), tex(name, 'n'), tex(name, 'orm')
            m = {'name': name, 'extras': {'tileM': info['tile']}, 'pbrMetallicRoughness': {'baseColorTexture': {'index': a}, 'metallicRoughnessTexture': {'index': o}, 'metallicFactor': 1.0 if info.get('metal') else 0.0, 'roughnessFactor': 1.0},
                 'normalTexture': {'index': n_}, 'occlusionTexture': {'index': o}}
        mats.append(m)
        meshes.append({'name': name, 'primitives': [{'attributes': {'POSITION': base, 'NORMAL': base + 1, 'TEXCOORD_0': base + 2}, 'indices': base + 3, 'material': len(mats) - 1}]})
        nodes.append({'name': name, 'mesh': len(meshes) - 1})
    while len(bin_) % 4: bin_.append(0)
    js = {'asset': {'version': '2.0', 'generator': 'OPERATION ZERO road_mesh.py'}, 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': meshes, 'materials': mats,
          'accessors': acc, 'bufferViews': views, 'buffers': [{'byteLength': len(bin_)}],
          'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}]}
    if images: js['images'] = images; js['textures'] = textures
    j = json.dumps(js, separators=(',', ':')).encode()
    while len(j) % 4: j += b' '
    total = 12 + 8 + len(j) + 8 + len(bin_)
    with open(path, 'wb') as f:
        f.write(struct.pack('<4sII', b'glTF', 2, total)); f.write(struct.pack('<I4s', len(j), b'JSON')); f.write(j); f.write(struct.pack('<I4s', len(bin_), b'BIN\0')); f.write(bytes(bin_))
    return total


def bake(D, box=None, step=3.0, seed=5):
    """build the road Mesh for everything whose stations fall inside box (x0,z0,x1,z1); returns (Mesh, stats)"""
    import types
    a = types.SimpleNamespace(box=box, step=step); rng = np.random.default_rng(seed)
    bx = box or [-1e9, -1e9, 1e9, 1e9]
    inside = lambda x, z: (bx[0] <= x <= bx[2]) and (bx[1] <= z <= bx[3])
    m = Mesh(); stats = {'roads': 0, 'km': 0.0}
    # raster of lower-class roads (streets, lanes, tracks) so kerbs/footpaths open where they join a bigger road
    lanes = [(np.array(l[0]), np.array(l[1]), l[2]) for l in D['lanes'] if inside(*l[0]) or inside(*l[1])]
    street_pts = [(np.array(p0), np.array(p1)) for k, n, c, pts in D['roads'] if c == 'street' for p0, p1 in zip(pts[:-1], pts[1:])]
    def mouth_pts():
        out = []
        for p0, p1, w in lanes: out.append((p0, w))
        for p0, p1 in street_pts: out.append((p0, 8.5)); out.append((p1, 8.5))
        return out
    MP = np.array([[p[0][0], p[0][1]] for p in mouth_pts()]); MW = np.array([p[1] for p in mouth_pts()])
    def join_test(r, off):
        """True where the kerb at lateral offset `off` should be drawn (no lower road ends within its half width)"""
        q = r.C + r.Nl * np.asarray(off)[..., None] if np.ndim(off) else r.C + r.Nl * off
        ok = np.ones(len(r.C), bool)
        if len(MP):
            d = np.hypot(q[:, None, 0] - MP[None, :, 0], q[:, None, 1] - MP[None, :, 1]); ok = ~np.any(d < (MW[None, :] / 2 + 1.0), axis=1)
        return ok
    for k, nme, c, pts in D['roads']:
        if c in ('channel', 'rail'): continue
        pts = [tuple(p) for p in pts]
        if not any(inside(*p) for p in pts) and a.box: 
            # long roads can cross the box between two vertices
            pass
        r = Road(k, c, pts, a.step)
        keep = np.array([inside(*p) for p in r.C])
        if not keep.any(): continue
        idx = np.where(keep)[0]
        for run in np.split(idx, np.where(np.diff(idx) != 1)[0] + 1):
            if len(run) < 2: continue
            sub = Road.__new__(Road); sub.k, sub.c, sub.crest = r.k, r.c, r.crest
            for f in ('C', 'Nl', 'D', 'W', 'M'): setattr(sub, f, getattr(r, f)[run])
            build_road(m, sub, join_test)
            fine = Road(k, c, [tuple(p) for p in r.C[run]], 1.0)
            fine.crest = r.crest; fine.W = np.interp(fine.D, sub.D - sub.D[0], sub.W); fine.M = np.interp(fine.D, sub.D - sub.D[0], sub.M)
            yo = LAYER[c if c in LAYER else 'street']
            markings(m, fine, yo)
            if c in ('highway', 'avenue') and k not in ('MKT', 'MKT2'): decals(m, sub, yo, rng)
            stats['roads'] += 1; stats['km'] += float(sub.D[-1] - sub.D[0]) / 1000
    for p0, p1, w, cl in D['lanes']:
        if not (inside(*p0) or inside(*p1)): continue
        p0 = np.array(p0); p1 = np.array(p1); d = p1 - p0; L = float(np.hypot(*d))
        if L < 1: continue
        t = d / L; nl = np.array([t[1], -t[0]]); mid = (p0 + p1) / 2
        mat = 'concrete_pale' if mid[0] > 1400 else ('asphalt_worn' if tuple(cl) == (92, 92, 96) else 'dirt')
        tile = LIB[mat]['tile']; y = LAYER['lane']
        A = np.array([[p0[0] + nl[0] * w / 2, y, p0[1] + nl[1] * w / 2], [p1[0] + nl[0] * w / 2, y, p1[1] + nl[1] * w / 2]])
        B = np.array([[p0[0] - nl[0] * w / 2, y, p0[1] - nl[1] * w / 2], [p1[0] - nl[0] * w / 2, y, p1[1] - nl[1] * w / 2]])
        m.strip(mat, A, B, np.array([[0, w / 2 / tile], [L / tile, w / 2 / tile]]), np.array([[0, -w / 2 / tile], [L / tile, -w / 2 / tile]]))
        stats['km'] += L / 1000
    for p0, p1, w in D['tracks']:
        if not (inside(*p0) or inside(*p1)): continue
        p0 = np.array(p0, float); p1 = np.array(p1, float); d = p1 - p0; L = float(np.hypot(*d))
        if L < 1: continue
        t = d / L; nl = np.array([t[1], -t[0]]); y = LAYER['track']; tile = LIB['dirt']['tile']
        A = np.array([[p0[0] + nl[0] * w / 2, y, p0[1] + nl[1] * w / 2], [p1[0] + nl[0] * w / 2, y, p1[1] + nl[1] * w / 2]]); B = np.array([[p0[0] - nl[0] * w / 2, y, p0[1] - nl[1] * w / 2], [p1[0] - nl[0] * w / 2, y, p1[1] - nl[1] * w / 2]])
        m.strip('dirt', A, B, np.array([[0, w / 2 / tile], [L / tile, w / 2 / tile]]), np.array([[0, -w / 2 / tile], [L / tile, -w / 2 / tile]]))
    return m, stats


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('pkl'); ap.add_argument('out'); ap.add_argument('--box', nargs=4, type=float); ap.add_argument('--step', type=float, default=3.0)
    a = ap.parse_args(); D = pickle.load(open(a.pkl, 'rb'))
    m, stats = bake(D, a.box, a.step)
    size = write_glb(a.out, m)
    tris = {k: v.tris for k, v in m.b.items()}
    print(json.dumps({'glb_MB': round(size / 1e6, 2), 'roads': stats['roads'], 'km': round(stats['km'], 1), 'tris_total': sum(tris.values()), 'tris': tris}))


if __name__ == '__main__':
    main()
