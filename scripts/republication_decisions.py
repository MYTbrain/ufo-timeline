"""Evidence rules for source-specific republications.

A decision names a report, never an event in the world. All rules are
subordinate to a one-to-one archive reference and a verified provenance
locator. The separate calendar review does not grant a text match.
"""
from collections import defaultdict


def support(r):
    """Return a positive reason and a separate hold reason. Counts are alphanumeric."""
    if "supplement" in r:
        return r["supplement"], ""
    check = r["found"] == [1, 1] and bool(r["anchor_sha256"])
    unique = check and not max(r["others"])
    within = check and not max(r["family_others"])
    when = r["day"] and r["clock"]
    place = when and r["city"] and r["city_minute_counts"] == [1, 1]
    stamp = when and r["minute_counts"] == [1, 1]
    form = r["shape"] or r["duration"]
    both = r["shape"] and r["duration"]
    k = r["kind"]
    words, length = r["terms"], min(r["chars"], r["block"])
    distinct = r["fields"]
    if r["variant"] == "annotation" and r.get("note_run", 0) >= 500 and place and both:
        return "editor", ""
    if not r["chars"] or not check:
        # Two structured fields can identify a publication even if no prose
        # was supplied. Do not use date/town alone, or a shared blank.
        if place and r["specific"] and r["direct"] == r["copy"] == 0 and r["source"] == "nuforc":
            return "attributes", ""
        return "", "missing"
    if k in {"editorial", "annotation"}:
        if length >= 145 and words >= 21 and (unique or (within and when)):
            return "editor", ""
        if length >= 24 and words >= 4 and (place and form or stamp and both or
                                                  stamp and r["city_stem"] and form):
            return "editor", ""
        return "", "editor_only"
    if r["madar"]:
        return ("sensor", "") if (place or stamp and r["city_stem"]) and k == "verbatim" else ("", "sensor_only")
    if r["loss_pattern"] and unique and r["clock"] and k == "substitution":
        return "damage", ""
    if k == "damage":
        if r["block"] >= 64 and r["chars"] >= 45 and words >= 25 and unique and r["clock"]:
            return "damage", ""
        return "", "loss"
    full = k in {"verbatim", "separator", "substitution", "survivors"}
    if full and length >= 140 and words >= 20:
        if k == "substitution":
            return "damage", ""
        if k == "survivors":
            return "survivors", ""
        return ("encoding" if r["codec"] else k), ""
    if not full:
        # A clipped or revised report needs a contiguous shared passage.
        # Neither an edit distance nor a bag-of-words score is sufficient.
        if k == "bilingual" and length >= 180 and words >= 20 and unique and when:
            return "language", ""
        if r["variant"] == "edits" and when and unique and (r["city"] or form or r["block"] >= 120):
            return "edits", ""
        if r["variant"] == "title" and stamp and unique:
            return "excerpt", ""
        if k == "excerpt" and length >= 88 and unique and r["direct"] == r["block"] and (
                place or r["status"] == "epoch" and r["clock"] and r["city"] and form and words >= 20):
            return "excerpt", ""
        if length >= 160 and words >= 24 and (unique or when or length >= 300):
            return "passage", ""
        if length >= 80 and words >= 12 and unique and when and (r["city"] or form or stamp):
            return "excerpt", ""
        if length >= 48 and length == min(r["direct"], r["copy"]) and words >= 8 and unique and place:
            return "excerpt", ""
        return "", "partial"
    if r["coded"] and r["clock"] and distinct and length >= 80 and words >= 12:
        return "code", ""
    if (place and both or stamp and r["specific"]) and length >= 10 and words >= 2 and not max(r["outside_full_minute"]):
        return "attributes", ""
    if length >= 60 and words >= 9 and (
        unique and (r["clock"] or r["day"]) or when and (r["city"] or form or within)
    ):
        return "brief", ""
    if length >= 35 and words >= 6 and unique and (
        when or r["clock"] and (r["city"] or distinct) or r["city"] and distinct
    ):
        return "brief", ""
    if length >= 20 and words >= 4 and within and (place or stamp and (form or distinct)):
        return "brief", ""
    if length >= 16 and words >= 3 and unique and place and stamp:
        return "brief", ""
    if unique and when and r["literal_fields"] and length >= 20 and words >= 4:
        return "brief", ""
    if length >= 14 and words >= 3 and unique and place and (form or distinct):
        return "brief", ""
    return "", "reused" if not unique else "sparse"


def corroborated(records, archive):
    """Attach only decisions for members left open by the first comparison."""
    index = {(r[0], r[1]): r for r in archive["members"]}
    if len(index) != len(archive["members"]):
        raise ValueError("repeated archive check")
    result = []
    for r in records:
        if support(r)[0]:
            result.append(r)
            continue
        extra = index.pop((r["source"], r["number"]), None)
        if not extra or extra[2:4] != [r["i"], r["j"]]:
            raise ValueError("incomplete archive check")
        method, found, reference, attachment, clock, region = extra[4:]
        if method:
            if not (found and reference and clock and r["day"] and r["clock"] and
                    ((r["source"] == "nuforc" and (method == "instrument" or method == "details" and region))
                     or (r["source"] == "mufon" and method == "locality" and region == "regional"))):
                raise ValueError("inconsistent archive evidence")
            r = dict(r, supplement=method)
        result.append(r)
    if index:
        raise ValueError("archive check without an open report")
    return result


def adjudicate(records):
    by_id = defaultdict(list)
    for r in records:
        by_id[r["i"]].append(r)
    result = []
    for i, group in by_id.items():
        first = group[0]
        if not (len(group) == first["shared"] and first["primary"] and
                sum(r["primary"] for r in group) == 1 and
                all(r["j"] == first["j"] and r["equal"] == first["equal"] for r in group)):
            raise ValueError(("inconsistent bundle", i))
        proofs = [support(r) for r in group]
        verified = sum(bool(k) for k, _ in proofs)
        primary, hold = proofs[0]
        if not first["equal"]:
            hold = "overlap" if verified else "unequal"
        elif verified and verified != len(group):
            hold = "member"
        elif verified == len(group):
            hold = ""
        result.append(dict(
            i=i, j=first["j"], source=first["source"], number=first["number"],
            primary=primary, hold=hold, shared=len(group), verified=verified,
            sampled=sum(bool(max(r["others"])) for r in group),
            concurrent=sum(bool(max(r["other_minute_hits"])) for r in group),
            outside=sum(bool(max(r["outside_minute_hits"])) for r in group),
            whole=sum(bool(max(r["outside_full_minute"])) for r in group),
            clock=all(r["clock"] for r in group), day=all(r["day"] for r in group),
            length=first.get("note_run", first["block"]), terms=first["terms"], kind=first["kind"], codec=first["codec"],
        ))
    return result
