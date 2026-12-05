#!/usr/bin/env python3
"""Add the 'threejs-graphics-qa' lessons to a GOKU F35 install. Purely additive.

  python tools/goku-graphics/install_lessons.py --goku "C:\\path\\to\\GOKU"            # dry run (default): shows what would change
  python tools/goku-graphics/install_lessons.py --goku "C:\\path\\to\\GOKU" --apply    # does it

What it touches (and nothing else):
  <GOKU>/knowledge/skills/gamedev/threejs-graphics-qa/   (SKILL.md + references/*.md)  - created or replaced (same name = no duplicate)
  <GOKU>/knowledge/skills/index.json                     - ONE key ('threejs-graphics-qa') added or replaced; a timestamped
                                                           .bak copy of index.json is written first
It never reads or writes memory, brain, training data, learning logs or config, and it never runs build_skill_library.py
(that script deletes and rebuilds knowledge/skills).
"""
import argparse, hashlib, json, shutil, sys, time
from pathlib import Path

NAME, GROUP = "threejs-graphics-qa", "gamedev"
SRC = Path(__file__).resolve().parents[2] / "goku" / "knowledge" / NAME


def read_description(skill_md: str) -> str:
    lines, out, on = skill_md.splitlines(), [], False
    for ln in lines:
        if ln.startswith("description:"):
            on = True
            rest = ln.split(":", 1)[1].strip()
            if rest and rest != ">":
                out.append(rest)
            continue
        if on:
            if ln.startswith("  "):
                out.append(ln.strip())
            else:
                break
    return " ".join(out)


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--goku", required=True, help="the GOKU folder (the one that contains knowledge/)")
    ap.add_argument("--apply", action="store_true", help="really write; without it nothing is changed")
    a = ap.parse_args()
    goku = Path(a.goku)
    skills = goku / "knowledge" / "skills"
    index_path = skills / "index.json"
    if not SRC.is_dir():
        print("source lessons not found:", SRC); return 2
    if not index_path.is_file():
        print("this does not look like a GOKU folder (no knowledge/skills/index.json):", goku); return 2

    files = sorted(p for p in SRC.rglob("*.md") if p.is_file())
    rel = [p.relative_to(SRC).as_posix() for p in files]
    h = hashlib.sha256()
    for p in files:
        h.update(p.read_bytes())
    dest = skills / GROUP / NAME
    index = json.loads(index_path.read_text(encoding="utf-8"))
    entry = {"name": NAME, "group": GROUP, "description": read_description((SRC / "SKILL.md").read_text(encoding="utf-8")),
             "files": rel, "skipped_binary_or_large": 0, "sha256": h.hexdigest()}
    old = index.get(NAME)
    print(("REPLACE" if old else "ADD"), "skill", NAME, "->", dest)
    print("  files:", ", ".join(rel))
    print("  index.json keys before/after:", len(index), "/", len(index) + (0 if old else 1))
    if old and old.get("sha256") == entry["sha256"] and dest.is_dir():
        print("  already up to date - nothing to do"); return 0
    if not a.apply:
        print("DRY RUN: nothing was changed. Add --apply to install."); return 0

    bak = index_path.with_name("index.json." + time.strftime("%Y%m%d-%H%M%S") + ".bak")
    shutil.copy2(index_path, bak)
    if dest.exists():
        shutil.rmtree(dest)          # our own folder only; same name = replaced, never duplicated
    for p, r in zip(files, rel):
        t = dest / r
        t.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(p, t)
    index[NAME] = entry
    index_path.write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print("DONE. Backup of the old index:", bak)
    return 0


if __name__ == "__main__":
    sys.exit(main())
