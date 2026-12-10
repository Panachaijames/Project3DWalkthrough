import json,glob
for f in glob.glob('app/data/projects/*/builds/*/settings.json'):
    d=json.load(open(f,encoding='utf8'))
    ls=d.get('layers',{})
    print(f.split('\')[-3] if '\' in f else f, [k for k,v in ls.items() if v=='light'])
