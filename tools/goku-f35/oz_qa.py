"""OZ add-on for GOKU F35: GOKU itself runs the OPERATION ZERO quality audits, checks them with its OWN independent code, remembers every run,
picks the next job, can repair world-data problems on a goku/<id> branch, and compares a game picture with a real-life reference photo.

  oz help                       this list
  oz status                     where the game repo is, which tools / programs are present, last runs, what is missing (never guesses)
  oz audit <world|lod|model|weather|graphics|all>
                                run the audit programs of the game repo (Node), read their verdicts, remember the run, show what got better / worse
  oz verify                     GOKU's OWN Python re-check of the world data (overlaps, trees in houses / fountains / on roads, houses on roads)
                                and a comparison with what the JavaScript audit said; a difference is reported as AUDIT_DISAGREES
  oz selftest                   proves the checkers can fail: planted overlap / tree-in-house / tree-in-fountain / house-on-road / blurred picture
  oz gaps | oz next             the gap backlog of the game (goku/improvement_backlog.json): counts, and the first job GOKU may do alone
  oz history                    last runs from GOKU's own memory (memory/oz_runs.jsonl) with changes
  oz look <picture.png>         pixel facts of a game picture (entropy, edges, contrast, saturation, thirds, mirror similarity, palette)
  oz compare <reference> <shot> the same facts for a real-life reference photo and a game picture, side by side, with plain hints
  oz fix world [apply confirm]  world_fix.mjs: dry-run by default; apply only on a goku/<id> branch and only with the word "confirm"; re-audits after
  oz loop                       audit world + verify + history + next job + report (add a game address to include the browser audits)
  oz report                     writes reports/oz/OZ_REPORT_<time>.md inside the GOKU folder

HONEST LIMITS (also printed by `oz help`): the numbers say "flat", "washed out", "tree under the ground", "house on the road". They cannot say "this looks like a
real street". Picture facts are pixel statistics, not understanding. Browser audits need Node + Playwright + a running game address; GOKU never invents numbers,
it says what is missing. Only localhost game addresses are allowed (or one you list in config/oz.json "allow_hosts"). No shell strings: every program is started
with a fixed argument list. GOKU never pushes to main; it writes reports in its own folder and, with "confirm", data files on a goku/<id> branch."""
from __future__ import annotations

import datetime as _dt
import json
import math
import os
import re
import subprocess
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

_RX = re.compile(r"(?is)^\s*oz\b\s*(.*)$")
ROOT = Path(os.environ["GOKU_HOME"]).resolve() if os.environ.get("GOKU_HOME") else Path(__file__).resolve().parent.parent   # the GOKU folder (brain/ is one level down); GOKU_HOME is for the headless cloud run
SOFT = {"hedge", "bougain_w", "bougain_m"}
_MARK = Path("tools") / "goku-graphics" / "world_audit.mjs"
AUDITS: Dict[str, Dict[str, Any]] = {
    "world": {"js": "world_audit.mjs", "browser": False, "timeout": 300, "json": "goku/analysis/world_audit.json"},
    "lod": {"js": "lod_audit.mjs", "browser": True, "timeout": 900, "json": "goku/analysis/lod_audit.json"},
    "model": {"js": "model_audit.mjs", "browser": True, "timeout": 1200, "json": "goku/analysis/model_audit.json"},
    "weather": {"js": "weather_audit.mjs", "browser": True, "timeout": 2700, "json": "goku/analysis/weather_audit.json"},
    "collider": {"js": "collider_audit.mjs", "browser": True, "timeout": 900, "json": "goku/analysis/collider_audit.json"},
    "graphics": {"js": "graphics_audit.mjs", "browser": True, "timeout": 1200, "json": "goku/graphics_ledger.json"},
}
_URL_OK = re.compile(r"^https?://(localhost|127\.0\.0\.1)(:\d{2,5})?(/|$)")


def is_command(raw: str) -> bool:
    return bool(_RX.match(raw or ""))


# ------------------------------------------------------------------------------------------------------------------------------- config / repo
def _cfg() -> Dict[str, Any]:
    p = ROOT / "config" / "oz.json"
    if p.is_file():
        return json.loads(p.read_text(encoding="utf-8"))
    return {}


def find_repo() -> Optional[Path]:
    cands: List[Path] = []
    for v in (os.environ.get("OZ_REPO"), _cfg().get("repo")):
        if v:
            cands.append(Path(v).expanduser())
    cwd = Path.cwd().resolve()
    cands += [cwd] + list(cwd.parents)[:4]
    cands += [ROOT.parent / "operation-zero", ROOT / "repos_inbox" / "operation-zero", Path.home() / "operation-zero", Path.home() / "Desktop" / "operation-zero",
              Path.home() / "Documents" / "operation-zero", Path.home() / "Downloads" / "operation-zero"]
    for c in cands:
        if (c / _MARK).is_file():
            return c.resolve()
    return None


def game_url(arg: str = "") -> Tuple[Optional[str], str]:
    url = arg or os.environ.get("OZ_URL") or _cfg().get("url") or ""
    if not url:
        return None, "Game ka address nahi mila. `oz audit model http://localhost:4173/?oz_debug=1&map=v2` likho (ya OZ_URL set karo; game chalao: npm run build && npm run preview)."
    extra = tuple(_cfg().get("allow_hosts", []))
    host = re.match(r"^https?://([^/:]+)", url)
    if not (_URL_OK.match(url) or (host and host.group(1) in extra)):
        return None, "Sirf localhost game address allowed hai (ya config/oz.json mein allow_hosts). Diya hua address refuse kiya."
    if " " in url or ";" in url or "|" in url or "&&" in url:
        return None, "Address mein ajeeb characters hain, refuse."
    return url, ""


def _run(cmd: List[str], cwd: Path, timeout: int, env_extra: Optional[Dict[str, str]] = None) -> Tuple[int, str]:
    env = dict(os.environ)
    env.update(env_extra or {})
    try:
        p = subprocess.run(cmd, cwd=str(cwd), capture_output=True, text=True, errors="replace", timeout=timeout, env=env, shell=False)
    except subprocess.TimeoutExpired:
        return 124, f"TIMEOUT after {timeout}s"
    except FileNotFoundError as e:
        return 127, f"program not found: {cmd[0]} ({e})"
    return p.returncode, ((p.stdout or "") + ("\n" + p.stderr if p.stderr else "")).strip()


def _node() -> Optional[str]:
    import shutil
    return shutil.which("node")


def _git(repo: Path, *a: str) -> str:
    import shutil
    if not shutil.which("git"):
        return ""
    rc, out = _run(["git", "-C", str(repo), *a], repo, 30)
    return out.strip() if rc == 0 else ""


# ------------------------------------------------------------------------------------------------------------------------------- memory (learning data: never overwritten)
def _mem() -> Path:
    return ROOT / "memory" / "oz_runs.jsonl"


def remember(entry: Dict[str, Any]) -> None:
    p = _mem()
    p.parent.mkdir(parents=True, exist_ok=True)
    with p.open("a", encoding="utf-8") as f:
        f.write(json.dumps(entry, ensure_ascii=False) + "\n")


def recall(audit: Optional[str] = None) -> List[Dict[str, Any]]:
    p = _mem()
    if not p.is_file():
        return []
    rows = [json.loads(x) for x in p.read_text(encoding="utf-8").splitlines() if x.strip()]
    return [r for r in rows if audit is None or r.get("audit") == audit]


def _verdict_map(verdicts: List[Dict[str, Any]]) -> Dict[str, str]:
    return {v["id"]: v["status"] for v in verdicts}


_RANK = {"PASS": 0, "WARN": 1, "FAIL": 2}


def _delta(prev: Dict[str, str], cur: Dict[str, str]) -> List[str]:
    out: List[str] = []
    for k, st in sorted(cur.items()):
        old = prev.get(k)
        if old is None:
            continue
        if _RANK.get(st, 1) > _RANK.get(old, 1):
            out.append(f"WORSE  {k}: {old} -> {st}")
        elif _RANK.get(st, 1) < _RANK.get(old, 1):
            out.append(f"BETTER {k}: {old} -> {st}")
    for k in sorted(set(cur) - set(prev)):
        out.append(f"NEW    {k}: {cur[k]}")
    return out


# ------------------------------------------------------------------------------------------------------------------------------- audits
def graphics_verdicts(run: Dict[str, Any]) -> List[Dict[str, Any]]:
    out = []
    for name, m in sorted((run.get("markers") or {}).items()):
        why = []
        st = "PASS"
        if m.get("dominantShare", 0) > 0.6 or m.get("entropyBits", 9) < 3.0:
            st = "FAIL"
            why.append("flat / one colour")
        elif m.get("edgeDensity", 1) < 0.04 or m.get("contrast", 99) < 45:
            st = "WARN"
            why.append("edges low" if m.get("edgeDensity", 1) < 0.04 else "contrast < 45 (washed out)")
        out.append({"id": "pic:" + name, "status": st, "text": f"entropy {m.get('entropyBits')} edges {m.get('edgeDensity')} contrast {m.get('contrast')} " + "; ".join(why)})
    return out


def run_audit(repo: Path, name: str, url: str = "", label: str = "GOKU F35 oz") -> Dict[str, Any]:
    spec = AUDITS[name]
    node = _node()
    if not node:
        return {"audit": name, "ok": False, "why": "Node.js nahi mila (nodejs.org se install karo, free). Bina Node ke yeh audit nahi chal sakta."}
    cmd = [node, str(Path("tools") / "goku-graphics" / spec["js"]), "--label", label]
    env: Dict[str, str] = {}
    if spec["browser"]:
        u, why = game_url(url)
        if not u:
            return {"audit": name, "ok": False, "why": why}
        cmd += ["--url", u]
        if name == "graphics":
            outdir = ROOT / "reports" / "oz" / "graphics"
            outdir.mkdir(parents=True, exist_ok=True)
            cmd += ["--out", str(outdir), "--ledger", str(repo / "goku" / "graphics_ledger.json")]
        if os.environ.get("PW_PATH"):
            env["PW_PATH"] = os.environ["PW_PATH"]
    before = repo / spec["json"]
    stamp_before = before.stat().st_mtime if before.is_file() else 0
    rc, out = _run(cmd, repo, spec["timeout"], env)
    if rc != 0 or not before.is_file() or before.stat().st_mtime == stamp_before:
        return {"audit": name, "ok": False, "why": f"audit program did not finish cleanly (exit {rc}). Last lines: " + " | ".join(out.splitlines()[-4:])[:400]}
    d = json.loads(before.read_text(encoding="utf-8"))
    if name == "graphics":
        run = d["runs"][-1]
        verdicts = graphics_verdicts(run)
        commit = run.get("commit", "")
    else:
        verdicts = d["verdicts"]
        commit = d.get("commit", "")
    vm = _verdict_map(verdicts)
    prev = recall(name)
    delta = _delta(prev[-1]["verdicts"], vm) if prev else []
    counts = {s: sum(1 for x in vm.values() if x == s) for s in ("PASS", "WARN", "FAIL")}
    remember({"ts": _dt.datetime.now().isoformat(timespec="seconds"), "audit": name, "label": label, "commit": commit or _git(repo, "rev-parse", "--short", "HEAD"),
              "counts": counts, "verdicts": vm, "texts": {v["id"]: v["text"][:200] for v in verdicts if v["status"] != "PASS"}})
    return {"audit": name, "ok": True, "counts": counts, "verdicts": verdicts, "delta": delta, "first_run": not prev}


def render_audit(r: Dict[str, Any]) -> str:
    if not r.get("ok"):
        return f"[oz audit {r['audit']}] NAHI CHALA: {r['why']}"
    c = r["counts"]
    lines = [f"[oz audit {r['audit']}] PASS {c['PASS']}  WARN {c['WARN']}  FAIL {c['FAIL']}" + ("  (pehli baar yaad ki gayi)" if r["first_run"] else "")]
    for v in r["verdicts"]:
        if v["status"] != "PASS":
            lines.append(f"  {v['status']:4} {v['id']}: {v['text'][:150]}")
    lines += ["  pichli run se farq:"] + (["    " + x for x in r["delta"]] if r["delta"] else ["    koi farq nahi"]) if not r["first_run"] else []
    return "\n".join(lines)


# ------------------------------------------------------------------------------------------------------------------------------- GOKU's OWN world checker (independent of the JavaScript audit)
def _corners(x: float, z: float, yaw: float, w: float, d: float) -> List[Tuple[float, float]]:
    c, s, hw, hd = math.cos(yaw), math.sin(yaw), w / 2, d / 2
    return [(x + c * lx + s * lz, z - s * lx + c * lz) for lx, lz in ((-hw, -hd), (hw, -hd), (hw, hd), (-hw, hd))]


def sat_depth(a: Dict[str, float], b: Dict[str, float], shrink: float = 0.15) -> float:
    A = _corners(a["x"], a["z"], a["yaw"], a["w"] - 2 * shrink, a["d"] - 2 * shrink)
    B = _corners(b["x"], b["z"], b["yaw"], b["w"] - 2 * shrink, b["d"] - 2 * shrink)
    best = math.inf
    for o in (a, b):
        c, s = math.cos(o["yaw"]), math.sin(o["yaw"])
        for ax in ((c, -s), (s, c)):
            pa = [p[0] * ax[0] + p[1] * ax[1] for p in A]
            pb = [p[0] * ax[0] + p[1] * ax[1] for p in B]
            ov = min(max(pa), max(pb)) - max(min(pa), min(pb))
            if ov <= 0:
                return 0.0
            best = min(best, ov)
    return best


def dist_point_rect(px: float, pz: float, b: Dict[str, float]) -> float:
    rx, rz, c, s = px - b["x"], pz - b["z"], math.cos(b["yaw"]), math.sin(b["yaw"])
    lx, lz = rx * c - rz * s, rx * s + rz * c
    return math.hypot(max(abs(lx) - b["w"] / 2, 0.0), max(abs(lz) - b["d"] / 2, 0.0))


def seg_dist(px: float, pz: float, a: List[float], b: List[float]) -> float:
    vx, vz = b[0] - a[0], b[1] - a[1]
    l2 = vx * vx + vz * vz or 1e-9
    t = max(0.0, min(1.0, ((px - a[0]) * vx + (pz - a[1]) * vz) / l2))
    return math.hypot(px - (a[0] + vx * t), pz - (a[1] + vz * t))


def park_features(pts: List[List[float]]) -> Optional[Dict[str, Any]]:
    """what the game builds inside a park (CityProps.parkPlan): ring path, cross paths, plaza, fountains, benches, lamps. Written again here from the game code."""
    xs, zs = [p[0] for p in pts], [p[1] for p in pts]
    cx, cz, a, b = (min(xs) + max(xs)) / 2, (min(zs) + max(zs)) / 2, (max(xs) - min(xs)) / 2, (max(zs) - min(zs)) / 2
    if min(a, b) < 18:
        return None
    S, big, N = 0.78, min(a, b) > 38, 64
    ring = [(cx + math.cos(i / N * 2 * math.pi) * a * S, cz + math.sin(i / N * 2 * math.pi) * b * S) for i in range(N)]
    crosses = [((cx - a * S, cz), (cx + a * S, cz)), ((cx, cz - b * S), (cx, cz + b * S))] if big else []
    fountains: List[Tuple[float, float, float]] = []
    if big:
        k = (0, 1) if b > a else (1, 0)
        fountains = [(cx + k[0] * a * 0.45, cz + k[1] * b * 0.45, 3.5), (cx - k[0] * a * 0.45, cz - k[1] * b * 0.45, 3.5)]
    per = math.pi * (3 * (a * S + b * S) - math.sqrt((3 * a * S + b * S) * (a * S + 3 * b * S)))
    nb = max(6, round(per / 20))
    props: List[Tuple[float, float, float]] = []
    for i in range(nb):
        t = (i + 0.5) / nb * 2 * math.pi
        px, pz = cx + math.cos(t) * a * S, cz + math.sin(t) * b * S
        nx, nz = math.cos(t) / a, math.sin(t) / b
        nl = math.hypot(nx, nz) or 1.0
        ox, oz = nx / nl, nz / nl
        props.append((px - ox * 2.3, pz - oz * 2.3, 1.1) if i % 2 == 0 else (px - ox * 1.9, pz - oz * 1.9, 0.5))
    return {"cx": cx, "cz": cz, "a": a, "b": b, "ring": ring, "crosses": crosses, "fountains": fountains, "plaza": (cx, cz, 5.2) if big else None, "props": props}


def in_park_feature(pf: Dict[str, Any], x: float, z: float) -> str:
    if x < pf["cx"] - pf["a"] - 8 or x > pf["cx"] + pf["a"] + 8 or z < pf["cz"] - pf["b"] - 8 or z > pf["cz"] + pf["b"] + 8:
        return ""
    for fx, fz, r in pf["fountains"]:
        if math.hypot(x - fx, z - fz) < r + 0.6:
            return "in fountain"
    if pf["plaza"] and math.hypot(x - pf["plaza"][0], z - pf["plaza"][1]) < pf["plaza"][2] + 0.3:
        return "on plaza"
    for px, pz, r in pf["props"]:
        if math.hypot(x - px, z - pz) < r:
            return "on bench/lamp"
    ring = pf["ring"]
    for i in range(len(ring)):
        if seg_dist(x, z, list(ring[i]), list(ring[(i + 1) % len(ring)])) < 2.0:
            return "on park path"
    for p, q in pf["crosses"]:
        if seg_dist(x, z, list(p), list(q)) < 1.6:
            return "on park path"
    return ""


def analyze_world(index: Dict[str, Any], tiles: List[Dict[str, Any]]) -> Dict[str, Any]:
    """pure function: counts of arrangement faults. Same rules as the game audit, different code."""
    types, species = index["types"], index["species"]
    B = [{"x": b[0], "z": b[1], "yaw": b[2], "w": b[3], "d": b[4], "type": types[b[6]]} for t in tiles for b in t.get("b", [])]
    T = [{"x": q[0], "z": q[1], "sp": species[q[2]]} for t in tiles for q in t.get("t", [])]
    G = 40.0
    grid: Dict[Tuple[int, int], List[int]] = {}
    for i, b in enumerate(B):
        r = math.hypot(b["w"], b["d"]) / 2
        for gi in range(math.floor((b["x"] - r) / G), math.floor((b["x"] + r) / G) + 1):
            for gj in range(math.floor((b["z"] - r) / G), math.floor((b["z"] + r) / G) + 1):
                grid.setdefault((gi, gj), []).append(i)
    pairs, seen = 0, set()
    for lst in grid.values():
        for ai in range(len(lst)):
            for bi in range(ai + 1, len(lst)):
                i, j = lst[ai], lst[bi]
                k = (i, j) if i < j else (j, i)
                if k in seen:
                    continue
                seen.add(k)
                A, Bb = B[i], B[j]
                if math.hypot(A["x"] - Bb["x"], A["z"] - Bb["z"]) > (math.hypot(A["w"], A["d"]) + math.hypot(Bb["w"], Bb["d"])) / 2:
                    continue
                if sat_depth(A, Bb) > 0.3:
                    pairs += 1
    in_house = 0
    for t in T:
        if t["sp"] in SOFT:
            continue
        for bi in grid.get((math.floor(t["x"] / G), math.floor(t["z"] / G)), []):
            if dist_point_rect(t["x"], t["z"], B[bi]) < 0.25:
                in_house += 1
                break
    pfs = [pf for pf in (park_features(p["pts"]) for p in index.get("parks", []) if p.get("kind") == "park") if pf]
    in_park = 0
    for t in T:
        if any(in_park_feature(pf, t["x"], t["z"]) for pf in pfs):
            in_park += 1
    segs: List[Tuple[List[float], List[float], float]] = []
    sg: Dict[Tuple[int, int], List[int]] = {}
    for r in index["roads"]:
        for i in range(len(r["pts"]) - 1):
            a, b = r["pts"][i], r["pts"][i + 1]
            idx = len(segs)
            segs.append((a, b, r["w"] / 2))
            n = math.ceil(math.hypot(b[0] - a[0], b[1] - a[1]) / 10) + 1
            done = set()
            for k in range(n + 1):
                x, z = a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n
                for di in (-1, 0, 1):
                    for dj in (-1, 0, 1):
                        key = (math.floor(x / G) + di, math.floor(z / G) + dj)
                        if key not in done:
                            done.add(key)
                            sg.setdefault(key, []).append(idx)

    def nearest(x: float, z: float) -> Optional[Tuple[float, float]]:
        best: Optional[Tuple[float, float]] = None
        for si in sg.get((math.floor(x / G), math.floor(z / G)), []):
            a, b, hw = segs[si]
            d = seg_dist(x, z, a, b)
            if best is None or d - hw < best[0] - best[1]:
                best = (d, hw)
        return best

    tree_on_road = 0
    for t in T:
        q = nearest(t["x"], t["z"])
        if q and q[0] - q[1] < -0.4 and not (q[1] >= 11 and q[0] < 3):
            tree_on_road += 1
    def edge_at(px: float, pz: float) -> float:
        n = nearest(px, pz)
        return (n[0] - n[1]) if n else 1e9

    house_on_road = 0
    for b in B:
        q = nearest(b["x"], b["z"])
        if q and q[0] < 80 and min(edge_at(px, pz) for px, pz in _corners(b["x"], b["z"], b["yaw"], b["w"], b["d"]) + [(b["x"], b["z"])]) < -0.3:
            house_on_road += 1
    return {"buildings": len(B), "trees": len(T), "overlapPairs": pairs, "treeInBuilding": in_house, "treeInParkFeature": in_park, "treeOnRoad": tree_on_road, "buildingOnRoad": house_on_road}


def load_world(repo: Path) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    d = repo / "public" / "assets" / "world" / "v2"
    index = json.loads((d / "index.json").read_text(encoding="utf-8"))
    tiles = [json.loads(p.read_text(encoding="utf-8")) for p in sorted(d.glob("t_*.json"))]
    return index, tiles


def verify_world(repo: Path) -> Dict[str, Any]:
    index, tiles = load_world(repo)
    mine = analyze_world(index, tiles)
    js_path = repo / "goku" / "analysis" / "world_audit.json"
    js = json.loads(js_path.read_text(encoding="utf-8")) if js_path.is_file() else None
    rows = []
    if js:
        f = js["findings"]
        theirs = {"buildings": js["counts"]["buildings"], "trees": js["counts"]["trees"], "overlapPairs": f["buildingOverlap"]["pairs"], "treeInBuilding": f["treeInsideBuilding"]["count"],
                  "treeInParkFeature": f["treeInParkFeature"]["count"], "treeOnRoad": f["treeOnRoad"]["count"], "buildingOnRoad": f["buildingOnRoad"]["count"]}
        for k, v in mine.items():
            rows.append({"check": k, "goku": v, "js_audit": theirs[k], "agree": v == theirs[k]})
    return {"mine": mine, "rows": rows, "js_present": js is not None}


def render_verify(v: Dict[str, Any]) -> str:
    if not v["js_present"]:
        return "[oz verify] GOKU ke apne numbers: " + json.dumps(v["mine"]) + "\n  JavaScript audit ki file nahi mili, pehle `oz audit world` chalao taa-ke muqabla ho sake."
    bad = [r for r in v["rows"] if not r["agree"]]
    lines = ["[oz verify] GOKU ka apna Python check vs JavaScript audit:"]
    for r in v["rows"]:
        lines.append(f"  {'OK ' if r['agree'] else 'AUDIT_DISAGREES'} {r['check']:18} GOKU {r['goku']:>6}   JS {r['js_audit']:>6}")
    lines.append("  Natija: " + ("dono ek jaise hain (alag code se bhi wahi numbers)." if not bad else f"{len(bad)} jagah farq: kisi ek checker mein ghalti hai, report mat maano jab tak farq samajh na aaye."))
    return "\n".join(lines)


# ------------------------------------------------------------------------------------------------------------------------------- picture facts (pixels only)
def picture_facts(path: str) -> Dict[str, Any]:
    from PIL import Image
    import numpy as np
    img = Image.open(path).convert("RGB").resize((320, 180), Image.BILINEAR)
    a = np.asarray(img).astype(np.float64)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
    n = lum.size
    key = ((a[..., 0].astype(int) >> 5) << 6) | ((a[..., 1].astype(int) >> 5) << 3) | (a[..., 2].astype(int) >> 5)
    cnt = np.bincount(key.ravel(), minlength=512).astype(np.float64)
    p = cnt[cnt > 0] / n
    mx, mn = a.max(axis=2), a.min(axis=2)
    sat = np.where(mx > 0, (mx - mn) / np.where(mx > 0, mx, 1), 0).mean()

    def edges(L: "np.ndarray") -> float:
        gx = -L[:-2, :-2] - 2 * L[1:-1, :-2] - L[2:, :-2] + L[:-2, 2:] + 2 * L[1:-1, 2:] + L[2:, 2:]
        gy = -L[:-2, :-2] - 2 * L[:-2, 1:-1] - L[:-2, 2:] + L[2:, :-2] + 2 * L[2:, 1:-1] + L[2:, 2:]
        return float((np.hypot(gx, gy) > 96).mean())

    h = lum.shape[0] // 3
    bands = [lum[:h], lum[h:2 * h], lum[2 * h:]]
    pal = sorted(((int(cnt[k]), k) for k in np.nonzero(cnt)[0]), reverse=True)[:5]
    palette = [{"hex": "#%02x%02x%02x" % (((k >> 6) & 7) * 36 + 18, ((k >> 3) & 7) * 36 + 18, (k & 7) * 36 + 18), "share": round(c / n, 3)} for c, k in pal]
    hue = np.zeros(12)
    for yy in range(0, 180, 3):
        for xx in range(0, 320, 3):
            rr, gg, bb = a[yy, xx]
            m2, n2 = max(rr, gg, bb), min(rr, gg, bb)
            if m2 - n2 > 25:
                d = m2 - n2
                hh = (60 * ((gg - bb) / d % 6) if m2 == rr else 60 * ((bb - rr) / d + 2) if m2 == gg else 60 * ((rr - gg) / d + 4)) % 360
                hue[int(hh // 30) % 12] += 1
    hue = hue / hue.sum() if hue.sum() else hue
    return {"entropyBits": round(float(-(p * np.log2(p)).sum()), 2) + 0.0, "dominantShare": round(float(p.max()), 3), "edgeDensity": round(edges(lum), 4),
            "contrast": round(float(lum.std()), 1), "meanLuma": round(float(lum.mean()), 1), "saturation": round(float(sat), 3),
            "edgeTop": round(edges(lum[:h + 2]), 4), "edgeMid": round(edges(lum[h - 1:2 * h + 1]), 4), "edgeBottom": round(edges(lum[2 * h - 1:]), 4),
            "lumaTop": round(float(bands[0].mean()), 1), "lumaMid": round(float(bands[1].mean()), 1), "lumaBottom": round(float(bands[2].mean()), 1),
            "mirrorSimilarity": round(float(1 - np.abs(lum - lum[:, ::-1]).mean() / 255), 3), "hue12": [round(float(x), 3) for x in hue], "palette": palette}


def render_look(path: str, f: Dict[str, Any]) -> str:
    flags = []
    if f["dominantShare"] > 0.6 or f["entropyBits"] < 3.0:
        flags.append("FLAT: ek rang bohat zyada ya rang kam")
    if f["edgeDensity"] < 0.04:
        flags.append("EDGES KAM: shapes bohat saade (primitive jaisa)")
    if f["contrast"] < 45:
        flags.append("CONTRAST KAM: tasveer dhundli / washed out")
    return (f"[oz look] {os.path.basename(path)} (320x180 par naapi)\n  entropy {f['entropyBits']} bits | sab se bada rang {f['dominantShare']*100:.0f}% | edges {f['edgeDensity']} | contrast {f['contrast']} | roshni {f['meanLuma']} | saturation {f['saturation']}\n"
            f"  teen hisse (upar/beech/neeche): roshni {f['lumaTop']}/{f['lumaMid']}/{f['lumaBottom']}, edges {f['edgeTop']}/{f['edgeMid']}/{f['edgeBottom']}\n"
            f"  left-right milta-julta pan {f['mirrorSimilarity']} | palette " + ", ".join(f"{p['hex']} {p['share']*100:.0f}%" for p in f["palette"]) + "\n  " + ("; ".join(flags) if flags else "koi flat/dhundli flag nahi")
            + "\n  Yeh sirf pixels ke numbers hain: 'asli lagta hai ya nahi' yeh nahi bata sakta.")


def compare_facts(ref: Dict[str, Any], shot: Dict[str, Any]) -> List[str]:
    hints: List[str] = []
    if ref["edgeDensity"] > 0 and shot["edgeDensity"] < 0.7 * ref["edgeDensity"]:
        hints.append(f"Game mein fine detail kam hai: edges {shot['edgeDensity']} vs asli {ref['edgeDensity']} (asli ka {shot['edgeDensity'] / ref['edgeDensity'] * 100:.0f}%). Dewaron/darakhton/zameen par texture detail chahiye.")
    elif ref["edgeDensity"] > 0 and shot["edgeDensity"] > 1.4 * ref["edgeDensity"]:
        hints.append(f"Game mein asli se zyada 'noise/edges' hain ({shot['edgeDensity']} vs {ref['edgeDensity']}): shayad texture bohat tez ya repeating.")
    if shot["contrast"] < ref["contrast"] - 8:
        hints.append(f"Game asli se zyada dhundli hai: contrast {shot['contrast']} vs {ref['contrast']}.")
    if abs(shot["saturation"] - ref["saturation"]) > 0.1:
        hints.append(f"Rang asli se {'zyada gehre' if shot['saturation'] > ref['saturation'] else 'zyada feeke'}: saturation {shot['saturation']} vs {ref['saturation']}.")
    if abs(shot["meanLuma"] - ref["meanLuma"]) > 25:
        hints.append(f"Roshni mein farq: {shot['meanLuma']} vs {ref['meanLuma']} ({'game zyada roshan' if shot['meanLuma'] > ref['meanLuma'] else 'game zyada andhera'}).")
    hd = sum(abs(a - b) for a, b in zip(ref["hue12"], shot["hue12"])) / 2
    if hd > 0.35:
        hints.append(f"Rangon ka mix asli se kaafi alag hai (hue farq {hd:.2f}; 0 = ek jaisa, 1 = bilkul alag).")
    if abs(shot["lumaTop"] - ref["lumaTop"]) > 30:
        hints.append(f"Aasman wala hissa (upar) farq: roshni {shot['lumaTop']} vs {ref['lumaTop']}.")
    if not hints:
        hints.append("Pixel numbers ke hisaab se game asli ke qareeb hai. (Isse yeh sabit nahi hota ke cheezein asli jaisi dikhti hain.)")
    return hints


def render_compare(rp: str, sp: str, ref: Dict[str, Any], shot: Dict[str, Any]) -> str:
    keys = ["entropyBits", "dominantShare", "edgeDensity", "contrast", "meanLuma", "saturation", "edgeTop", "edgeMid", "edgeBottom", "lumaTop", "lumaMid", "lumaBottom"]
    lines = [f"[oz compare] asli: {os.path.basename(rp)}   game: {os.path.basename(sp)}", f"  {'':14}{'asli':>9}{'game':>9}"]
    lines += [f"  {k:14}{ref[k]:>9}{shot[k]:>9}" for k in keys]
    lines += ["  Hints:"] + ["   - " + h for h in compare_facts(ref, shot)]
    lines.append("  Limit: sirf pixel statistics. Kaun si cheez missing hai (khambay, taar, bus stop...) yeh insaan ya vision model ko dekhna hoga.")
    return "\n".join(lines)


# ------------------------------------------------------------------------------------------------------------------------------- self-test (the checkers must be able to FAIL)
def selftest() -> Tuple[bool, List[str]]:
    from PIL import Image, ImageFilter
    import numpy as np
    import tempfile
    res: List[Tuple[str, bool, str]] = []
    # world: planted faults
    idx = {"types": ["bungalow"], "species": ["neem", "hedge"], "roads": [{"id": "R", "type": "main", "w": 10, "pts": [[0, 0], [200, 0]]}],
           "parks": [{"id": "P", "kind": "park", "pts": [[1000, 1000], [1100, 1000], [1100, 1200], [1000, 1200]]}]}
    far = [100.0, 100.0, 0.0, 10.0, 8.0, 2, 0, 1]
    clean = analyze_world(idx, [{"b": [far], "t": [[130.0, 100.0, 0, 1.0, 0.0]]}])
    res.append(("world clean = 0 faults", all(clean[k] == 0 for k in ("overlapPairs", "treeInBuilding", "treeInParkFeature", "treeOnRoad", "buildingOnRoad")), json.dumps(clean)))
    bad = analyze_world(idx, [{"b": [far, [104.0, 100.0, 0.0, 10.0, 8.0, 2, 0, 1], [60.0, 2.0, 0.0, 10.0, 8.0, 2, 0, 1]],
                              "t": [[100.0, 100.0, 0, 1.0, 0.0], [1050.0, 1100.0, 0, 1.0, 0.0], [20.0, 1.0, 0, 1.0, 0.0]]}])
    res.append(("planted overlap found", bad["overlapPairs"] >= 1, str(bad["overlapPairs"])))
    res.append(("planted tree-in-house found", bad["treeInBuilding"] >= 1, str(bad["treeInBuilding"])))
    res.append(("planted tree-in-fountain found", bad["treeInParkFeature"] >= 1, str(bad["treeInParkFeature"])))
    res.append(("planted tree-on-road found", bad["treeOnRoad"] >= 1, str(bad["treeOnRoad"])))
    res.append(("planted house-on-road found", bad["buildingOnRoad"] >= 1, str(bad["buildingOnRoad"])))
    # pictures
    rng = np.random.default_rng(7)
    with tempfile.TemporaryDirectory() as td:
        flat = Path(td) / "flat.png"
        Image.new("RGB", (640, 360), (120, 120, 120)).save(flat)
        noise = Path(td) / "noise.png"
        Image.fromarray(rng.integers(0, 255, (360, 640, 3), dtype=np.uint8)).save(noise)
        sharp = Image.fromarray((np.indices((360, 640)).sum(axis=0) // 6 % 2 * 255).astype(np.uint8)).convert("RGB")
        sp, bp = Path(td) / "sharp.png", Path(td) / "blur.png"
        sharp.save(sp)
        sharp.filter(ImageFilter.GaussianBlur(5)).save(bp)
        ff, fn, fs, fb = picture_facts(str(flat)), picture_facts(str(noise)), picture_facts(str(sp)), picture_facts(str(bp))
        res.append(("flat picture is flat", ff["entropyBits"] < 0.1 and ff["dominantShare"] > 0.95 and ff["edgeDensity"] == 0, json.dumps({k: ff[k] for k in ("entropyBits", "dominantShare", "edgeDensity")})))
        res.append(("noise picture is rich", fn["entropyBits"] > 5.0, str(fn["entropyBits"])))
        res.append(("blurred copy has fewer edges", fb["edgeDensity"] < 0.5 * fs["edgeDensity"], f"{fs['edgeDensity']} -> {fb['edgeDensity']}"))
        hints = compare_facts(fs, fb)
        res.append(("compare says 'less detail' for the blurred copy", any("fine detail kam" in h for h in hints), hints[0][:70]))
        same = compare_facts(fs, fs)
        res.append(("compare says 'close' for identical pictures", len(same) == 1 and "qareeb" in same[0], same[0][:50]))
    ok = all(r[1] for r in res)
    return ok, [f"  {'PASS' if r[1] else 'FAIL'} {r[0]}  [{r[2]}]" for r in res]


# ------------------------------------------------------------------------------------------------------------------------------- backlog
def backlog(repo: Path) -> Optional[Dict[str, Any]]:
    p = repo / "goku" / "improvement_backlog.json"
    return json.loads(p.read_text(encoding="utf-8")) if p.is_file() else None


def render_gaps(repo: Path) -> str:
    b = backlog(repo)
    if not b:
        return "[oz gaps] goku/improvement_backlog.json nahi mili."
    its = b["items"]
    op = [i for i in its if i["status"] == "open"]
    own = [i for i in op if i.get("needs_owner")]
    lines = [f"[oz gaps] {len(its)} kaam: {len(op)} open, {len(own)} mein tumhari zaroorat, baqi GOKU khud kar sakta hai"]
    for i in sorted(op, key=lambda x: x["priority"])[:25]:
        lines.append(f"  {i['id']} p{i['priority']} [{i['category']}]{' (OWNER)' if i.get('needs_owner') else ''} {i['title'][:110]}")
    return "\n".join(lines)


def next_job(repo: Path) -> str:
    b = backlog(repo)
    if not b:
        return "[oz next] backlog nahi mila."
    op = sorted((i for i in b["items"] if i["status"] == "open"), key=lambda x: x["priority"])
    mine = [i for i in op if not i.get("needs_owner")]
    own = [i for i in op if i.get("needs_owner")]
    lines = []
    if mine:
        i = mine[0]
        lines += [f"[oz next] Agla kaam jo GOKU khud kar sakta hai: {i['id']} - {i['title']}", f"  maapne ka tareeqa: {i['metric']}", f"  fix: {i['fix']}", f"  size: {i['effort']}; saboot: {i['evidence']}"]
        lines.append("  Note: ye ek dafa ek hi kaam hai, goku/<id> branch par, pehle-baad ka number audit se. Code likhne wala kaam GOKU ke apne 0.5B model se nahi hota; "
                     "uske liye online free model chain (f27) ya insaan chahiye.")
    if own:
        lines.append(f"  Tumhari taraf se ruke hue: {', '.join(i['id'] for i in own[:6])}. Pehla sawaal: {own[0].get('ask', own[0]['title'])}")
    return "\n".join(lines) if lines else "[oz next] koi open kaam nahi."


# ------------------------------------------------------------------------------------------------------------------------------- status / fix / report / loop
def render_status() -> str:
    repo = find_repo()
    node = _node()
    import shutil
    lines = ["[oz status]", f"  GOKU folder: {ROOT}", f"  Node.js: {'mila ' + (node or '') if node else 'NAHI mila (browser audits aur world audit ke liye chahiye)'}", f"  git: {'mila' if shutil.which('git') else 'NAHI mila'}"]
    if not repo:
        lines += ["  Game repo: NAHI mila. `config/oz.json` mein {\"repo\": \"C:\\\\...\\\\operation-zero\"} likho, ya OZ_REPO set karo, ya repo ko GOKU ke saath wali folder mein rakho.",
                  "  Bina repo ke GOKU sirf `oz look`, `oz compare`, `oz selftest` kar sakta hai."]
        return "\n".join(lines)
    lines += [f"  Game repo: {repo}", f"  branch: {_git(repo, 'rev-parse', '--abbrev-ref', 'HEAD') or '?'}  commit: {_git(repo, 'rev-parse', '--short', 'HEAD') or '?'}"]
    for k, s in AUDITS.items():
        lines.append(f"  audit {k:9}: {'program hai' if (repo / 'tools' / 'goku-graphics' / s['js']).is_file() else 'PROGRAM NAHI MILA'}{' (browser + game address chahiye)' if s['browser'] else ' (browser nahi chahiye)'}")
    rows = recall()
    last: Dict[str, Dict[str, Any]] = {}
    for r in rows:
        last[r["audit"]] = r
    for k, r in last.items():
        lines.append(f"  pichli run {k}: {r['ts']} PASS {r['counts']['PASS']} WARN {r['counts']['WARN']} FAIL {r['counts']['FAIL']}")
    if not last:
        lines.append("  Abhi tak koi run yaad nahi. `oz loop` chalao.")
    return "\n".join(lines)


def fix_world(repo: Path, apply: bool) -> str:
    node = _node()
    if not node:
        return "[oz fix] Node.js nahi mila."
    branch = _git(repo, "rev-parse", "--abbrev-ref", "HEAD")
    if apply and not branch.startswith("goku/"):
        return f"[oz fix] RUK GAYA: abhi branch '{branch or '?'}' hai. GOKU sirf goku/<id> branch par data badalta hai. Pehle: git checkout -b goku/<id>"
    cmd = [node, str(Path("tools") / "goku-graphics" / "world_fix.mjs")] + (["--apply"] if apply else [])
    before = analyze_world(*load_world(repo))
    rc, out = _run(cmd, repo, 300)
    if rc != 0:
        return f"[oz fix] world_fix nahi chala (exit {rc}): " + " | ".join(out.splitlines()[-3:])[:300]
    m = re.search(r"\{.*\n\}", out, re.S)
    st = json.loads(m.group(0)) if m else {}
    lines = [f"[oz fix] world_fix {'LAGA DIYA' if apply else 'dry-run (kuch nahi badla)'}: hata/badle: trees {st.get('removedTreesTotal', '?')}, buildings {st.get('removedBuildingsTotal', '?')}, moved {st.get('movedBuildings', '?')}, plot-walls {st.get('plotWallsDropped', '?')}"]
    if apply:
        after = analyze_world(*load_world(repo))
        lines.append("  GOKU ke apne check se pehle -> baad: " + ", ".join(f"{k} {before[k]}->{after[k]}" for k in ("overlapPairs", "treeInBuilding", "treeInParkFeature", "treeOnRoad", "buildingOnRoad", "trees")))
        remember({"ts": _dt.datetime.now().isoformat(timespec="seconds"), "audit": "fix_world", "label": "oz fix world apply", "commit": _git(repo, "rev-parse", "--short", "HEAD"), "counts": {"PASS": 0, "WARN": 0, "FAIL": 0}, "verdicts": {}, "before": before, "after": after})
        lines.append("  Ab `oz audit world` chalao, phir changes ko git se commit karo (GOKU main par push nahi karta).")
    else:
        lines.append("  Lagane ke liye: `oz fix world apply confirm` (sirf goku/<id> branch par).")
    return "\n".join(lines)


def build_report(repo: Optional[Path]) -> Path:
    out = ROOT / "reports" / "oz"
    out.mkdir(parents=True, exist_ok=True)
    stamp = _dt.datetime.now().strftime("%Y%m%d_%H%M%S")
    L = [f"# GOKU F35 - OPERATION ZERO report {stamp}", ""]
    last: Dict[str, Dict[str, Any]] = {}
    for r in recall():
        last[r["audit"]] = r
    L += ["## Audits (GOKU ne khud chalaye)", "", "| audit | time | PASS | WARN | FAIL | commit |", "|---|---|---|---|---|---|"]
    for k, r in sorted(last.items()):
        L.append(f"| {k} | {r['ts']} | {r['counts']['PASS']} | {r['counts']['WARN']} | {r['counts']['FAIL']} | {r.get('commit', '')} |")
    L += ["", "## Jo abhi theek nahi (WARN / FAIL)", ""]
    for k, r in sorted(last.items()):
        for i, t in r.get("texts", {}).items():
            L.append(f"- [{k}] {i}: {t}")
    if repo:
        try:
            v = verify_world(repo)
            L += ["", "## GOKU ka apna independent check", ""] + [f"- {'OK' if r['agree'] else 'AUDIT_DISAGREES'} {r['check']}: GOKU {r['goku']}, JS {r['js_audit']}" for r in v["rows"]]
        except (OSError, KeyError, ValueError) as e:
            L += ["", f"## independent check nahi chala: {e}"]
        L += ["", "## Agla kaam", "", next_job(repo)]
    L += ["", "## Hadd (sach)", "", "- Numbers 'flat / dhundla / zameen mein / road par' bata sakte hain; 'asli lagta hai' nahi.", "- Insaan abhi simple shapes hain: asli GLB model chahiye.",
          "- Browser audits ke liye Node + Playwright + chalta hua game address chahiye; yahan nahi to GOKU likhta hai kya missing hai.", ""]
    p = out / f"OZ_REPORT_{stamp}.md"
    p.write_text("\n".join(L), encoding="utf-8")
    return p


def loop(repo: Path, url: str) -> str:
    parts = [render_audit(run_audit(repo, "world")), render_verify(verify_world(repo))]
    if url:
        for k in ("model", "lod", "weather", "collider", "graphics"):
            parts.append(render_audit(run_audit(repo, k, url)))
    else:
        parts.append("[oz loop] Browser audits (model, lod, weather, collider, graphics) chhode: game ka address nahi diya. `oz loop http://localhost:4173/?oz_debug=1&map=v2`")
    parts.append(next_job(repo))
    parts.append("Report: " + str(build_report(repo)))
    return "\n\n".join(parts)


HELP = (__doc__ or "").split("HONEST LIMITS")[0].strip()


def handle_command(raw: str) -> Optional[str]:
    m = _RX.match(raw or "")
    if not m:
        return None
    rest = (m.group(1) or "").strip()
    low = rest.lower()
    toks = rest.split()
    if not toks or low in ("help", "?", "madad"):
        return HELP + "\n\nHadd: numbers flat/dhundla/zameen-mein/road-par bata sakte hain; 'asli lagta hai' nahi. Browser audits ko Node + Playwright + game address chahiye."
    head = toks[0].lower()
    if head == "selftest":
        ok, lines = selftest()
        return "[oz selftest] " + ("SAB PASS: checkers fail bhi kar sakte hain" if ok else "FAIL: checker pe bharosa mat karo") + "\n" + "\n".join(lines)
    if head == "look":
        if len(toks) < 2 or not Path(toks[1]).is_file():
            return "[oz look] tasveer ka path do: oz look C:\\path\\shot.png"
        return render_look(toks[1], picture_facts(toks[1]))
    if head in ("compare", "muqabla"):
        if len(toks) < 3 or not Path(toks[1]).is_file() or not Path(toks[2]).is_file():
            return "[oz compare] do tasveerein do: oz compare <asli-photo> <game-screenshot>"
        return render_compare(toks[1], toks[2], picture_facts(toks[1]), picture_facts(toks[2]))
    if head == "status":
        return render_status()
    if head == "history":
        rows = recall()[-12:]
        return "[oz history]\n" + ("\n".join(f"  {r['ts']} {r['audit']:9} PASS {r['counts']['PASS']} WARN {r['counts']['WARN']} FAIL {r['counts']['FAIL']} commit {r.get('commit', '')}" for r in rows) if rows else "  abhi koi run yaad nahi")
    repo = find_repo()
    if not repo:
        return render_status()
    if head == "audit" and len(toks) >= 2:
        which = toks[1].lower()
        url = toks[2] if len(toks) > 2 else ""
        names = list(AUDITS) if which in ("all", "sab") else [which]
        if any(n not in AUDITS for n in names):
            return "[oz audit] world | lod | model | weather | graphics | all"
        return "\n\n".join(render_audit(run_audit(repo, n, url)) for n in names)
    if head in ("verify", "tasdeeq"):
        return render_verify(verify_world(repo))
    if head == "gaps":
        return render_gaps(repo)
    if head in ("next", "agla"):
        return next_job(repo)
    if head == "fix" and len(toks) >= 2 and toks[1].lower() == "world":
        return fix_world(repo, len(toks) >= 4 and toks[2].lower() == "apply" and toks[3].lower() == "confirm")
    if head == "report":
        return "Report likh di: " + str(build_report(repo))
    if head == "loop":
        return loop(repo, toks[1] if len(toks) > 1 else "")
    return "[oz] samajh nahi aaya. `oz help` likho."


def _cli(argv: List[str]) -> int:
    """Headless use (the cloud run): python oz_qa.py loop http://localhost:4173/?oz_debug=1&map=v2   -> prints the answer, exit 1 only when an audit could NOT run."""
    text = handle_command("oz " + " ".join(argv)) or ""
    print(text)
    return 1 if "NAHI CHALA" in text else 0


if __name__ == "__main__":
    import sys
    raise SystemExit(_cli(sys.argv[1:]))
