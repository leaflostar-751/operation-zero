#!/usr/bin/env python3
"""Put the OPERATION ZERO skill ("oz ...") into a GOKU F35 folder. Safe to run again (idempotent).

  python install_oz_addon.py --goku "C:\\path\\to\\GOKU"            # dry run: shows what would change
  python install_oz_addon.py --goku "C:\\path\\to\\GOKU" --apply    # does it, then proves the router reaches it

What it touches (nothing else; memory / knowledge / data / state / training are never touched):
  <GOKU>/brain/oz_qa.py              new file (or replaced by the newer copy)
  <GOKU>/brain/task_agent.py         ONE block is added at the top of try_handle() so that `oz ...` reaches the skill. The original file is saved first
                                     in <GOKU>_oz_addon_backup_<time>/ (next to the GOKU folder). If a later GOKU version replaces task_agent.py, run this again.
  <GOKU>/config/oz.json              only created if missing: {"repo": "", "url": ""} (you fill the game repo path)
After applying it runs three checks inside the GOKU folder: oz_qa.py compiles, task_agent.py compiles, and `oz selftest` answered through
brain.task_agent.try_handle (the same door the keyboard uses). A failed check is printed as FAIL and the exit code is 1."""
import argparse
import datetime
import hashlib
import json
import os
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
MARK = "# OZ-ADDON hook (OPERATION ZERO skill) - do not remove"
ANCHOR = '    try:\n        from brain import f35_cmd\n        if f35_cmd.is_command(text):'
HOOK = (MARK + "\n    try:\n        from brain import oz_qa\n        if oz_qa.is_command(text):\n            _oz = oz_qa.handle_command(text)\n"
        "            if _oz is not None:\n                return _oz\n    except Exception as _oz_exc:\n        return f\"[oz] ruk gaya: {type(_oz_exc).__name__}: {_oz_exc}\"\n")


def sha(p):
    return hashlib.sha256(open(p, "rb").read()).hexdigest()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--goku", required=True)
    ap.add_argument("--apply", action="store_true")
    a = ap.parse_args()
    g = os.path.abspath(a.goku)
    ta = os.path.join(g, "brain", "task_agent.py")
    if not (os.path.isfile(os.path.join(g, "main.py")) and os.path.isfile(ta)):
        sys.exit("STOP: not a GOKU folder (needs main.py and brain/task_agent.py).")
    src = os.path.join(HERE, "oz_qa.py")
    dst = os.path.join(g, "brain", "oz_qa.py")
    text = open(ta, encoding="utf-8").read()
    has_hook = MARK in text
    can_hook = ANCHOR in text
    plan = []
    plan.append("brain/oz_qa.py: " + ("same" if os.path.isfile(dst) and sha(dst) == sha(src) else ("REPLACE" if os.path.isfile(dst) else "ADD")))
    plan.append("brain/task_agent.py: " + ("hook already there" if has_hook else ("ADD hook" if can_hook else "CANNOT PLACE HOOK (anchor text not found: this task_agent.py is a different version)")))
    plan.append("config/oz.json: " + ("exists (kept)" if os.path.isfile(os.path.join(g, "config", "oz.json")) else "ADD"))
    print("PLAN (%s):" % ("APPLY" if a.apply else "dry-run, nothing changed"))
    for p in plan:
        print("  " + p)
    if not has_hook and not can_hook:
        return 1
    if not a.apply:
        print("Dry-run only. Add --apply.")
        return 0
    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    if not has_hook:
        bk = g.rstrip("\\/") + "_oz_addon_backup_" + stamp
        os.makedirs(bk, exist_ok=True)
        shutil.copy2(ta, os.path.join(bk, "task_agent.py"))
        i = text.index(ANCHOR)
        new = text[:i] + HOOK + text[i:]
        tmp = ta + ".oz_tmp"
        open(tmp, "w", encoding="utf-8", newline="").write(new)
        os.replace(tmp, ta)
        print("  hook added; original saved in " + bk)
    shutil.copy2(src, dst)
    cfg = os.path.join(g, "config", "oz.json")
    if not os.path.isfile(cfg):
        os.makedirs(os.path.dirname(cfg), exist_ok=True)
        open(cfg, "w", encoding="utf-8").write(json.dumps({"repo": "", "url": "", "allow_hosts": []}, indent=2))
    bad = 0
    for f in (dst, ta):
        try:
            compile(open(f, encoding="utf-8").read(), f, "exec")
            print("  PASS compiles: " + os.path.relpath(f, g))
        except SyntaxError as e:
            print("  FAIL compile: %s %s" % (f, e))
            bad += 1
    env = dict(os.environ, GOKU_SANDBOX="1", GOKU_MODE="dev", PYTHONIOENCODING="utf-8")
    code = "import sys; sys.path.insert(0, '.'); from brain import task_agent; r = task_agent.try_handle('oz selftest'); print(r)"
    p = subprocess.run([sys.executable, "-c", code], cwd=g, capture_output=True, text=True, errors="replace", timeout=300, env=env)
    out = (p.stdout or "") + (p.stderr or "")
    ok = "SAB PASS" in out
    print("  %s router reaches oz (try_handle 'oz selftest'): %s" % ("PASS" if ok else "FAIL", out.strip().splitlines()[0][:120] if out.strip() else "no output"))
    bad += 0 if ok else 1
    print("DONE." if not bad else "FAILED: %d check(s)." % bad)
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())
