"""Shared 1 m masks of the generated world (roads, shoulders, buildings, water, park paths).
Used by audit_trees.py (count violations) and roadside_trees.py (enforce them).
Widths match render_detail.py."""
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, cv2
from PIL import Image, ImageDraw
RES = 1.0
ASPHALT = {'highway': 30.0, 'avenue': 13.0, 'street': 8.5, 'track': 5.0}   # full width, metres
SHOULDER_EXTRA = 4.5                                                      # total (2.25 m per side)
MKT = ('MKT', 'MKT2')


from road_spec import width_profile, median_profile


def road_width(k, c):          # kept for callers that only need a typical value
    return 11.0 if k in MKT else ASPHALT.get(c, 0.0)


def half_width(k, c):
    return road_width(k, c) / 2.0


class Masks:
    def __init__(self, D, with_signed=True):
        self.D = D
        BX0, BX1, BZ0, BZ1 = D['bounds']
        self.BX0, self.BZ1 = BX0, BZ1
        self.W = int((BX1 - BX0) / RES)
        self.H = int((BZ1 - BZ0) / RES)

        def layer():
            im = Image.new('L', (self.W, self.H), 0)
            return im, ImageDraw.Draw(im)

        def T(p):
            return ((p[0] - BX0) / RES, (BZ1 - p[1]) / RES)

        def line(d, pts, w):
            d.line([T(p) for p in pts], fill=255, width=max(1, int(round(w / RES))), joint='curve')

        core, dc = layer(); shoulder, ds = layer(); build, db = layer(); water, dw = layer(); path, dp = layer()
        road_only, dr = layer()
        for k, n, c, pts in D['roads']:
            if c == 'channel':
                line(dw, pts, 9); continue
            if c == 'rail':
                line(ds, pts, 9); continue
            wp = width_profile(k, c, pts)
            for i in range(len(pts) - 1):                       # width varies along the road (west highway 10.5 m -> ring highway 17.5 m)
                a, b = pts[i], pts[i + 1]; wd = float((wp[i] + wp[i + 1]) / 2)
                for dd, ww in ((dc, wd), (ds, wd + SHOULDER_EXTRA), (dr, wd)):
                    line(dd, [a, b], ww)
                    q = T(b); rr = ww / 2 / RES; dd.ellipse([q[0] - rr, q[1] - rr, q[0] + rr, q[1] + rr], fill=255)
        for a, b, wd, cl in D['lanes']:
            if cl == (92, 92, 96):
                line(dc, [a, b], wd); line(ds, [a, b], wd + 2.5)
            else:
                line(dc, [a, b], wd); line(ds, [a, b], wd)
        for k, v in D['parks'].items():
            if v['kind'] == 'ring':
                q = [tuple(p) for p in v['pts']]
                line(dc, q + [q[0]], 9.0); line(ds, q + [q[0]], 9.0 + 2.5); line(dr, q + [q[0]], 9.0)
        for pth in D['paths']:
            line(dp, pth, 2.6 + 1.6)
        for b in D['buildings']:
            db.polygon([T(p) for p in b['q']], fill=255)
        dw.polygon([T((c[0] - c[2] / 2, c[1])) for c in D['canal']] +
                   [T((c[0] + c[2] / 2, c[1])) for c in D['canal']][::-1], fill=255)
        for k, v in D['parks'].items():
            if v['kind'] == 'water':
                dw.polygon([T(tuple(p)) for p in v['pts']], fill=255)
        self.core, self.shoulder, self.build, self.water, self.path, self.road_only = [
            np.array(x) > 0 for x in (core, shoulder, build, water, path, road_only)]
        self.dist_core = cv2.distanceTransform((~self.core).astype(np.uint8), cv2.DIST_L2, 3) * RES
        if with_signed:
            self._signed()

    @staticmethod
    def _sd(mask):
        out = cv2.distanceTransform((~mask).astype(np.uint8), cv2.DIST_L2, 3)
        out -= cv2.distanceTransform(mask.astype(np.uint8), cv2.DIST_L2, 3)
        return out * RES

    def _signed(self):
        """sd_core: signed distance to asphalt (negative on asphalt).  static: min clearance to everything
        else a trunk must stay out of (shoulder, building, water, footpath)."""
        self.sd_core = self._sd(self.core)
        st = self._sd(self.shoulder) - 0.2
        st = np.minimum(st, self._sd(self.build) - 0.4)
        st = np.minimum(st, self._sd(self.water) - 0.5)
        st = np.minimum(st, self._sd(self.path) - 0.3)
        self.static = st

    def ij(self, x, z):
        return (np.floor((self.BZ1 - np.asarray(z)) / RES).astype(int), np.floor((np.asarray(x) - self.BX0) / RES).astype(int))

    def inside(self, x, z):
        i, j = self.ij(x, z)
        return (i >= 0) & (j >= 0) & (i < self.H) & (j < self.W)

    def clearance(self, x, z, r):
        """>=0 means the trunk position is legal. Crown may overhang asphalt by ~45 % of its radius."""
        i, j = self.ij(x, z)
        ok = (i >= 0) & (j >= 0) & (i < self.H) & (j < self.W)
        ii = np.clip(i, 0, self.H - 1); jj = np.clip(j, 0, self.W - 1)
        need = np.maximum(1.2, 0.55 * np.asarray(r))
        c = np.minimum(self.sd_core[ii, jj] - need, self.static[ii, jj])
        return np.where(ok, c, 99.0)
