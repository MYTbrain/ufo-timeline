"""Local-only invariants for the catalog-integrity projection and importer."""
import gzip
import hashlib
import json
from pathlib import Path

import pytest

from scripts.build_integrity_packets import calendar_key, checked
from scripts.verify_catalog_sources import anomalies

ROOT = Path(__file__).resolve().parents[1]
V2 = ROOT / "data" / "analysis_v2"
CROSS = ROOT / "data" / "trace_intersection_feasibility_v1"


def test_source_boundaries_and_embedded_numbers():
    row = ["121"] + [""] * 17
    row[16] = "NUFORC UFO Sighting 1213 lights"
    assert anomalies("nuforcpy.csv", 22, row, 18) == []
    row[17] = "NUFORC UFO Sighting 1213"
    assert anomalies("nuforcpy.csv", 22, row, 18) == ["conflicting_report_number"]
    row[16:18] = ['"176121', "2023-05-01"]
    row.extend(["NUFORC UFO Sighting 176121"] + [""] * 15)
    row[0] = "176120"
    for replay in [False, True]:
        assert set(anomalies("nuforcpy.csv", 144555, row, 18, replay)) == {
            "unexpected_width", "missing_record_boundary", "conflicting_report_number"
        }
    assert anomalies("ufocat.csv", 99, ["a", "b"], 3) == ["unexpected_width"]


def test_interval_calendar_and_input_guards(tmp_path):
    assert calendar_key("0000-02-29") == "0000-02-29"
    assert calendar_key("0001-01-01") == "0001-01-01"
    for invalid in ["1900-02-29", "1962-06-31", "1962-07", "0000-12-32"]:
        with pytest.raises(ValueError):
            calendar_key(invalid)
    data = b"controlled\n"
    f = tmp_path / "packet.gz"
    f.write_bytes(gzip.compress(data))
    assert checked(f, hashlib.sha256(data).hexdigest(), compressed=True) == data
    with pytest.raises(ValueError, match="Input changed"):
        checked(f, "0" * 64, compressed=True)


def load_artifact(item):
    encoded = (V2 / item["gzipFile"]).read_bytes()
    assert len(encoded) == item["gzipBytes"]
    assert hashlib.sha256(encoded).hexdigest() == item["gzipSha256"]
    decoded = gzip.decompress(encoded)
    assert len(decoded) == item["bytes"]
    assert hashlib.sha256(decoded).hexdigest() == item["sha256"]
    rows = json.loads(decoded)
    assert len(rows) == item["rowCount"]
    fields = [item["rowSchema"].index(k) for k in item["rowOrdering"]["keyFields"]]
    keys = [tuple(r[i] for i in fields) for r in rows]
    assert sorted(set(keys)) == keys
    return rows


def test_reviewed_projection_and_crossings_share_a_population():
    manifest = json.loads((V2 / "manifest.json").read_bytes())
    review = manifest["catalogReview"]
    assert review["rule"] == "all_source_coordinates_6dp_lt10_v1"
    assert review["indexed"] == 595356 and review["displayOnly"] == 4677
    assert review["reviewedPlaceReferences"] == 4676
    for name, key in [("catalog_dates", "dateSha256"), ("catalog_accounts", "accountSha256")]:
        decoded = gzip.decompress((ROOT / (name + ".json.gz")).read_bytes())
        assert hashlib.sha256(decoded).hexdigest() == review[key]
    subset = {k: load_artifact(d) for k, d in manifest["artifacts"].items() if d["file"].startswith("./")}
    assert len(subset) == 6
    craft = {r[0]: r for r in subset["ufoSpatialPoints"]}
    formation = {r[0]: r for r in subset["ufoConfigurationPoints"]}
    assert len(craft) == 28885 and len(formation) == 908 and not craft.keys() & formation.keys()
    points = {**craft, **formation}
    assert 2681305045272129 not in points
    assert all(1 <= row[11] < 10 for row in craft.values())
    assert all(1 <= row[12] < 10 for row in formation.values())
    dates = json.loads(gzip.decompress((ROOT / "catalog_dates.json.gz").read_bytes()))
    assert not set(points).intersection(r[0] for r in dates["decisions"] + dates["countries"])
    review_ids = set(dates["review"]["disputed"]) | {r[0] for r in dates["review"]["places"]}
    for rule in ("groups", "chronology"):
        review_ids.update(r[0] for r in dates["review"][rule] if r[7] not in ("", "preserve", "retain"))
    assert not set(points).intersection(review_ids)
    accounts = json.loads(gzip.decompress((ROOT / "catalog_accounts.json.gz").read_bytes()))
    assert not set(points).intersection(i for a in accounts["pairs"] if a[2] & 1 for i in a[:2])
    craft_pairs = subset["ufoPointNeighbors"]
    assert len(craft_pairs) == 34808
    assert sum(r[2] <= 2500 and abs(r[3]) <= 7 for r in craft_pairs) == 5534
    for a, b, *_ in craft_pairs:
        assert a in craft and b in craft and a != b
    for a, b, *_ in subset["ufoConfigurationNeighbors"]:
        assert a in points and b in points and (a in formation or b in formation)
    windows = subset["contextUfoNeighbors"]
    assert len({(r[0], r[1], r[2], r[20]) for r in windows}) == 3993 * 5
    assert all(r[5] is None or r[5] in craft for r in windows)
    cross = json.loads((CROSS / "manifest.json").read_bytes())
    assert review == cross["review"]
    for name, item in cross["artifacts"].items():
        raw = (CROSS / item["file"]).read_bytes()
        assert len(raw) == item["bytes"] and hashlib.sha256(raw).hexdigest() == item["sha256"]
        payload = json.loads(raw)
        assert payload["review"]["priorDateExclusions"] == 323
        assert payload["review"]["priorConnectorsRemoved"] == 969
        assert payload["review"]["version"] == review["version"]
        connectors = payload["connectorRecords"]
        assert len(connectors) == 5023
        for i, (index, a, b, start, end, *_) in enumerate(connectors):
            assert index == i and sorted((craft[a][3], craft[b][3])) == [start, end]
        crossings = payload["crossingRecords"]
        assert len(crossings) == {"buffer1": 1679, "buffer5": 274}[name]
        for _, _, a, b, *_ in crossings:
            assert 0 <= a < len(connectors) and 0 <= b < len(connectors) and a != b


def test_release_build_stops_on_malformed_or_changed_inputs(tmp_path, monkeypatch):
    from scripts import build_integrity_packets as build
    from scripts import verify_catalog_sources as gate

    name = "ufocat.csv"
    path = tmp_path / name
    path.write_bytes(b"key,day\n1,1962-07\n")
    pin = {"header": gate.row_digest(["key", "day"]), "columns": 2, "records": 1,
           "sha256": hashlib.sha256(path.read_bytes()).hexdigest()}
    monkeypatch.setitem(gate.PINS, "pins", {name: pin})
    build.validate_sources(tmp_path, False)
    path.write_bytes(b"key,day\n1,1962-08\n")
    with pytest.raises(ValueError, match="file_digest"):
        build.validate_sources(tmp_path, True)
    # A matching file digest alone never authorizes a broken record.
    path.write_bytes(b"key,day\n1,1962-07,overflow\n")
    pin["sha256"] = hashlib.sha256(path.read_bytes()).hexdigest()
    for reviewed in (False, True):
        with pytest.raises(ValueError, match="unexpected_width"):
            build.validate_sources(tmp_path, reviewed)
