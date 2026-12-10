"""R4b: the bank v2 offline file assembled with two templates, the API's own offline.offline_html (read only on the store).
argv: <data dir> <stale template copy> <fresh template> <out dir>"""
import sys
from pathlib import Path

from walkthrough_api import offline
from walkthrough_api.store.local import LocalStore

data, stale, fresh, out = (Path(a) for a in sys.argv[1:5])
store = LocalStore(data)
for name, tpl in (('offline-stale-12nov.html', stale), ('offline-fresh.html', fresh)):
    html = offline.offline_html(store, 'bank-sampeng', 2, tpl.read_text(encoding='utf-8'))
    (out / name).write_text(html, encoding='utf-8', newline='')
    print(name, len(html), 'bytes')
