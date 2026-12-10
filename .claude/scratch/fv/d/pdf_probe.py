# Read-only probe of the DH3 show house PDF (Tier 2 feasibility for FV-5). Writes nothing.
import re, sys, zlib, collections
import pypdf

path = sys.argv[1]
r = pypdf.PdfReader(path)
print('pages', len(r.pages), 'pdf header', r.pdf_header)
raw = open(path, 'rb').read()
print('bytes', len(raw), 'xref streams', raw.count(b'/Type /XRef') + raw.count(b'/Type/XRef'),
      'object streams', raw.count(b'/Type /ObjStm') + raw.count(b'/Type/ObjStm'),
      'encrypt', b'/Encrypt' in raw)
root = r.trailer['/Root']
ocp = root.get('/OCProperties')
if ocp:
    ocgs = ocp.get_object().get('/OCGs')
    print('OCGs', len(ocgs))
    names = [o.get_object().get('/Name') for o in ocgs][:8]
    print('first OCG names', names)
filters = collections.Counter()
for pno in (8, 9):  # the plan pages the prototype used (pages 9 and 10, 0-based 8 and 9)
    pg = r.pages[pno]
    cont = pg.get_contents()
    data = cont.get_data() if cont is not None else b''
    ops = collections.Counter(re.findall(rb'(?<![A-Za-z])(BDC|EMC|re|m|l|c|h|S|s|f|w|d|cm|q|Q|Tj|TJ|Do)(?![A-Za-z])', data))
    print('page', pno + 1, 'content bytes', len(data), {k.decode(): v for k, v in ops.most_common()})
    xo = pg.get('/Resources', {}).get('/XObject')
    print('  xobjects', len(xo) if xo else 0)
    props = pg.get('/Resources', {}).get('/Properties')
    print('  properties (OC marks)', len(props) if props else 0)
    fonts = pg.get('/Resources', {}).get('/Font')
    if fonts:
        kinds = collections.Counter()
        for k, f in fonts.items():
            fo = f.get_object()
            kinds[(str(fo.get('/Subtype')), str(fo.get('/Encoding'))[:30], '/ToUnicode' in fo)] += 1
        print('  fonts', dict(kinds))
for obj in r.resolved_objects.values() if hasattr(r, 'resolved_objects') else []:
    pass
