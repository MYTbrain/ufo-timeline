"""Exercise export boundary handling with synthetic text and adversarial examples."""
import pytest

from scripts.apply_account_boundaries import distance
from scripts.verify_nuforc_republications import body, compare, normalize, timestamp


TEXT = "early " + " ".join(f"example{n}" for n in range(36))


def test_heading_is_native_specific_and_must_be_at_the_boundary():
    title = "NUFORC UFO Sighting 8532"
    assert body(title + TEXT, "8532") == TEXT
    assert not body(title + TEXT, "8543")
    assert not body("before " + title + TEXT, "8532")
    assert not body(title + TEXT + title, "8532")
    assert compare(TEXT, TEXT) == ("heading", -1, "none")
    assert compare(TEXT, normalize(TEXT.replace(" ", "  "))) == ("heading", -1, "none")


@pytest.mark.parametrize("offset", [1, 89, 134, 150])
def test_only_one_glued_boundary_is_eligible(offset):
    separated = TEXT[:offset] + " " + TEXT[offset:]
    assert separated == normalize(separated)
    assert compare(TEXT, separated + " shape light") == ("title_break", offset, "shape")
    assert compare(TEXT, separated[:190] + " " + separated[190:])[0] == "different_text"
    assert compare(TEXT, TEXT[:151] + " " + TEXT[151:])[0] == "different_text"


@pytest.mark.parametrize("copy,reason", [
    ("", "no_copy_text"),
    (TEXT[:-1], "different_text"),
    ("before " + TEXT, "different_text"),
    (TEXT + " extra account", "unverified_suffix"),
    (TEXT + "z", "different_text"),
    (TEXT + " shaped object", "unverified_suffix"),
    (TEXT.replace("example3 ", "example6 "), "different_text"),
])
def test_fail_closed_on_partial_or_unexplained_text(copy, reason):
    assert compare(TEXT, copy)[0] == reason


def test_text_evidence_minima_and_explained_suffix():
    for short in (" ".join(str(k) for k in range(31)), "again " * 50):
        assert compare(short, short)[0] == "insufficient_text"
    assert normalize("  WÉST&amp;EAST - ﬂat ") == "wést east flat"
    for kind in ("shape", "duration", "nuforc note", "nuforc notes", "characteristics"):
        assert compare(TEXT, TEXT + " " + kind + " extra") == ("heading", -1, kind)


def test_recorded_time_does_not_fill_missing_fields():
    assert timestamp("1987-08-01 22:00 Local - Approximate") == "1987-08-01T22:00"
    assert timestamp("1987-08-01 22:00:00") == "1987-08-01T22:00"
    assert timestamp("1987-08-01 22:01:00") != timestamp("1987-08-01 22:00:00")
    for invalid in ("", "1987-08-01", "1987-08-32 12:00", "0000-01-01 00:00", "1987-08-01 24:00"):
        assert timestamp(invalid) == ""


def test_marker_distance_uses_great_circle_and_preserves_missing_points():
    zero = {"lat": 0, "lon": 0}
    assert distance(zero, {}) is None
    assert distance(zero, zero) == 0
    assert 111 < distance(zero, {"lat": 1, "lon": 0}) < 112
    assert 22 < distance({"lat": 0, "lon": -179.9}, {"lat": 0, "lon": 179.9}) < 23
