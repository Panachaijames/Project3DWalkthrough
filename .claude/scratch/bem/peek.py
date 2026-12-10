import json, sys, collections
for path in sys.argv[1:]:
    raw = open(path, 'rb').read()
    print('=====', path.split('/')[-1], len(raw), 'bytes; BOM' if raw[:3] == b'\xef\xbb\xbf' else '; no BOM')
    try:
        d = json.loads(raw.decode('utf-8-sig'))
    except Exception as e:
        print('NOT VALID JSON:', type(e).__name__, str(e)[:300]); continue
    print('top keys:', list(d.keys()))
    for k in ('format', 'sentAt', 'scene', 'units', 'prefix'):
        if k in d: print(' ', k, '=', json.dumps(d[k])[:200])
    for k in ('script', 'point'):
        v = d.get(k)
        if isinstance(v, dict):
            vv = {a: (b if not isinstance(b, list) else f'<list of {len(b)}>') for a, b in v.items()}
            print(' ', k, '=', json.dumps(vv)[:500])
        else:
            print(' ', k, '=', v)
    print('  levels =', json.dumps(d.get('levels'))[:300])
    rows = d.get('rows') or []
    print('  rows:', len(rows))
    c = collections.Counter()
    for r in rows:
        c['id'] += r.get('id') is not None
        c['key'] += r.get('key') is not None
        c['keyNew'] += bool(r.get('keyNew'))
        c['copyOf'] += r.get('copyOf') is not None
        c['built mark'] += r.get('built') is not None
        c['hidden'] += bool(r.get('hidden'))
        c['cls:' + str(r.get('cls'))] += 1
    print('  ', dict(c))
    print('  first row:', json.dumps(rows[0])[:700] if rows else None)
    print('  other keys:', {k: (v if not isinstance(v, (list, dict)) else type(v).__name__ + f'[{len(v)}]') for k, v in d.items() if k not in ('rows', 'script', 'point', 'levels')})
