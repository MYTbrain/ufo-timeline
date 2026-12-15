"""Materialize the reviewed spatial and convergence projections from pinned inputs.

Run select_spatial_population.cjs first. Its selection is a strict subset of
both existing point projections, with no moving dates. That permits filtering
all context windows by endpoint without inventing new candidate relationships.
Recompute the unordered point pairs independently to check completeness.
"""
import argparse
from collections import Counter, defaultdict, deque
from copy import deepcopy
import gzip
import hashlib
import json
import math
from pathlib import Path

import trace_intersection_feasibility as cross

ANALYSIS = "data/analysis_v2"
CONVERGENCE = "data/trace_intersection_feasibility_v1"
POINTS, PAIRS = "ufoSpatialPoints", "ufoPointNeighbors"
CONFIG, CONFIG_PAIRS, CONTEXT = "ufoConfigurationPoints", "ufoConfigurationNeighbors", "contextUfoNeighbors"
RELEASE = "catalog-integrity-20261214.2"


def require(value, msg):
    if not value:
        raise ValueError(msg)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def encode(obj):
    return json.dumps(obj, separators=(",", ":"), ensure_ascii=False,
                      allow_nan=False, sort_keys=True).encode("utf8")


def pinned(path, expected):
    data = path.read_bytes()
    require(sha(data) == expected, f"Unexpected input {path.name}")
    return json.loads(data)


def emit(path, data):
    path.parent.mkdir(exist_ok=True, parents=True)
    require(not path.exists() or path.stat().st_nlink == 1, f"Shared file {path.name}")
    path.write_bytes(data)


def rows_from(directory, manifest, key):
    meta = manifest["artifacts"][key]
    data = (directory / meta["gzipFile"].split("/")[-1]).read_bytes()
    require(sha(data) == meta["gzipSha256"], f"Compressed {key}")
    decoded = gzip.decompress(data)
    require(sha(decoded) == meta["sha256"], f"Decoded {key}")
    rows = json.loads(decoded)
    require(len(rows) == meta["rowCount"], f"Row count {key}")
    return rows


def project(directory, manifest, key, rows):
    meta = manifest["artifacts"][key]
    fields = [meta["rowSchema"].index(k) for k in meta["rowOrdering"]["keyFields"]]
    order = [[row[i] for i in fields] for row in rows]
    require(order == sorted(order), f"Ordering mismatch for {key}")
    require(len({tuple(k) for k in order}) == len(order), f"Duplicate keys in {key}")
    raw = encode(rows) + b"\n"
    data = gzip.compress(raw, compresslevel=9, mtime=0)
    name = meta["gzipFile"].split("/")[-1]
    emit(directory / name, data)
    meta.update(releaseId=RELEASE + "." + meta["artifactId"], rowCount=len(rows),
                file="./" + name, gzipFile="./" + name, bytes=len(raw), gzipBytes=len(data),
                sha256=sha(raw), gzipSha256=sha(data))
    meta["rowOrdering"]["sha256"] = sha(encode(order))
    manifest["rowOrderingHashes"][key] = meta["rowOrdering"]["sha256"]
    manifest["artifactReleases"][key] = meta["releaseId"]
    manifest["delivery"]["pagesFiles"].append(name)
    return directory / name


def points(rows, selected, pile_index):
    decisions = {i: (uses, day) for i, uses, day in selected["rows"]}
    chosen = []
    for row in rows:
        if row[0] in decisions:
            uses, day = decisions[row[0]]
            require(1 <= uses < 10 and day == row[3], "Unsafe endpoint change")
            row[pile_index] = uses
            chosen.append(row)
    require(len(chosen) == len(decisions) == len(selected["rows"]), "Missing spatial endpoint")
    return chosen


def pair_rows(craft, formation, manifest):
    table = []
    for key, records in [(POINTS, craft), (CONFIG, formation)]:
        for row in records:
            table.append((row[3], row[0], row[1], row[2],
                          manifest["codes"][key]["source"][row[5]], key == CONFIG))
    bands = defaultdict(deque)
    pairs, sensitivity = [], []
    for day, i, lat, lon, source, config in sorted(table):
        band = math.floor(lat)
        for cell in (band - 1, band, band + 1):
            neighbors = bands[cell]
            while neighbors and day - neighbors[0][0] > 30:
                neighbors.popleft()
            for old_day, j, y, x, old_source, old_config in neighbors:
                dlat, dlon = math.radians(lat - y), math.radians(lon - x)
                a = math.sin(dlat / 2)**2 + math.cos(math.radians(lat)) * math.cos(math.radians(y)) * math.sin(dlon / 2)**2
                km = 12742.0176 * math.asin(min(1, math.sqrt(a)))
                if km <= 100:
                    out = sensitivity if config or old_config else pairs
                    out.append([min(i, j), max(i, j), round(100 * km), day - old_day, source != old_source])
        bands[band].append((day, i, lat, lon, source, config))
    return sorted(pairs), sorted(sensitivity)


def gate_update(gate, before, passed, digest):
    gate.update(inputN=before, passedN=passed, failedN=before-passed, unknownN=0, evidenceHash=digest)


def point_metadata(manifest, key, selection, rows):
    source = manifest["sources"][key]
    meta = manifest["artifacts"][key]
    readiness = source["readiness"]
    digest = meta["sha256"]
    gates = readiness["gates"]
    screen = dict(gates[-1], gateId="configuration_location_review" if key == CONFIG else "ufo_location_review",
                  policyId="country_and_account_review_v1", label="No unresolved point disagreement",
                  denominatorLabel="qualified rows before location screening", reasonCodes=["location_under_review"])
    gates.insert(-1, screen)
    gates[-1].update(policyId="all_source_coordinates_6dp_lt10_v1",
                     label="Fewer than 10 uses across all source coordinates")
    require(len(gates) == len(selection["gates"]), "Readiness gates")
    for gate, (_, before, after) in zip(gates, selection["gates"]):
        gate_update(gate, before, after, digest)
    by_source = Counter(manifest["codes"][key]["source"][row[5]] for row in rows)
    readiness.update(eligiblePointCount=len(rows), eligiblePointsBySource=by_source,
                     catalogDenominatorRole="all_indexed_points_before_source_coordinate_and_date_gates")
    source["policy"].update(coordinatePilePool="all_source_coordinates_6dp_lt10_v1",
                            coordinatePileDecimals=6, coordinatePileMinimumSize=10)
    source["inputSnapshotRole"] = "reviewed_source_coordinate_population"
    return {k: before - after for k, before, after in selection["gates"]}, by_source



def pair_counts(rows):
    return dict(pairs=len(rows), crossSourcePairs=sum(bool(r[4]) for r in rows),
                pairsWithin25Km7Days=sum(r[2] <= 2500 and r[3] <= 7 for r in rows),
                pairsWithin50Km7Days=sum(r[2] <= 5000 and r[3] <= 7 for r in rows))


REGIONAL_ID = "cc_8a68d8a0471b"
CROPS = "cropContextReadiness"


def reviewed_context(args, manifest):
    """Reconcile every role and projected lane to the retained public detail."""
    result = {"decoded": {}, "roles": {}, "counts": {}}
    for name, key, domain, default in [
        ("crop_circles", CROPS, "crops", "catalog_unspecified"),
        ("animal_mutilations", "animalContextReadiness", "animals", "reported_unspecified"),
    ]:
        src = args.context.parent.parent / "layers" / name
        layer = json.loads((args.baseline / "data" / name / "manifest.json").read_bytes())
        rows = rows_from(args.context, manifest, key)
        codes = manifest["codes"][key]
        schema = manifest["artifacts"][key]["rowSchema"]

        def load(entry):
            path = src / entry["path"].split("/data/" + name + "/")[-1]
            data = path.read_bytes()
            require(sha(data) == entry["sha256"] and len(data) == entry["bytes"], path.name)
            data = gzip.decompress(data)
            result["decoded"][entry["sha256"]] = sha(data)
            return json.loads(data)

        points = {p[0]: p for p in load(layer["points"])}
        if "catalog" in layer:
            require(len(load(layer["catalog"])) == len(rows), "Animal catalog")
        details = {}
        for entry in layer["details"]["files"]:
            details.update(load(entry))
        require(len(details) == len(rows) and set(points) <= set(details), "Detail membership")
        fixed = set()
        roles = {}
        tiers = Counter()
        for row in rows:
            ident = row[0]
            detail = details[ident]
            role = codes["dateRole"][row[schema.index("dateRoleCode")]]
            require(detail["dateRole"] == role, "Date role " + ident)
            if role != default:
                roles[ident] = role
            if ident in points and points[ident][1:3] != row[1:3]:
                require(ident in ("cc_0cc95b12ee2e", "cc_ee71c9475bd1") and
                        max(abs(points[ident][i]-row[i]) for i in (1, 2)) < 1.01e-7, "Coordinate " + ident)
                fixed.add(ident)
                row[1:3] = points[ident][1:3]
            if ident == REGIONAL_ID:
                require(row[19:21] == [0, 0] and row[7] == 1500 and not row[23]
                        and detail["coordinateEvidenceClass"] == "source_regional"
                        and detail["analysisTier"] == "crop_locality", "Regional locality review")
                row[19:21] = [1, 1]
            tier = codes["analysisTier"][row[schema.index("analysisTierCode")]]
            require(tier == detail["analysisTier"], "Detail tier " + ident)
            tiers[tier] += 1
        result["roles"][domain] = roles
        result["counts"][domain] = dict(all=Counter(roles.get(r[0], default) for r in rows),
                                        mapped=Counter(roles.get(x, default) for x in points))
        if key == CROPS:
            require(len(fixed) == 2 and tiers["crop_bounded"] == 427 and tiers["crop_locality"] == 3225,
                    "Crop readiness reconciliation")
            crop = rows
    emit(args.output / "context_review_data.js",
         b"// Generated by scripts/build_reviewed_neighborhoods.py\n"
         b"globalThis.UfoContextEvidence = " + encode(result) + b";\n")
    return crop


def context_lane_metadata(m):
    r = m["sources"]["cropContext"]["readiness"]
    m["counts"].update(cropBoundedAnalysisRecords=427, cropLocalityAnalysisRecords=3225)
    r["analysisLanes"].update(cropBoundedExactDay=427, cropLocalityExactDay=3225)
    for gate, n in zip(r["gates"][2:4], [427, 3225]):
        gate_update(gate, 7745, n, m["artifacts"][CROPS]["sha256"])
    m["sources"][CONTEXT]["counts"]["contextRecordsByLane"].update(crop_bounded=427, crop_locality=3225)
    m["policy"]["regionalLocalityReview"] = {"id": REGIONAL_ID, "sourceUncertaintyM": 1500,
                                           "previous": "crop_bounded", "current": "crop_locality"}


def context_rows(rows, active):
    groups = defaultdict(list)
    for r in rows:
        if r[2] == REGIONAL_ID:
            require(r[:2] == [1, 1] and r[11] == 1.5, "Regional neighbor mismatch")
            r[1] = 2
        groups[(r[0], r[1], r[2], r[20])].append(r)
    out = []
    require(len(groups) == 3993 * 5, "Context windows")
    for group in sorted(groups):
        candidates = groups[group]
        kept = [r for r in candidates if r[5] is None or r[5] in active]
        if not kept:
            # Preserve one zero-neighbor row for every vacated role/window.
            r = list(candidates[0])
            require(r[1] in (0, 1, 2), "Unexpected strict context change")
            r[5:11] = [None, None, None, 4, 3, 4 if r[1] == 0 else 3]
            r[12:16] = [6, 1, 38, 24]
            r[17:20] = [False, False, True]
            kept = [r]
        out.extend(kept)
    return out


def context_metadata(manifest, rows):
    source = manifest["sources"][CONTEXT]
    codes = manifest["codes"][CONTEXT]
    counts = source["counts"]
    neighbors = [r for r in rows if r[5] is not None]
    observed = [r for r in neighbors if r[20] >= 4]
    independent = [r for r in observed if r[19]]
    clusters = {r[3] for r in independent}

    def exclusions(selected):
        return {"origin_ufo_event": sum(bool(r[17]) for r in selected),
                "origin_publisher": sum(bool(r[18]) for r in selected)}

    lanes = codes["contextLane"]
    source["candidateCounts"] = Counter(lanes[r[1]] + ":" + codes["dateRole"][r[20]] for r in neighbors)
    counts.update(rows=len(rows), zeroNeighborSentinelRows=len(rows)-len(neighbors),
                  independentObservedRows=len(independent), independentObservedClusters=len(clusters),
                  observedRows=len(observed), observedOriginExclusions=exclusions(observed),
                  originExclusions=exclusions(neighbors), rowsByLane=Counter(lanes[r[1]] for r in rows))
    gates = source["readiness"]["gates"]
    digest = manifest["artifacts"][CONTEXT]["sha256"]
    gate_update(gates[-2], counts["locationDateClusters"], len({r[3] for r in observed}), digest)
    gate_update(gates[-1], len(observed), len(independent), digest)
    manifest["counts"].update(contextIndependentObservedRows=len(independent),
                              contextObservedNeighborRows=len(observed), contextUfoNeighborRows=len(rows))


def metadata(m, s, craft, pairs, config, neighbors, context):
    m["counts"].update(ufoSpatialPoints=len(craft), ufoNeighborEligiblePoints=len(craft),
                       ufoNeighborPairs=len(pairs), ufoConfigurationPoints=len(config),
                       ufoConfigurationNeighborPairs=len(neighbors))
    exclusions, _ = point_metadata(m, POINTS, s["craft"], craft)
    sources = m["sources"]
    sources[POINTS]["counts"] = {"rows": len(craft)}
    pair = sources[PAIRS]
    pair["exclusions"] = exclusions
    pair["readiness"] = deepcopy(sources[POINTS]["readiness"])
    pair["counts"] = dict(pair_counts(pairs), packedRows=595356, eligiblePoints=len(craft),
                          eligibleBeforePileExclusion=s["craft"]["gates"][-1][1],
                          coordinatePileRowsExcluded=exclusions["coordinate_pile"],
                          coordinatePilesExcluded=s["craft"]["excludedPiles"])
    forms = sources[CONFIG]
    exclusions, by_source = point_metadata(m, CONFIG, s["formation"], config)
    forms["exclusions"] = exclusions
    g = s["formation"]["gates"]
    forms["counts"] = dict(packedRows=595356, eligiblePoints=len(config), eligiblePointsBySource=by_source,
                           eligibleBeforePileExclusion=g[-1][1], coordinatePileRowsExcluded=exclusions["coordinate_pile"],
                           coordinatePilesExcluded=s["formation"]["excludedPiles"], formationRows=g[0][2],
                           sourceCoordinateRows=g[1][2], exactDayRows=g[2][2], confidenceRows=g[3][2],
                           suitabilityRows=g[4][2], validDateRows=g[2][2])
    for obj in (forms, pair):
        obj["pointsBinary"] = dict(sha256=s["packedSha256"], bytes=595356*88, label="mapping-recovery-20261103/map_delta/points.bin")
        obj["pointsMetadata"] = dict(sha256="38343583ed7496a90febd337933ca0926b956b0a3bf5d72290d1c6e461304bee",
                                     label="mapping-recovery-20261103/map_delta/points_meta.json")
        obj["inputSnapshotRole"] = "reviewed_source_coordinate_population"
        obj["policy"]["coordinatePilePool"] = s["rule"]
    ids = {row[0] for row in config}
    both = sum(r[0] in ids and r[1] in ids for r in neighbors)
    paired = len({i for row in neighbors for i in row[:2] if i in ids})
    sources[CONFIG_PAIRS]["counts"] = dict(pair_counts(neighbors), configurationConfigurationPairs=both,
        configurationCraftPairs=len(neighbors)-both, eligibleConfigurationEndpoints=len(config),
        eligibleCraftEndpoints=len(craft), eligibleUnionEndpoints=len(config)+len(craft),
        pairedConfigurationEndpoints=paired, pairsWithin100Km30Days=len(neighbors))
    gate_update(sources[CONFIG_PAIRS]["readiness"]["gates"][0], len(config), paired,
                m["artifacts"][CONFIG_PAIRS]["sha256"])
    context_metadata(m, context)
    context_lane_metadata(m)
    m["policy"].update(occurrenceReview=s["version"], disputedLocationsWithheld=True, coordinatePilePool=s["rule"])
    m["releaseId"] = RELEASE
    m["generatedAt"] = "2026-12-14"
    m["catalogReview"] = {k: v for k, v in s.items() if k not in ("craft", "formation")}
    m["catalogReview"].update(indexed=595356, displayOnly=4677, reviewedPlaceReferences=4676, allSourceCoordinates=110351,
        baseManifestSha256="5a1eeca953ff378eb3aaaf46ad017b7500da00d1f3a7f416be48bc53216cfc83")
    m["delivery"]["reviewedArtifactsLocal"] = [POINTS, PAIRS, CONFIG, CONFIG_PAIRS, CONTEXT, CROPS]
    for key in ("mappingRecovery", "liveReadinessDenominatorDelta"):
        m[key]["scope"] = "historical_mapping_release_before_catalog_review"



def rebuild_crossings(args, m, files):
    old = args.baseline / CONVERGENCE
    manifest = pinned(old / "manifest.json", "444ebc22663c537eda32acbc63c79a0e3d3f80791ba1dcbc506cfd2af94e0a03")
    points = cross.load_qualified_points(files[POINTS], m)
    connectors, selection = cross.load_neighbor_connectors(files[PAIRS], m, points,
        maximum_distance_km=25.0, maximum_day_lag=7)
    require(selection.get("excluded_missing_endpoint", 0) == 0, "Crossing endpoint")
    files["manifest"] = args.output / ANALYSIS / "manifest.json"
    source = {"releaseId": RELEASE}
    for label, key in [("manifest", "manifest"), ("qualifiedPoints", POINTS), ("qualifiedNeighbors", PAIRS)]:
        p = files[key]
        source[label] = {"file": "../analysis_v2/" + p.name, "bytes": p.stat().st_size, "sha256": sha(p.read_bytes())}
        if key != "manifest":
            source[label]["rows"] = m["artifacts"][key]["rowCount"]
    manifest.update(releaseId=RELEASE, source=source, artifactStatus="reviewed_projection",
        review=m["catalogReview"], rebuildCommands=["See docs/qa/source-adjudication/README.md"],
        retention=dict(purpose="Exploratory intersections of qualified report connections",
                       canonicalInputsRemain="data/analysis_v2", fullDatasetCopied=False,
                       decision="retain_with_matching_release"))
    manifest["builder"]["sha256"] = sha(Path(cross.__file__).read_bytes())
    for name, meta in manifest["artifacts"].items():
        previous = pinned(old / meta["file"], meta["sha256"])
        buffer = meta["endpointBufferKm"]
        obj = cross.analyze_connectors(connectors, endpoint_buffer_km=buffer, minimum_angle_degrees=15.0,
                                       broad_phase_cell_degrees=2.0, cell_areas_km2=cross.DEFAULT_CELL_AREAS_KM2)
        before = previous["connectorRecords"]
        require(previous["connectorRecordSchema"][:3] == obj["connectorRecordSchema"][:3] ==
                ["index", "leftEventId", "rightEventId"], "Connector ID schema")
        old_dates = 0
        for r in before:
            if r[1] in args.date_holds or r[2] in args.date_holds:
                old_dates += 1
        old_links = {tuple(r[1:3]) for r in before}
        new_links = {tuple(r[1:3]) for r in obj["connectorRecords"]}
        require(len(new_links) == len(connectors) and new_links <= old_links and old_dates == 323,
                "Crossing profile membership")
        obj["profile"] = dict(maximumDayLag=7, maximumDistanceKm=25.0, selection=selection)
        obj["provenance"] = source
        obj["review"] = dict(version=m["catalogReview"]["version"], releaseId=RELEASE,
            priorConnectors=len(before), priorDateExclusions=old_dates,
            priorConnectorsRemoved=len(old_links-new_links), connectorsAdded=len(new_links-old_links),
            priorCrossings=len(previous["crossingRecords"]), populationRule=m["catalogReview"]["rule"])
        metrics = obj["intersectionMetrics"]
        manifest["sharedParameters"].update(connectorCount=len(connectors), sharedEndpointPairsExcluded=metrics["shared_endpoint_pairs_excluded"])
        data = encode(obj) + b"\n"
        meta.update(bytes=len(data), sha256=sha(data), properInteriorCrossings=metrics["proper_interior_crossings"],
                    sameCraftCrossings=metrics["same_craft_crossings"], differentHomotypicCraftCrossings=metrics["different_craft_crossings"],
                    mixedEndpointCraftCrossings=metrics["mixed_endpoint_craft_crossings"],
                    crossingCellsByResolution=[g["crossingCells"] for g in obj["grids"].values()])
        emit(args.output / CONVERGENCE / meta["file"], data)
        print(name, len(connectors), len(obj["crossingRecords"]), obj["review"])
    emit(args.output / CONVERGENCE / "manifest.json", (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ("baseline", "selection", "quality", "configuration", "context", "output"):
        parser.add_argument("--" + name, type=Path, required=True)
    args = parser.parse_args()
    require(args.output.resolve() != args.baseline.resolve(), "Output is protected baseline")
    selection = pinned(args.selection, "0eb5d12394899e210dc1214e2bfa817188daeac392e6fbfd6f937e507386f8fe")
    m = pinned(args.baseline / ANALYSIS / "manifest.json", "5a1eeca953ff378eb3aaaf46ad017b7500da00d1f3a7f416be48bc53216cfc83")
    source = gzip.decompress((args.output / "catalog_dates.json.gz").read_bytes())
    require(sha(source) == selection["dateSha256"], "Catalog decisions changed")
    require(sha(gzip.decompress((args.output / "catalog_accounts.json.gz").read_bytes())) ==
            selection["accountSha256"], "Account selection changed")
    decisions = json.loads(source)
    args.date_holds = {r[0] for r in decisions["decisions"] if r[6]}
    for table in ("groups", "chronology"):
        args.date_holds.update(r[0] for r in decisions["review"][table]
                               if r[7] in ("identity", "unknown", "hold", "alternatives", "range"))
    previous = json.loads(gzip.decompress((args.baseline / "occurrence_date_review_packet.json.gz").read_bytes()))
    args.date_holds.update(int(i) for i, v in previous["targets"].items()
                           if previous["reviews"][v["key"]]["date_precision"] != "exact_day")
    craft = points(rows_from(args.quality, m, POINTS), selection["craft"], 11)
    forms = points(rows_from(args.configuration, m, CONFIG), selection["formation"], 12)
    active = {r[0] for r in craft}
    both = active | {r[0] for r in forms}
    pairs, neighbors = pair_rows(craft, forms, m)
    require(pairs == [r for r in rows_from(args.quality, m, PAIRS) if set(r[:2]) <= active],
            "Recomputed craft edges disagree with retained subset")
    require(neighbors == [r for r in rows_from(args.configuration, m, CONFIG_PAIRS) if set(r[:2]) <= both],
            "Recomputed configuration edges disagree with retained subset")
    context = context_rows(rows_from(args.context, m, CONTEXT), active)
    crop = reviewed_context(args, m)
    files = {key: project(args.output / ANALYSIS, m, key, rows) for key, rows in
             [(POINTS, craft), (CONFIG, forms), (PAIRS, pairs), (CONFIG_PAIRS, neighbors), (CONTEXT, context), (CROPS, crop)]}
    metadata(m, selection, craft, pairs, forms, neighbors, context)
    emit(args.output / ANALYSIS / "manifest.json", encode(m) + b"\n")
    print(pair_counts(pairs), pair_counts(neighbors), len(context), flush=True)
    rebuild_crossings(args, m, files)


if __name__ == "__main__":
    main()
