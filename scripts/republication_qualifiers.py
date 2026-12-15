"""Check NUFORC's original occurrence qualifier on both sides of this queue.

The CSV parser separates the time from the date before processing precision.
Consequently, the suffix "Local - Approximate" survives in time_raw even when
the date initially looks exact. Check the primary field, approved follow-ups
and other identifiers in the group before propagating the qualifier.
"""
from collections import Counter, defaultdict
from datetime import date
import re

if __package__:
    from .republication_evidence import minute
else:
    from republication_evidence import minute


def year_form(number):
    # The currently published form also gives the year as entered. Neither
    # the entered value nor the report establishes the catalog month and day.
    return {"116912": "1907", "54559": "1914", "12130": "1978"}.get(number)


def decision(when, exact_support, source_year, cleared):
    if cleared:
        return "cleared"
    if exact_support:
        return "other"
    if source_year:
        if not when.startswith(source_year + "-"):
            raise ValueError("entered year mismatch")
        return "entered_year"
    return "estimate"


def qualify(archive, members, records, effective):
    selected = []
    for r in records:
        if not r["primary"] or r["source"] != "nuforc":
            continue
        x, y = (effective[str(r[k])] for k in ("i", "j"))
        if x["date_precision"] != "exact_day":
            continue
        if "approximate" in x["time_raw"].lower() or year_form(r["number"]):
            if r["number"] in {"10085","13010"} and y["date_precision"] == "year":
                # The chronology pass already reconciles these with the source year.
                continue
            if y["date_precision"] != "exact_day" or y["date_iso"] != x["date_iso"]:
                raise ValueError("unexpected copy precision")
            selected.append(r)

    # Follow each UPDB member back to its named source, even if the member
    # appears on only one side of this pair.
    wanted = defaultdict(set)
    for r in selected:
        for idx in r["i"], r["j"]:
            for src, row, *_ in members[str(idx)]["provs"]:
                wanted[src].add(row)
    copies, fields, counts = {}, {}, Counter()
    for n, raw in archive("phenomenainon_updb"):
        if n not in wanted["phenomenainon_updb"]:
            continue
        key = raw["name"].strip().casefold(), raw["source_id"].strip().lstrip("Ss")
        copies[n] = key
        if key[0] in ("mufon", "nuforc"):
            fields[key] = None
    for src in ("mufon", "nuforc"):
        for n, raw in archive(src):
            key = src, raw["No"].strip()
            if key not in fields and n not in wanted[src]:
                continue
            counts[key] += 1
            value = raw["Occurred" if src == "nuforc" else "Date/Time of Event"]
            day = minute(src, value)[0]
            try:
                date.fromisoformat(day)
            except ValueError:
                day = ""
            fields[key] = (n, value.strip(), day, "approximate" in value.casefold())
    unavailable = {k for k, v in fields.items() if v is None}
    if unavailable != {("mufon", "103653")} or any(counts[k] > 1 for k in fields):
        raise ValueError("unexpected secondary date coverage")
    ufocat = {}
    for n, raw in archive("ufocat"):
        if n in wanted["ufocat"]:
            if raw["SOURCE"] != "UFOReportCtr" and raw["ISOURCE"] != "NUFORC":
                raise ValueError("unchecked UFOCAT reference")
            ufocat[n] = raw["PRN"]

    results = {}
    for r in selected:
        i, j, num = r["i"], r["j"], r["number"]
        primary = "nuforc", num
        row, field, day, marked = fields[primary]
        given = year_form(num)
        direct = effective[str(i)]
        if (members[str(i)]["row"] != row or
                field != direct["date_raw"] + " " + direct["time_raw"] or not (marked or given)):
            raise ValueError(("qualifier source", i))
        if marked and not re.fullmatch(r"\d{4}-\d\d-\d\d \d\d:\d\d Local - Approximate", field):
            raise ValueError("unrecognized qualifier")
        cleared = direct.get("review") == "reviewed_source_day"
        when = direct["date_iso"]
        if not cleared and when != day:
            raise ValueError("unexpected catalog day")
        sides = []
        for ident in (i, j):
            evidence = []
            for src, n, native, _ in members[str(ident)]["provs"]:
                if src == "ufocat":
                    if ufocat[n] != native:
                        raise ValueError("secondary reference")
                    evidence.append([src, native, n, "cites_nuforc"])
                    continue
                key = copies[n] if src == "phenomenainon_updb" else (src, native)
                if key == primary:
                    continue
                k, number = key
                if k in {"nids", "ufodna"} or key in unavailable:
                    evidence.append([k, number, n, "no_direct_date"])
                    continue
                rn, _, value, approximate = fields[key]
                if src != "phenomenainon_updb" and n != rn:
                    raise ValueError("secondary date locator")
                matches = value == when and not approximate
                evidence.append([k, number, rn, "other_day" if matches else "qualified_or_different"])
            good = any(x[-1] == "other_day" for x in evidence)
            sides.append([decision(when, good, given, cleared), evidence])
        results[str(i)] = [j, num, when, *sides]
    return results
