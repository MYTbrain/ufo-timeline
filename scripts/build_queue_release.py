"""Compile the eight review queues against the retained catalog. Text stays local.

Run with --input pointing at the adjudication directory, --base at the 55fd6283
package and --out at the release source. The extra NUFORC checks live in
--boundaries, defaulting to the adjacent account-boundary-review directory.
Emits sparse, guarded facts only.
"""
from pathlib import Path
import argparse, json, gzip, hashlib, re, os, datetime, math
from collections import Counter

if __package__:
    from . import apply_account_boundaries
else:
    import apply_account_boundaries

VERSION = '2026-12-14.3'
INPUTS = {
    'effective.json.gz': 'b159c2c38f15693a474fd3a5983226aa02a6df4551da6e44bba1db36818e61f8',
    'groups.json.gz': 'af32c93f5aef86c7c69185ba8255ecfb6d50a5342fc8b5dab78286efef470161',
    'readings.json.gz': '7511cccb6ef786dfbdc56b52b056ae454cb6f214606b0c92a8b06b6b571efb64',
    'pairdec.json.gz': '12153921b9e1df785c8872d6c5ccaac9e36bb465b5c170b76d81cfe45f1c5d01',
    'locdec.json.gz': '8fd62ef085edb596ca59dae61f267ea393d9ab25cb8a6140a9818cbd429d2648',
    'clocks.json.gz': '7aa5efc0e4d9ecc5a7b436e2aefb9fd052e454f40a26da962fed3d401e670cc1',
    'sample.json.gz': '9efa2c16cc971f59a6591f22d793570fbdc7e743d621ba396c4d1954ad52aefa',
    'vocabulary.json': '92d64c297129e7a1ea16fcf673d5788ed1cb22b981e54d4a43464d258c6e0d85',
    'landdec.json': '8821d7a0f37556067a878aeb6d9c47278b77c11b6b1108adbff84db7f97c643d',
}
BASE = {
    'accounts':'0713117d4585bf06f9a81341890bd6c3d4ad28fb4e8c02316d5cec77486adf06',
    'dates':'9c818886c4adb4a87a2e69d0effdf265d40be00003952a1e8385d1ab9b0b3fde',
    'notes':'89d004253db5d8624968ba8605dd8a3951e883a65aa2d069298d43f827b4347f',
}

def require(ok, why):
    if not ok:
        raise ValueError(why)

def sha(data):
    return hashlib.sha256(data).hexdigest()

def data(value):
    return json.dumps(value, ensure_ascii=False, allow_nan=False, separators=(',', ':')).encode()

def emit(f, blob):
    require(len(blob) < 20*1024*1024, 'unexpected output size')
    if f.exists():
        require(f.is_file() and f.stat().st_nlink == 1 and not f.is_symlink(), 'shared output')
        if f.read_bytes() == blob:
            return
    temp = f.with_name(f.name+'.new')
    with temp.open('xb') as fp:
        fp.write(blob)
    os.replace(temp, f)

def build(src, base, out, boundaries):
    require(out.resolve() not in [src.resolve(), base.resolve()], 'protected paths')
    for name, expected in INPUTS.items():
        raw = (src/name).read_bytes()
        if name.endswith('.gz'):
            raw = gzip.decompress(raw)
        require(sha(raw) == expected, 'different review input '+name)
    def load(name):
        return {(int(k) if k.isdecimal() else k):v for k,v in
                json.loads(gzip.decompress((src/(name+'.json.gz')).read_bytes())).items()}
    old = {}
    for name, expected in BASE.items():
        b = (base/('catalog_'+name+'.json.gz')).read_bytes()
        require(sha(b) == expected, 'different baseline '+name)
        old[name] = json.loads(gzip.decompress(b))
        old[name]['version'] = VERSION
    dates, accounts, notes = old['dates'], old['accounts'], old['notes']
    labels = json.loads((src/'vocabulary.json').read_bytes())
    ev = load('effective')
    def guard(i):
        e = ev[i]
        return [i, e['src'], e['k'], e['j'], e['day'], e['precision']]
    sources = {k: [] for k in ('places','centers','groups','chronology')}
    notes['decisions'] = {'pairs':[], 'groups':[], 'readings':[]}
    more = notes['decisions']
    coordinates = []
    regions = labels.pop('regions')
    sources['key'] = labels
    locations, clocks = load('locdec'), load('clocks')
    disputes = set()
    for i,t in sorted(locations.items()):
        e = ev[i]
        require([i,t['source'],t['k'],t['j'],t['day'],t['precision']] == guard(i) and
                e.get('lat') is None and e.get('lon') is None, 'location guard')
        f = t['fields']
        row = guard(i) + [t['rule']]
        if f:
            geo = regions[t['geo']]
            lat, lon = f['lat'], f['lon']
            require(-90<=lat<=90 and -180<=lon<=180 and geo[1]!='unknown', 'map coordinates')
            row.extend([lat,lon,f['location_precision'],f['coordinate_source'],f['location_reference'],geo[0],geo[1]])
            coordinates.append([i,e['src'],lat,lon,f['location_precision'],f['coordinate_source'],t['geo'],f['location_reference']['evidence_id']])
            if (t['gap'] or 0)>=100:
                disputes.update((i,t['other']))
            if t['rule']=='country_code':
                disputes.add(i)
        sources['places'].append(row)
    comparisons = load('pairdec')
    for i,r in sorted(comparisons.items()):
        j = r['other']
        require(ev[i]['links'][:2] == [i,j] and ev[i]['disputed'], 'pair not in original review')
        more['pairs'].append([i,j,r['reason'],r['code'],r['region'],r['geo'],r['census'],r['sample']])
        if r['center']:
            c = r['center']
            require(c['prior'] == 'city' and ev[j]['pos']=='geocoded' and c['lat']==ev[j]['lat'] and
                    c['lon']==ev[j]['lon'], 'unmatched administrative center')
            sources['centers'].append(guard(j)+[c['lat'],c['lon'],c['scope'],c['area'],c['id']])
    groups, sample = load('groups'), load('sample')
    for i,t in sorted(groups.items()):
        if t['disputed']:
            disputes.add(i)
        days = t['days']
        require(t['hold']!='alternatives' or len(days)>=2, 'candidate day set')
        require(days == sorted(set(days)) and all(datetime.date.fromisoformat(k) for k in days), 'source days')
        require(t['choice'] in labels['groups'] and t['hold'] in ('identity','unknown','alternatives','','retain'), 'group label')
        if t['conflict']:
            sources['groups'].append(guard(i)+[t['choice'],t['hold'],days,t['primary']])
        # Member locators and roles support comparison without copying testimony.
        rows = []
        for m in t['members']:
            rows.append([m['s'],m['n'],m['when'] or '',m['dateRole'],m['hand'],m['prn'],m['u'],m['irn'],
                         m['primary'],m['possible'],m['place'][:78],m['region'][:18]])
        sm = sample.get(i,{})
        more['groups'].append([i,t['choice'],t['flags'],t['positions'],t['offset'],sm.get('identity',''),
                               sm.get('sameAccountPairs',0),sm.get('textOverlaps',0),rows])
    for i,t in sorted(clocks.items()):
        require([i,t['source'],t['k'],t['j'],t['date'],t['precision']] == guard(i), 'chronology locator')
        require(t['why'] in labels['clocks'] and t['action'] in ('hold','preserve','text','range','alternatives'), 'date role')
        require(all(datetime.date.fromisoformat(s) for s in t['days']), 'date value')
        sources['chronology'].append(guard(i)+[t['why'],t['action'],t['days'],t['origin']])
    sources['disputed'] = sorted(disputes)
    dates['review'] = sources
    readings = load('readings')
    for i,row,_,_ in notes['encoding']:
        r = readings[row]
        require(r['id']==i and r['m']==(ev[i]['src']=='mufon' and ev[i]['row']==row), 'MUFON locator')
        item = [i,row,r['mode'],r['total'],r['figures'],len(r['patch']),r['code'],r['m']]
        if r['m'] and r['patch']:
            for field, start, size, char in r['patch']:
                require(field in ('Short Description','Long Description') and start>=0 and size>0 and
                        char.isalpha() and all(192<=ord(a)<384 for a in char), 'reading')
            item.append([[int(k.startswith('Long')),a,b,c] for k,a,b,c in r['patch']])
        more['readings'].append(item)
    # Account selection still runs only after applying user filters.
    for pair in accounts['pairs']:
        i,j = pair[:2]
        if i in comparisons:
            if comparisons[i]['pick']==2:
                pair[2] |= 4
            elif comparisons[i]['pick']==1:
                pair[2] &= ~4
        if i in locations or j in locations:
            require(i not in locations or j not in locations, 'pair requires separate review')
            k = i if i in locations else j
            a = locations[k]
            if not a['fields']:
                continue
            if (a['gap'] or 0)>=100:
                pair[2] |= 1
                pair[5] = int(math.floor(a['gap']+.5))
            # Keep the direct entry when both positions already agree. A new
            # place preference requires a material gap and corroboration.
            prefer_place = a['rule'] in ('district','crosscheck','nunavut') and (a['gap'] or 0) > 5
            if prefer_place:
                require(ev[j if k==i else i]['pos'] == 'geocoded', 'unexpected source-coordinate conflict')
                require(a['rule'] != 'crosscheck' or len(a['fields']['location_reference']['authority_ids']) >= 2,
                        'insufficient locality evidence')
            if a['gap'] is None or prefer_place:
                if k==i:
                    pair[2] &= ~4
                else:
                    pair[2] |= 4
    # A broad marker and an existing position can differ even when the
    # account link itself is unconfirmed. Explain those cautions on both rows.
    gaps = []
    for a,b,*rest in accounts['pointers']:
        loc = locations.get(a) or locations.get(b)
        if loc and (loc['gap'] or 0) >= 100:
            require(not rest and loc['other'] == (b if a in locations else a) and
                    a in disputes and b in disputes, 'unconfirmed marker comparison')
            gaps.append([a,b,int(math.floor(loc['gap']+.5))])
    require(len(gaps)==280, 'unconfirmed marker count')
    more['pointerGaps'] = sorted(gaps)
    promote = []
    remaining = []
    for p in accounts['pointers']:
        i,j = p[:2]
        if len(p)!=4 or clocks[i]['action']!='text':
            remaining.append(p)
            continue
        a,b = ev[i],ev[j]
        require(a['src']=='mufon' and b['src']=='phenomenainon_updb' and
                a['native'] in ('117307','114565','2914') and clocks[i]['days']==clocks[j]['days'], 'unverified account')
        require(len(a['provs'])==len(b['provs'])==1, 'compound account')
        # Same native reference, substantial text already checked, and one resolved day.
        flags = 2*int(a.get('craft')!=b.get('craft')) + 4*int(b.get('lat') is not None and a.get('lat') is None)
        gap = 0
        if a.get('lat') is not None and b.get('lat') is not None:
            lat,lon,other,east = map(math.radians,[a['lat'],a['lon'],b['lat'],b['lon']])
            k = math.sin((lat-other)/2)**2+math.cos(lat)*math.cos(other)*math.sin((lon-east)/2)**2
            dist = 12742.0176*math.asin(min(1,math.sqrt(k)))
            if dist>=100:
                flags |= 1
                gap = round(dist)
        promote.append([i,j,flags,int(a['native']),clocks[i]['days'][0],gap,0])
    require(len(promote)==3, 'resolved pair count')
    accounts['pairs'] = sorted(accounts['pairs'] + promote)
    accounts['pointers'] = remaining
    require(len({i for p in accounts['pairs']+remaining for i in p[:2]})==227078, 'account cardinality')
    require([len(sources[k]) for k in ('places','centers','groups','chronology')]==[4720,981,2762,455]
            and len(coordinates)==4676, 'incomplete decision register')
    land = json.loads((src/'landdec.json').read_bytes())
    land['meta'] = {k:{f:v[f] for f in ('time','page','review') if v.get(f)} for k,v in land['meta'].items()}
    require(len(land['pairs'])==210 and len(land['meta'])==372, 'landing inventory')
    additions = apply_account_boundaries.apply(src, boundaries, sources, accounts, more, locations, disputes)
    receipt = {}
    for name,obj in old.items():
        value = data(obj)+b'\n'
        emit(out/('catalog_'+name+'.json.gz'),gzip.compress(value,compresslevel=9,mtime=0))
        receipt[name] = sha(value)
    for f,global_name,obj in (
        ('source_reference_index.js','UfoReferenceIndex',{'version':VERSION,'regions':regions,'records':coordinates}),
        ('landing_source_review.js','UfoLandingReview',land)):
        # These tables are independent of any caller-supplied catalog row.
        script = (b'// Generated by scripts/build_queue_release.py\n'
                  b'(function(root, data) {\n  "use strict";\n'
                  b'  if (typeof module === "object" && module.exports) module.exports = data;\n'
                  b'  else root.'+global_name.encode()+b' = data;\n})(globalThis, '+data(obj)+b');\n')
        emit(out/f,script)
        receipt[f]=sha(script)
    print(json.dumps(dict(hashes=receipt,disputed=len(disputes),linked=len(accounts['pairs']),
                          distant=sum(bool(p[2]&1) for p in accounts['pairs']),promoted=promote,accountReview=additions),indent=2))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    for arg in ('input','base','out'):
        parser.add_argument('--'+arg,type=Path,required=True)
    parser.add_argument('--boundaries',type=Path,help='Supplemental account and location evidence')
    args=parser.parse_args()
    build(args.input, args.base, args.out, args.boundaries or args.input.parent/'account-boundary-review')
