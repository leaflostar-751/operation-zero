"""Ground colour map for the game: one RGB image (4 m per pixel) painted from the plan.
   scrub base -> crop fields (the plan's crop palette) -> plots (built yard / empty / ploughed) -> parks.
The game multiplies it with tiling dirt/grass detail textures (CityV2.js ground shader), so far-away ground follows the plan instead of random noise."""
import numpy as np, cv2
M = 4.0; SS = 2
SCRUB = (150, 132, 96)
PLOT = {'built': (142, 134, 120), 'empty': (128, 126, 84), 'plow': (108, 84, 64)}
PARK = (70, 112, 50)


def make(D, out_png, pad=30):
    xs = [p[0] for b in D['buildings'] for p in b['q']] + [-450.0, 6700.0]; zs = [p[1] for b in D['buildings'] for p in b['q']] + [-760.0, 2250.0]
    xmin, xmax, zmin, zmax = min(xs) - pad, max(xs) + pad, min(zs) - pad, max(zs) + pad
    W, H = int((xmax - xmin) / M), int((zmax - zmin) / M)
    img = np.zeros((H * SS, W * SS, 3), np.uint8); img[:] = SCRUB[::-1]    # cv2 is BGR
    k = SS / M
    poly = lambda q: np.array([[(x - xmin) * k, (zmax - z) * k] for x, z in q], np.int32)
    fill = lambda q, rgb: cv2.fillPoly(img, [poly(q)], tuple(int(c) for c in rgb[::-1]))
    for f in D['fields']:
        c = D['crop'][f['col'] % len(D['crop'])]; fill(f['q'], c)
    for p in D['plots']:
        fill(p['q'], PLOT['plow'] if p.get('plow') else (PLOT['built'] if p['built'] else PLOT['empty']))
    for key, pk in D['parks'].items():
        if pk.get('kind') == 'park': fill(pk['pts'], PARK)
    img = cv2.resize(img, (W, H), interpolation=cv2.INTER_AREA); img = cv2.GaussianBlur(img, (0, 0), 0.9)
    cv2.imwrite(out_png, img, [cv2.IMWRITE_PNG_COMPRESSION, 9])
    return {'xmin': xmin, 'zmax': zmax, 'w': W * M, 'h': H * M}
