import json,glob
for f in glob.glob('data/projects/*/builds/*/runs/*prepare/out/sources/*/drawing.json'):
    d=json.load(open(f,encoding='utf8'))
    print(f[:60], list(d.keys())[:12])
    L=d.get('layers')
    if isinstance(L,dict):
        for k,v in L.items():
            if 'LITE' in k.upper() or 'LIGHT' in k.upper(): print(k, json.dumps(v)[:600])
    elif isinstance(L,list):
        for v in L:
            if 'LITE' in json.dumps(v).upper(): print(json.dumps(v)[:600])
