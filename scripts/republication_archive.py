"""Corroborate unresolved references with a separate, pinned UPDB export.

Read PostgreSQL COPY text as data. No SQL statements are run. The two UPDB
exports are related, so an archival URL generated from the same source number
is only a consistency check. Look for surviving structured information that
can actually discriminate a report. No names, file URLs or prose are output.
"""
from collections import Counter, defaultdict
from datetime import datetime
import gzip
import hashlib
import re

if __package__:
    from .republication_evidence import NOTE, clean, compact, content, direct_body, folded, footer, words
    from .republication_decisions import support
else:
    from republication_evidence import NOTE, clean, compact, content, direct_body, folded, footer, words
    from republication_decisions import support


DATABASE = "phenomenon.sql.gz"
DIGEST = "4d14cc91d6329fce861bacdcd99787655ffacbb666f353daba2b70a42cfc71d2"
REFERENCES = {
    "mufon": re.compile(r"https://mufoncms\.com/cgi-bin/report_handler\.pl\?req=view_long_desc&id=(\d+)&rnd="),
    "nuforc": re.compile(r"https://www\.nuforc\.org/webreports/reports/\d+/S(\d+)\.html"),
}
INSTRUMENT = re.compile(r"madar (?:event (?:no )?|node )[1-9]\d{0,3}")
REGIONS = {
    "US": dict(zip(
        ("AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY "
         "NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY").split(),
        ("Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|District of Columbia|Florida|"
         "Georgia|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|"
         "Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|"
         "New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|"
         "South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Washington|West Virginia|Wisconsin|Wyoming").split("|"),
        strict=True)),
    "CA": {
        "AB": "Alberta", "BC": "British Columbia", "MB": "Manitoba", "NB": "New Brunswick",
        "NL": "Newfoundland and Labrador", "NS": "Nova Scotia", "NT": "Northwest Territories",
        "NU": "Nunavut", "ON": "Ontario", "PE": "Prince Edward Island", "QC": "Quebec",
        "SK": "Saskatchewan", "YT": "Yukon",
    },
}
QUALIFIERS = {"uk england": "GB", "china": "CN", "south africa": "ZA", "croatia": "HR", "iran": "IR", "india": "IN"}


def stream(path):
    with path.open("rb") as f:
        if hashlib.file_digest(f, "sha256").hexdigest() != DIGEST:
            raise ValueError("UPDB database export changed")
    name = None
    with gzip.open(path, "rb") as f:
        for line in f:
            if line.startswith(b"COPY api."):
                name = line[9:].split(b" ")[0].decode("ascii")
            elif line.rstrip() == b"\\.":
                name = None
            elif name:
                yield name, line.rstrip(b"\r\n").decode("utf8").split("\t")


def decode(s):
    return re.sub(r"\\([ntr\\])", lambda m: {"n": "\n", "r": "\r", "t": "\t"}.get(m[1], "\\"), s)


def index(path, keys):
    locations, attachments, entries, links, references = {}, defaultdict(list), {}, defaultdict(list), {}
    at_place, at_time, coverage = Counter(), Counter(), Counter()
    sources = {"1": "mufon", "2": "nuforc"}
    for table, row in stream(path):
        coverage[table] += 1
        if table == "source" and row[0] in sources:
            if row[1].lower() != sources[row[0]]:
                raise ValueError("source table changed")
        if table == "location":
            locations[row[0]] = row[1:4]
        elif table == "report":
            seq, code, number, moment, body, place, detail = row
            if code not in sources:
                continue
            source = sources[code]
            at_place[source, moment, place] += 1
            at_time[source, moment] += 1
            key = source, number.removeprefix("S") if source == "nuforc" else number
            if key in keys:
                if key in entries:
                    raise ValueError("ambiguous archived report")
                entries[key] = (seq, moment, place, detail, decode(body))
        elif table == "report_reference":
            links[row[0]].append(row[1])
        elif table == "reference":
            if row[1].startswith(("https://mufoncms.com/", "https://www.nuforc.org/")):
                references[row[0]] = row[1]
        elif table == "attachment":
            m = re.fullmatch(r"https?://(?:www\.)?mufoncms\.com/(?:[^/]+/)*(\d+)_submitter_.+", row[1])
            attachments[row[2]].append(m[1] if m else None)

    result = {}
    for key, (seq, moment, place, detail, body) in entries.items():
        source, num = key
        ref = links[seq]
        match = REFERENCES[source].fullmatch(references.get(ref[0], "")) if len(ref) == 1 else None
        result[key] = dict(ref=bool(match and match[1] == num), seq=seq, moment=moment, detail=detail,
                           body=body, location=locations.get(place, [""]*3),
                           unique_place=at_place[source, moment, place] == 1,
                           unique_time=at_time[source, moment] == 1,
                           file=bool(attachments[seq] and set(attachments[seq]) == {num}))
    return result, dict(coverage)


def location(raw, sql):
    city, district, nation = sql["location"]
    direct = clean(raw["place"]).strip()
    parts = [s.strip() for s in direct.split(",")]
    if not city or not nation or nation != raw["country"].strip() or len(parts) < 2:
        return ""
    if nation in REGIONS:
        if len(parts) != 3 or not district or folded(city) != folded(parts[0]) or folded(city) != folded(raw["city"]):
            return ""
        cc = {"USA": "US", "Canada": "CA"}.get(parts[2], parts[2])
        name = REGIONS[nation].get(parts[1].upper(), "")
        return "regional" if nation == cc and folded(name) == folded(district) else ""
    match = re.fullmatch(r"(.+?)\s+\(([^()]+)\)", parts[0])
    if match and QUALIFIERS.get(folded(match[2])) == nation and folded(match[1]) == folded(raw["city"]):
        if folded(city) == folded(parts[0]):
            return "qualified"
    return ""


def date_detail(raw, sql):
    if sql["moment"] != raw["up"]:
        return False
    if raw["s"] == "mufon":
        return clean(raw["obs"]).replace("\n", "") == sql["detail"]
    day = datetime.strptime(raw["up"], "%Y-%m-%d %H:%M:%S")
    return sql["detail"] == f"{day.month}/{day.day}/{day:%y %H:%M}"


def characteristic_sequence(raw):
    # Only compare explicitly labelled characteristics, without guessing that
    # an unlabelled or misplaced field is a characteristic.
    labels = {
        "lights on object": "there were lights on the object",
        "left a trail": "the object left a trail",
        "emitted other objects": "the object emitted other objects",
        "emitted beams": "the object emitted beams",
        "changed color": "the object changed color",
        "aircraft nearby": "there were aircraft in the vicinity or aircraft chasing the object",
        "possible abduction": "this is a possible ufo abduction case",
        "missing time": "missing time was experienced",
    }
    direct = [x.strip().lower() for x in raw["features"].split(",")]
    copy = [x.strip().lower() for x in footer(raw["b"])[1].get("characteristics", "").split(",")]
    return len(set(direct)) >= 2 and [labels.get(k) for k in direct] == copy


def corroborate(r, raw, sql):
    """Only use the archive on cases still open after full-corpus comparison."""
    if not sql or not sql["ref"] or not r["day"] or not r["clock"] or not date_detail(raw, sql):
        return ""
    if r["source"] != raw["s"] or r["number"] != raw["n"]:
        raise ValueError("archive out of order")
    if not sql["unique_place"] or any(r["outside_full_minute"]):
        return ""
    specific_place = location(raw, sql)
    stamp = sql["unique_time"] and r["minute_counts"] == [1, 1]
    town = r["city"] and r["city_minute_counts"] == [1, 1]
    source = direct_body(raw["s"], raw["n"], raw["short"], raw["a"])
    if raw["s"] == "nuforc":
        text = words(source)
        sql_text = words(NOTE.sub(" ", sql["body"]))
        if text != sql_text and not (not text and sql_text == "anonymous" and
                                     compact(footer(raw["b"])[0]) == compact(sql["body"])):
            return ""
        if (stamp and r["kind"] == "verbatim" and INSTRUMENT.fullmatch(text)
                and r["found"] == [1, 1] and NOTE.sub("", sql["body"]).strip() == source.strip()):
            return "instrument"
        if not specific_place or not (town or stamp or specific_place == "qualified"):
            return ""
        precise = re.search(r"\b\d+(?:[ .,/-]+\d+)?\s*(?:h(?:ou)?rs?|hours?|min(?:ute)?s?|sec(?:ond)?s?)\b",
                            raw["duration"].lower())
        if (r["shape"] and characteristic_sequence(raw) and (r["kind"] == "verbatim" or
                not text and r["duration"] and precise and r["note"])):
            return "details"
        if not precise or not r["duration"]:
            return ""
        if r["specific"] and (not text or r["kind"] == "verbatim"):
            return "details"
        if (len(compact(source)) >= 14 and r["kind"] == "verbatim" and (stamp or specific_place == "qualified") and r["city_stem"]
                and not max(r["others"]) and r["found"] == [1, 1]):
            return "details"
        return ""
    if (not town or specific_place != "regional" or sql["seq"] != raw["copy_id"] or
            r["kind"] != "verbatim" or not r["anchor_sha256"] or r["found"] != [1, 1] or
            sql["body"].strip() != source.strip() or raw["b"].strip() != source.strip()):
        return ""
    text = content(source)
    if not text or re.search(
        r"\b(?:omitted|submitter|description|provided|missing|test|classified|attachment[s]?|"
        r"abduction case|unknown|redacted|no data|moved|above|below|url|see box)\b", text
    ):
        return ""
    if not max(r["others"]) and r["terms"] >= 3 and r["chars"] >= 12:
        return "locality"
    if (stamp and (sql["file"] or not max(r["others"]) and r["chars"] >= 12)
            and r["terms"] >= 2 and r["chars"] >= 10
            and raw["up"][11:16] != "00:00" and not any(r["other_minute_hits"])):
        return "locality"
    return ""


def assess(path, records, examples):
    """One compact result for each inconclusive member, including negative outcomes."""
    requested = {(v["source"], v["number"]) for v in records}
    if len(requested) != len(records):
        raise ValueError("duplicate archive key")
    sql, counts = index(path, requested)
    output, checked = [], Counter()
    for rec, (raw, _, _) in zip(records, examples, strict=True):
        key = rec["source"], rec["number"]
        if key != (raw["s"], raw["n"]):
            raise ValueError("archive key mismatch")
        row = sql.get(key)
        if row:
            checked["reference"] += int(row["ref"])
            checked["matchingDate"] += int(row["moment"][:10] == raw["up"][:10])
            checked["matchingTimestamp"] += int(row["moment"] == raw["up"])
            checked["matchedAttachmentNumber"] += int(row["file"])
        if not support(rec)[0]:
            method = corroborate(rec, raw, row)
            output.append([*key, rec["i"], rec["j"], method, bool(row), bool(row and row["ref"]),
                           bool(row and row["file"]), bool(row and date_detail(raw, row)), location(raw, row) if row else ""])
    return dict(tables=counts, sha256=DIGEST, available=len(sql), requested=len(records), checks=dict(checked),
                outcomes=dict(Counter(r[4] or "held" for r in output)), members=output)
