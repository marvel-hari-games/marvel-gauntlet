#!/usr/bin/env python3
"""Build mcu_power_levels.csv and its filtered copy from Special:Export XML file(s).

Usage: python3 build_csv.py export1.xml [export2.xml ...]
"""
import csv, html, re, sys
import xml.etree.ElementTree as ET
from pathlib import Path

HERE = Path(__file__).resolve().parent
TITLES = HERE / "titles_to_export.txt"
OUT = HERE / "mcu_power_levels.csv"
FILTERED = HERE / "mcu_power_levels_9A_plus.csv"  # group MCU, 9-A or stronger, no "What If" names
MIN_TIER = ("", 9, "A")

# Raw scale: 11 -> 1, 0 -> 100. Changing number is worth 5 points, changing letter 2.2.
# 11 number steps + 20 letter steps = 11*5 + 20*2.2 = 99 points.
# score() then stretches this to 9-A = 20, 1-C = 100 and rounds.
NUMBER_STEP, LETTER_STEP = 5.0, 2.2
MODIFIER = 0.7  # "High 8-C" / "Low 7-B" sit just above / below the plain tier

TIER_RE = re.compile(
    r"(?<![\w.-])(?:(?:(High|Low)\s+)?(11|10|[1-9])\s?-\s?([ABC])(?!\w)|(0)(?![\w%-]|[.,]\d))")
FIELD_RE = re.compile(r"^[\s*:]*Tiers?\s*:\s*(.*)$", re.I)
NEXT_FIELD_RE = re.compile(r"^\s*(?:=|\{\||\|-\||[A-Z][\w &/'()-]{1,40}:)")
HEDGE_RE = re.compile(r"\b(likely|possibly|potentially|probably|may be)\b", re.I)


def raw_score(tier):
    """Unstretched score, used for ranking; the CSV gets score()."""
    mod, num, letter = tier
    if num == 0:
        return 100.0
    if num == 11:
        return 1.0
    s = 1 + NUMBER_STEP + (10 - num) * (NUMBER_STEP + 2 * LETTER_STEP)
    s += "CBA".index(letter) * LETTER_STEP
    return round(s + {"High": MODIFIER, "Low": -MODIFIER}.get(mod, 0), 1)


def score(tier):
    """Raw score stretched so 9-A = 20 and 1-C = 100, as a whole number in 1-100."""
    low, high = raw_score(("", 9, "A")), raw_score(("", 1, "C"))
    scaled = 20 + (raw_score(tier) - low) * 80 / (high - low)
    return min(100, max(1, int(scaled + 0.5)))


def rank(tier):
    return raw_score(tier), "CBA".find(tier[2])  # letter only separates 11-A/B/C


def name(tier):
    mod, num, letter = tier
    return "0" if num == 0 else f"{mod + ' ' if mod else ''}{num}-{letter}"


def clean(text):
    text = html.unescape(text)
    text = re.sub(r"<!--.*?-->", "", text, flags=re.S)
    text = re.sub(r"<ref[^>]*/>|<ref.*?</ref>", "", text, flags=re.S | re.I)
    text = re.sub(r"<br\s*/?>", " ", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"\[\[(?:[^\]|]*\|)?([^\]]*)\]\]", r"\1", text)
    text = text.replace("\u2013", "-").replace("\u2011", "-").replace("\xa0", " ")
    return re.sub(r"'{2,}", "", text)


def tier_fields(wikitext):
    """Every 'Tier:' field on the page (tabbed profiles have several)."""
    fields, current = [], None
    for line in clean(wikitext).splitlines():
        m = FIELD_RE.match(line)
        if m:
            current = [m.group(1)]
            fields.append(current)
        elif current is not None:
            if not line.strip() or NEXT_FIELD_RE.match(line):
                current = None if (line.strip() or any(x.strip() for x in current)) else current
            else:
                current.append(line)
    return [" ".join(" ".join(f).split()) for f in fields]


def tiers_in(field):
    """Yield (tier, hedged). A hedge applies up to the next , ; | or period."""
    for m in TIER_RE.finditer(field):
        before = re.split(r"[,;|]|\.\s", field[:m.start()])[-1]
        tier = ("", 0, "") if m.group(4) else (m.group(1) or "", int(m.group(2)), m.group(3))
        yield tier, bool(HEDGE_RE.search(before))


def group(title):
    if re.search(r"\((FOX|Sony|Blade Film Series|Raimi Spider-Man Trilogy|The Amazing Spider-Man)\)$", title):
        return "Non-MCU film (listed on page)"
    return "MCU"


def load(paths):
    pages = {}
    for path in paths:
        for page in ET.parse(path).getroot().findall("{*}page"):
            revs = page.findall("{*}revision")
            if revs:
                latest = max(revs, key=lambda r: r.findtext("{*}timestamp") or "")
                pages[page.findtext("{*}title")] = latest.findtext("{*}text") or ""
    return pages


def row(title, pages):
    r = dict(character=re.sub(r"\s*\((?:Marvel Cinematic Universe)\)$", "", title), group=group(title),
             highest_tier="", score_1_to_100="", highest_is_hedged="", highest_unhedged_tier="",
             tier_text="", status="ok", page_title=title)
    text = pages.get(title)
    if text is None:
        return r | {"status": "page not in export"}
    redirect = re.match(r"\s*#REDIRECT\s*:?\s*\[\[([^\]|#]+)", text, re.I)
    if redirect:
        target = redirect.group(1).strip().replace("_", " ")
        text = pages.get(target)
        if text is None:
            return r | {"status": f"redirect: also export '{target}'"}
    fields = tier_fields(text)
    r["tier_text"] = " || ".join(fields)
    if not fields:
        return r | {"status": "no Tier field found"}
    found = [t for f in fields for t in tiers_in(f)]
    if not found:
        return r | {"status": "no numeric tier"}
    best = max((t for t, _ in found), key=rank)
    firm = [t for t, h in found if not h]
    return r | {"highest_tier": name(best), "score_1_to_100": score(best),
                "highest_is_hedged": "no" if best in firm else "yes",
                "highest_unhedged_tier": name(max(firm, key=rank)) if firm else ""}


def parse(tier_name):
    return next(tiers_in(tier_name))[0]


def write(path, rows):
    with path.open("w", newline="", encoding="utf-8-sig") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader()
        w.writerows(rows)


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    pages = load(sys.argv[1:])
    titles = TITLES.read_text(encoding="utf-8").split("\n")
    rows = [row(t, pages) for t in titles if t.strip()]
    rows.sort(key=lambda r: -(r["score_1_to_100"] or 0))
    write(OUT, rows)
    keep = [r for r in rows if r["group"] == "MCU" and r["highest_tier"]
            and "what if" not in r["character"].lower()
            and raw_score(parse(r["highest_tier"])) >= raw_score(MIN_TIER)]
    write(FILTERED, keep)
    print(f"Wrote {FILTERED}: {len(keep)} characters")
    bad = [r for r in rows if r["status"] != "ok"]
    print(f"Wrote {OUT}: {len(rows) - len(bad)} scored, {len(bad)} need attention")
    for r in bad:
        print(f"  {r['page_title']}: {r['status']}")


if __name__ == "__main__":
    main()
