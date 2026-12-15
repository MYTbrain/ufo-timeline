"""Retain date uncertainty independently of evidence for a republication."""
from calendar import monthrange
from datetime import date

LABELS = {
    "qualified_member": "NUFORC marks the primary date as approximate. Another numbered report in this group supplies the displayed day. It does not make the NUFORC date exact.",
    "approximate_clock": "NUFORC marks the date as approximate. The publications also disagree about the time. Both original fields remain available.",
    "owensville": "NUFORC 116912 shows 1907 as the entered value. The account does not establish June 30. Both publications are indexed by year.",
    "meeting_lake": "NUFORC 54559 reports several occasions in late 1914. The September 15 estimate does not establish a day. Only the year is retained.",
    "vegas": "NUFORC 12130 gives 1978 and an early morning time in the original entry. The June 1 estimate does not establish an occurrence day.",
    "month_first": "MUFON supplies a month, with a zero day. The first of the month in UPDB is a placeholder.",
    "year_first": "MUFON supplies a year, with zero month and day. January 1 in UPDB is a placeholder.",
    "filed_only": "MUFON gives no occurrence date. UPDB repeats the date submitted. No sighting day is established.",
    "unknown_year": "The direct MUFON year is missing. The copy supplies a year that the source does not establish.",
    "unknown_month": "The direct MUFON month is missing. The January date in the copy cannot establish a day.",
    "group_month": "The direct source supplies only a month. Additional catalog entries share its first-day label without an independently established day.",
    "group_year": "The direct source supplies only a year. Additional catalog entries share a January 1 label without an independently established day.",
    "group_filing": "The direct occurrence date is missing. The grouped copies do not independently establish a day beyond the filing date.",
    "other_day": "Another numbered report in this group supplies the displayed day. It does not establish a day for the incomplete source.",
    "estimate": "The direct account qualifies the occurrence date as approximate. The displayed value is an estimate.",
    "epoch_conflict": "January 1 values in 1900 and 1970 contradict one another. No occurrence day is established.",
    "clock_conflict": "The two publications give different clock times. Both raw times are retained and neither is used for timing analysis.",
    "reported_year": "The direct NUFORC header is approximate and the UPDB date is a placeholder. The account supports the year only.",
    "season_conflict": "NUFORC 18233 is dated approximately June, but the account says fall. Only the year 1968 is retained.",
    "prior_withheld": "The direct date was already withheld after source review. The same date in the copy is not independent evidence.",
    "month_filed": "MUFON 120760 gives June 2017 without a day. UPDB uses the February 2022 filing date.",
    "new_year": "MUFON 105725 describes January 1 in the account. January 20 is the date of the update and filing.",
    "filing_day": "UPDB uses the filing date. The direct MUFON occurrence field supplies the preceding day. The entered midnight is not used as a clock reading.",
    "month_conflict": "MUFON 118630 has an October header but the account mentions November, as in the copy. Both possible dates are retained.",
    "dated_addendum": "NUFORC 165546 gives June 27, 2013 in the direct header and the addendum. UPDB shifts the year to 2014.",
}


def require(value, label):
    if not value:
        raise ValueError(label)


def period(token, unit):
    month = 1 if unit == "year" else int(token[5:7])
    year = int(token[:4])
    start = date(year, month, 1)
    end = date(year, 12, 31) if unit == "year" else date(year, month, monthrange(year, month)[1])
    return [start.isoformat(), end.isoformat()]


def middle(days):
    a, b = map(date.fromisoformat, days)
    return date.fromordinal((a.toordinal()+b.toordinal())//2).isoformat()


def schedule(primary, rows, effective, groups, qualifiers):
    """Guards reference the current projection, including preceding source reviews."""
    changes = {}

    def add(idx, reason, action, days=(), pivot=None):
        orig = rows[idx]
        if pivot is None:
            pivot = days[0] if days else ""
        require(idx not in changes and reason in LABELS, ("calendar key", idx))
        changes[idx] = [idx, orig["src"], orig["k"], orig["j"], orig["day"], orig["precision"],
                        reason, action, list(days), i, pivot]

    def match_period(idx, unit, reason):
        days = period(a["date_iso"], unit)
        require(days == [a["date_iso"], a["end_date_iso"]], ("source precision", i))
        add(idx, reason, unit, days, a["sort_date_iso"])

    def inherit():
        if status == "filing":
            add(j, "filed_only", "hold")
        else:
            match_period(j, status, status+"_first")

    for entry in primary:
        i, j, s, n = entry["i"], entry["j"], entry["source"], entry["number"]
        a, b = effective[str(i)], effective[str(j)]
        direct, copied = a["date_precision"], b["date_precision"]
        status = entry["status"]
        raw, other = a.get("date_raw") or "", b.get("date_raw") or ""
        if status in {"month", "year", "filing"}:
            require(s == "mufon" and copied == "exact_day" and
                    direct == ("unknown" if status == "filing" else status), ("unexpected precision", i))
            if status != "filing":
                require(raw.endswith("-00") and other == a["date_iso"], ("unexpected first", i))
            case = groups.get(str(i))
            if not case:
                require(len(rows[j]["provs"]) == 1, ("mixed copy", j))
                inherit()
            elif case["rule"] == "same_precision":
                inherit()
            elif any(m[7] == "same" and m[6] == other for m in case["others"]):
                add(j, "other_day", "preserve")
            elif status == "filing":
                add(j, "group_filing", "hold")
            else:
                match_period(j, status, "group_"+status)
            continue
        if s == "mufon":
            if n == "120760":
                require(raw == "2017-06-00" and other == "2022-02-08", "June")
                match_period(j, "month", "month_filed")
            elif n == "105725":
                require((raw, other) == ("2020-01-01", "2020-01-20"), "Hawaii")
                add(j, "new_year", "text", [raw])
            elif n in {"109147", "121458"}:
                require((date.fromisoformat(other) - date.fromisoformat(raw)).days == 1, "filing")
                add(j, "filing_day", "text", [raw])
                add(i, "filing_day", "clock")
            elif n == "118630":
                require((raw, other) == ("2019-10-21", "2019-11-21"), "November")
                for k in i, j:
                    add(k, "month_conflict", "alternatives", [raw, other])
            elif direct == "unknown" and copied == "exact_day":
                if n == "30468":
                    require(a["review"] == "unverified_source_date", "missing source")
                    add(j, "prior_withheld", "hold")
                elif raw.startswith("0000-"):
                    add(j, "unknown_year", "hold")
                else:
                    require(raw[4:8] == "-00-" and other == raw.replace("-00-", "-01-"), ("missing month", i))
                    add(j, "unknown_month", "hold")
        else:
            if str(i) in qualifiers:
                copy_id, num, day, left, right = qualifiers[str(i)]
                require((copy_id, num, day) == (j, n, a["date_iso"]) and b["date_iso"] == day,
                        ("header and evidence", i))
                for ident, (choice, support) in ((i, left), (j, right)):
                    if choice == "cleared":
                        require(effective[str(ident)].get("review") == "reviewed_source_day", ("prior evidence", ident))
                    elif choice == "entered_year":
                        bounds = period(day, "year")
                        reason = {"116912": "owensville", "54559": "meeting_lake", "12130": "vegas"}[n]
                        add(ident, reason, "year", bounds, middle(bounds))
                    elif choice == "other":
                        require(any(t[-1] == "other_day" for t in support), ("member date", ident))
                        add(ident, "qualified_member", "preserve")
                    else:
                        require(choice == "estimate" and "approximate" in a["time_raw"].lower(),
                                ("raw qualifier", ident))
                        rule = "estimate" if entry["clock"] else "approximate_clock"
                        add(ident, rule, "estimate", [day])
                continue
            if n == "165546":
                require(raw == "2013-06-27" and other == "2014-06-27", "addendum")
                add(j, "dated_addendum", "text", [raw])
            elif n in {"10085", "13010"}:
                require(copied == "year" and other == "1900-01-01" and raw[:4] == b["date_iso"][:4], "year")
                add(i, "reported_year", "year", period(raw, "year"), b["sort_date_iso"])
            elif n == "18233":
                require(raw == other == "1968-06-01", "fall")
                bounds = period(raw, "year")
                for k in i, j:
                    add(k, "season_conflict", "year", bounds, middle(bounds))
            elif status == "epoch" and direct == "approximate" and copied == "unknown":
                require(raw == "1970-01-01" and other == "1900-01-01", "epoch")
                add(i, "epoch_conflict", "hold")

        if i not in changes and direct == "approximate" and copied in {"exact_day", "approximate"} and raw == other:
            if not a.get("end_date_iso") or copied == "exact_day":
                add(i, "estimate", "estimate", [raw])
            if copied == "exact_day":
                add(j, "estimate", "estimate", [raw])
        if status == "same" and not entry["clock"]:
            for k in i, j:
                if k not in changes:
                    add(k, "clock_conflict", "clock")
    return sorted(changes.values())


def projected(row, change):
    """Effective window for proving count-once filter equivalence."""
    old = (row["date_precision"], row.get("sort_date_iso") or "", row.get("date_iso") or "",
           row.get("end_date_iso") or "", row.get("intervals") or [])
    if not change or change[7] in {"preserve", "clock"}:
        return old
    action, days, pivot = change[7], change[8], change[10]
    if action == "text":
        return "exact_day", pivot, pivot, "", []
    if action == "hold":
        return "unknown", "", "", "", []
    if action == "alternatives":
        return "range", pivot, days[0], days[-1], [[x, x] for x in days]
    if action == "estimate":
        return "approximate", pivot, pivot, pivot, []
    require(action in {"month", "year"}, action)
    return action, pivot, days[0], days[-1], []
