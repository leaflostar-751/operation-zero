#!/usr/bin/env python3
"""
GOKU safe upgrade: put a NEW GOKU version (zip or folder) over an EXISTING GOKU folder without touching what GOKU learned.

Your rules, as code:
  * learning data / memory is NEVER overwritten or deleted (memory/, knowledge/, data/, state/, training/, retired/, root ledgers/traces).
    New files shipped there are only ADDED when they do not exist yet; if a file exists and differs, YOUR copy stays and it is listed in the report.
  * code (brain/, executor/, tools/, perception/, command_layer/, scripts/, tests/ ... and main.py) is replaced by the new version.
    Every code file that is replaced is first saved into a backup zip that lives NEXT TO the GOKU folder (not inside it).
  * no duplicates: files go to the same relative path, never to a second folder; test debris (fails*.json, full*.txt, junk names like "C:\\reports")
    from the zip is not copied at all.
  * nothing is deleted: code files that the new version no longer has are only listed (OBSOLETE_LEFT).
  * dry-run by default: nothing changes until you add --apply. Close GOKU before --apply.

Usage (stdlib only, Python 3.8+):
  python goku_upgrade.py --old "C:\\path\\to\\GOKU" --new "C:\\path\\to\\GOKU_StageF35.zip"          # shows the plan
  python goku_upgrade.py --old "C:\\path\\to\\GOKU" --new "C:\\path\\to\\GOKU_StageF35.zip" --apply  # does it
"""
import argparse, datetime, fnmatch, hashlib, io, os, re, shutil, sys, zipfile

# learning data: add-only (never overwritten, never deleted)
KEEP_DIRS = {"memory", "knowledge", "data", "state", "training", "retired", "repos_inbox", "user-data"}
# generated / debris folders: not copied from the zip, not touched in the old folder
SKIP_DIRS = {"logs", "reports", "backups", "evidence", "scratch", "_to_delete", "nonexistent_drive", "invalid_drive_999", "__pycache__", ".git"}
# root files that are data or test debris
KEEP_ROOT = ["execution_traces.jsonl*", "ZERO_DEFECT_LEDGER*.json", "ledger_status.json", "apps_profiles.json", "*.old.json"]
SKIP_ROOT = ["fails*.json", "full*.txt", "full*.xml", "led*.txt", "led*.xml", "both.json", "clusters.json", "eye_results_100.json", "bare_audit_summary.txt",
             "test_relative_summary.txt", "only_sandbox.json", "test.txt", "MANIFEST_SHA256.json"]


# files that the OPERATION ZERO add-on (tools/goku-f35/install_oz_addon.py) puts into GOKU. They are not "obsolete", and the one block the add-on adds to
# brain/task_agent.py must not make that file look "changed" (otherwise every upgrade would replace it, make a backup and the add-on would re-add the block).
ADDON_FILES = {"brain/oz_qa.py", "config/oz.json"}
_OZ_HOOK = re.compile(rb"# OZ-ADDON hook \(OPERATION ZERO skill\) - do not remove\r?\n.*?return f\"\[oz\] ruk gaya:[^\n]*\n", re.S)


def without_addon(rel, data):
    return _OZ_HOOK.sub(b"", data) if rel == "brain/task_agent.py" else data


def sha(b):
    return hashlib.sha256(b).hexdigest()


def classify(rel):
    """-> 'skip' | 'keep' (add-only) | 'code' (replace) | 'config' (json: add-only, py: replace)"""
    parts = rel.split("/")
    if any(p in ("", ".", "..") or ":" in p or "\\" in p for p in parts) or rel.startswith("/"):
        return "skip"                                   # junk or unsafe name
    if parts[0] in SKIP_DIRS or "__pycache__" in parts or rel.endswith(".pyc"):
        return "skip"
    if parts[0] in KEEP_DIRS:
        return "keep"
    if len(parts) == 1:
        if any(fnmatch.fnmatch(rel, g) for g in SKIP_ROOT):
            return "skip"
        if any(fnmatch.fnmatch(rel, g) for g in KEEP_ROOT):
            return "keep"
        return "code"
    if parts[0] == "config" and rel.endswith(".json"):
        return "config"
    return "code"


class Source:
    """the new version: a zip or an already unpacked folder"""
    def __init__(self, path):
        self.zip = zipfile.ZipFile(path) if os.path.isfile(path) else None
        self.dir = None if self.zip else path
        self.files = {}
        names = self.zip.namelist() if self.zip else [os.path.relpath(os.path.join(r, f), path).replace(os.sep, "/") for r, _, fs in os.walk(path) for f in fs]
        names = [n for n in names if not n.endswith("/")]
        tops = {n.split("/")[0] for n in names}
        self.strip = ""
        if len(tops) == 1 and "main.py" in {n.split("/", 1)[1] for n in names if "/" in n}:
            self.strip = tops.pop() + "/"
        for n in names:
            if n.startswith(self.strip):
                self.files[n[len(self.strip):]] = n

    def read(self, rel):
        n = self.files[rel]
        return self.zip.read(n) if self.zip else open(os.path.join(self.dir, n.replace("/", os.sep)), "rb").read()


def plan(old, src):
    rows = []                                           # (action, rel, kind)
    for rel in sorted(src.files):
        kind = classify(rel)
        if kind == "skip":
            rows.append(("SKIPPED", rel, kind)); continue
        dst = os.path.join(old, rel.replace("/", os.sep))
        new = src.read(rel)
        if not os.path.isfile(dst):
            rows.append(("ADD", rel, kind)); continue
        same = sha(without_addon(rel, open(dst, "rb").read())) == sha(new)
        if same:
            rows.append(("SAME", rel, kind))
        elif kind == "code" or (kind == "config" and rel.endswith(".py")):
            rows.append(("UPDATE", rel, kind))
        else:
            rows.append(("KEPT_YOURS", rel, kind))       # learning data / user json that differs: your copy wins
    return rows


def obsolete(old, src):
    out = []
    for r, ds, fs in os.walk(old):
        rel_dir = os.path.relpath(r, old).replace(os.sep, "/")
        ds[:] = [d for d in ds if d not in SKIP_DIRS and d not in KEEP_DIRS and d != "__pycache__"] if rel_dir == "." else [d for d in ds if d != "__pycache__"]
        for f in fs:
            rel = f if rel_dir == "." else rel_dir + "/" + f
            if classify(rel) == "code" and rel not in src.files and rel not in ADDON_FILES:
                out.append(rel)
    return sorted(out)


def snapshot(old, rels):
    return {r: sha(open(os.path.join(old, r.replace("/", os.sep)), "rb").read()) for r in rels if os.path.isfile(os.path.join(old, r.replace("/", os.sep)))}


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--old", required=True, help="existing GOKU folder")
    ap.add_argument("--new", required=True, help="new GOKU zip or unpacked folder")
    ap.add_argument("--apply", action="store_true", help="really do it (default: only show the plan)")
    a = ap.parse_args()
    old = os.path.abspath(a.old)
    if not (os.path.isfile(os.path.join(old, "main.py")) and os.path.isdir(os.path.join(old, "brain"))):
        sys.exit("STOP: --old does not look like a GOKU folder (needs main.py and brain/).")
    if os.path.abspath(a.new).startswith(old + os.sep):
        sys.exit("STOP: the new version must not be inside the old GOKU folder (that would make a duplicate).")
    src = Source(a.new)
    if "main.py" not in src.files or not any(f.startswith("brain/") for f in src.files):
        sys.exit("STOP: --new does not look like a GOKU version (needs main.py and brain/).")
    rows = plan(old, src)
    count = {}
    for act, _, _ in rows:
        count[act] = count.get(act, 0) + 1
    obs = obsolete(old, src)
    print("PLAN (%s):" % ("APPLY" if a.apply else "dry-run, nothing changed"), ", ".join("%s=%d" % kv for kv in sorted(count.items())), "| OBSOLETE_LEFT=%d" % len(obs))
    protected_before = snapshot(old, [r for act, r, k in rows if k in ("keep", "config") and act in ("SAME", "KEPT_YOURS", "UPDATE")])
    # the protected set also includes files that only exist in your folder (memory you grew): hash them too
    for d in KEEP_DIRS:
        base = os.path.join(old, d)
        for r, _, fs in os.walk(base):
            for f in fs:
                rel = os.path.relpath(os.path.join(r, f), old).replace(os.sep, "/")
                protected_before.setdefault(rel, sha(open(os.path.join(r, f), "rb").read()))
    stamp = datetime.datetime.now().strftime("%Y%m%d_%H%M%S")
    report = ["# GOKU upgrade report %s" % stamp, "", "old: %s" % old, "new: %s" % a.new, "mode: %s" % ("APPLY" if a.apply else "dry-run"), "", "counts: %s" % count, ""]
    for title, acts in (("UPDATED code (old copy saved in the backup zip)", ("UPDATE",)), ("ADDED files", ("ADD",)), ("KEPT YOURS (differs from the new version; your learning data/config was NOT overwritten)", ("KEPT_YOURS",))):
        lst = [r for act, r, _ in rows if act in acts]
        report += ["## %s: %d" % (title, len(lst))] + ["- " + r for r in lst[:400]] + (["- ... %d more" % (len(lst) - 400)] if len(lst) > 400 else []) + [""]
    report += ["## OBSOLETE_LEFT (code the new version no longer has; NOT deleted, move to _to_delete/ yourself if you want): %d" % len(obs)] + ["- " + r for r in obs[:200]] + [""]
    skipped = [r for act, r, _ in rows if act == "SKIPPED"]
    report += ["## SKIPPED from the zip (debris / junk / generated folders): %d" % len(skipped), "(not copied anywhere, so no duplicates)", ""]
    if not a.apply:
        print("\n".join(report[:12]))
        print("\nDry-run only. Close GOKU, then run again with --apply.")
        return 0
    backup = old.rstrip("\\/") + "_upgrade_backup_%s.zip" % stamp
    if any(act == "UPDATE" for act, _, _ in rows):          # nothing replaced -> nothing to back up
        with zipfile.ZipFile(backup, "w", zipfile.ZIP_DEFLATED) as z:
            for act, rel, _ in rows:
                if act == "UPDATE":
                    z.write(os.path.join(old, rel.replace("/", os.sep)), rel)
    else:
        backup = "(none needed: no code file changed)"
    done = 0
    for act, rel, kind in rows:
        if act not in ("ADD", "UPDATE"):
            continue
        dst = os.path.join(old, rel.replace("/", os.sep))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        data = src.read(rel)
        tmp = dst + ".upgrade_tmp"
        open(tmp, "wb").write(data)
        os.replace(tmp, dst)
        if sha(open(dst, "rb").read()) != sha(data):
            sys.exit("STOP: verify failed for " + rel)
        done += 1
    after = snapshot(old, list(protected_before))
    changed = [r for r, h in protected_before.items() if after.get(r) != h]
    report += ["## VERIFY", "- files written and re-read with matching SHA-256: %d" % done,
               "- learning data/memory files before: %d, changed or missing after: %d %s" % (len(protected_before), len(changed), "(PASS)" if not changed else "(FAIL: " + ", ".join(changed[:10]) + ")"),
               "- backup of replaced code: " + backup, "", "Next: run  pip install -r requirements.txt  then  python main.py"]
    rp = old.rstrip("\\/") + "_UPGRADE_REPORT_%s.md" % stamp
    open(rp, "w", encoding="utf-8").write("\n".join(report))
    print("DONE. written+verified: %d | learning data changed: %d | report: %s | backup: %s" % (done, len(changed), rp, backup))
    return 1 if changed else 0


if __name__ == "__main__":
    sys.exit(main())
