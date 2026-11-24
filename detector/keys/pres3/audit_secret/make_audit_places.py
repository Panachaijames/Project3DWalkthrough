"""Blind audit set of the held-out run on Pres-3.dwg (cache pres3), step 5 of 7 ("Score", then the audit set).
Done the way ../../suite_revit/audit/make_audit_places.py did it for the fifth drawing (10 Nov 2026), for the two door
finders of this test at once.

  python -B keys/pres3/audit_secret/make_audit_places.py        (Git Bash, from detector/)

THIS FOLDER IS NOT FOR THE AUDITORS: this script's seed and selection reveal where each place came from.

Reads (and changes none of them):
  ../pres3.json                                                 the answer key as made (step 4)
  ../../../blind_run_pres3/output_first_mapping/v1/pres3.json   door finder 1 (openings.py, sha1 14a570251f6d...), its one run
  ../../../blind_run_pres3/output_first_mapping/v2/pres3.json   door finder 2 (openings_v2.py, sha1 0b9b7f77f77a...), its one run
  $OPENINGS_DATA/pres3/prims.pkl                                the drawing cache, for the pictures (through ../audit/draw_box.py)

What goes in. tools/score.py's own matching decides every step (the module is imported and used as it is):
  - every detection of either finder that the key does not match: the scorer's extras, paired with no scored and no
    optional key opening. An extra of door finder 1 and an extra of door finder 2 that the scorer's matching pairs with
    each other (centre within max(0.30 m, 0.30 x width), same wall direction, one to one) make one place, and the claim
    is door finder 1's detection;
  - every scored key opening that either finder missed, or found but not RIGHT or of another kind. One place per key
    opening, and the claim is the key's;
  - controls: scored key openings that both finders found RIGHT and of the same kind. There are a third as many as the
    places above, rounded up. Real passages come first, so that the kind gives the controls away less; the rest are
    drawn at random (fixed seed) from the others, sorted by id.
All of them are shuffled with the fixed seed into anonymous places P01, P02, ...

Writes:
  ../audit/places.json      WHAT THE AUDITORS SEE, with the same fields as the fifth drawing's. Per place: the centre, the
                            two ends (west to east, or south to north for an opening closer to north-south), the claimed
                            kind and width, the picture and its box. Every place is worded the same way whatever its
                            source: kind door / window / passage, width = the distance between the two ends, coordinates
                            rounded to the millimetre.
  ../audit/places/Pnn.png   one close-up per place, drawn by ../audit/draw_box.py: about 4 x 4 m centred on the place
                            (width + 1.6 m for a wider place). Every layer is coloured as in ../pictures, with a labelled
                            1 m grid and 0.1 m minor lines, the room names and block names of the drawing, and one neutral
                            marker: a translucent yellow band from end to end with a tick at each end, the same for every
                            place. Nothing else is marked: no other place, no detector output, no key. The pictures are
                            drawn in place order.
  secret_map.json           (this folder) which place came from where. Per place: the source, the key's entry and what
                            each finder says there (its detection and the scorer's pair row), the key entries, the
                            rejected places and each finder's detections within 1 m, and the nearby places. Also both
                            scores and the optional key entries each finder found or did not find.
"""
import hashlib, json, math, os, random, sys
from pathlib import Path

sys.dont_write_bytecode = True                  # never leave a __pycache__ in tools/, audit/ or scripts/
HERE = Path(__file__).resolve().parent          # keys/pres3/audit_secret
KEYDIR = HERE.parent                            # keys/pres3
DETECTOR = HERE.parents[2]                      # detector
AUDIT = KEYDIR / 'audit'
sys.path.insert(0, str(DETECTOR / 'tools'))
sys.path.insert(0, str(AUDIT))
import score as scorer                          # noqa: E402  tools/score.py, the referee
import draw_box as db                           # noqa: E402  ../audit/draw_box.py, the close-up drawer the auditors also have

SEED = 2411
FLOOR = 'pres3'
KEY = KEYDIR / 'pres3.json'
RUN = DETECTOR / 'blind_run_pres3' / 'output_first_mapping'
FINDERS = [   # (name in the secret map, short tag, output file, code file and its sha1 as frozen)
    ('door finder 1', 'doorFinder1', RUN / 'v1' / 'pres3.json', 'openings.py', '14a570251f6d0af4e92037db2db69322b31cc065'),
    ('door finder 2', 'doorFinder2', RUN / 'v2' / 'pres3.json', 'openings_v2.py', '0b9b7f77f77add1ec66ec8ab43f0345ce94f191d'),
]
BOX_MIN, BOX_PAD = 4.0, 1.6        # m: picture side = max(4 m, place width + 1.6 m)
NEAR = 1.0                         # m: what counts as "near" in the secret map
PUBLIC_FIELDS = ['place', 'centre', 'ends', 'claimedKind', 'claimedWidth', 'picture', 'pictureBox']
SRC_EXTRA = 'finder extra'
SRC_KEY = 'key opening missed or got wrong'
SRC_CTRL = 'control: key opening found right by both finders'


def sha1(p):
    return hashlib.sha1(Path(p).read_bytes()).hexdigest()


def rel(p):
    return str(Path(p).resolve().relative_to(DETECTOR)).replace('\\', '/')


def r3(p):
    return [round(float(p[0]), 3), round(float(p[1]), 3)]


def ordered_ends(a, b):
    """The two ends in a fixed order whatever the source's own a/b order: west to east, or south to north when the
    opening runs closer to north-south."""
    (ax, ay), (bx, by) = a, b
    if abs(bx - ax) >= abs(by - ay):
        return (a, b) if ax <= bx else (b, a)
    return (a, b) if ay <= by else (b, a)


def centre(o):
    return ((o['a'][0] + o['b'][0]) / 2, (o['a'][1] + o['b'][1]) / 2)


def version(o, who):
    """A record as the secret map keeps it (the full record is in the key or in the finder's output)."""
    v = {'id': o.get('id'), 'kind': o['kind'], 'subtype': o.get('subtype', ''), 'a': o['a'], 'b': o['b'],
         'width': round(math.dist(o['a'], o['b']), 4)}
    if who == 'key':
        v['optional'] = bool(o.get('optional'))
        v['place'] = o.get('place')
    else:
        v['evidence'] = o.get('evidence', '')
        v['confidence'] = o.get('confidence')
    return v


def status(pair):
    if pair is None:
        return 'missed'
    if pair['right'] and pair['kindOk']:
        return 'found right'
    if pair['right']:
        return 'found: width and class right, another kind'
    return 'found: not right'


def main():
    key = json.loads(KEY.read_text(encoding='utf-8'))
    KEYS = {o['id']: o for o in key['openings']}
    assert len(KEYS) == len(key['openings']), 'key ids must be unique'
    assert {o.get('floor') for o in key['openings']} == {FLOOR}, 'every key entry must carry the floor pres3'

    F = {}                                              # per finder: detections by id, the score report, the floor row
    for name, tag, path, code, code_sha in FINDERS:
        det = json.loads(path.read_text(encoding='utf-8'))
        dets = {o['id']: o for o in det['openings']}
        assert len(dets) == len(det['openings']), f'{name}: detection ids must be unique'
        assert {o.get('floor') for o in det['openings']} == {FLOOR}, f'{name}: every detection must carry the floor pres3'
        assert sha1(DETECTOR / code) == code_sha, f'{code} is not the frozen file'
        rep = scorer.score(key, det)
        assert list(rep['floors']) == [FLOOR]
        fr = rep['floors'][FLOOR]
        F[tag] = {'name': name, 'path': path, 'code': code, 'dets': dets, 'det': det, 'rep': rep, 'fr': fr,
                  'pairByKey': {p['key']: p for p in fr['pairs']}, 'extras': [x['det'] for x in fr['extra']]}
    tags = [t for _, t, _, _, _ in FINDERS]
    rng = random.Random(SEED)

    # 1. the finders' extras, one place per spot (an extra of each finder paired by the scorer's matching = one place)
    t1, t2 = tags
    ex1 = [F[t1]['dets'][i] for i in F[t1]['extras']]
    ex2 = [F[t2]['dets'][i] for i in F[t2]['extras']]
    m12 = scorer.match(ex1, ex2)                        # ex1 plays the key: its width sets the centre tolerance
    paired1 = {i: j for i, j, _ in m12}
    paired2 = {j for _, j, _ in m12}
    extra_places = []
    for i, d in enumerate(ex1):
        other = ex2[paired1[i]] if i in paired1 else None
        extra_places.append({'claim': d, 'claimFrom': f'detection of {F[t1]["name"]}',
                             'byFinder': {t1: d, t2: other}})
    for j, d in enumerate(ex2):
        if j not in paired2:
            extra_places.append({'claim': d, 'claimFrom': f'detection of {F[t2]["name"]}', 'byFinder': {t1: None, t2: d}})

    # 2. scored key openings that either finder missed or found but not right / of another kind
    scored = [o for o in key['openings'] if not o.get('optional')]
    st = {o['id']: {t: status(F[t]['pairByKey'].get(o['id'])) for t in tags} for o in scored}
    disputed_keys = [o for o in scored if any(s != 'found right' for s in st[o['id']].values())]

    # 3. controls: found right and of the same kind by both finders; a third as many as the places above, rounded up
    n_disputed = len(extra_places) + len(disputed_keys)
    target = math.ceil(n_disputed / 3)
    good = sorted((o for o in scored if all(s == 'found right' for s in st[o['id']].values())), key=lambda o: o['id'])
    pas = [o for o in good if o['kind'] == 'passage']
    rest = [o for o in good if o['kind'] != 'passage']
    ctrl = pas + rng.sample(rest, min(max(target - len(pas), 0), len(rest)))

    cands = []
    for p in extra_places:
        cands.append({'source': SRC_EXTRA, 'claim': p['claim'], 'claimFrom': p['claimFrom'], 'keyId': None,
                      'byFinder': p['byFinder']})
    for o in disputed_keys:
        cands.append({'source': SRC_KEY, 'claim': o, 'claimFrom': 'key', 'keyId': o['id'], 'byFinder': None})
    for o in ctrl:
        cands.append({'source': SRC_CTRL, 'claim': o, 'claimFrom': 'key', 'keyId': o['id'], 'byFinder': None})
    rng.shuffle(cands)

    items, labels = db.load()
    pkl = db.cache_path()

    places, secret = [], {}
    for i, c in enumerate(cands, 1):
        pid = f'P{i:02d}'
        o = c['claim']
        e1, e2 = ordered_ends(o['a'], o['b'])
        e1, e2 = r3(e1), r3(e2)
        cx, cy = centre(o)
        wd = math.dist(o['a'], o['b'])
        side = max(BOX_MIN, round(wd + BOX_PAD, 1))
        box = [round(cx - side / 2, 3), round(cy - side / 2, 3), round(cx + side / 2, 3), round(cy + side / 2, 3)]
        places.append({'place': pid, 'centre': r3((cx, cy)), 'ends': [e1, e2], 'claimedKind': o['kind'],
                       'claimedWidth': round(wd, 3), 'picture': f'places/{pid}.png', 'pictureBox': box})
        cc = (cx, cy)
        rec = {'source': c['source'], 'claimFrom': c['claimFrom'], 'claimedKind': o['kind'], 'claimedWidth': round(wd, 3),
               'keyId': c['keyId'], 'key': version(KEYS[c['keyId']], 'key') if c['keyId'] else None}
        own_dets = {}
        for t in tags:
            if c['source'] == SRC_EXTRA:
                d = c['byFinder'][t]
                rec[t] = {'says': 'reported it (the key does not list it)' if d else 'did not report it',
                          'detection': version(d, 'detection') if d else None, 'scorePair': None}
                own_dets[t] = d['id'] if d else None
            else:
                pair = F[t]['pairByKey'].get(c['keyId'])
                rec[t] = {'says': status(pair),
                          'detection': version(F[t]['dets'][pair['det']], 'detection') if pair else None,
                          'scorePair': pair}
                own_dets[t] = pair['det'] if pair else None
        if c['source'] == SRC_KEY:
            rec['missedBy'] = [F[t]['name'] for t in tags if rec[t]['says'] == 'missed']
            rec['otherKindBy'] = [F[t]['name'] for t in tags if rec[t]['says'].startswith('found: width and class right')]
            rec['notRightBy'] = [F[t]['name'] for t in tags if rec[t]['says'] == 'found: not right']
            rec['foundRightBy'] = [F[t]['name'] for t in tags if rec[t]['says'] == 'found right']
        if c['source'] == SRC_EXTRA:
            rec['extraOf'] = [F[t]['name'] for t in tags if rec[t]['detection']]
        rec['keyEntriesWithin1m'] = sorted(
            ({'id': k['id'], 'kind': k['kind'], 'optional': bool(k.get('optional')), 'width': round(math.dist(k['a'], k['b']), 3),
              'centreDistance': round(math.dist(cc, centre(k)), 3)}
             for k in key['openings'] if k['id'] != c['keyId'] and math.dist(cc, centre(k)) <= NEAR),
            key=lambda r: r['centreDistance'])
        rec['keyRejectedPlacesWithin1m'] = [
            {'id': r['id'], 'where': r['where'], 'rule': r.get('rule'), 'distance': round(math.dist(cc, r['where']), 3),
             'reason': r.get('reason', '')}
            for r in key.get('rejected', []) if math.dist(cc, r['where']) <= NEAR]
        for t in tags:
            rec[f'{t}DetectionsWithin1m'] = sorted(
                ({'id': d['id'], 'kind': d['kind'], 'width': round(math.dist(d['a'], d['b']), 3),
                  'centreDistance': round(math.dist(cc, centre(d)), 3)}
                 for d in F[t]['det']['openings'] if d['id'] != own_dets[t] and math.dist(cc, centre(d)) <= NEAR),
                key=lambda r: r['centreDistance'])
        secret[pid] = rec
    for p in places:                                    # places near each other (for the analysis, not for the auditors)
        secret[p['place']]['otherPlacesWithin1m'] = [q['place'] for q in places if q is not p
                                                     and math.dist(p['centre'], q['centre']) <= NEAR]

    assert all(list(p) == PUBLIC_FIELDS for p in places)
    src_count = {}
    for v in secret.values():
        src_count[v['source']] = src_count.get(v['source'], 0) + 1

    public = {
        'what': 'Candidate openings of "Pres-3.dwg" (drawing cache pres3) to judge from the drawing.',
        'how to read': ('Each place claims that an opening of the claimed kind (door, window or passage) runs between its two '
                        'ends. A claim may be right, wrong in kind, width or ends, or there may be no opening there at all: '
                        'judge every place from the drawing, the same way for each.'),
        'coordinates': 'drawing metres (DXF millimetres / 1000), the same as prims.pkl and the pictures of the drawing',
        'fields': {'centre': 'midpoint of the two ends', 'ends': 'the two ends, west to east (south to north when the line runs '
                   'closer to north-south)', 'claimedKind': 'door, window or passage', 'claimedWidth': 'distance between '
                   'the two ends, m', 'picture': 'close-up of every layer, 1 m labelled grid, 0.1 m minor lines, the place '
                   'marked by a yellow band with a tick at each end', 'pictureBox': '[xmin, ymin, xmax, ymax] of the picture'},
        'places': places,
    }
    (AUDIT / 'places.json').write_text(json.dumps(public, indent=1, ensure_ascii=False), encoding='utf-8')

    def score_summary(t):
        fr = F[t]['fr']
        return {'keyCount': fr['keyCount'], 'detCount': fr['detCount'], 'matched': fr['matched'], 'right': fr['right'],
                'sameKind': fr['kind'], 'endsRight': fr['ends'], 'rightShare': fr['rightShare'], 'byKind': fr['byKind'],
                'extras': [x['det'] for x in fr['extra']], 'missed': [x['key'] for x in fr['missed']],
                'foundNotRightOrOtherKind': [{'key': p['key'], 'det': p['det'], 'kindDet': p['kindDet'], 'right': p['right']}
                                             for p in fr['pairs'] if not p['right'] or not p['kindOk']],
                'optionalFound': len(fr['optionalFound']), 'optionalKeys': fr['optionalKeys'],
                'detectionsInFile': len(F[t]['det']['openings'])}

    def optional_summary(t):
        fr = F[t]['fr']
        found = {x['key']: x['det'] for x in fr['optionalFound']}
        rows = []
        for o in key['openings']:
            if not o.get('optional'):
                continue
            d = F[t]['dets'].get(found.get(o['id']))
            rows.append({'key': o['id'], 'place': o.get('place'), 'kind': o['kind'], 'width': round(math.dist(o['a'], o['b']), 3),
                         'det': d['id'] if d else None, 'detKind': d['kind'] if d else None,
                         'detWidth': round(math.dist(d['a'], d['b']), 3) if d else None})
        return {'found': [r for r in rows if r['det']], 'notFound': [r['key'] for r in rows if not r['det']]}

    (HERE / 'secret_map.json').write_text(json.dumps({
        'about': 'NOT FOR THE AUDITORS. Which place of ../audit/places.json came from where, and what the key and each '
                 'door finder say there. Made by make_audit_places.py (step 5 of 7 of the held-out test on Pres-3.dwg).',
        'key': rel(KEY), 'keySha1': sha1(KEY),
        'finders': {t: {'name': F[t]['name'], 'code': F[t]['code'], 'codeSha1': sha1(DETECTOR / F[t]['code']),
                        'detections': rel(F[t]['path']), 'detectionsSha1': sha1(F[t]['path'])} for t in tags},
        'prims': str(pkl).replace('\\', '/'), 'primsSha1': sha1(pkl), 'seed': SEED,
        'rules': {SRC_EXTRA: ("a detection of either finder that the key does not match (score.py's extra: paired with no "
                              "scored and no optional key opening); extras of the two finders paired by the scorer's matching "
                              "are one place, and the claim is door finder 1's detection; 'extraOf' names the finders that "
                              "reported it"),
                  SRC_KEY: ("a scored key opening that either finder missed, or found but not RIGHT or of another kind; the "
                            "claim is the key's; 'missedBy', 'otherKindBy', 'notRightBy' and 'foundRightBy' name the finders"),
                  SRC_CTRL: ("a scored key opening that both finders found RIGHT and of the same kind; the claim is the key's"),
                  'controls': (f'a third as many as the places in dispute, rounded up: ceil({n_disputed} / 3) = {target}; real '
                               f'passages first, the rest drawn with the seed from the others sorted by id')},
        'counts': src_count, 'total': len(places),
        'scores': {t: score_summary(t) for t in tags},
        'optionalEntries': {t: optional_summary(t) for t in tags},
        'places': secret}, indent=1, ensure_ascii=False), encoding='utf-8')

    outdir = AUDIT / 'places'
    outdir.mkdir(exist_ok=True)
    for p in places:                                    # in place order, so file times say nothing about the sources
        x0, y0, x1, y1 = p['pictureBox']
        (ax_, ay_), (bx_, by_) = p['ends']
        title = (f"{p['place']}: centre ({p['centre'][0]:.3f}, {p['centre'][1]:.3f}), ends ({ax_:.3f}, {ay_:.3f}) and "
                 f"({bx_:.3f}, {by_:.3f})\npicture x {x0:.2f} to {x1:.2f}, y {y0:.2f} to {y1:.2f} (drawing metres); "
                 f"every layer; 1 m grid, 0.1 m minor lines")
        db.draw(items, labels, p['pictureBox'], outdir / f"{p['place']}.png", title, band=(p['ends'][0], p['ends'][1]))
    print(f'{len(places)} places:', ', '.join(f'{k} {v}' for k, v in src_count.items()))
    print('claimed kinds:', {k: sum(1 for p in places if p['claimedKind'] == k) for k in ('door', 'window', 'passage')})
    print('wrote', AUDIT / 'places.json', HERE / 'secret_map.json', outdir)


if __name__ == '__main__':
    main()
