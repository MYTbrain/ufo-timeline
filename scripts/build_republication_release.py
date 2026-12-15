"""Compile the completed 50,286-pair review against the frozen 36febaa4 release.

Data are local and immutable. Only compact evidence codes, numeric locators,
calendar decisions and geographic checks are published. Run the full catalog
replay and browser tests after this step.
"""
import argparse
from collections import Counter
import gzip
import json
import math
from pathlib import Path

if __package__:
    from .apply_account_boundaries import distance
    from .build_queue_release import data, emit, require, sha
    from .republication_chronology import LABELS, projected, schedule
    from .republication_decisions import adjudicate, corroborated
else:
    from apply_account_boundaries import distance
    from build_queue_release import data, emit, require, sha
    from republication_chronology import LABELS, projected, schedule
    from republication_decisions import adjudicate, corroborated


VERSION = "2026-12-14.4"
PREVIOUS = "2026-12-14.3"
PINS = {
    "components": "6364558706d18469db763954b228a13bb68fa777e74bab83c211e1b55f83f396",
    "members": "855156c83ae6b1ee5941990c569fce7c0ba68209a3cb2014fb8ce743c5980000",
    "effective": "6321c08a3f9c15ee4e34160d98f8ad868f0bbc3daa7b087f9fe7104cde4cbfa4",
    "centers": "19a4d49e80307ad5447cf78575b1c5aab7f4f93aba8944634d073753db451ae2",
    "position-decisions": "b27905f172c94ca6f374cd6cca3f6b70c144db80bf98dee7f6a31001169fbf0b",
    "group-calendar": "33c55240a4a167eb339e5f2ae594c7d42d149018c8bbc77002ed1de6c58022af",
    "calendar": "10e2f9e45697604c4c3fa7b98ae16429c823d504e433b09668c70b022557c6c3",
    "qualifiers": "c7d9ff3d55d7be6d1f2aeed9db101f0309d57c92078b7ad945eb10ce3bf6aaa1",
    "archive-checks": "f006e05a2aebdf7df9d348fc5c628002dc5116b0a8aab13ad3518d5f6e2c9669",
    "findings": "c9588fd0797b880bd15510e8cbc12091f25a4bfefe09ff58a3614e5861b1296d",
    "accounts": "92b44c3bdc1fa412d16cf9723983481b161b7ee48d66f390621b01223565e498",
    "notes": "12d543239b077826a5748aa7707cd4b103c28606af8b660a380f14021582e573",
    "dates": "22200882aa01b9267982acd1f9ddad04ac07130a2a63de26092e92b89df841f9",
    "source_reference_index.js": "9d864778f0eba7e1ec7f89e543854b9158c06bb715231cc482410782106eeac8"
}


def load(folder, name, prefix=""):
    raw = gzip.decompress((folder / (prefix + name + ".json.gz")).read_bytes())
    require(sha(raw) == PINS[name], "different input " + name)
    return json.loads(raw)


def marker(a, b, check, place):
    km = distance(a, b)
    far = km is not None and km >= 100
    choose = a.get("lat") is None and b.get("lat") is not None
    require(far == bool(check), "marker coverage")
    if far:
        require(check[8] in (0, 1, 2), "marker decision")
        choose = check[8] == 2
        if choose:
            require(check[2] == "copy_place" and check[5] and check[6] and b["pos"] == "geocoded"
                    and not (a["ref"] or b["ref"] or a["disputed"] or b["disputed"]), "authority")
    if place and len(place) == 14 and place[6] in ("crosscheck", "district", "nunavut") and (km or 0) > 5:
        require(a["pos"] == "geocoded" and (place[6] != "crosscheck" or len(place[11]["authority_ids"]) >= 2),
                "cross-check")
        choose = True
    flags = int(far) + 2*int(a.get("craft") != b.get("craft")) + 4*int(choose)
    return flags, int(math.floor(km+.5)) if far else 0, int(choose and km is not None)


def evidence_rows(records, rows):
    primary = []
    for r in records:
        require(r["found"] == ([1, 1] if r["anchor_sha256"] else [0, 0]), "control coverage")
        if not r["primary"]:
            continue
        a, b = rows[r["i"]], rows[r["j"]]
        require(a["src"] == r["source"] and str(a["native"]) == r["number"] and
                b["src"] == "phenomenainon_updb" and a["links"] == b["links"] and
                a["links"][:2] == [r["i"], r["j"]], "source locator")
        if r["equal"]:
            require(r["shared"] == len(a["provs"]) == len(b["provs"]), "member coverage")
        primary.append(r)
    require(len(records) == 52038 and len(primary) == 50286, "member counts")
    return primary


def build(src, base, out):
    require(out.resolve() not in (src.resolve(), base.resolve()), "protected paths")
    accounts, dates, notes = [load(base, n, "catalog_") for n in ("accounts", "dates", "notes")]
    for obj in accounts, dates, notes:
        require(obj["version"] == PREVIOUS, "previous version")
        obj["version"] = VERSION
    rows = {int(k): v for k, v in load(src, "members").items()}
    eff = load(src, "effective")
    records = load(src, "components")
    primary = evidence_rows(records, rows)
    findings = adjudicate(corroborated(records, load(src, "archive-checks")))
    require(findings == load(src, "findings"), "decisions failed replay")
    require(len(rows) == len(eff) == 100572 and len(findings) == 50286, "queue size")
    review, more = dates["review"], notes["decisions"]
    changes = schedule(primary, rows, eff, load(src, "group-calendar"), load(src, "qualifiers"))
    require(changes == load(src, "calendar"), "calendar replay")
    clock = {r[0]: r for r in changes}
    review["copies"] = changes
    review["key"]["copies"] = LABELS
    checks = {r[0]: r for r in load(src, "position-decisions")}
    places = {r[0]: r for r in review["places"]}
    pointers = {p[0]: p for p in accounts["pointers"]}
    require(set(pointers) == {d["i"] for d in findings}, "missing pointer")
    extra = []
    linked = []
    gaps = []
    caution = set(review["disputed"])
    chosen = 0
    totals = Counter()
    for record in findings:
        i, j = record["i"], record["j"]
        a, b = rows[i], rows[j]
        require(pointers[i] == a["links"], "old link")
        check = checks.get(i)
        require(not check or check[1] == j, "marker pair")
        flags, gap, two = marker(a, b, check, places.get(j))
        nuforc = int(a["src"] == "nuforc")
        number = int(a["native"])
        x, y = [projected(eff[str(k)], clock.get(k)) for k in (i, j)]
        shared = record["shared"]
        hold = record["hold"]
        if not hold:
            require(x == y and record["primary"] and record["verified"] == shared ==
                    len(a["provs"]) == len(b["provs"]), "unsafe promotion")
            pointers.pop(i)
            linked.append([i, j, flags, number, x[1], gap, nuforc])
            totals[x[0]] += 1
            chosen += two
        elif gap:
            gaps.append([i, j, gap])
            if record["verified"]:
                caution.update((i, j))
        detail = ((1 if record["sampled"] else 0) + (2 if record["concurrent"] else 0)
                  + (4 if record["outside"] else 0) + (8 if record["whole"] else 0)
                  + (16 if not record["clock"] else 0) + (32 if not record["day"] else 0)
                  + (64 if record["codec"] else 0))
        extra.append([i, record["primary"], hold, number, nuforc, shared, record["verified"],
                      len(a["provs"]), len(b["provs"]), record["length"], record["terms"],
                      detail, x[0] if not hold else "", a["row"], b["row"]])

    centers = load(src, "centers")
    before = {r[0] for r in review["centers"]}
    old_calendars = {r[0]: r for group in ("chronology", "groups") for r in review[group]}
    for center in centers:
        ident = center[0]
        c = rows[ident]
        require(ident not in before and center[1:8] == [c[k] for k in ("src", "k", "j", "day", "precision", "lat", "lon")]
                and c["grade"] == "city" and c["pos"] == "geocoded", "area marker")
        # Both overlays guard the same input before either is applied.
        earlier = old_calendars.get(ident)
        if earlier:
            require(earlier[:4] == center[:4] and projected(eff[str(ident)], None)[:2] ==
                    (center[5], center[4]), "overlapping calendar and area review")
            center[4:6] = earlier[4:6]
        before.add(ident)
    review["centers"].extend(centers)
    review["disputed"] = sorted(caution)
    require(all(g[0] in checks for g in more["pointerGaps"]), "earlier gap lost")
    more["pointerGaps"] = sorted(gaps)
    more["pairs"].extend(v[:8] for v in checks.values())
    accounts["pairs"] = sorted(accounts["pairs"]+linked)
    accounts["pointers"] = list(pointers.values())
    accounts["checks"] = extra
    require(len(accounts["pairs"]) == 111550 and len(pointers) == 1989 and len(centers) == 3123 and
            len(changes) == 4505 and len(checks) == 3651 and len(gaps) == 187 and
            len({k for p in accounts["pairs"] + accounts["pointers"] for k in p[:2]}) == 227078 and
            len({(p[6], p[3]) for p in accounts["pairs"]}) == len(accounts["pairs"]), "totals")
    require(len({k for p in more["pairs"] for k in p[:2]}) == 2*7787, "overlapping distance review")
    raw = (base / "source_reference_index.js").read_bytes()
    require(sha(raw) == PINS["source_reference_index.js"] and raw.count(PREVIOUS.encode()) == 1, "reference markers")
    raw = raw.replace(PREVIOUS.encode(), VERSION.encode())
    outputs = {}
    for name, dataset in (("dates", dates), ("accounts", accounts), ("notes", notes)):
        buf = data(dataset)
        outputs[name] = sha(buf)
        emit(out / ("catalog_"+name+".json.gz"), gzip.compress(buf, compresslevel=9, mtime=0))
    emit(out / "source_reference_index.js", raw)
    return dict(version=VERSION, hashes=outputs, spatialCautions=len(caution), linked=len(linked),
                dates=totals, dualChoices=chosen, areaMarkers=len(before), distanceChecks=len(checks),
                promotedGaps=sum(bool(p[5]) for p in linked), heldGaps=len(gaps),
                evidence=sum(r["verified"] for r in findings), matchedNumbers=sum(r["verified"] for r in findings if not r["hold"]))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("input", "base", "out"):
        parser.add_argument("--"+name, required=True, type=Path)
    options = parser.parse_args()
    print(json.dumps(build(options.input, options.base, options.out), indent=2))
