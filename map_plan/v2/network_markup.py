"""Top-down markup of network problems.  python3 network_markup.py world.pkl out_prefix"""
import pickle, sys, os, math, numpy as np, cv2
from PIL import Image, ImageDraw
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from world_masks import Masks
from road_spec import width_profile
import network
D = pickle.load(open(sys.argv[1], 'rb')); pref = sys.argv[2]; M = Masks(D, with_signed=False); R = network.audit(D, M, verbose=False); I = R['_issues']
# nodes of the lane grid that stop 0.5-20 m short of a road: those look unattached
dist_road = cv2.distanceTransform((~M.road_only).astype(np.uint8), cv2.DIST_L2, 3)
nodes = {}
for a, b, w, c in D['lanes']:
    for p in (a, b): nodes[network.kk(p)] = p
near = []
for p in nodes.values():
    i, j = M.ij(p[0], p[1])
    if 0 <= i < M.H and 0 <= j < M.W and 0.5 < dist_road[i, j] <= 20: near.append((p, float(dist_road[i, j])))
print('lane nodes 0.5-20 m short of a road asphalt edge:', len(near))
def render(box, mpp, out):
    x0, x1, z0, z1 = box; W = int((x1 - x0) / mpp); H = int((z1 - z0) / mpp); im = Image.new('RGB', (W, H), (28, 30, 28)); d = ImageDraw.Draw(im)
    T = lambda p: ((p[0] - x0) / mpp, (z1 - p[1]) / mpp)
    for b in D['buildings']:
        q = b['q']
        if x0 - 20 < q[0][0] < x1 + 20 and z0 - 20 < q[0][1] < z1 + 20: d.polygon([T(p) for p in q], fill=(70, 66, 58))
    for a, b, w, c in D['lanes']:
        if x0 - 130 < a[0] < x1 + 130 and z0 - 130 < a[1] < z1 + 130: d.line([T(a), T(b)], fill=(120, 120, 124), width=max(1, int(w / mpp)))
    for a, b, w in D['tracks']:
        if x0 - 130 < a[0] < x1 + 130 and z0 - 130 < a[1] < z1 + 130: d.line([T(a), T(b)], fill=(0, 190, 220), width=max(1, int(3.4 / mpp)))
    for k, n, c, pts in D['roads']:
        if c in ('channel',): continue
        wp = width_profile(k, c, pts); d.line([T(p) for p in pts], fill=(214, 214, 214) if c != 'rail' else (150, 110, 70), width=max(1, int((float(wp.mean()) if c != 'rail' else 6) / mpp)), joint='curve')
    r = max(3, int(5 / mpp))
    for p, dd in near:
        if x0 < p[0] < x1 and z0 < p[1] < z1: q = T(p); d.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], outline=(255, 70, 70), width=2)       # red ring: short of the road
    for kind, col in (('dead_end', (255, 160, 30)), ('gap_to_road', (255, 70, 255))):
        for p, dd in I.get(kind, []):
            if x0 < p[0] < x1 and z0 < p[1] < z1: q = T(p); d.rectangle([q[0] - r, q[1] - r, q[0] + r, q[1] + r], outline=col, width=2)
    for p in I.get('building_on_asphalt', []):
        if x0 < p[0] < x1 and z0 < p[1] < z1: q = T(p); d.ellipse([q[0] - r, q[1] - r, q[0] + r, q[1] + r], fill=(255, 240, 0))
    d.text((8, 6), 'red ring = lane end 0.5-20 m short of road | orange sq = dead end | magenta = gap | yellow = building on asphalt | cyan = field track', fill=(255, 255, 255))
    im.save(out)
for nm, bx in [('crest', (1750, 2750, 0, 600)), ('west_old', (-400, 900, -300, 400)), ('fields', (3700, 4700, 500, 1100))]:
    render(bx, 1.4 if nm != 'west_old' else 1.8, f'{pref}_{nm}.png')
print('ok')
