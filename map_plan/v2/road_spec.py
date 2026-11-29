"""Measured road widths (m) -- one place for generator, masks, renderer and tree process.
Sources (screenshots, 10 m scale bars): west highway ~10.5 m undivided two-lane; ring highway east of the canal ~17.5 m dual carriageway
with a kerbed median; Crestview avenues are divided (8-11 m per carriageway + 2-7 m planted median holding a row of small trees);
streets ~8 m; Market Road dirt ~11 m."""
import numpy as np
MKT = ('MKT', 'MKT2')


def _crest(pts):
    return float(np.mean([p[0] for p in pts])) > 1400


def width_profile(k, c, pts):
    """full asphalt width at every vertex"""
    if c == 'highway':
        if k == 'H1':
            return np.array([10.5 if p[0] < 300 else (17.5 if p[0] >= 560 else 10.5 + (p[0] - 300) / 260 * 7.0) for p in pts])
        return np.full(len(pts), 22.0)                       # Crestview Boulevard: divided
    if k in MKT: return np.full(len(pts), 11.0)
    if c == 'avenue': return np.full(len(pts), 22.0 if _crest(pts) else 11.0)
    if c == 'street': return np.full(len(pts), 8.5)
    if c == 'track': return np.full(len(pts), 5.0)
    return np.zeros(len(pts))


def median_profile(k, c, pts):
    """width of the central median (0 = undivided)"""
    n = len(pts)
    if c == 'highway':
        if k == 'H1': return np.array([0.0 if p[0] < 300 else (1.4 if p[0] >= 560 else 1.4 * (p[0] - 300) / 260) for p in pts])
        return np.full(n, 5.0)
    if c == 'avenue' and _crest(pts) and k not in MKT: return np.full(n, 5.0)
    return np.zeros(n)


def occupancy_width(k, c, pts):
    """width kept free of buildings by the generator (asphalt + 4 m each side)"""
    return float(np.max(width_profile(k, c, pts))) + 8.0
