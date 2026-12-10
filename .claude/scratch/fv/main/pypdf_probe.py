import sys, time, collections
from pypdf import PdfReader
from pypdf.generic import ContentStream
t0 = time.time()
r = PdfReader(sys.argv[1])
print('pages', len(r.pages), 'open %.1f s' % (time.time() - t0))
ocp = r.trailer['/Root'].get('/OCProperties')
print('layers (OCGs):', len(ocp['/OCGs']) if ocp else 0)
page = r.pages[8]
print('page 9 box', [float(x) for x in page.mediabox], 'rotate', page.get('/Rotate'))
props = page['/Resources'].get('/Properties', {})
print('page 9 /Properties entries', len(props))
t1 = time.time()
cs = ContentStream(page.get_contents(), r)
ops = collections.Counter(op.decode() if isinstance(op, bytes) else op for _, op in cs.operations)
print('page 9 operators: %d in %.1f s' % (sum(ops.values()), time.time() - t1))
print({k: ops[k] for k in ('m', 'l', 'c', 're', 'S', 'f', 'w', 'cm', 'q', 'Q', 'BDC', 'EMC', 'Do', 'BT', 'Tj', 'TJ') if k in ops})
names = collections.Counter()
for operands, op in cs.operations:
    if op == b'BDC' and operands and operands[0] == '/OC':
        ocg = props[operands[1]].get_object()
        names[str(ocg.get('/Name'))] += 1
print('marked layer blocks', sum(names.values()), 'distinct layers', len(names))
print(names.most_common(5))
