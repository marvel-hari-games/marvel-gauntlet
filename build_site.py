#!/usr/bin/env python3
"""Add characters from the filtered CSV to docs/characters.js once they have a picture in docs/images.

Characters already in docs/characters.js are never changed, so scores can be edited there by hand.
Characters named in removed_characters.txt are left out of the game.
Only characters with a picture are in the game. To add one, save its picture as docs/images/<name>.jpg (python3 build_site.py
prints the exact file names it is looking for) and run this again.
"""
import csv, json, re, unicodedata
from pathlib import Path

HERE = Path(__file__).resolve().parent
IMAGES = HERE / "docs" / "images"
# Name in the CSV -> name shown in the game. Picture files keep the CSV name.
RENAME = {"Loki (Variant L1130)": "Loki", "Ronan the Accuser": "Ronan", "The Sentry": "Sentry",
          "Gorr the God Butcher": "Gorr"}


def slug(name):
    plain = unicodedata.normalize("NFKD", name).encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", plain.replace("'", "").replace(".", "")).strip("-")


def main():
    with (HERE / "mcu_power_levels_9A_plus.csv").open(encoding="utf-8-sig", newline="") as f:
        rows = list(csv.DictReader(f))
    removed = set((HERE / "removed_characters.txt").read_text(encoding="utf-8").splitlines()) - {""}
    unknown = removed - {r["character"] for r in rows}
    if unknown:
        raise SystemExit(f"removed_characters.txt has names that are not in the CSV: {sorted(unknown)}")
    rows = [r for r in rows if r["character"] not in removed]
    target = HERE / "docs" / "characters.js"
    text = target.read_text(encoding="utf-8")
    head, end, tail = text.rpartition("];")
    if not end:
        raise SystemExit("docs/characters.js does not end with ];")
    present = set(re.findall(r'"name":\s*"([^"]*)"', text))
    out, missing = [], []
    for r in rows:
        name = r["character"]
        if RENAME.get(name, name) in present:
            continue
        c = {"name": RENAME.get(name, name), "score": int(r["score_1_to_100"]), "tier": r["highest_tier"]}
        found = [p for e in ("jpg", "jpeg", "png", "webp") if (p := IMAGES / f"{slug(name)}.{e}").exists()]
        if found:
            c["image"] = found[0].name
            out.append(c)
        else:
            missing.append(f"{slug(name)}.jpg")
    if out:
        head = head.rstrip()
        if not head.endswith((",", "[")):
            head += ","
        lines = ",\n".join(json.dumps(c, ensure_ascii=False) for c in out)
        target.write_text(f"{head}\n{lines}\n{end}{tail}", encoding="utf-8")
    print(f"Added {len(out)}: " + ", ".join(c["name"] for c in out))
    print(f"{len(missing)} left out until they have a picture:")
    print("  " + ", ".join(missing))


if __name__ == "__main__":
    main()
