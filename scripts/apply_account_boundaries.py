"""Join the verified NUFORC export comparisons to the eight original decisions."""
import gzip
import hashlib
import json
import math


SHA256 = {
    'pointer-rows': 'e7aafe26c8a591ce53aca6f632791ce423b0da194b2013c1bb2e1b779b53663a',
    'boundary': '5f9fd75960a9792c021f1000b706904a8791b29041fed0a68496a50d15ff0a05',
    'centers': 'bdb2aecc044bb355b5e7171e8eaed6ce67e7ca0a795b876133528cbebec95eb8',
    'position-decisions': 'b6f768b27e9160408e1847a649a8c0e5758e717c2013a7972d3faac4ac557b26',
}


def require(ok, why):
    if not ok:
        raise ValueError(why)


def load(where, name):
    raw = gzip.decompress((where / (name + '.json.gz')).read_bytes())
    require(hashlib.sha256(raw).hexdigest() == SHA256[name], 'different input ' + name)
    return json.loads(raw)


def distance(a, b):
    if a.get('lat') is None or b.get('lat') is None:
        return None
    lat, lon, other, east = map(math.radians, [a['lat'], a['lon'], b['lat'], b['lon']])
    k = math.sin((lat-other)/2)**2 + math.cos(lat)*math.cos(other)*math.sin((lon-east)/2)**2
    return 12742.0176 * math.asin(min(1, math.sqrt(k)))


def august_1987(review, disputed, i, j, a, b, record):
    # The archived originals match on the text of the narrative. The copy
    # includes a lead giving a month and city. Do not forward the contact fields.
    require((i, j, a['row'], b['row'], a['native']) ==
            (1223812732477553, 2632446399501747, 134630, 191066, '163635') and
            record['narrativeSha256'] == 'e67695e0f9356ba2a5ad7667313a26a0dad6d78645f5d95323dc4126232522d0' and
            [a['day'], b['day']] == ['1987-08-01', '1987-06-01'], 'Wisconsin sources')
    review['key']['clocks']['wisconsin_month'] = (
        'The text in UPDB row 191066 gives August 1987 in Milwaukee. NUFORC row 134630 '
        'uses August 1 and marks the time approximate. The copy uses June 1. No specific '
        'day is supported. Brandon appears in the contact information, so the location is uncertain.')
    for k, row in [(i, a), (j, b)]:
        review['chronology'].append([k, row['src'], row['k'], row['j'], row['day'], 'exact_day',
                                     'wisconsin_month', 'month', ['1987-08-01', '1987-08-31'], i])
        disputed.add(k)


def apply(src, extra, review, accounts, more, locations, disputed):
    events = {int(k): v for k, v in load(src, 'pointer-rows').items()}
    decisions = load(extra, 'boundary')
    centers = load(extra, 'centers')
    checks = {r[0]: r for r in load(extra, 'position-decisions')}
    pointers = {r[0]: r for r in accounts['pointers']}
    proof = {}
    promoted = {}
    dual_choices = 0
    for record in decisions:
        i, j = record['direct'], record['copy']
        a, b = events[i], events[j]
        require(pointers[i] == a['links'] == b['links'] and pointers[i][1] == j and
                a['src'] == 'nuforc' and b['src'] == 'phenomenainon_updb' and
                a['row'] == record['sourceRow'] and b['row'] == record['copyRow'] and
                a['native'] == record['native'], 'account locators')
        if record['method'] == 'conflicting_days':
            august_1987(review, disputed, i, j, a, b, record)
            pointers[i] = [i, j, a['day'], b['day']]
        if record['method'] not in ('heading', 'title_break'):
            continue
        native = int(a['native'])
        require(native not in proof and pointers.pop(i) == [i, j] and
                len(a['provs']) == len(b['provs']) == 1 and a['precision'] == b['precision'] == 'exact_day' and
                a['day'] == b['day'] == record['day'] == record['stamp'][:10] and
                record['stamp'] == record['copyStamp'] and record['characters'] >= 180 and
                record['distinct'] >= 25, 'account evidence')
        proof[native] = [native, a['row'], b['row'], record['characters'], record['distinct'],
                         record['separator'], record['suffix']]
        km = distance(a, b)
        distant = km is not None and km >= 100
        copy = a.get('lat') is None and b.get('lat') is not None
        require(distant == (i in checks), 'distance coverage')
        if distant:
            check = checks[i]
            require(check[1] == j and check[8] in (0, 1, 2), 'marker comparison')
            copy = check[8] == 2
            if copy:
                require(check[2] == 'copy_place' and check[5] and check[6] and b['pos'] == 'geocoded' and
                        not (a['ref'] or b['ref'] or a['disputed'] or b['disputed']), 'copy authority')
        place = locations.get(j)
        if place and place['fields'] and place['rule'] in ('crosscheck', 'district', 'nunavut') and (km or 0) > 5:
            require(a['pos'] == 'geocoded' and (place['rule'] != 'crosscheck' or
                    len(place['fields']['location_reference']['authority_ids']) >= 2), 'locality support')
            copy = True
        dual_choices += int(copy and km is not None)
        flags = int(distant) + 2*int(a.get('craft') != b.get('craft')) + 4*int(copy)
        promoted[i] = [i, j, flags, native, a['day'], int(math.floor(km+.5)) if distant else 0, 1]

    matched = {r[1] for r in promoted.values()}
    for c in centers:
        j = c[0]
        b = events[j]
        require(j in matched and c[1:8] == [b[k] for k in ('src','k','j','day','precision','lat','lon')]
                and b['grade'] == 'city' and b['pos'] == 'geocoded', 'center evidence')
    review['disputed'] = sorted(disputed)
    review['centers'].extend(centers)
    more['pointerGaps'] = [r for r in more['pointerGaps'] if r[0] not in promoted]
    more['pairs'].extend(r[:8] for r in checks.values())
    accounts['pointers'] = list(pointers.values())
    accounts['pairs'] = sorted(accounts['pairs'] + list(promoted.values()))
    accounts['transcripts'] = sorted(proof.values())
    # Shared prefixes under other native numbers do not collapse reports.
    accounts['relatedNumbers'] = [[43728, 43932, 'resubmission'], [51370, 51441, 'days'], [128180, 128214, 'shared']]
    for first, other, _ in accounts['relatedNumbers']:
        require(first in proof and other in proof, 'related number')
    require(len(decisions) == 39242 and len(promoted) == len(proof) == 24809 and
            len(matched) == 24809 and len(pointers) == 50286 and len(checks) == 907 and
            len(more['pointerGaps']) == 118 and len(review['centers']) == 1604 and
            len(disputed) == 1281 and len(review['chronology']) == 457 and
            len({i for p in accounts['pairs'] + accounts['pointers'] for i in p[:2]}) == 227078,
            'review cardinality')
    return dict(accepted=len(proof), additionalMappedCopies=dual_choices,
                markerComparisons=len(checks), areaCenters=len(centers))
