"""The blind audit of door finder 2 (DR-7.6, step OD, 18 Nov 2026): the two auditors' verdicts against the secret map.

Made as the 10 Nov audit's analysis was (detector/keys/suite_revit/audit/analyze_audit.py): each auditor's verdict on
each place is set beside what door finder 1 (v1) and door finder 2 (v2) report there and beside the key's opening, with
the matching rules of score.py (the referee). Then DR-7.6's rule is applied, and each of the 21 entries of the gate's
written list (DR-7.3) is marked accepted by the auditors or not.

  python -B analyze_audit.py                                  (from anywhere; PYTHONIOENCODING=utf-8)
         [--secret FILE] [--places FILE] [--verdicts DIR] [--score FILE] [--out DIR]
         [--v1 FILE] [--v2 FILE] [--gate DIR] [--data DIR] [--exceptions FILE] [--ten-nov DIR]

Reads only, and writes OUT/audit_result.json (OUT defaults to this script's folder). It prints a short report. A run
with fewer input checks than the audit_result.json already in OUT writes audit_result.rerun.json beside it instead.
  --secret     the secret map (default: secret_map.json beside this script, else ../audit_secret/secret_map.json)
  --places     the auditors' places.json (default: beside this script)
  --verdicts   the folder with verdicts_auditor1.json and verdicts_auditor2.json (default: this script's folder)
  --score      score.py, the referee (default: ../data/score.py, else ../../tools/score.py: the detector's own)
The optional inputs are checked against the sha1s the secret map recorded when the audit set was made (so the verdicts
are known to be about these files): --v1, --v2 (the two detector files), --gate (the gate folder whose v1/ and v2/
records the places were made from), --data (the keys and the drawing caches), --exceptions (the gate's written list),
and the auditors' cache copies named in places.json (when they are beside it). --ten-nov (the 10 Nov audit folder,
detector/keys/suite_revit/audit) checks the entries that got no place here: the 10 Nov auditors' verdicts on them.
A check that is not given is reported as such, never as passed.

DR-7.6's rule, as the main session set it for step OD: a passage door finder 2 removes that BOTH auditors judge a real
opening changes the rule before drop 2. A split verdict there is reported, and changes nothing by itself.

What an auditor's verdict is compared with (the place's main run: the suite with layer 0 declared, else the drawing's
only run; for the owner's-roles entries also the suite under the owner's roles):
  - the key's opening running along the box (if any), v1's and v2's records running along the box;
  - score.py's match (centre within max(0.30 m, 0.30 x width), the same wall direction), its width rule
    (within max(0.10 m, 10 %)), its class (walkable or window) and its end error (the larger end distance);
  - the offset of the auditor's middle from the record's line, and which finder's ends lie nearer the auditor's;
  - at the places that ask the hinge: the hinge end and the side the door opens to (the records' 'reading' in the
    secret map, made from a, b, hinge and swing), and hingePointApart: from the auditor's hinge point (the swing arc's
    centre) to the key's arc centre, or to a record's hinge end (its a or b, on the wall line: a frame's depth away).
"""
import argparse, hashlib, importlib.util, json, math, sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
AUDITORS = ('auditor1', 'auditor2')
KIND = {'door': 'door', 'window': 'window', 'doorless opening': 'passage'}
VERDICTS = ('door', 'window', 'doorless opening', 'not an opening', 'cannot tell')
NEAR_TIE = 0.002          # m: two end errors closer than this are a tie (the auditors give ends to the centimetre)


def first(*paths):
    for p in paths:
        if p.exists():
            return p
    return paths[0]


def sha1(p):
    return hashlib.sha1(Path(p).read_bytes()).hexdigest()


def rjson(p):
    return json.loads(Path(p).read_text(encoding='utf-8'))


def load_scorer(path):
    spec = importlib.util.spec_from_file_location('score_referee', path)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def r3(x):
    return None if x is None else round(float(x), 3)


def compare(p, q):
    """q's middle against p's line: the angle, the offset of q's middle, the end and width differences (as the audit set
    maker's compare())."""
    (ax, ay), (bx, by) = p['a'], p['b']
    L = math.hypot(bx - ax, by - ay) or 1.0
    ux, uy = (bx - ax) / L, (by - ay) / L
    mq = ((q['a'][0] + q['b'][0]) / 2, (q['a'][1] + q['b'][1]) / 2)
    off = abs((mq[0] - ax) * (-uy) + (mq[1] - ay) * ux)
    ang = abs(math.degrees(math.atan2(q['b'][1] - q['a'][1], q['b'][0] - q['a'][0])) - math.degrees(math.atan2(uy, ux))) % 180
    ends = min(max(math.dist(p['a'], q['a']), math.dist(p['b'], q['b'])), max(math.dist(p['a'], q['b']), math.dist(p['b'], q['a'])))
    return {'angleDeg': round(min(ang, 180 - ang), 2), 'offsetOfMiddle': round(off, 3), 'endsError': round(ends, 3),
            'widthDiff': round(math.dist(q['a'], q['b']) - math.dist(p['a'], p['b']), 3)}


def verdict_row(v):
    """One auditor's verdict in one shape."""
    assert v['verdict'] in VERDICTS, v['verdict']
    real = v['verdict'] in KIND
    ends = v.get('ends') if real else None
    row = {'verdict': v['verdict'], 'real': real, 'kind': KIND.get(v['verdict']), 'ends': ends,
           'width': round(math.dist(*ends), 3) if ends else None, 'widthGiven': v.get('width'),
           'subtype': v.get('subtype'), 'wallThickness': v.get('wallThickness'), 'whatIsThere': v.get('whatIsThere'),
           'confidence': v.get('confidence'), 'reasons': v.get('reasons')}
    if 'hinge' in v:
        row['hinge'] = v['hinge']
    return row


def against(S, claim, row):
    """An auditor's real verdict (row) against a claim (a record or the key's opening), by the scorer's rules."""
    cand = {'a': row['ends'][0], 'b': row['ends'][1], 'kind': row['kind']}
    wk = S.width(claim)
    out = {'id': claim.get('id'), 'kind': claim['kind'], 'width': r3(wk),
           'matchedByScorer': bool(S.match([claim], [cand])),
           'sameKind': cand['kind'] == claim['kind'],
           'sameClass': S.walkable(cand) == S.walkable(claim) or bool(claim.get('eitherKind') and cand['kind'] in ('door', 'window')),
           'widthRight': abs(S.width(cand) - wk) <= max(0.10, 0.10 * wk)}
    out['rightByScorer'] = out['matchedByScorer'] and out['widthRight'] and out['sameClass']
    out.update(compare(claim, cand))
    if claim.get('wallThickness') is not None:
        out['wallThickness'] = claim['wallThickness']
    return out


def hinge_against(h, reading):
    """An auditor's hinge answer against a record's reading (hingeEnd, opensTo) or the key's hingeFromEvidence."""
    if not h or not reading:
        return None
    out = {}
    if reading.get('hingeEnd') is not None:
        out['sameHingeEnd'] = (h.get('end') == reading['hingeEnd'])
    if reading.get('opensTo') is not None:
        out['sameOpeningSide'] = (h.get('opensTo') == reading['opensTo'])
    if h.get('hingePoint') and reading.get('hingePoint'):
        out['hingePointApart'] = round(math.dist(h['hingePoint'], reading['hingePoint']), 3)
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--secret', type=Path, default=first(HERE / 'secret_map.json', HERE.parent / 'audit_secret' / 'secret_map.json'))
    ap.add_argument('--places', type=Path, default=HERE / 'places.json')
    ap.add_argument('--verdicts', type=Path, default=HERE)
    ap.add_argument('--score', type=Path, default=first(HERE.parent / 'data' / 'score.py', HERE.parents[1] / 'tools' / 'score.py'))
    ap.add_argument('--out', type=Path, default=HERE)
    ap.add_argument('--v1', type=Path)
    ap.add_argument('--v2', type=Path)
    ap.add_argument('--gate', type=Path)
    ap.add_argument('--data', type=Path)
    ap.add_argument('--exceptions', type=Path)
    ap.add_argument('--ten-nov', type=Path)
    a = ap.parse_args()

    S = load_scorer(a.score)
    secret = rjson(a.secret)
    places_pub = rjson(a.places)
    docs = {x: rjson(a.verdicts / f'verdicts_{x}.json') for x in AUDITORS}
    inp = secret['inputs']

    # ------------------------------------------------------------------ checks: the verdicts are about these files
    checks = {'scorer': {'path': a.score.name, 'sha1': sha1(a.score)}}

    def check(name, path, want):
        if path is None:
            checks[name] = 'not given'
            return
        got = sha1(path) if Path(path).exists() else None
        checks[name] = {'sha1': got, 'inSecretMap': want, 'same': got == want}

    check('v1', a.v1, inp['v1']['sha1'])
    check('v2', a.v2, inp['v2']['sha1'])
    check('gateExceptions', a.exceptions, inp['gateExceptions'])
    for key, want in inp['records'].items():
        ver, run = key.split('/')
        check(f'records {key}', (a.gate / ver / f'{run}_openings.json') if a.gate else None, want)
    for key, want in inp['keys'].items():
        check(f'key {key}', (a.data / key) if a.data else None, want)
    for name, want in inp['caches'].items():
        check(f'cache {name}', (a.data / name / 'prims.pkl') if a.data else None, want)
    for name, d in places_pub['drawings'].items():
        p = a.places.parent / d['cache']
        check(f"auditors' copy {name}", p if p.exists() else None, inp['caches'][name])
    bad = [k for k, v in checks.items() if isinstance(v, dict) and v.get('same') is False]
    assert not bad, f'not the files the audit set was made from: {bad}'

    # the public places are the secret map's places (ids, drawings, boxes within 1 mm)
    pub = {p['place']: p for p in places_pub['places']}
    assert sorted(pub) == sorted(secret['places']), 'places.json and the secret map name different places'
    for pid, s in secret['places'].items():
        assert pub[pid]['drawing'] == s['drawing'] and pub[pid]['floor'] == s['floorTag'], pid
        assert all(math.dist(p, q) <= 0.001 for p, q in zip(pub[pid]['box'], s['box'])), f'{pid}: the box differs'
        assert bool(pub[pid]['asksHinge']) == ('hinge' in s['asks']), pid

    V = {x: {} for x in AUDITORS}
    for x in AUDITORS:
        for v in docs[x]['verdicts']:
            assert v['place'] not in V[x], f'{x} judged {v["place"]} twice'
            V[x][v['place']] = verdict_row(v)
        assert sorted(V[x]) == sorted(secret['places']), f'{x} did not judge every place once'

    # ------------------------------------------------------------------ each place
    rows = []
    for pid in sorted(secret['places']):
        s = secret['places'][pid]
        main_run = 'suite_declared' if s['drawing'] == 'suite_revit' else s['inShort']['run']
        say = s['whatV1AndV2Say'][main_run]
        claims = {'key': s['keyOpeningsAlongBox'], 'v1': say['v1']['along'], 'v2': say['v2']['along']}
        assert all(len(c) <= 1 for c in claims.values()), pid
        claims = {k: (c[0] if c else None) for k, c in claims.items()}
        r = {'place': pid, 'tag': s['tag'], 'category': s['category'], 'drawing': s['drawing'], 'floor': s['floor'],
             'mainRun': main_run, 'gateEntries': sorted(s['gateEntries']), 'inShort': s['inShort'], 'why': s['why'],
             'asksHinge': 'hinge' in s['asks']}
        for x in AUDITORS:
            v = dict(V[x][pid])
            if v['real']:
                v['against'] = {k: against(S, c, v) for k, c in claims.items() if c}
                if r['asksHinge'] and v.get('hinge'):
                    hv = {k: hinge_against(v['hinge'], claims[k].get('reading')) for k in ('v1', 'v2') if claims[k]}
                    if claims['key'] and claims['key'].get('hingeFromEvidence'):
                        hv['key'] = hinge_against(v['hinge'], claims['key']['hingeFromEvidence'])
                    v['hingeAgainst'] = {k: h for k, h in hv.items() if h}
                g1, g2 = v['against'].get('v1'), v['against'].get('v2')
                if g1 and g2 and g1['sameKind'] != g2['sameKind']:
                    v['nearerFinder'] = 'v2 (by kind)' if g2['sameKind'] else 'v1 (by kind)'
                elif g1 and g2:
                    e1, e2, o1, o2 = g1['endsError'], g2['endsError'], g1['offsetOfMiddle'], g2['offsetOfMiddle']
                    v['nearerFinder'] = ('same' if abs(e1 - e2) < NEAR_TIE and abs(o1 - o2) < NEAR_TIE else
                                         'v2' if (e2, o2) < (e1, o1) else 'v1')
                elif g2:
                    v['nearerFinder'] = 'v2 (v1 reports nothing along the box)'
                elif g1:
                    v['nearerFinder'] = 'v1 (v2 reports nothing along the box)'
            r[x] = v
        both_real = all(r[x]['real'] for x in AUDITORS)
        none_real = all(r[x]['verdict'] == 'not an opening' for x in AUDITORS)
        r['agreement'] = 'both real' if both_real else 'both not an opening' if none_real else 'split'
        if both_real:
            r['sameKindBetweenAuditors'] = r[AUDITORS[0]]['kind'] == r[AUDITORS[1]]['kind']
            r['endsApartBetweenAuditors'] = compare({'a': r[AUDITORS[0]]['ends'][0], 'b': r[AUDITORS[0]]['ends'][1]},
                                                    {'a': r[AUDITORS[1]]['ends'][0], 'b': r[AUDITORS[1]]['ends'][1]})['endsError']
        if s['category'].startswith('suite') and both_real and s['tag'] in ('suite-SR-15', 'suite-SR-16'):
            owner = s['whatV1AndV2Say']['suite_owner']['v2']['along']
            r['ownerRolesV2'] = [{x: against(S, owner[0], r[x]) for x in AUDITORS}] if owner else []
            if owner and r['asksHinge']:
                r['ownerRolesV2'][0]['hinge'] = {x: hinge_against(r[x].get('hinge'), owner[0].get('reading')) for x in AUDITORS}
        r['tenNovAudit'] = s.get('tenNovAudit')
        rows.append(r)

    # ------------------------------------------------------------------ what the verdicts say, by category
    def v2_confirmed(r):
        """Both auditors read the place as door finder 2 does (the reading the gate's entry accepts)."""
        cat = r['category']
        if cat.startswith('removed by v2') or cat.startswith('not an opening'):
            return r['agreement'] == 'both not an opening'
        if r['agreement'] != 'both real':
            return False
        ok = True
        for x in AUDITORS:
            v = r[x]
            g2 = v['against'].get('v2')
            ok &= bool(g2 and g2['sameKind'] and g2['rightByScorer'])
            if cat.startswith('kept control'):
                k = v['against'].get('key')
                ok &= bool(k and k['sameKind'] and k['rightByScorer'])
            if v.get('nearerFinder', '').startswith('v1'):
                ok = False
            if r['asksHinge']:
                h = (v.get('hingeAgainst') or {}).get('v2') or {}
                ok &= bool(h.get('sameHingeEnd') and h.get('sameOpeningSide'))
        return bool(ok)

    for r in rows:
        r['readAsDoorFinder2Does'] = v2_confirmed(r)

    removed = [r for r in rows if r['category'].startswith('removed by v2')]
    real_on_removed = [r['place'] for r in removed if r['agreement'] == 'both real']
    split_on_removed = [r['place'] for r in removed if r['agreement'] == 'split']
    any_real_on_removed = [(r['place'], x) for r in removed for x in AUDITORS if r[x]['real']]

    # ------------------------------------------------------------------ the gate's written list (DR-7.3)
    entries = {}
    for eid, e in secret['gateEntries'].items():
        ps = e['places']
        if ps:
            prs = [next(r for r in rows if r['place'] == p) for p in ps]
            ok = all(r['readAsDoorFinder2Does'] for r in prs)
            if eid.endswith('-owner'):
                ok &= all(all(o[x]['sameKind'] and o[x]['rightByScorer'] for x in AUDITORS) and
                          all((o.get('hinge') or {}).get(x, {}).get('sameHingeEnd') and
                              (o.get('hinge') or {}).get(x, {}).get('sameOpeningSide') for x in AUDITORS)
                          for r in prs for o in r.get('ownerRolesV2', []))
                ok &= all(r.get('ownerRolesV2') for r in prs)
            entries[eid] = {'places': ps, 'acceptedByTheAuditors': bool(ok), 'how': 'this audit (both auditors)'}
        else:
            entries[eid] = {'places': [], 'acceptedByTheAuditors': None, 'how': 'settled before: ' + e['settledBy']}

    # the entries with no place: the 10 Nov audit's verdicts on them (both 10 Nov auditors)
    ten = None
    if a.ten_nov:
        tsec = rjson(a.ten_nov / 'secret_map.json')
        tver = {x: {v['place']: v for v in rjson(a.ten_nov / f'verdicts_{x}.json')['verdicts']} for x in AUDITORS}
        exc = {x['id']: x for x in rjson(a.exceptions)['exceptions']} if a.exceptions else {}
        ten = {'folder': str(a.ten_nov.name), 'secretMapSha1': sha1(a.ten_nov / 'secret_map.json'),
               'verdictsSha1': {x: sha1(a.ten_nov / f'verdicts_{x}.json') for x in AUDITORS}}

        def ten_place(key_id=None, det_id=None):
            for pid, s in tsec['places'].items():
                if (key_id and s['keyId'] == key_id) or (det_id and (s.get('detection') or {}).get('id') == det_id):
                    return pid, s
            return None, None

        def centre(o):
            return ((o['a'][0] + o['b'][0]) / 2, (o['a'][1] + o['b'][1]) / 2)

        settled = {'a-SR-01': ('SR-01', None), 'a-SR-02': ('SR-02', None), 'a-SR-04': ('SR-04', None), 'a-SR-11': ('SR-11', None),
                   'd-SR-08': ('SR-08', None), 'e-extra-003': (None, 'suite_revit-003'), 'e-extra-005': (None, 'suite_revit-005'),
                   'e-extra-011': (None, 'suite_revit-011'), 'e-extra-012': (None, 'suite_revit-012'),
                   'e-extra-014': (None, 'suite_revit-014'),
                   # the other half of ab-SR-15 / ab-SR-16: v1's recess passages 016 / 017 in front of the unit doors (rule f)
                   'ab-SR-15 (v1 passage 016)': (None, 'suite_revit-016'), 'ab-SR-16 (v1 passage 017)': (None, 'suite_revit-017')}
        def ten_ends(v):
            return v.get('ends') or ([v['a'], v['b']] if 'a' in v else None)

        for eid, (kid, did) in settled.items():
            pid, s = ten_place(kid, did)
            assert pid, eid
            claim = s['key'] if s['claimFrom'] == 'key' else s['detection']
            base = eid.split(' ')[0]
            at = exc.get(base, {}).get('at')
            tol = exc.get(base, {}).get('tol')
            vs = {x: tver[x][pid] for x in AUDITORS}
            ww = {x: (math.dist(*ten_ends(vs[x])) if ten_ends(vs[x]) else None) for x in AUDITORS}
            row = {'place10Nov': pid, 'source10Nov': s['source'],
                   'claim': f"{claim['kind']} {S.width(claim):.3f} m ({kid or did})",
                   'verdicts': {x: {'verdict': vs[x]['verdict'], 'kind': vs[x].get('kind'), 'width': r3(ww[x]),
                                    'confidence': vs[x].get('confidence')} for x in AUDITORS}}
            if at is not None:
                row['samePlaceAsTheEntry'] = math.dist(centre(claim), at) <= tol
            if kid:     # an opening v2 adds: both 10 Nov auditors real, with the key's kind and width
                row['accepted'] = all(vs[x]['verdict'] == 'real' and vs[x].get('kind') == claim['kind'] and ww[x] is not None
                                      and abs(ww[x] - S.width(claim)) <= max(0.10, 0.10 * S.width(claim)) for x in AUDITORS)
            else:       # a passage v2 removes: both 10 Nov auditors not real
                row['accepted'] = all(vs[x]['verdict'] == 'not real' for x in AUDITORS)
            if at is not None:
                row['accepted'] = row['accepted'] and row['samePlaceAsTheEntry']
            ten.setdefault('entries', {})[eid] = row
            said = ', '.join(f"{x} {vs[x]['verdict']}" + (f" {vs[x].get('kind')} {ww[x]:.3f} m" if vs[x]['verdict'] == 'real' else '')
                             for x in AUDITORS)
            if base in entries and not entries[base]['places']:
                entries[base]['acceptedByTheAuditors'] = row['accepted']
                entries[base]['how'] = f"the 10 Nov blind audit ({pid}, {s['source']}): {said}"
            elif base in entries:       # the other half of an entry judged here
                entries[base]['alsoThe10NovAudit'] = f"{row['claim']}: 10 Nov {pid}: {said}"
                entries[base]['acceptedByTheAuditors'] = bool(entries[base]['acceptedByTheAuditors'] and row['accepted'])

    accepted = sorted(k for k, v in entries.items() if v['acceptedByTheAuditors'] is True)
    not_accepted = sorted(k for k, v in entries.items() if v['acceptedByTheAuditors'] is False)
    unchecked = sorted(k for k, v in entries.items() if v['acceptedByTheAuditors'] is None)

    def tally(rs):
        return {k: sum(1 for r in rs if r['agreement'] == k) for k in ('both real', 'both not an opening', 'split')}

    cats = {}
    for r in rows:
        cats.setdefault(r['category'], []).append(r)
    by_cat = {c: {'places': [r['place'] for r in rs], **tally(rs),
                  'readAsDoorFinder2Does': sum(1 for r in rs if r['readAsDoorFinder2Does'])} for c, rs in cats.items()}

    must_change = bool(real_on_removed)
    outcome = {
        'rule': "DR-7.6: a passage door finder 2 removes that both auditors judge a real opening changes the rule before "
                "drop 2 (a split verdict is reported and changes nothing by itself)",
        'removedPassages': {r['place']: {'tag': r['tag'], 'agreement': r['agreement'],
                                         'verdicts': {x: f"{r[x]['verdict']} ({r[x]['confidence']})" for x in AUDITORS}}
                            for r in removed},
        'bothRealOnARemovedPassage': real_on_removed,
        'splitOnARemovedPassage': split_on_removed,
        'anyRealVerdictOnARemovedPassage': [f'{p} {x}' for p, x in any_real_on_removed],
        'ruleMustChange': must_change,
        'drop2': ('a rule must change: see bothRealOnARemovedPassage' if must_change else
                  f"drop 2 is drop 1: openings_v2.py sha1 {inp['v2']['sha1']} (no rule changes)"),
        'gateEntries': {'count': len(entries), 'accepted': len(accepted), 'notAccepted': not_accepted,
                        'notChecked': unchecked},
    }
    result = {
        'about': 'The blind audit of door finder 2 (DR-7.6, step OD): both auditors\' verdicts on the 17 places against the '
                 'secret map, made by analyze_audit.py. Development figures, never the held-out result.',
        'madeFrom': {'secretMap': {'file': a.secret.name, 'sha1': sha1(a.secret)},
                     'places': {'file': a.places.name, 'sha1': sha1(a.places)},
                     'verdicts': {x: {'file': f'verdicts_{x}.json', 'sha1': sha1(a.verdicts / f'verdicts_{x}.json'),
                                      'date': docs[x].get('date'), 'inputsUsed': docs[x].get('inputsUsed'),
                                      'notRead': docs[x].get('notRead')} for x in AUDITORS},
                     'seed': secret.get('seed')},
        'checks': checks,
        'outcome': outcome,
        'agreementBetweenTheAuditors': {**tally(rows), 'sameKindWhereBothReal': sum(1 for r in rows if r.get('sameKindBetweenAuditors')),
                                        'endsApartWhereBothReal (m, max)': max((r['endsApartBetweenAuditors'] for r in rows
                                                                                if 'endsApartBetweenAuditors' in r), default=None)},
        'byCategory': by_cat,
        'gateEntries': entries,
        'tenNovAudit': ten,
        'places': rows,
    }
    # never replace a result whose inputs were checked with one whose inputs were checked less
    nchk = sum(1 for v in checks.values() if isinstance(v, dict) and v.get('same'))
    a.out.mkdir(parents=True, exist_ok=True)
    target = a.out / 'audit_result.json'
    if target.exists():
        n_old = sum(1 for v in rjson(target).get('checks', {}).values() if isinstance(v, dict) and v.get('same'))
        if nchk < n_old:
            target = a.out / 'audit_result.rerun.json'
            print(f'note: audit_result.json there was made with {n_old} input checks and this run has {nchk}: '
                  f'written to {target.name} instead')
    target.write_text(json.dumps(result, indent=1, ensure_ascii=False), encoding='utf-8')

    # ------------------------------------------------------------------ report
    print('BLIND AUDIT OF DOOR FINDER 2 (DR-7.6): development figures, never the held-out result')
    print(f"checks: {nchk} files equal to those the audit set was made from; not given: "
          f"{sum(1 for v in checks.values() if v == 'not given')}")
    print(f"agreement between the auditors: {result['agreementBetweenTheAuditors']}")
    for c, v in by_cat.items():
        print(f"  {c}: {v['places']}  both real {v['both real']}, both not an opening {v['both not an opening']}, "
              f"split {v['split']}; read as door finder 2 does: {v['readAsDoorFinder2Does']}")
    print('places:')
    def brief(g):
        if not g['sameKind']:
            return f"{g['id']} is a {g['kind']}"
        return f"{g['id']} {'right' if g['rightByScorer'] else 'NOT RIGHT'} ends {g['endsError']:.3f}"

    for r in rows:
        bits = []
        for x in AUDITORS:
            v = r[x]
            s = f"{x}: {v['verdict']}"
            if v['real']:
                s += f" {v['width']:.3f} m [" + '; '.join(f"{k} {brief(g)}" for k, g in v['against'].items()) + ']'
                if v.get('nearerFinder'):
                    s += f" nearer: {v['nearerFinder']}"
                for k, h in (v.get('hingeAgainst') or {}).items():
                    same = h.get('sameHingeEnd', True) and h.get('sameOpeningSide', True)
                    s += f"; hinge vs {k}: {'same' if same else 'DIFFERS'}"
            bits.append(s)
        print(f"  {r['place']} {r['tag']} ({r['category']}): {r['agreement']}; "
              f"{'read as door finder 2 does' if r['readAsDoorFinder2Does'] else 'NOT read as door finder 2 does'}")
        for b in bits:
            print(f"      {b}")
    print(f"gate entries: {len(accepted)} of {len(entries)} accepted; not accepted {not_accepted}; not checked {unchecked}")
    print(f"removed passages: both real {real_on_removed}, split {split_on_removed}, any real {outcome['anyRealVerdictOnARemovedPassage']}")
    print(f"OUTCOME: rule must change: {must_change}. {outcome['drop2']}")
    print(f"wrote {target}")


if __name__ == '__main__':
    main()
