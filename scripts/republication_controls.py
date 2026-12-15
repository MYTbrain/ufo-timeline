"""Search every numbered report for other uses of a proposed text signature.

Requires pyahocorasick. Index the evidence fragments, never the entire archive.
The test runs before accepting or deferring individual accounts. Inclusion in
the index says nothing about the strength or validity of a proposed match.
"""

from collections import Counter, defaultdict
from hashlib import sha256

if __package__:
    from .republication_evidence import NOTE, compact, direct_body, folded, footer, locality, minute, recover, variants
else:
    from republication_evidence import NOTE, compact, direct_body, folded, footer, locality, minute, recover, variants


def views(family, row, direct, number):
    if direct:
        body = direct_body(family, number, row.get("Short Description", ""),
                           row["Description"] if family == "nuforc" else row["Long Description"])
        yield from variants(body, family)
        if family == "nuforc":
            if not body.isascii():
                decoded = recover(body)[0]
                if decoded != body:
                    yield from variants(decoded, family)
            if row["note"].strip():
                yield compact(row["note"])
            if not body:
                yield compact(row["Description"])
    else:
        raw = row["description"]
        if family == "nuforc":
            yield compact(raw)
            raw = NOTE.sub(" ", footer(raw)[0])
        yield from variants(raw, family)
        if not raw.isascii():
            recovered = recover(raw)[0]
            if raw != recovered:
                yield from variants(recovered, family)


def challenge(scored, archive):
    import ahocorasick

    anchors = defaultdict(list)
    keys = set()
    owners = {(r["source"], r["number"]): r["i"] for r in scored}
    for idx, rec in enumerate(scored):
        key = rec["source"], rec["number"]
        if key in keys:
            raise ValueError("ambiguous candidate assignment")
        keys.add(key)
        if rec["anchor"]:
            anchors[rec["anchor"]].append(idx)

    engine = ahocorasick.Automaton()
    lookup = []
    for value, cases in anchors.items():
        engine.add_word(value, len(lookup))
        lookup.append(cases)
    engine.make_automaton()
    totals = Counter()
    hits = [[Counter(), Counter()] for _ in scored]
    seen = [Counter(), Counter()]
    when = [Counter(), Counter()]
    city_time = [Counter(), Counter()]
    schedule = set((r["source"], r["minute"]) for r in scored)
    proposed = set()
    cross = Counter()
    for file in ("mufon", "nuforc", "phenomenainon_updb"):
        direct = file != "phenomenainon_updb"
        side = 0 if direct else 1
        for _, row in archive(file):
            totals[file] += 1
            if direct:
                family, number = file, row["No"].strip()
                if file == "mufon":
                    value, place = row["Date/Time of Event"], row["Location of Event"]
                else:
                    value, place = row["Occurred"], row["Location"]
                day, clock = minute(file, value)
                stamp = day + " " + clock
            else:
                family, number = row["name"].strip().casefold(), row["source_id"].strip().lstrip("Ss")
                stamp, place = row["date"][:16], row["city"]
            native = family, number
            is_key = native in keys
            if is_key:
                seen[side][native] += 1
            if (family, stamp) in schedule:
                when[side][family, stamp] += 1
                city = locality(place) if direct else folded(place)
                city_time[side][family, stamp, city] += 1
                if is_key and direct:
                    proposed.add((family, number, city))

            forms = set(views(family, row, direct, number))
            found = {ix for v in forms for _, ix in engine.iter(v)}
            form_hashes = {sha256(v.encode()).hexdigest() for v in forms if v} if found else set()
            for ix in found:
                for j in lookup[ix]:
                    item = scored[j]
                    own = native == (item["source"], item["number"])
                    stat = hits[j][side]
                    if own:
                        stat["itself"] += 1
                    else:
                        stat["elsewhere"] += 1
                        cross[side, family == item["source"]] += 1
                        if item["source"] == family:
                            stat["same_archive"] += 1
                            full = item["digest"] in form_hashes
                            if full:
                                stat["full"] += 1
                            if item["minute"] == stamp:
                                stat["same_minute"] += 1
                                if owners.get(native) != item["i"]:
                                    stat["outside"] += 1
                                    if full:
                                        stat["full_time"] += 1
        print("Completed", file, totals[file], flush=True)


    locations = {(s, n): city for s, n, city in proposed}
    output = []
    for j, item in enumerate(scored):
        native = item["source"], item["number"]
        if [s[native] for s in seen] != [1, 1]:
            raise ValueError(("non-unique pointer", native))
        when_key = item["source"], item["minute"]
        loc_key = (*when_key, locations.get(native, ""))
        row = dict(item)
        anchor = row.pop("anchor")
        row.update(anchor_sha256=sha256(anchor.encode()).hexdigest() if anchor else "",
                   found=[c["itself"] for c in hits[j]],
                   others=[c["elsewhere"] for c in hits[j]],
                   family_others=[c["same_archive"] for c in hits[j]],
                   other_minute_hits=[c["same_minute"] for c in hits[j]],
                   outside_minute_hits=[c["outside"] for c in hits[j]],
                   other_complete=[c["full"] for c in hits[j]],
                   outside_full_minute=[c["full_time"] for c in hits[j]],
                   minute_counts=[c[when_key] for c in when],
                   city_minute_counts=[c[loc_key] for c in city_time])
        output.append(row)
    return dict(counts=dict(totals), candidates=len(scored), anchor_count=len(anchors),
                other_occurrences=sum(cross.values()), same_archive=cross[0, True]+cross[1, True],
                same_minute=sum(sum(x["other_minute_hits"]) for x in output)), output
