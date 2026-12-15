"""Synthetic source comparisons. No personal testimony or archive files."""
import pytest

from scripts.republication_archive import corroborate, characteristic_sequence, stream
from scripts.republication_chronology import period, projected
from scripts.republication_decisions import adjudicate, corroborated, support
from scripts.republication_evidence import (
    alignment, damage_trace, direct_body, evidence, footer, inspect_fields, minute, recover
)
from scripts.republication_qualifiers import decision, year_form
from scripts.verify_republication_sources import archive_key, comparisons, timing


TEXT = " ".join("sample"+str(i) for i in range(32))


def source(number="513", direct=None, copy=None):
    return dict(s="nuforc", n=number, obs=" 2022-03-01 12:05 Local", place="Testtown, GA, USA",
                short="", a="NUFORC UFO Sighting " + number + (TEXT if direct is None else direct),
                up="2022-03-01 12:05:00", city="Testtown", b=TEXT if copy is None else copy)


def controlled(row, meta=("", "", "", "")):
    r = evidence(row, meta)
    hit = int(bool(r.pop("anchor")))
    r.update(found=[hit,hit], others=[0,0], family_others=[0,0], other_complete=[0,0],
             other_minute_hits=[0,0], outside_minute_hits=[0,0], outside_full_minute=[0,0],
             city_minute_counts=[1,1], minute_counts=[1,1], anchor_sha256="test" if hit else "",
             i=1, j=2, shared=1, primary=True, equal=True, status="same")
    inspect_fields(r,row,meta)
    return r


def test_export_fields_are_scoped():
    assert archive_key("phenomenainon_updb", {"name":" NUFORC","source_id":"S513"}) == ("nuforc","513")
    assert direct_body("nuforc","513","","NUFORC UFO Sighting 413"+TEXT) == ""
    assert direct_body("nuforc","513","","NUFORC UFO Sighting 513"+TEXT+"NUFORC UFO Sighting 514") == ""
    assert direct_body("mufon","1","short",r"A\, B\nC") == "short\n\nA, B\nC"
    body, tags = footer("Shape: in a sentence\nA new paragraph\nShape: Disk\nDuration: 10 s")
    assert body == "Shape: in a sentence\nA new paragraph"
    assert tags == {"shape":"Disk","duration":"10 s"}
    assert support(controlled(source())) == ("verbatim","")
    assert support(controlled(source(copy=TEXT.replace(" ","")))) == ("separator","")
    assert not support(controlled(source(copy=" ".join(reversed(TEXT.split())))))[0]


def test_codec_checks_never_reconstruct_missing_text():
    mixed = "café".encode("utf8").decode("cp437")
    assert recover(mixed) == ("café","cp437")
    assert recover("�") == ("�","")
    assert alignment("a�b","a1b","mufon")[0] == "substitution"
    assert alignment("a�b","a2b","mufon")[0] != "substitution"
    assert damage_trace(("a��b"*30),("aéb"*30))
    assert not damage_trace(("a��b"*30),("aéb"*29)+"xéb")
    assert not damage_trace("�"*300,"1"*300)


def test_matching_numbers_and_boilerplate_are_insufficient():
    empty = controlled(source(direct="",copy=""))
    assert support(empty) == ("","missing")
    blank = dict(source(),s="mufon",a="[MISSING DATA]",b="{abc}\n\n[MISSING DATA]",short="{abc}")
    assert not support(controlled(blank))[0]
    node = controlled(source(direct="MADAR Node 59",copy="MADAR Node 59"))
    assert support(node) == ("sensor","")
    assert not support(dict(node,city_minute_counts=[2,2],minute_counts=[2,2]))[0]
    assert not support(dict(node,clock=False))[0]
    note = "No further details about this report were supplied."
    editorial = controlled(source(direct="",copy=f"((NUFORC Note: {note}))\nShape: Disk"),("Disk","","",note))
    assert support(editorial) == ("editor","")
    assert not support(dict(editorial,city=False,city_stem=False,others=[5,12]))[0]
    assert not support(dict(controlled(source()),found=[1,0]))[0]


def test_metadata_only_requires_distinct_fields_and_unique_minute_in_town():
    row = controlled(source(direct="",copy="Shape: Disk\nDuration: 14 s"),("Disk","14 s","",""))
    assert support(row) == ("attributes","")
    for bad in [dict(day=False),dict(city=False),dict(specific=False),dict(city_minute_counts=[2,1])]:
        assert not support({**row,**bad})[0]


def test_missing_or_additional_bundle_members_never_collapse():
    first = controlled(source())
    assert adjudicate([dict(first,equal=False)])[0]["hold"] == "overlap"
    a = dict(first,shared=2)
    b = dict(first,number="514",primary=False,shared=2)
    assert adjudicate([a,b])[0]["hold"] == ""
    assert adjudicate([a,dict(b,found=[0,0])])[0]["hold"] == "member"
    with pytest.raises(ValueError):
        adjudicate([a])
    with pytest.raises(ValueError):
        adjudicate([a,dict(b,j=3)])


def test_only_the_paired_primary_keys_can_enter_the_review():
    a = dict(src="mufon",links=[1,2],row=2,native="51",provs=[("mufon",2,"51","")])
    b = dict(src="phenomenainon_updb",links=[1,2],row=3,native="61",provs=[("phenomenainon_updb",3,"61","")])
    text = {("mufon",2):{"No":"51"}, ("phenomenainon_updb",3):{"name":"MUFON","source_id":"52"}}
    with pytest.raises(ValueError,match="primary"):
        list(comparisons([[1,2]],{"1":a,"2":b},text))


def test_filing_defaults_and_zero_components_are_not_days():
    assert minute("mufon",r"1984-02-00\n12:05AM") == ("1984-02-00","00:05")
    assert minute("mufon","12:05PM") == ("","12:05")
    assert timing("mufon","12:05PM","2020-01-02 12:05","2020-01-02") == "filing"
    assert timing("mufon",r"1984-02-00\n1:05PM","1984-02-01 13:05","") == "month"
    assert timing("mufon",r"1984-00-00\n1:05PM","1984-01-01 13:05","") == "year"
    assert timing("nuforc","1970-01-01 00:00 Local","1900-01-01 00:00","") == "epoch"
    assert period("1984-02-01","month") == ["1984-02-01","1984-02-29"]
    days = ["2020-01-01","2020-03-01"]
    record = {"date_precision":"exact_day","sort_date_iso":days[0]}
    change = [0]*7+["alternatives",days,1,days[0]]
    assert projected(record,change)[-1] == [[days[0],days[0]],[days[1],days[1]]]

def test_archive_rejects_changed_input_and_unmatched_claims(tmp_path):
    changed = tmp_path / "unreviewed.sql.gz"
    changed.write_bytes(b"unreviewed")
    with pytest.raises(ValueError, match="changed"):
        list(stream(changed))
    r = controlled(source(direct="", copy=""))
    with pytest.raises(ValueError, match="incomplete"):
        corroborated([r], {"members":[]})
    entry = ["nuforc","513",1,2,"details",True,False,False,True,"regional"]
    with pytest.raises(ValueError, match="inconsistent"):
        corroborated([r], {"members":[entry]})
    with pytest.raises(ValueError, match="repeated"):
        corroborated([r], {"members":[entry,entry]})


def test_archive_requires_the_same_numbered_instrument_and_timestamp():
    node = dict(source(direct="MADAR Event # 91", copy="MADAR Event # 91"), place=" , -, USA",
                city="", country="US", duration="", features="")
    sql = dict(ref=True, moment=node["up"], detail="3/1/22 12:05", location=["","","US"],
               unique_place=True,unique_time=True,body="MADAR Event # 91")
    r = controlled(node)
    assert not support(r)[0]
    assert corroborate(r,node,sql) == "instrument"
    for bad in (dict(ref=False),dict(unique_time=False),dict(moment="2022-03-01 13:05:00"),
                dict(body="MADAR Event # 92"),dict(detail="3/1/22 11:05")):
        assert not corroborate(r,node,{**sql,**bad})
    assert not corroborate({**r,"outside_full_minute":[1,1]},node,sql)


def test_archived_state_and_town_are_required_for_short_mufon_text():
    m = dict(source(), s="mufon", obs=r"2022-03-01\n12:05PM", place=r"Testtown\, GA\, US", short="Two blue lights",
             country="US", copy_id="101", a="", b="Two blue lights\n\n")
    r = controlled(m)
    sql = dict(ref=True, moment=m["up"], detail="2022-03-0112:05PM", location=["TESTTOWN","GEORGIA","US"],
               unique_place=True, unique_time=True, seq="101",file=False,body=m["b"])
    assert not support(r)[0]
    assert corroborate(r,m,sql)=="locality"
    for bad in (dict(location=["TESTTOWN","OHIO","US"]),dict(seq="102"),dict(body="Other words"),
                dict(location=["ANOTHER TOWN","GEORGIA","US"]),dict(unique_place=False)):
        assert not corroborate(r,m,{**sql,**bad})
    assert not corroborate(r,{**m,"country":"CA"},sql)
    assert not corroborate({**r,"others":[1,1]},m,sql)


def test_archive_form_checks_ignore_misplaced_footer_fields():
    raw = dict(features="Lights on object, Left a trail",
               b="Characteristics: There were lights on the object, The object left a trail")
    assert characteristic_sequence(raw)
    assert not characteristic_sequence({**raw,"b":raw["b"].replace("Characteristics","Duration")})
    assert not characteristic_sequence({**raw,"features":"Lights on object"})
    assert not characteristic_sequence({**raw,"features":"Lights on object, Changed Color"})
    short = dict(source(direct="Circle",copy="Circle\nShape: Circle\nDuration: 3 seconds"),
                 duration="3 seconds",features="",country="US")
    sql = dict(ref=True, moment=short["up"], detail="3/1/22 12:05", location=["TESTTOWN","GEORGIA","US"],
               unique_place=True,unique_time=True,body="Circle")
    r = controlled(short,("Circle","3 seconds","",""))
    assert not support(r)[0]
    assert corroborate(r,short,sql) == "details"
    assert not corroborate({**r,"duration":False},short,sql)
    assert not corroborate(r,{**short,"duration":"North"},sql)

def test_direct_qualifier_defers_to_reviewed_source_day_or_supported_member():
    assert decision("2000-09-01", False, None, False) == "estimate"
    assert decision("2000-09-01", False, None, True) == "cleared"
    assert decision("2000-09-01", True, None, False) == "other"
    assert decision("1907-06-30", False, year_form("116912"), False) == "entered_year"
    with pytest.raises(ValueError):
        decision("2007-06-30", False, year_form("116912"), False)
