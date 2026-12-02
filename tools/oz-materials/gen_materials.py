"""Procedural, TILEABLE PBR textures for OPERATION ZERO (no photo / no copyrighted source).
   python3 gen_materials.py [outdir] [size]      ->  <name>_a.jpg (albedo sRGB)  <name>_n.jpg (normal, OpenGL)  <name>_orm.jpg (R=AO G=roughness B=metal)
All noise is made in the frequency domain / on wrapped grids so the edges match.  Colours are kept neutral where a tint is applied later
(plaster), so one texture serves many house colours."""
import sys, os, json
import numpy as np, cv2
from PIL import Image

N = int(sys.argv[2]) if len(sys.argv) > 2 else 512
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out')
os.makedirs(OUT, exist_ok=True)
YY, XX = np.mgrid[0:N, 0:N].astype(np.float32) / N


def rnd(seed): return np.random.default_rng(seed)
def norm(a): a = a - a.min(); return a / (a.max() + 1e-9)
def clip(a, lo=0, hi=1): return np.clip(a, lo, hi)


def fbm(p, seed):
    """tileable noise in [0,1]; amplitude ~ |k|^-p (p 0.3 = grainy, 1 = soft, 1.6 = smooth blobs)"""
    r = rnd(seed); k = np.fft.fftfreq(N); f = np.sqrt(k[:, None] ** 2 + k[None, :] ** 2); f[0, 0] = 1
    spec = (r.normal(size=(N, N)) + 1j * r.normal(size=(N, N))) * f ** (-p); spec[0, 0] = 0
    return norm(np.real(np.fft.ifft2(spec))).astype(np.float32)


def blur(a, sx, sy=None):
    sy = sx if sy is None else sy
    t = np.tile(a, (3, 3) if a.ndim == 2 else (3, 3, 1)); t = cv2.GaussianBlur(t, (0, 0), sigmaX=max(sx, 1e-3), sigmaY=max(sy, 1e-3))
    return t[N:2 * N, N:2 * N]


def voronoi(cells, seed):
    r = rnd(seed); pts = r.random((cells, cells, 2)).astype(np.float32)
    x = XX * cells; y = YY * cells; ci = np.floor(x).astype(int); cj = np.floor(y).astype(int)
    f1 = np.full((N, N), 9., np.float32); f2 = np.full((N, N), 9., np.float32); idx = np.zeros((N, N), int)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            cx = (ci + di) % cells; cy = (cj + dj) % cells; p = pts[cy, cx]
            d = np.hypot(x - (ci + di + p[..., 0]), y - (cj + dj + p[..., 1])); u = d < f1
            f2 = np.where(u, f1, np.minimum(f2, d)); idx = np.where(u, cy * cells + cx, idx); f1 = np.where(u, d, f1)
    return f1, f2, idx


def cell_rand(idx, seed, ch=1):
    r = rnd(seed); tab = r.random((idx.max() + 1, ch)).astype(np.float32); out = tab[idx]
    return out[..., 0] if ch == 1 else out


def rgb(*c): return np.array(c, np.float32)[None, None, :]
def col(base, a): return base * a[..., None]


def bricks(rows, cols, grout):
    """returns inside-brick mask (soft), brick id for per-brick tone"""
    v = YY * rows; r = np.floor(v).astype(int); off = (r % 2) * 0.5
    u = XX * cols + off; c = np.floor(u).astype(int)
    fu = u - c; fv = v - r
    ex = np.minimum(fu, 1 - fu) * (N / cols); ey = np.minimum(fv, 1 - fv) * (N / rows)
    d = np.minimum(ex, ey); m = clip((d - grout) / 2.0)
    return m.astype(np.float32), ((r * 977 + (c % cols)) % 9973).astype(int)


def finish(name, alb, h, rough, metal=0.0, ao=None, nstr=3.0):
    alb = clip(alb); h = h.astype(np.float32)
    dx = np.roll(h, -1, 1) - np.roll(h, 1, 1); dy = np.roll(h, -1, 0) - np.roll(h, 1, 0)
    nx = -dx * nstr * N / 64.0; ny = dy * nstr * N / 64.0; nz = np.ones_like(h)
    L = np.sqrt(nx * nx + ny * ny + nz * nz); nrm = np.stack([nx / L, ny / L, nz / L], -1) * 0.5 + 0.5
    if ao is None: ao = clip(1.0 - (blur(h, 6) - h) * 2.0 * nstr * 0.3, 0.55, 1.0)
    rough = clip(rough * np.ones_like(h)); metal = clip(metal * np.ones_like(h))
    orm = np.stack([ao, rough, metal], -1)
    sv = lambda a, suf, q: Image.fromarray((clip(a) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, f'{name}_{suf}.jpg'), quality=q, subsampling=0)
    sv(alb, 'a', 84); sv(nrm, 'n', 86); sv(orm, 'orm', 78)
    return {'albedo': float(alb.mean())}


M = {}   # name -> {tile metres, note}

def reg(name, tile, note, **kw): M[name] = {'tile': tile, 'note': note, **kw}


# ------------------------------------------------------------------ ROADS
def asphalt(worn, seed):
    g = rnd(seed).random((N, N)).astype(np.float32); st = norm(blur(g, 0.9)); big = fbm(1.1, seed + 1); blot = fbm(1.6, seed + 2)
    base = (0.45 if worn else 0.24) + 0.07 * (big - 0.5) + (0.05 if worn else 0.03) * (blot - 0.5)
    a = base + (st - 0.5) * (0.20 if worn else 0.13)
    h = st * 0.6 + big * 0.25; rough = 0.9 - 0.12 * st
    alb = col(rgb(1.0, 0.99, 0.97), a)
    if worn:
        f1, f2, idx = voronoi(7, seed + 3); edge = clip(1 - (f2 - f1) / 0.05); on = (fbm(1.3, seed + 4) > 0.67).astype(np.float32)
        crack = clip(blur(edge * on, 0.8) * 2.2); alb *= (1 - 0.26 * crack)[..., None]; h -= crack * 0.35
        patch = np.zeros((N, N), np.float32)
        for (x0, y0, w, hh) in [(0.1, 0.55, 0.38, 0.3), (0.62, 0.08, 0.3, 0.22)]:
            patch[int(y0 * N):int((y0 + hh) * N), int(x0 * N):int((x0 + w) * N)] = 1
        patch = blur(patch, 2.0)
        alb *= (1 - 0.30 * patch)[..., None]; h = h * (1 - 0.6 * patch) + patch * 0.2; rough = rough * (1 - patch) + 0.97 * patch
        oil = clip((fbm(2.0, seed + 5) - 0.72) * 6); alb *= (1 - 0.35 * oil)[..., None]; rough = rough * (1 - oil) + 0.45 * oil
    return alb, h, rough


reg('asphalt_new', 3.0, 'fresh road asphalt: fine aggregate'); reg('asphalt_worn', 4.0, 'faded asphalt: cracks, a repair patch, oil stain')


def concrete_pale(seed):
    a = 0.66 + 0.08 * (fbm(1.2, seed) - 0.5) + 0.10 * (blur(rnd(seed + 1).random((N, N)).astype(np.float32), 0.8) - 0.5)
    j = np.zeros((N, N), np.float32)
    for k in (0, N // 2): j[:, k:k + 3] = 1; j[k:k + 3, :] = 1
    j = blur(j, 0.9); f1, f2, idx = voronoi(5, seed + 3); crack = clip(1 - (f2 - f1) / 0.02) * (fbm(1.3, seed + 4) > 0.71)
    pit = (rnd(seed + 6).random((N, N)) > 0.995).astype(np.float32); pit = clip(blur(pit, 1.0) * 6)
    stain = fbm(2.0, seed + 5)
    alb = col(rgb(1.0, 0.99, 0.96), a * (1 - 0.2 * j) * (1 - 0.25 * blur(crack, 0.7)) * (1 - 0.12 * pit) * (0.92 + 0.12 * stain))
    h = 0.5 + 0.1 * fbm(0.9, seed + 7) - 0.3 * j - 0.2 * blur(crack, 0.7) - 0.1 * pit
    return alb, h, 0.82 + 0.1 * stain


reg('concrete_pale', 4.0, 'pale concrete slab with joints (Crestview roads, kerbs)')


def gravel(seed):
    f1, f2, idx = voronoi(44, seed); c = cell_rand(idx, seed + 1, 3); tone = cell_rand(idx, seed + 2)
    pal = np.array([[0.46, 0.44, 0.40], [0.58, 0.53, 0.44], [0.36, 0.35, 0.34], [0.66, 0.62, 0.55]], np.float32)
    pick = pal[(cell_rand(idx, seed + 3) * 4).astype(int) % 4] * (0.8 + 0.4 * tone[..., None])
    gap = clip((f2 - f1) / 0.12); alb = pick * (0.35 + 0.65 * gap[..., None]) * (0.9 + 0.1 * fbm(1.0, seed + 4)[..., None])
    h = np.sqrt(clip(1 - (f1 / 0.62) ** 2)) * gap
    return alb, h, 0.92


reg('gravel', 2.0, 'gravel shoulder / track')


def dirt(seed):
    b = fbm(1.2, seed); fine = fbm(0.4, seed + 1); f1, f2, idx = voronoi(70, seed + 2); peb = (cell_rand(idx, seed + 3) > 0.86) * np.sqrt(clip(1 - (f1 / 0.5) ** 2))
    cr = clip(1 - (voronoi(5, seed + 4)[1] - voronoi(5, seed + 4)[0]) / 0.03) * 0.5
    a = 0.42 + 0.14 * (b - 0.5) + 0.06 * (fine - 0.5)
    alb = col(rgb(1.0, 0.78, 0.55), a) * (1 - 0.25 * blur(cr, 0.8))[..., None] * (1 + 0.25 * peb[..., None])
    return alb, 0.35 * b + 0.2 * fine + 0.5 * peb - 0.3 * blur(cr, 0.8), 0.95


reg('dirt', 3.0, 'dirt road / farm ground')


def paving(seed):
    m, bid = bricks(16, 8, 1.2); tone = cell_rand(bid % 997, seed)
    pal = np.array([[0.55, 0.30, 0.22], [0.62, 0.50, 0.38], [0.48, 0.46, 0.44]], np.float32)
    pick = pal[(cell_rand(bid % 997, seed + 1) * 3).astype(int) % 3] * (0.85 + 0.3 * tone[..., None])
    n = fbm(0.8, seed + 2)
    alb = (pick * (0.9 + 0.2 * n[..., None])) * (0.35 + 0.65 * m[..., None]) + (1 - m[..., None]) * 0.0
    alb = alb * m[..., None] + (1 - m[..., None]) * rgb(0.33, 0.32, 0.30)
    return alb, m * 0.8 + 0.1 * n, 0.88


reg('paving', 1.2, 'interlocking brick footpath')


# ------------------------------------------------------------------ WALLS / ROOFS
def plaster(seed):
    b = fbm(0.55, seed); streak = norm(blur(rnd(seed + 1).random((N, N)).astype(np.float32), 2.0, 70.0)); g = fbm(1.7, seed + 2)
    a = 0.90 - 0.045 * streak - 0.06 * g + 0.05 * (b - 0.5)
    return col(rgb(1, 1, 1), a), b * 0.5 + 0.2 * g, 0.92


reg('plaster', 2.0, 'neutral stucco, tinted per house; vertical grime streaks', tint=True)


def brick_red(seed):
    m, bid = bricks(16, 5, 2.0); tone = cell_rand(bid % 997, seed); n = fbm(0.9, seed + 1)
    brick = rgb(0.58, 0.27, 0.18) * (0.7 + 0.5 * tone[..., None]) * (0.9 + 0.2 * n[..., None])
    mortar = rgb(0.62, 0.60, 0.56) * (0.9 + 0.1 * n[..., None])
    alb = brick * m[..., None] + mortar * (1 - m[..., None])
    return alb, m * 0.8 + 0.15 * n, 0.9


reg('brick_red', 1.2, 'red clay brick, running bond')


def mud_plaster(seed):
    b = fbm(1.1, seed); cr = clip(1 - (voronoi(6, seed + 1)[1] - voronoi(6, seed + 1)[0]) / 0.03) * (fbm(1.2, seed + 2) > 0.55)
    straw = (rnd(seed + 3).random((N, N)) > 0.992).astype(np.float32); straw = clip(blur(straw, 0.8, 0.5) * 8)
    a = 0.55 + 0.14 * (b - 0.5)
    alb = col(rgb(1.0, 0.83, 0.62), a) * (1 - 0.4 * blur(cr, 0.8))[..., None] * (1 + 0.18 * straw[..., None])
    return alb, 0.4 * b - 0.4 * blur(cr, 0.8) + 0.2 * straw, 0.96


reg('mud_plaster', 2.0, 'mud-brick farmhouse plaster')


def concrete_grey(seed):
    a = 0.43 + 0.08 * (fbm(1.1, seed) - 0.5) + 0.07 * (blur(rnd(seed + 1).random((N, N)).astype(np.float32), 0.8) - 0.5)
    boards = np.zeros((N, N), np.float32)
    for k in range(6): boards[k * N // 6:k * N // 6 + 2, :] = 1
    ties = np.zeros((N, N), np.float32)
    for i in range(3):
        for j in range(3): ties[int((j + 0.5) * N / 3) - 3:int((j + 0.5) * N / 3) + 3, int((i + 0.5) * N / 3) - 3:int((i + 0.5) * N / 3) + 3] = 1
    ties = blur(ties, 1.0) * 2; st = norm(blur(rnd(seed + 2).random((N, N)).astype(np.float32), 3.0, 50.0))
    alb = col(rgb(1.0, 1.0, 0.98), a * (1 - 0.3 * blur(boards, 0.8)) * (1 - 0.5 * clip(ties)) * (0.92 + 0.1 * st))
    return alb, 0.5 + 0.1 * fbm(0.9, seed + 3) - 0.3 * blur(boards, 0.8) - 0.4 * clip(ties), 0.88


reg('concrete_grey', 2.0, 'shuttered concrete (grey structure, slabs)')


def roof_tar(seed):
    b = fbm(1.3, seed); p = np.zeros((N, N), np.float32)
    for (x0, y0, w, hh) in [(0.05, 0.1, 0.4, 0.35), (0.55, 0.5, 0.35, 0.4)]: p[int(y0 * N):int((y0 + hh) * N), int(x0 * N):int((x0 + w) * N)] = 1
    pud = clip((fbm(2.0, seed + 1) - 0.62) * 5)
    a = 0.2 + 0.07 * (b - 0.5) + 0.10 * p
    return col(rgb(1, 1, 1.02), a) * (1 - 0.3 * pud)[..., None], 0.2 * b + 0.2 * p, 0.8 - 0.35 * pud


reg('roof_tar', 2.5, 'flat roof: tar, patches, puddle stains')


def corrugated(seed):
    ridge = 0.5 + 0.5 * np.sin(2 * np.pi * 14 * XX); rust = clip((fbm(1.5, seed) - 0.62) * 4); n = fbm(0.7, seed + 1)
    a = 0.55 + 0.1 * (n - 0.5)
    alb = col(rgb(0.85, 0.88, 0.92), a) * (1 - rust[..., None]) + rust[..., None] * rgb(0.45, 0.22, 0.12) * (0.8 + 0.4 * n[..., None])
    return alb, ridge * 0.9 + 0.1 * n, 0.4 + 0.5 * rust, 0.5 * (1 - rust)


reg('corrugated_metal', 2.0, 'corrugated sheet, rust patches', metal=True)


def floor_tile(seed):
    tl = 4; fu = (XX * tl) % 1; fv = (YY * tl) % 1; d = np.minimum(np.minimum(fu, 1 - fu), np.minimum(fv, 1 - fv)) * N / tl
    m = clip((d - 1.5) / 1.5); tid = (np.floor(YY * tl) * tl + np.floor(XX * tl)).astype(int)
    tone = cell_rand(tid % 64, seed); vein = clip(1 - np.abs(fbm(1.4, seed + 1) - 0.5) * 16) ** 2
    a = 0.80 + 0.07 * (tone - 0.5) - 0.12 * vein
    alb = col(rgb(1.0, 0.97, 0.92), a) * m[..., None] + (1 - m[..., None]) * rgb(0.45, 0.44, 0.42)
    return alb, m * 0.5, 0.25 * m + 0.8 * (1 - m)


reg('floor_tile', 1.6, 'polished ceramic floor tile with veins (interiors)')


def wood_dark(seed):
    grain = norm(blur(rnd(seed).random((N, N)).astype(np.float32), 55.0, 1.2)); ring = 0.5 + 0.5 * np.sin((YY * 24 + grain * 3.0) * 2 * np.pi)
    pl = (XX * 4) % 1; gap = 0.55 + 0.45 * clip((np.minimum(pl, 1 - pl) * N / 4 - 1.5) / 1.5)
    a = 0.22 + 0.12 * grain + 0.04 * ring
    alb = col(rgb(1.0, 0.68, 0.45), a) * gap[..., None]
    return alb, 0.4 * grain + 0.15 * ring - 0.4 * (1 - gap), 0.6


reg('wood_dark', 1.0, 'dark timber planks (doors, jharokha, furniture)')


def fabric(seed):
    w = 0.5 + 0.5 * np.sin(XX * 2 * np.pi * 48) * np.sin(YY * 2 * np.pi * 48); n = fbm(0.6, seed)
    return col(rgb(0.9, 0.92, 1.0), 0.25 + 0.06 * w + 0.04 * n), w * 0.5, 0.96


reg('fabric', 0.5, 'car seat / sofa fabric weave')


def leather(seed):
    f1, f2, idx = voronoi(60, seed); gap = clip((f2 - f1) / 0.1); n = fbm(1.0, seed + 1)
    return col(rgb(1.0, 0.65, 0.45), 0.17 + 0.05 * (n - 0.5)) * (0.7 + 0.3 * gap[..., None]), gap * 0.8, 0.5


reg('leather', 0.5, 'leather grain (dashboard, seats)')


def rubber(seed):
    n = fbm(0.5, seed); blocks = (np.floor(XX * 8) + np.floor(YY * 4)) % 2
    return col(rgb(1, 1, 1), 0.08 + 0.02 * n), 0.3 * n + 0.6 * blocks, 0.93


reg('rubber', 0.5, 'tyre / rubber trim')

def grass(seed):
    b = fbm(1.2, seed); fine = fbm(0.35, seed + 1); dry = clip((fbm(1.8, seed + 2) - 0.55) * 3)
    a = 0.46 + 0.10 * (b - 0.5) + 0.12 * (fine - 0.5)
    alb = col(rgb(0.62, 1.0, 0.42), a) * (1 - dry[..., None]) + dry[..., None] * col(rgb(0.9, 0.78, 0.48), a * 1.1)
    return alb, 0.5 * fine + 0.3 * b, 0.95


reg('grass', 2.0, 'grass / planted median, with dry patches')

GEN = [('grass', lambda: grass(181)), ('asphalt_new', lambda: asphalt(False, 11)), ('asphalt_worn', lambda: asphalt(True, 21)), ('concrete_pale', lambda: concrete_pale(31)), ('gravel', lambda: gravel(41)),
       ('dirt', lambda: dirt(51)), ('paving', lambda: paving(61)), ('plaster', lambda: plaster(71)), ('brick_red', lambda: brick_red(81)), ('mud_plaster', lambda: mud_plaster(91)),
       ('concrete_grey', lambda: concrete_grey(101)), ('roof_tar', lambda: roof_tar(111)), ('corrugated_metal', lambda: corrugated(121)), ('floor_tile', lambda: floor_tile(131)),
       ('wood_dark', lambda: wood_dark(141)), ('fabric', lambda: fabric(151)), ('leather', lambda: leather(161)), ('rubber', lambda: rubber(171))]
for name, fn in GEN:
    r = fn(); alb, h, rough = r[0], r[1], r[2]; metal = r[3] if len(r) > 3 else 0.0
    M[name].update(finish(name, alb, h, rough, metal, nstr=2.5))
json.dump({'size': N, 'materials': M}, open(os.path.join(OUT, 'materials.json'), 'w'), indent=1)
tot = sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT))
print(f'{len(GEN)} materials, {N}x{N}, {tot/1e6:.2f} MB total in {OUT}')
