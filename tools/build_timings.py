"""Build timings_40k.json for the Reminders tab straight from the BMcKernan87/warhammer-40k-reminders repo.

Usage:  py -I build_timings.py OUT.json [SITE_RULES_DIR] [--ref COMMIT_OR_BRANCH]

Reads, at one pinned commit of the repo:
  data/necron-stratagem-windows.json                  Necron stratagem windows
  src/*-detachments.generated.ts                      each army's *_STRATAGEMS (see ARMIES)
  src/space-marines-detachments.generated.ts          SM_STRATAGEMS
  src/space-marine-chapters-detachments.generated.ts  CHAPTER_STRATAGEMS
  src/chaos-daemon-detachments.ts                     Chaos Daemons' hand-written `strats` map
and writes one file keyed by army -> stratagem name -> {det, win:{phase:[turn, step]}, units}.
If SITE_RULES_DIR is given, it reports stratagems the site has but the repo doesn't (and the reverse).
Detachments with no detachment-point cost on the site (Boarding Actions and the like) are not in the repo on purpose:
its importers take only Munitorum Field Manual detachments. They are listed separately.
"""
import json, re, sys, urllib.request

REPO = "BMcKernan87/warhammer-40k-reminders"
PH = {"Command": "cmd", "Movement": "mov", "Shooting": "sht", "Charge": "chg", "Fight": "fgt", "End of opponent turn": "end"}
TU = {"own": "your", "opponent": "opp", "either": "either"}
ARMIES = {
    "Orks": ("src/ork-detachments.generated.ts", "ORK_STRATAGEMS"),
    "Adeptus Custodes": ("src/custodes-detachments.generated.ts", "CUSTODES_STRATAGEMS"),
    "World Eaters": ("src/world-eaters-detachments.generated.ts", "WORLD_EATERS_STRATAGEMS"),
    "Death Guard": ("src/death-guard-detachments.generated.ts", "DG_STRATAGEMS"),
    "Tyranids": ("src/tyranid-detachments.generated.ts", "TYRANID_STRATAGEMS"),
    "Chaos Space Marines": ("src/csm-detachments.generated.ts", "CSM_STRATAGEMS"),
    "Emperor's Children": ("src/emperors-children-detachments.generated.ts", "EMP_CHILDREN_STRATAGEMS"),
    "T'au Empire": ("src/tau-detachments.generated.ts", "TAU_STRATAGEMS"),
    "Aeldari": ("src/aeldari-detachments.generated.ts", "AELDARI_STRATAGEMS"),
    "Astra Militarum": ("src/astra-detachments.generated.ts", "ASTRA_STRATAGEMS"),
    "Chaos Knights": ("src/chaos-knight-detachments.generated.ts", "CHAOS_KNIGHT_STRATAGEMS"),
    "Drukhari": ("src/drukhari-detachments.generated.ts", "DRUKHARI_STRATAGEMS"),
    "Grey Knights": ("src/grey-knights-detachments.generated.ts", "GK_STRATAGEMS"),
    "Genestealer Cults": ("src/gsc-detachments.generated.ts", "GSC_STRATAGEMS"),
    "Imperial Agents": ("src/imperial-agent-detachments.generated.ts", "AGENT_STRATAGEMS"),
    "Imperial Knights": ("src/imperial-knight-detachments.generated.ts", "KNIGHT_STRATAGEMS"),
    "Adeptus Mechanicus": ("src/mechanicus-detachments.generated.ts", "MECHANICUS_STRATAGEMS"),
    "Adepta Sororitas": ("src/sororitas-detachments.generated.ts", "SORORITAS_STRATAGEMS"),
    "Thousand Sons": ("src/thousand-sons-detachments.generated.ts", "TS_STRATAGEMS"),
    "Leagues of Votann": ("src/votann-detachments.generated.ts", "VOTANN_STRATAGEMS"),
}


def daemons(raw):
    """Chaos Daemons keep their windows in a hand-written `strats` map in src/chaos-daemon-detachments.ts
    (keyed by lower-case name), joined to DAEMON_STRATAGEMS for the detachment. Turn rule as the repo applies it:
    'Shooting,Fight' cues are either-turn in the Fight phase."""
    src = raw("src/chaos-daemon-detachments.ts")
    body = src[src.index("const strats:Record<string,StratCue>={"):]
    body = body[:body.index("\n};")]
    allp = "Command,Movement,Shooting,Charge,Fight"
    cues = {}
    for m in re.finditer(r"^ '((?:[^'\\]|\\.)*)':\{windows:('([^']*)'|allPhase),turn:'(\w+)'(?:,timing:'(\w+)')?", body, re.M):
        name = m.group(1).replace("\\'", "'")
        cues[key(name)] = (m.group(3) or allp, m.group(4), m.group(5) or "during")
    out = {}
    for o in ts_array(raw("src/chaos-daemon-detachments.generated.ts"), "DAEMON_STRATAGEMS"):
        c = cues.get(key(o["name"]))
        if not c:
            continue
        wins, turn, timing = c
        win = {}
        for w in wins.split(","):
            t = turn
            if wins == "Shooting,Fight":
                t = "either" if w == "Fight" else ("opponent" if turn == "opponent" else "own")
            win[PH[w]] = [TU[t], "end" if PH[w] == "end" else timing]
        out[det_key(o["detachment"]) + "|" + key(o["name"])] = {"det": o["detachment"], "win": win}
    print(f"  Chaos Daemons: {len(cues)} cues in the repo, {len(out)} matched to DAEMON_STRATAGEMS")
    return out


WIN = dict(PH, **{"Pre-battle": "pre", "End of your turn": "end"})


def core_rules(raw):
    """The core turn-sequence reminders every army gets (Gain Core CP, Battle-shock, Fight sequence...),
    from CORE_11TH in src/reminders-11th.ts. Fire Overwatch is left out: the site lists it as a core stratagem."""
    src = raw("src/reminders-11th.ts")
    body = src[src.index("const CORE_11TH"):]
    body = body[:body.index("\n];")]
    out = []
    for line in body.splitlines():
        f = {k: v.replace("\\'", "'") for k, v in re.findall(r"(\w+):'((?:[^'\\]|\\.)*)'", line)}
        if "id" not in f or f["id"] == "11e-core-overwatch":
            continue
        # no turn given (Reinforcements): the rule's own wording says whose
        turn = f.get("turn") or ("own" if re.search(r"\byour\b", f["summary"], re.I) else "either")
        if f["window"] == "End of your turn":
            turn = "own"
        if f["window"] == "End of opponent turn":
            turn = "opponent"
        out.append({"id": f["id"], "name": f["title"], "text": f["summary"], "src": f.get("source") or "https://wahapedia.ru/wh40k11ed/the-rules/core-rules/",
                    "win": {WIN[f["window"]]: [TU[turn], f["timing"]]}})
    print(f"  core rules: {len(out)}")
    return out


# site rules file for each army, for the coverage check
SITE_FILES = {"Necrons": "NEC", "Orks": "ORK", "Space Marines": "SM", "Adeptus Custodes": "AC", "World Eaters": "WE",
              "Death Guard": "DG", "Tyranids": "TYR", "Chaos Space Marines": "CSM", "Emperor's Children": "EC", "T'au Empire": "TAU",
              "Aeldari": "AE", "Astra Militarum": "AM", "Chaos Knights": "QT", "Drukhari": "DRU", "Grey Knights": "GK",
              "Genestealer Cults": "GC", "Imperial Agents": "AoI", "Imperial Knights": "QI", "Adeptus Mechanicus": "AdM",
              "Adepta Sororitas": "AS", "Thousand Sons": "TS", "Leagues of Votann": "LoV", "Chaos Daemons": "CD"}


def get(url):
    req = urllib.request.Request(url, headers={"User-Agent": "reminders-timings-builder"})
    with urllib.request.urlopen(req, timeout=60) as r:
        return r.read().decode("utf8")


def key(s):
    s = s or ""  # a few site stratagems have no detachment
    s = re.sub("[‐‑‒–]", "-", s)  # odd hyphens, e.g. "Threat‑cogitation"
    return re.sub(r"\s+", " ", s.replace("’", "'").replace("‘", "'").lower()).strip()


# repo detachment spelling -> site spelling (site keys are what the Reminders tab looks up)
DET_ALIAS = {"brood brothers auxilia": "brood brother auxilia"}


def det_key(s):
    k = key(s).replace(",", "")  # "Ordo Xenos, Alien Hunters" -> "ordo xenos alien hunters"
    return DET_ALIAS.get(k, k)


def ts_array(src, name):
    """Rows of `export const NAME=[ {...},\n {...}\n]` (one JSON object per line)."""
    m = re.search(r"export const " + name + r"\s*=\s*\[", src)
    if not m:
        raise SystemExit(f"{name} not found")
    rows = []
    for line in src[m.end():].splitlines():
        t = line.strip()
        if t.startswith("]"):
            break
        if t.startswith("{"):
            rows.append(json.loads(t.rstrip(",")))
    return rows


def from_rows(rows):
    out = {}
    for o in rows:
        wins = o.get("windows") or []
        if not wins:
            continue
        # "End of opponent turn" (e.g. Astra Militarum's Move Out) goes in the site's end-of-turn section
        rec = {"det": o["detachment"], "win": {PH[w["phase"]]: [TU[w["turn"]], "end" if PH.get(w["phase"]) == "end" else o.get("timing", "during")] for w in wins if w["phase"] in PH}}
        if o.get("units"):
            rec["units"] = o["units"]
        out[det_key(o["detachment"]) + "|" + key(o["name"])] = rec  # same name can sit in several detachments
    return out


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    ref = sys.argv[sys.argv.index("--ref") + 1] if "--ref" in sys.argv else "HEAD"
    if "--ref" in sys.argv:
        args.remove(ref)
    out_path = args[0]
    site = args[1] if len(args) > 1 else None

    c = json.loads(get(f"https://api.github.com/repos/{REPO}/commits/{ref}"))
    sha, date = c["sha"], c["commit"]["committer"]["date"]
    raw = lambda p: get(f"https://raw.githubusercontent.com/{REPO}/{sha}/{p}")

    res = {"source": REPO, "commit": sha, "commit_date": date, "strats": {}}

    nec = json.loads(raw("data/necron-stratagem-windows.json"))
    res["revision"] = nec["revision"]
    res["strats"]["Necrons"] = {
        det_key(v["detachment"]) + "|" + key(n): {"det": v["detachment"], "win": {PH[p]: [TU[t[0]], t[1]] for p, t in v["windows"].items()}}
        for n, v in nec["rules"].items() if v["detachment"]
    }

    # army name as the site's rules files spell it -> (repo file, exported array)
    for army, (path, const) in ARMIES.items():
        res["strats"][army] = from_rows(ts_array(raw(path), const))

    res["strats"]["Chaos Daemons"] = daemons(raw)
    res["core"] = core_rules(raw)

    sm = from_rows(ts_array(raw("src/space-marines-detachments.generated.ts"), "SM_STRATAGEMS"))
    res["strats"]["Space Marines"] = sm
    for o in ts_array(raw("src/space-marine-chapters-detachments.generated.ts"), "CHAPTER_STRATAGEMS"):
        fac = o.get("faction") or "Space Marines"
        res["strats"].setdefault(fac, {}).update(from_rows([o]))

    print(f"{REPO}@{sha[:10]} ({date})")
    for fac, d in res["strats"].items():
        print(f"  {fac}: {len(d)} stratagems")

    if site:
        files = SITE_FILES
        for fac, fn in files.items():
            d = json.load(open(f"{site}/{fn}.json", encoding="utf8"))
            have = res["strats"][fac]
            # chapter stratagems live under the chapter's own name
            chapter = {n for f2, v in res["strats"].items() if f2 not in files for n in v}
            names = {det_key(x["detachment"]) + "|" + key(x["name"]): x["detachment"] for x in d["stratagems"]}
            matched_play = {x["name"] for x in d.get("detachments", []) if x.get("dp")}
            missing = sorted({det or "(no detachment)" for n, det in names.items() if n not in have and n not in chapter})
            gaps = [m for m in missing if m in matched_play or m == "(no detachment)"]
            other = [m for m in missing if m not in gaps]
            extra = [n for n in have if n not in names]
            if extra:
                print("    repo-only:", extra[:8])
            print(f"  check {fac}: site {len(names)}, matched-play gaps {gaps}, not matched play {len(other)}, repo-only {len(extra)}")

    # unit lists repeat a lot (e.g. "any Adeptus Astartes unit"): store each army's unit names once, refer by index
    res["units"] = {}
    for fac, d in res["strats"].items():
        pool = sorted({u for v in d.values() for u in v.get("units", [])})
        at = {u: i for i, u in enumerate(pool)}
        res["units"][fac] = pool
        for v in d.values():
            if "units" in v:
                v["units"] = [at[u] for u in v["units"]]
    json.dump(res, open(out_path, "w", encoding="utf8"), ensure_ascii=False, separators=(",", ":"))


main()
