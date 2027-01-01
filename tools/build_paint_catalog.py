"""Build web/paint_catalog.json, the paint search list on the Paint view.

Source: https://github.com/Arcturus5404/miniature-paints (MIT, Rick Fleuren), a table per brand.
    git clone --depth 1 https://github.com/Arcturus5404/miniature-paints <src>
    python tools/build_paint_catalog.py <src> [--commit <sha>]
Only water-based acrylics are kept, since lacquers and enamels do not mix with them. Primers, sprays,
mediums, varnishes and texture products are left out. Each paint is "paint", "wash" (contrast, ink, wash) or
"metal"; metallics can be owned but are never used in mixes.
"""
import argparse
import json
import re
from pathlib import Path

# file: (brand, keep the range in the shelf name, sets to keep or None for all)
BRANDS = {
    "AK": ("AK", True, None), "AKRC": ("AK", True, None), "AppleBarrel": ("Apple Barrel", False, None),
    "Army_Painter": ("Army Painter", True, None), "Arteza": ("Arteza", False, None), "Citadel_Colour": ("Citadel", True, None),
    "CoatDArmes": ("Coat d'Arms", False, None), "Duncan": ("Two Thin Coats", False, None), "FolkArt": ("FolkArt", False, None),
    "Foundry": ("Foundry", False, None), "Golden": ("Golden", True, None), "GreenStuffWorld": ("Green Stuff World", False, None),
    "Humbrol": ("Humbrol Acrylic", False, None), "Italeri": ("Italeri", False, None), "Kaleido": ("Kaleido", False, None),
    "KimeraKolors": ("Kimera", False, None), "Liquitex": ("Liquitex", False, None), "Mig": ("Ammo by Mig", False, None),
    "MissionModels": ("Mission Models", False, None), "Monument": ("Pro Acryl", False, None),
    "MrHobby": ("Mr Hobby", True, {"Aqueous Hobby Color", "Acrysion"}), "P3": ("P3", False, None), "Reaper": ("Reaper", False, None),
    "Scale75": ("Scale75", False, None), "Tamiya": ("Tamiya", False, {"Acrylics Mini Gloss", "Acrylics Mini Flat"}),
    "TurboDork": ("Turbo Dork", False, None), "Vallejo": ("Vallejo", True, None), "Warcolours": ("Warcolours", False, None),
}
DROP_SET = re.compile(r"primer|spray|undercoating|technical|soil|weathering|special fx|wash fx|^FX |^hobby paint$|auxiliary|glitter|surface$|bitumen|real colors - clear", re.I)
DROP_NAME = re.compile(r"\b(medium|varnish\w*|primer\w*|thinner|retarder|flow improver|cleaner|additive|crackle|stabilizer|glaze base|undercoat)\b", re.I)
WASH_SET = re.compile(r"wash|contrast|shade|\bglaz|\bink|inkt|speedpaint|xpress|quick gen|instant|one-coat|transparent|tone$", re.I)
METAL_SET = re.compile(r"metal|pearl|colorshift|liquid gold|turbo dork", re.I)
# "Steel Blue" and "Gold Brown" are ordinary colors, so a metal word followed by a color does not count.
METAL_NAME = re.compile(r"\b(metal|metallic|silver|gold|copper|bronze|brass|steel|chrome|gun ?metal|pewter|platinum|alumini?um|iron|alloy|mithril|iridescent|interference)\b"
                        r"(?!\s+(blue|gr[ae]y|brown|yellow|green|red|purple|ochre|oxide|black|white|pink|orange|tan|flesh|skin|legion)\b)", re.I)
# Artists' pigments called gold, and paints for painting metal without metallics, are ordinary colors.
NOT_METAL = re.compile(r"\bnmm\b|^(quinacridone nickel azo|azo|green) gold$", re.I)
METAL_CITADEL = {"Leadbelcher", "Retributor Armour", "Ironbreaker", "Screaming Bell", "Iron Warriors", "Necron Compound", "Golden Griffon", "Sigmarite"}
ARTISTS = re.compile(r"^(AdeptiCon Spray-Team|Ben Komets|Flameon|Matt Cexwish|Ninjon|Rogue Hobbies|Vince Venturella)\s+")


def range_name(brand, raw):
    """The range as it reads after the brand, or "" for the maker's ordinary range."""
    if brand == "Citadel":
        return {"Base": "", "Layer": "", "Contrast": ""}.get(raw, "Foundation (old)" if "Foundation" in raw else raw)
    raw = re.sub(r"^Warpaints$", "Warpaints (classic)", raw)
    return re.sub(r"[™®]", "", raw).replace("Speedpaint Set 2.0", "Speedpaint").replace("Speedpaint Set", "Speedpaint (first version)").strip()


def read(path):
    lines = [[c.strip() for c in line.strip().strip("|").split("|")] for line in path.read_text(encoding="utf-8").splitlines() if line.startswith("|")]
    head = lines[0]
    for row in lines[2:]:
        hexes = re.search(r"#[0-9A-Fa-f]{6}", row[-1])
        if hexes and len(row) == len(head):
            yield row[head.index("Name")], row[head.index("Code")] if "Code" in head else "", row[head.index("Set")], hexes.group().lower()


def kind_of(brand, group, name):
    if METAL_SET.search(group) and not WASH_SET.search(group) or (METAL_NAME.search(name) and not NOT_METAL.search(name)) or (brand == "Citadel" and name in METAL_CITADEL):
        return "metal"
    return "wash" if WASH_SET.search(group) or re.search(r"\b(wash|ink|glaze)$", name, re.I) or name.startswith("Transparent ") else "paint"


def build(source):
    ranges, paints, seen = [], [], set()
    for stem, (brand, split, keep) in sorted(BRANDS.items(), key=lambda kv: kv[1][0].lower()):
        for name, code, group, color in read(source / "paints" / (stem + ".md")):
            if DROP_SET.search(group) or DROP_NAME.search(name) or (keep and group not in keep):
                continue
            name = re.sub(r"\s+", " ", re.sub(r"[™®]", "", name)).strip()
            label, kind = brand, kind_of(brand, group, name)
            if stem == "Monument":
                name = ARTISTS.sub("", name)
                if "Cosmic" in group:
                    label = "AMP Colors"
            elif split:
                label = (brand + " " + range_name(brand, group)).strip()
            key = (label.lower(), re.sub(r"[^a-z0-9]", "", name.lower()))
            if not name or key in seen:
                continue
            seen.add(key)
            entry = [label, kind]
            if entry not in ranges:
                ranges.append(entry)
            paints.append([name, "" if code.lower() in {"null", "none", "n/a", "-"} else code, color, ranges.index(entry)])
    return ranges, paints


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("source", type=Path)
    parser.add_argument("--commit", default="")
    parser.add_argument("--out", type=Path, default=Path(__file__).resolve().parents[1] / "web" / "paint_catalog.json")
    args = parser.parse_args()
    ranges, paints = build(args.source)
    head = {"source": "https://github.com/Arcturus5404/miniature-paints", "commit": args.commit,
            "license": (args.source / "LICENSE").read_text(encoding="utf-8").strip(), "ranges": ranges}
    body = ",\n".join(json.dumps(p, ensure_ascii=False, separators=(",", ":")) for p in paints)
    args.out.write_text(json.dumps(head, ensure_ascii=False)[:-1] + ', "paints": [\n' + body + "\n]}\n", encoding="utf-8")
    print(f"{len(paints)} paints in {len(ranges)} ranges")


if __name__ == "__main__":
    main()
