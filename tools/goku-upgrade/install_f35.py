#!/usr/bin/env python3
"""GOKU F35 one-click installer (Windows / Linux, Python 3.8+, standard library only).

Double-click INSTALL_GOKU_F35.cmd, or:
  python install_f35.py                                  # finds your old GOKU folder and the F35 zip itself, asks before changing anything
  python install_f35.py --old "C:\\GOKU" --new "C:\\Users\\you\\Downloads\\GOKU_StageF35.zip" [--yes]

What it does (your rules):
  1. finds the OLD GOKU folder (has main.py + brain/) and the F35 zip, shows them, asks "haan"
  2. dry-run: how many files are added / replaced / kept, and that your learning data (memory, knowledge, data, state, training ...) is NOT touched
  3. APPLY with goku_upgrade.py: code replaced (old copy saved in a backup zip NEXT to the folder), learning data never overwritten, no duplicates, nothing deleted
  4. adds the OPERATION ZERO skill ("oz ...") with install_oz_addon.py and proves the keyboard door reaches it
  5. writes GOKU_INSTALL_RECEIPT.txt next to the GOKU folder
Run it again any time: a second run changes nothing."""
import argparse
import datetime
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
SKIP = ("_upgrade_backup", "_oz_addon_backup", "backups", "_to_delete", "node_modules", "__pycache__", ".git", "$recycle.bin", "windows", "program files")


def say(msg=""):
    print(msg, flush=True)


def ask(q, yes):
    if yes:
        say(q + "  -> haan (--yes)")
        return True
    return input(q + "  (haan/nahi): ").strip().lower() in ("haan", "han", "h", "y", "yes", "ok")


def is_goku(p):
    return os.path.isfile(os.path.join(p, "main.py")) and os.path.isfile(os.path.join(p, "brain", "task_agent.py"))


def version_hint(p):
    best = 0
    bdir = os.path.join(p, "brain")
    for f in os.listdir(bdir) if os.path.isdir(bdir) else []:
        if len(f) > 3 and f[0] == "f" and f[1:3].isdigit() and f.endswith(".py"):
            best = max(best, int(f[1:3]))
    return ("F%d" % best) if best else "?"


def find_goku_folders():
    home = os.path.expanduser("~")
    roots = [os.getcwd(), os.path.dirname(HERE), home, os.path.join(home, "Desktop"), os.path.join(home, "Documents"), os.path.join(home, "Downloads")]
    roots += [d + ":\\" for d in "CDEF" if os.path.isdir(d + ":\\")] if os.name == "nt" else []
    found = []
    seen = set()
    for r in roots:
        if not os.path.isdir(r):
            continue
        base_depth = r.rstrip("\\/").count(os.sep)
        for cur, dirs, _ in os.walk(r):
            low = os.path.basename(cur).lower()
            if any(s in cur.lower() for s in SKIP):
                dirs[:] = []
                continue
            if cur.rstrip("\\/").count(os.sep) - base_depth >= 3:
                dirs[:] = []
            real = os.path.realpath(cur)
            if real not in seen and is_goku(cur):
                seen.add(real)
                found.append(cur)
                dirs[:] = []
    return sorted(found, key=lambda p: os.path.getmtime(p), reverse=True)[:8]


def find_zip():
    home = os.path.expanduser("~")
    out = []
    for d in (os.getcwd(), HERE, os.path.dirname(HERE), os.path.join(home, "Downloads"), os.path.join(home, "Desktop"), os.path.join(home, "Documents"), home):
        if os.path.isdir(d):
            for f in os.listdir(d):
                if f.lower().endswith(".zip") and "goku" in f.lower() and "f35" in f.lower():
                    out.append(os.path.join(d, f))
    return sorted(set(out), key=lambda p: os.path.getmtime(p), reverse=True)


def run(cmd, timeout=1800):
    p = subprocess.run(cmd, capture_output=True, text=True, errors="replace", timeout=timeout, env=dict(os.environ, PYTHONIOENCODING="utf-8"))
    return p.returncode, ((p.stdout or "") + (p.stderr or "")).strip()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--old")
    ap.add_argument("--new")
    ap.add_argument("--yes", action="store_true", help="do not ask (for tests); still dry-runs first and verifies after")
    a = ap.parse_args()
    receipt = []

    def log(msg=""):
        say(msg)
        receipt.append(msg)

    log("=== GOKU F35 installer (%s) ===" % datetime.datetime.now().strftime("%Y-%m-%d %H:%M"))
    old = a.old
    if not old:
        cands = find_goku_folders()
        if cands:
            log("Purane GOKU ke folder jo mile:")
            for i, c in enumerate(cands, 1):
                log("  %d) %s   [%s, badla: %s]" % (i, c, version_hint(c), datetime.datetime.fromtimestamp(os.path.getmtime(c)).strftime("%Y-%m-%d")))
            pick = "1" if a.yes else input("Konsa? number likho (ya poora path): ").strip().strip('"')
            old = cands[int(pick) - 1] if pick.isdigit() and 1 <= int(pick) <= len(cands) else pick
        else:
            old = input("Purana GOKU folder nahi mila. Poora path likho (jis mein main.py aur brain hai): ").strip().strip('"')
    old = os.path.abspath(old)
    if not is_goku(old):
        log("RUK GAYA: '%s' GOKU folder nahi lagta (main.py aur brain/task_agent.py chahiye)." % old)
        return 2
    new = a.new
    if not new:
        zs = find_zip()
        if zs:
            log("F35 zip mili: " + zs[0])
            new = zs[0]
        else:
            new = input("F35 zip nahi mili. Poora path likho (GOKU_StageF35.zip): ").strip().strip('"')
    new = os.path.abspath(new)
    if not os.path.isfile(new):
        log("RUK GAYA: zip nahi mili: " + new)
        return 2
    log("Purana GOKU : %s  [%s]" % (old, version_hint(old)))
    log("Naya (zip)  : %s" % new)
    if not ask("GOKU band hai? (agar chal raha hai to pehle band karo)", a.yes):
        log("Pehle GOKU band karo, phir dobara chalao.")
        return 3
    up = os.path.join(HERE, "goku_upgrade.py")
    rc, out = run([sys.executable, up, "--old", old, "--new", new])
    log("\n--- DRY-RUN (abhi kuch nahi badla) ---")
    log(out[-1500:])
    if rc != 0:
        log("RUK GAYA: dry-run theek nahi chala.")
        return 4
    log("\nIska matlab: 'ADD' = naye files, 'UPDATE' = code naye version se badlega (purana copy backup zip mein), 'KEPT_YOURS' = aap ki learning/data file jo naye se alag thi (aap ki rehti hai),\n"
        "'SKIPPED' = zip ka kachra (copy nahi hota, isliye duplicate nahi). Aap ka memory/knowledge/data/state/training kabhi overwrite ya delete nahi hota.")
    if not ask("Ab F35 laga doon?", a.yes):
        log("Theek hai, kuch nahi badla.")
        return 0
    rc, out = run([sys.executable, up, "--old", old, "--new", new, "--apply"])
    log("\n--- APPLY ---")
    log(out[-1800:])
    if rc != 0:
        log("FAIL: upgrade ne ghalti batayi. Purana code backup zip mein hai (GOKU folder ke saath wali). Kuch aur mat karo, mujhe yeh receipt bhejo.")
        return 5
    addon = next((c for c in (os.path.join(HERE, "install_oz_addon.py"), os.path.join(os.path.dirname(HERE), "goku-f35", "install_oz_addon.py")) if os.path.isfile(c)), "")
    if not addon or not os.path.isfile(os.path.join(os.path.dirname(addon), "oz_qa.py")):
        log("\nDHYAN: oz skill ki files (install_oz_addon.py + oz_qa.py) installer ke saath nahi mili, isliye oz nahi lagi. F35 lag chuka hai.")
    else:
        rc, out = run([sys.executable, addon, "--goku", old, "--apply"])
        log("\n--- OPERATION ZERO skill (oz) ---")
        log(out[-1500:])
        if rc != 0:
            log("FAIL: oz skill nahi lagi (F35 laga hua hai, sirf oz ka hissa reh gaya).")
    miss = []
    for mod, pipname in (("psutil", "psutil"), ("PIL", "pillow"), ("numpy", "numpy"), ("requests", "requests")):
        r, _ = run([sys.executable, "-c", "import " + mod], 60)
        if r != 0:
            miss.append(pipname)
    if miss:
        log("\nYeh Python packages nahi mile: %s\nChalao:  %s -m pip install %s   (ya GOKU folder mein: pip install -r requirements.txt)" % (", ".join(miss), os.path.basename(sys.executable), " ".join(miss)))
    log("\nHO GAYA. Ab GOKU chalao (python main.py) aur likho:  oz help")
    rp = old.rstrip("\\/") + "_INSTALL_RECEIPT_%s.txt" % datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    open(rp, "w", encoding="utf-8").write("\n".join(receipt))
    say("Receipt: " + rp)
    return 0


if __name__ == "__main__":
    try:
        code = main()
    except KeyboardInterrupt:
        code = 130
    if os.name == "nt" and "--yes" not in sys.argv:
        input("\nEnter dabao band karne ke liye...")
    sys.exit(code)
