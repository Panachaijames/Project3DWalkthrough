"""Result of the blind audit of the held-out run on `Pres-3.dwg` (cache pres3), step 7 of 7.
Done the way ../../suite_revit/audit/analyze_audit.py did it for the fifth drawing (10 Nov), here for two door finders.

  python -B keys/pres3/audit/analyze_audit.py            (Git Bash, from detector/)

Reads (and changes none of them): ../audit_secret/secret_map.json, verdicts_auditor1.json, verdicts_auditor2.json,
../pres3.json. The two door finders' outputs and code are only hashed (to check they are the files the audit places
were made from), not read.

The rule for the audited key (as on 10 Nov):
  - a scored key opening that BOTH auditors call not an opening leaves the key (it moves to "rejected");
  - an extra of either door finder that BOTH auditors accept as a real opening the key lacks is added (id AUD-nn,
    auditor 1's ends);
  - split verdicts stay as the key has them.

Writes:
  audit_result.json      every place with its source and both verdicts, the controls, the extras, the key openings,
                         what the auditors listed beside the places ("otherOpenings") and whether the key has it, the key
                         entries neither auditor named, the key changes
  ../pres3_audited.json  the audited key: a copy of ../pres3.json with the changes applied and an "audit" entry that
                         records each change and why (tools/score.py reads "openings" only)
"""
import hashlib, json, math, os, sys
from pathlib import Path

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
KEYDIR = HERE.parent
DETECTOR = HERE.parents[2]
sys.path.insert(0, str(DETECTOR / 'tools'))
import score as scorer                          # noqa: E402  tools/score.py, the referee (its matching rules)

KEY_PATH = KEYDIR / 'pres3.json'
SECRET = KEYDIR / 'audit_secret' / 'secret_map.json'
OUT_KEY = KEYDIR / 'pres3_audited.json'
AUDITORS = ['auditor1', 'auditor2']
FINDERS = ['doorFinder1', 'doorFinder2']
SOURCES = {'extra': 'finder extra', 'keyop': 'key opening missed or got wrong',
           'control': 'control: key opening found right by both finders'}


def sha1(p):
    return hashlib.sha1(Path(p).read_bytes()).hexdigest()


def load(p):
    return json.loads(Path(p).read_text(encoding='utf-8'))


def verdict_row(v):
    """One auditor's verdict on a place."""
    assert v['verdict'] in ('real', 'not real', 'unsure'), v['verdict']
    ends = v.get('ends')
    chk = v.get('claimCheck') or {}
    return {'verdict': v['verdict'], 'real': v['verdict'] == 'real', 'kind': v.get('kind'), 'subtype': v.get('subtype'),
            'ends': ends, 'width': round(math.dist(*ends), 4) if ends else None, 'clearWidth': v.get('clearWidth'),
            'ownClaimCheck': chk or None, 'whatItIs': v.get('whatItIs'), 'confidence': v.get('confidence'),
            'reason': v.get('reason')}


def others(doc):
    """What an auditor listed beside the places (the sweep of the whole plan)."""
    out = []
    for n in doc.get('otherOpenings', []):
        a, b = n['ends']
        out.append({'id': n['id'], 'kind': n['kind'], 'subtype': n.get('subtype'), 'a': a, 'b': b,
                    'width': round(math.dist(a, b), 3), 'confidence': n.get('confidence'),
                    'nearestPlace': n.get('nearestPlace'), 'reason': n.get('reason')})
    return out


def main():
    secret = load(SECRET)
    docs = {a: load(HERE / f'verdicts_{a}.json') for a in AUDITORS}
    key = load(KEY_PATH)
    KEYS = {o['id']: o for o in key['openings']}

    # the audit places were made from this key, these two outputs and this code
    checks = {'keySha1': sha1(KEY_PATH), 'keySha1InSecretMap': secret['keySha1']}
    assert checks['keySha1'] == checks['keySha1InSecretMap'], 'the key changed since the audit places were made'
    for f in FINDERS:
        s = secret['finders'][f]
        checks[f] = {'detections': s['detections'], 'detectionsSha1': sha1(DETECTOR / s['detections']),
                     'detectionsSha1InSecretMap': s['detectionsSha1'],
                     'codeSha1': sha1(DETECTOR / s['code']), 'codeSha1InSecretMap': s['codeSha1']}
        assert checks[f]['detectionsSha1'] == s['detectionsSha1'], f'{f}: the output changed since the audit places were made'
        assert checks[f]['codeSha1'] == s['codeSha1'], f'{f}: the code in detector/ is not the code that was run'
    prims = Path(os.environ.get('OPENINGS_DATA', '')) / 'pres3' / 'prims.pkl'
    if os.environ.get('OPENINGS_DATA') and prims.exists():
        checks['primsSha1'] = sha1(prims)
        checks['primsSha1InSecretMap'] = secret['primsSha1']
        assert checks['primsSha1'] == secret['primsSha1'], 'the drawing cache is not the one the places were drawn from'

    V = {a: {v['place']: verdict_row(v) for v in docs[a]['verdicts']} for a in AUDITORS}
    places = sorted(secret['places'])
    for a in AUDITORS:
        assert sorted(V[a]) == places, f'{a} did not judge every place'

    rows = []
    for pid in places:
        s = secret['places'][pid]
        if s['claimFrom'] == 'key':
            claim = s['key']
        else:                                         # 'detection of door finder 1' (or 2): that finder's detection
            claim = s['doorFinder1' if 'finder 1' in s['claimFrom'] else 'doorFinder2']['detection']
        r = {'place': pid, 'source': s['source'], 'keyId': s['keyId'],
             'detections': {f: (s[f]['detection'] or {}).get('id') for f in FINDERS},
             'finders': {f: s[f]['says'] for f in FINDERS},
             'claimFrom': s['claimFrom'], 'claimedKind': claim['kind'], 'claimedWidth': round(scorer.width(claim), 3),
             'claimedEnds': [claim['a'], claim['b']]}
        for k in ('extraOf', 'missedBy', 'otherKindBy', 'notRightBy', 'foundRightBy'):
            if k in s: r[k] = s[k]
        for a in AUDITORS:
            v = V[a][pid]
            r[a] = v
            if v['real']:                            # a real opening: by the scorer's rules, the same as the claim?
                cand = {'a': v['ends'][0], 'b': v['ends'][1], 'kind': v['kind']}
                wk = scorer.width(claim)
                v['matchesClaimByScorer'] = bool(scorer.match([claim], [cand]))
                v['kindRight'] = v['kind'] == claim['kind']
                v['widthRight'] = abs(scorer.width(cand) - wk) <= max(0.10, 0.10 * wk)
                v['widthDiff'] = round(scorer.width(cand) - wk, 4)
                e = min(max(math.dist(cand['a'], claim['a']), math.dist(cand['b'], claim['b'])),
                        max(math.dist(cand['a'], claim['b']), math.dist(cand['b'], claim['a'])))
                v['endsOff'] = round(e, 4)
        both_real = all(r[a]['real'] for a in AUDITORS)
        none_real = all(r[a]['verdict'] == 'not real' for a in AUDITORS)
        r['agreement'] = 'both real' if both_real else 'both not real' if none_real else 'split'
        rows.append(r)

    def of(src):
        return [r for r in rows if r['source'] == src]

    controls, extras, keyops = of(SOURCES['control']), of(SOURCES['extra']), of(SOURCES['keyop'])
    assert len(controls) + len(extras) + len(keyops) == len(rows) == secret['total']

    def tally(rs):
        return {k: sum(1 for r in rs if r['agreement'] == k) for k in ('both real', 'both not real', 'split')}

    def on_key(rs, a):
        return {'places': len(rs),
                'calledReal': sum(1 for r in rs if r[a]['real']),
                'calledRealWithTheKeysKind': sum(1 for r in rs if r[a]['real'] and r[a]['kindRight']),
                'withTheKeysKindAndWidth': sum(1 for r in rs if r[a]['real'] and r[a]['kindRight'] and r[a]['widthRight']),
                'withTheKeysEndsTo1mm': sum(1 for r in rs if r[a]['real'] and r[a]['endsOff'] <= 0.001)}

    ctrl = {a: on_key(controls, a) for a in AUDITORS}
    keyop = {a: on_key(keyops, a) for a in AUDITORS}
    ext = {a: {'extras': len(extras), 'rejected': sum(1 for r in extras if r[a]['verdict'] == 'not real'),
               'accepted': sum(1 for r in extras if r[a]['real']),
               'unsure': sum(1 for r in extras if r[a]['verdict'] == 'unsure')} for a in AUDITORS}

    # what the auditors listed beside the places: is it in the key (scored or optional)?
    seen = {}
    for a in AUDITORS:
        lst = others(docs[a])
        for n in lst:
            m = scorer.match(key['openings'], [n])
            o = key['openings'][m[0][0]] if m else None
            n['keyId'] = o['id'] if o else None
            n['keyOptional'] = bool(o.get('optional')) if o else None
            n['keyKind'] = o['kind'] if o else None
            n['keyWidth'] = round(scorer.width(o), 3) if o else None
            n['widthRight'] = (abs(n['width'] - scorer.width(o)) <= max(0.10, 0.10 * scorer.width(o))) if o else None
        seen[a] = lst
    not_in_key = [(a, n) for a in AUDITORS for n in seen[a] if not n['keyId']]

    # key entries neither auditor named, as a place or beside the places (the curtain-wall facets were left out by the
    # instructions: "do not list their facets")
    named = {a: {r['keyId'] for r in rows if r['keyId'] and r[a]['real']} | {n['keyId'] for n in seen[a] if n['keyId']}
             for a in AUDITORS}
    facets = {o['id'] for o in key['openings'] if o['kind'] == 'window' and o.get('optional')}
    unnamed = {a: sorted(i for i in KEYS if i not in named[a] and i not in facets) for a in AUDITORS}

    # ---- the key changes, by the rule in the docstring
    changes = []
    out = json.loads(json.dumps(key))
    for r in keyops + controls:
        if r['agreement'] == 'both not real':
            o = next(x for x in out['openings'] if x['id'] == r['keyId'])
            out['openings'].remove(o)
            why = 'both auditors judged the place not an opening: ' + ' / '.join(str(r[a]['whatItIs']) for a in AUDITORS)
            out.setdefault('rejected', []).append({'id': r['keyId'] + ' (removed by the blind audit)',
                                                   'where': [round(c, 3) for c in scorer.centre(o)],
                                                   'reason': why, 'floor': o.get('floor')})
            changes.append({'change': 'removed', 'keyId': r['keyId'], 'place': r['place'], 'why': why})
    n = 0
    for r in extras:
        if r['agreement'] == 'both real':
            n += 1
            v = r[AUDITORS[0]]
            a_, b_ = v['ends']
            first = next(iter(KEYS.values()))
            why = 'both auditors judged the extra a real opening that the key lacks'
            out['openings'].append({'id': f'AUD-{n:02d}', 'kind': v['kind'], 'subtype': 'added by the blind audit (both auditors)',
                                    'a': a_, 'b': b_, 'width': round(math.dist(a_, b_), 4), 'host': 'wall',
                                    'evidence': str(v['whatItIs']), 'confidence': 'medium', 'optional': False,
                                    'agreement': 'audited', 'floor': first.get('floor'), 'part': first.get('part')})
            changes.append({'change': 'added', 'keyId': f'AUD-{n:02d}', 'place': r['place'], 'detections': r['detections'],
                            'why': why})

    scored = lambda k: sum(1 for o in k['openings'] if not o.get('optional'))
    splits = [r['place'] for r in rows if r['agreement'] == 'split']
    audit = {
        'what': 'Blind audit of the held-out run (step 6 of 7), applied in step 7 by audit/analyze_audit.py',
        'date': '2026-11-24',
        'places': len(rows), 'auditors': AUDITORS,
        'rule': 'a scored key opening both auditors call not an opening is removed; an extra of either door finder both '
                'auditors accept as a real opening the key lacks is added; split verdicts stay as the key has them',
        'controls': {'count': len(controls), **tally(controls), 'perAuditor': ctrl},
        'extras': {'count': len(extras), **tally(extras), 'perAuditor': ext},
        'keyOpeningsMissedOrGotWrong': {'count': len(keyops), **tally(keyops), 'perAuditor': keyop},
        'otherOpeningsListed': {a: {'count': len(seen[a]), 'inTheKey': sum(1 for x in seen[a] if x['keyId']),
                                    'notInTheKey': sum(1 for x in seen[a] if not x['keyId'])} for a in AUDITORS},
        'keyEntriesNotNamed': unnamed,
        'changes': changes,
        'result': (f'{len(changes)} change(s)' if changes else
                   'no change: no scored key opening was called not an opening by both auditors (none by either), and no '
                   'extra was accepted by both (none by either)' + ('' if splits else '; there was no split verdict') +
                   '. The openings of this file are those of pres3.json.'),
        'scoredOpenings': {'keyAsMade': scored(key), 'audited': scored(out)},
        'madeFrom': {'key': 'pres3.json', 'keySha1': checks['keySha1']},
    }
    out['audit'] = audit
    if not changes:
        assert out['openings'] == key['openings']
    OUT_KEY.write_text(json.dumps(out, indent=1, ensure_ascii=False), encoding='utf-8')
    (HERE / 'audit_result.json').write_text(json.dumps({
        'about': 'Result of the blind audit (step 7 of 7): made by analyze_audit.py from ../audit_secret/secret_map.json and the '
                 'two verdict files. The places came from two door finders (door finder 1 = openings.py, door finder 2 = '
                 'openings_v2.py); the auditors were told nothing of finders or sources.',
        'checks': checks, 'controls': {**tally(controls), 'perAuditor': ctrl}, 'extras': {**tally(extras), 'perAuditor': ext},
        'keyOpeningsMissedOrGotWrong': {**tally(keyops), 'perAuditor': keyop},
        'keyChanges': changes, 'places': rows, 'otherOpeningsListed': seen, 'keyEntriesNotNamed': unnamed},
        indent=1, ensure_ascii=False), encoding='utf-8')

    # ---- report
    print(f"{len(rows)} places: {len(controls)} controls, {len(extras)} extras, {len(keyops)} key openings missed or got wrong "
          f"by at least one finder")
    print('checks:', json.dumps(checks))
    print('\n=== CONTROLS (key openings both finders found right; the auditors could not tell them from the others) ===')
    for a in AUDITORS:
        c = ctrl[a]
        print(f"  {a}: real {c['calledReal']}/{c['places']}, with the key's kind {c['calledRealWithTheKeysKind']}, kind and width "
              f"{c['withTheKeysKindAndWidth']}, ends within 1 mm {c['withTheKeysEndsTo1mm']}")
    print('\n=== EXTRAS (detections the key does not list) ===')
    print('  ', tally(extras))
    for r in extras:
        print(f"  {r['place']} {r['detections']} ({', '.join(r['extraOf'])}) {r['claimedKind']} w {r['claimedWidth']:.3f}: {r['agreement']}")
        for a in AUDITORS:
            print(f"       {a}: {r[a]['verdict']} ({r[a]['confidence']}): {r[a]['whatItIs']}")
    print('\n=== KEY OPENINGS a finder missed or got wrong ===')
    print('  ', tally(keyops))
    for a in AUDITORS:
        c = keyop[a]
        print(f"  {a}: real {c['calledReal']}/{c['places']}, with the key's kind {c['calledRealWithTheKeysKind']}, kind and width "
              f"{c['withTheKeysKindAndWidth']}, ends within 1 mm {c['withTheKeysEndsTo1mm']}")
    for r in keyops:
        who = '; '.join(f"{k} {', '.join(r[k])}" for k in ('missedBy', 'otherKindBy', 'notRightBy', 'foundRightBy') if r.get(k))
        print(f"  {r['place']} {r['keyId']} {r['claimedKind']} w {r['claimedWidth']:.3f} ({who}): {r['agreement']}; " +
              '; '.join(f"{a} {r[a]['kind']} w {r[a]['width']:.3f} kind {'ok' if r[a]['kindRight'] else 'DIFFERS'} "
                        f"width {'ok' if r[a]['widthRight'] else 'DIFFERS'} ends off {r[a]['endsOff']:.4f}" for a in AUDITORS if r[a]['real']))
    for r in controls:
        print(f"  control {r['place']} {r['keyId']} {r['claimedKind']} w {r['claimedWidth']:.3f}: {r['agreement']}; " +
              '; '.join(f"{a} {r[a]['kind']} w {r[a]['width']:.3f} ends off {r[a]['endsOff']:.4f}" for a in AUDITORS if r[a]['real']))
    print('\n=== LISTED BESIDE THE PLACES: is it in the key? ===')
    for a in AUDITORS:
        for x in seen[a]:
            print(f"  {a} {x['id']:4} {x['kind']:8} w {x['width']:.3f} conf {x['confidence']} at {[round(c, 2) for c in scorer.centre(x)]}"
                  f" -> {('key ' + x['keyId'] + (' (optional)' if x['keyOptional'] else ' (scored)') + ' ' + x['keyKind'] + ' w ' + format(x['keyWidth'], '.3f') + ('' if x['widthRight'] else ' WIDTH DIFFERS')) if x['keyId'] else 'NOT IN THE KEY'}")
    print(f"  not in the key: {len(not_in_key)}")
    for a in AUDITORS:
        print(f"  key entries {a} named neither as a place nor beside them (curtain-wall facets left out by the instructions): "
              f"{', '.join(unnamed[a]) or 'none'}")
    print('\n=== KEY CHANGES ===')
    for c in changes:
        print('  ', c)
    print('  none' if not changes else f'  {len(changes)} change(s)')
    print(f"\nwrote {OUT_KEY.name}: {scored(out)} scored openings ({scored(key)} in the key as made), "
          f"{sum(1 for o in out['openings'] if o.get('optional'))} optional; and audit_result.json")


if __name__ == '__main__':
    main()
