"""Audit: how many trees sit on roads, inside buildings or in water?   python3 audit_trees.py [world.pkl] [--json out.json]
A tree is 'bad' when its trunk is on asphalt/shoulder, in a building, in water or on a footpath."""
import pickle, sys, os, collections, json, numpy as np
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from world_masks import Masks
args = [a for a in sys.argv[1:] if not a.startswith('--')]
pk = args[0] if args else os.path.join(HERE, 'world_v2.pkl')
D = pickle.load(open(pk, 'rb'))
M = Masks(D, with_signed=False)
res = collections.defaultdict(collections.Counter)
for t in D['trees']:
    x, z, r, kind, s = t[:5]; o = t[5] if len(t) > 5 else 'untagged'
    ix, iz = int((x - M.BX0) / 1.0), int((M.BZ1 - z) / 1.0)
    if not (0 <= ix < M.W and 0 <= iz < M.H):
        continue
    c = res[o]; c['n'] += 1
    if o == 'median': continue          # planted medians: positioned on the median strip by construction
    bad = False
    if M.shoulder[iz, ix] or M.core[iz, ix]: c['on_road_or_shoulder'] += 1; bad = True
    if M.dist_core[iz, ix] < r * 0.45: c['crown_over_asphalt'] += 1
    if M.build[iz, ix]: c['inside_building'] += 1; bad = True
    if M.water[iz, ix]: c['in_water'] += 1; bad = True
    if M.path[iz, ix]: c['on_path'] += 1
    if bad: c['bad'] += 1
tot = collections.Counter()
print(f"{'origin':10s} {'trees':>7s} {'on road/shoulder':>18s} {'crown>45% over road':>20s} {'in building':>13s} {'in water':>9s}")
for o, c in sorted(res.items()):
    n = c['n']
    print(f"{o:10s} {n:7d} {c['on_road_or_shoulder']:9d} ({100*c['on_road_or_shoulder']/n:4.1f}%) {c['crown_over_asphalt']:11d} ({100*c['crown_over_asphalt']/n:4.1f}%) {c['inside_building']:7d} ({100*c['inside_building']/n:4.1f}%) {c['in_water']:5d}")
    tot.update(c)
print('TOTAL trees', tot['n'], '| bad', tot['bad'], f"({100*tot['bad']/max(1,tot['n']):.1f}%)", '| on road/shoulder', tot['on_road_or_shoulder'],
      '| crown over road', tot['crown_over_asphalt'], '| in building', tot['inside_building'], '| in water', tot['in_water'], '| on footpath', tot['on_path'])
if '--json' in sys.argv:
    out = sys.argv[sys.argv.index('--json') + 1]
    json.dump({'by_origin': {o: dict(c) for o, c in res.items()}, 'total': dict(tot)}, open(out, 'w'), indent=1)
