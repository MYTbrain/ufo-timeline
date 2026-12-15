from collections import Counter
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import parse_qs, urlsplit


ROOT = Path(__file__).resolve().parents[1]


class CaseShellParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.ids = Counter()
        self.elements = {}
        self.scripts = []

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        element_id = attributes.get("id")
        if element_id:
            self.ids[element_id] += 1
            self.elements[element_id] = (tag, attributes)
        if tag == "script" and attributes.get("src"):
            self.scripts.append(attributes["src"])


def load_shell():
    markup = (ROOT / "index.html").read_text(encoding="utf-8")
    parser = CaseShellParser()
    parser.feed(markup)
    return markup, parser


def test_case_picker_and_direction_controls_have_accessible_unique_targets():
    markup, parser = load_shell()
    assert not [element_id for element_id, count in parser.ids.items() if count != 1]
    for element_id in (
        "filter-famous-cases", "famous-case-search", "famous-case-search-status",
        "famous-case-availability-help", "area-direction-summary", "area-direction-summary-body",
        "results-famous-case-summary", "results-case-context",
    ):
        assert parser.ids[element_id] == 1
    assert markup.index('id="filter-flap-presets"') < markup.index('id="filter-famous-cases"')
    assert parser.elements["filter-famous-cases"][1]["aria-describedby"] == "famous-case-search-status famous-case-availability-help"
    assert parser.elements["famous-case-search"][1]["aria-controls"] == "filter-famous-cases"
    assert parser.elements["famous-case-search-status"][1]["role"] == "status"
    assert "hidden" in parser.elements["area-direction-summary"][1]


def test_full_case_context_has_a_dedicated_results_location():
    markup, parser = load_shell()
    summary = parser.elements["results-famous-case-summary"]
    assert summary[0] == "section"
    assert summary[1]["aria-label"] == "Selected famous case"
    assert "hidden" in summary[1]
    # The picker and results share one expandable details section, mounted
    # dynamically in the results pane so the case cannot appear twice.
    assert parser.ids["famous-case-details"] == 0
    app = (ROOT / "app.js").read_text(encoding="utf-8")
    assert "<details data-case-results-details>" in app
    assert "els.resultsFamousCaseSummary.hidden = !activeCase" in app
    assert "bindFamousCaseActions(els.resultsFamousCaseSummary)" in app
    assert (
        markup.index('id="results-pane-shell"')
        < markup.index('id="results-famous-case-summary"')
        < markup.index('id="results-case-context"')
        < markup.index('id="result-list"')
        < markup.index('id="expand-results-pane"')
    )


def test_case_direction_and_legend_dependencies_ship_before_the_app():
    _markup, parser = load_shell()
    script_paths = [urlsplit(src).path.removeprefix("./") for src in parser.scripts]
    expected = {
        "trace_neighborhood.js": "2026-10-08-corpus-timing-v3",
        "trace_direction_summary.js": "2026-10-30-compact-legend-v13",
        "legend_controls.js": "2026-10-06-legend-case-labels-v3",
        "famous_case_presets.js": "2026-11-29-famous-five",
        "famous_case_availability.js": "2026-10-30-case-availability-v11",
        "share_view.js": "2026-12-14.1",
        "catalog_integrity.js": "2026-12-14.3",
        "integrity_view.js": "2026-12-14.3",
    }
    for filename, token in expected.items():
        assert (ROOT / filename).is_file()
        assert script_paths.index(filename) < script_paths.index("app.js")
        assert f"./{filename}?v={token}" in parser.scripts
    app_urls = [urlsplit(src) for src in parser.scripts
                if urlsplit(src).path.removeprefix("./") == "app.js"]
    assert len(app_urls) == 1
    worker_source = (ROOT / "catalog_filter_worker.js").read_text(encoding="utf-8")
    worker_version = re.search(r'ANALYSIS_RUNTIME_CACHE_KEY\s*=\s*"([^"]+)"', worker_source)
    assert worker_version, "The worker declares its runtime cache version"
    assert worker_version.group(1) == "2026-12-14.3"
    assert parse_qs(app_urls[0].query).get("v") == [worker_version.group(1)]
