"""The PDF's `convert:i` step (step FV, FV-6 points 2 - 3; the main session, 14 Dec 2026), run in a step child
(`step.py pdf`) under the reading limits:

    convert_pdf(pdf, out_dir, pages=, scale=, source=, scan_cache=, log=) -> {'pdf': {pages, scale, proposed}, ...}

1. the scan: every page's PdfPage and its room-name texts, kept in `scan_cache` (a JSON file beside the file's cache
   entries; the scan of a 104-page set takes about a minute, a second choice of pages reads it back);
2. no pages given (the first reading): the proposal (`propose.py`), unconfirmed until staff tick pages on the Files step;
3. the chosen pages into `plan.dxf` (`dxf.py`), the conversion report `conversion.json` (upload-contracts.ts
   ConversionReport, verdict `ok`, `converter` null, `pdf.pages` the scan) and `convert.log`.
A page out of range or a scale out of 1:20 - 1:1000 is `bad_settings`; a file pypdf cannot open, `convert_failed`; both
with a plain sentence.
"""
from __future__ import annotations

import hashlib
import time
from collections.abc import Callable
from pathlib import Path
from typing import Any

from .. import jsonfile
from . import dxf as D
from . import propose as P
from . import read as R

SCAN_FORMAT = 'pdf-scan/2'                  # /2: page sizes to 0.001 pt (the proposal's floor boxes are placed from them)


class PdfStepError(ValueError):
    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code


def _sha1(path: Path) -> str:
    h = hashlib.sha1()
    with open(path, 'rb') as f:
        for block in iter(lambda: f.read(1 << 20), b''):
            h.update(block)
    return h.hexdigest()


def _scan(reader: Any, cache: Path | None, log: Callable[[str], None]) -> dict[str, Any]:
    if cache is not None:
        try:
            got = jsonfile.read(cache)
            if got.get('format') == SCAN_FORMAT and len(got.get('pages') or []) == len(reader.pages):
                log(f'The page list was read before ({len(got["pages"])} pages).')
                return got
        except (OSError, ValueError, AttributeError, TypeError):
            pass
    t0 = time.time()
    infos, names = [], []
    for n in range(1, len(reader.pages) + 1):
        page = R.read_page(reader, n, keep=False)
        infos.append(R.page_info(page))
        names.append(P.room_names(page))
        if n % 10 == 0:
            log(f'Read {n} of {len(reader.pages)} pages.')
    got = {'format': SCAN_FORMAT, 'pages': infos, 'roomNames': names, 'seconds': round(time.time() - t0, 1)}
    if cache is not None:
        try:
            jsonfile.write(cache, got)
        except OSError:
            pass
    return got


def convert_pdf(pdf: Path, out_dir: Path, *, pages: list[int] | None, scale: int | None, source: dict[str, Any],
                scan_cache: Path | None = None, log: Callable[[str], None] = print) -> dict[str, Any]:
    t0 = time.time()
    try:
        reader = R.open_pdf(pdf)
    except R.PdfError as exc:
        raise PdfStepError('convert_failed', f'{source.get("name", "The PDF")} cannot be read: {exc}.') from exc
    try:
        scanned = _scan(reader, scan_cache, log)
    except R.PdfError as exc:
        raise PdfStepError('convert_failed', f'{source.get("name", "The PDF")} cannot be read: {exc}.') from exc
    infos = scanned['pages']
    count = len(infos)
    if count == 0:                                      # FVR, R4-8: nothing to choose from (an empty page tree)
        raise PdfStepError('convert_failed', f'{source.get("name", "The PDF")} has no pages to read: upload a PDF printed '
                                             f'from CAD.')
    proposed = not pages
    if proposed:
        pages, found = P.propose_pages(infos, scanned['roomNames'])
        scale = scale or found
    assert pages is not None
    pages = sorted(set(int(n) for n in pages))
    bad = [n for n in pages if not 1 <= n <= count]
    if bad:
        raise PdfStepError('bad_settings', f'The PDF has {count} page{"s" if count != 1 else ""}: there is no page {bad[0]}.')
    if scale is None or not R.SCALE_MIN <= int(scale) <= R.SCALE_MAX:
        raise PdfStepError('bad_settings', f'The scale 1:{scale} is outside 1:{R.SCALE_MIN} - 1:{R.SCALE_MAX}.')
    scale = int(scale)
    out_dir.mkdir(parents=True, exist_ok=True)
    plan = out_dir / 'plan.dxf'
    try:
        written = D.write_dxf(reader, pages, scale, plan)
    except R.PdfError as exc:
        raise PdfStepError('convert_failed', f'{source.get("name", "The PDF")} cannot be read: {exc}.') from exc
    listed = ', '.join(str(n) for n in pages)
    if not written['entities']:
        plural = 's' if len(pages) != 1 else ''
        # the tail: another page of the file with paths could be ticked, or none could (a one-page picture saved as PDF, a
        # blank file, or every page a picture): then "tick other pages" would send staff nowhere
        if any(i['paths'] > 0 for i in infos if i['n'] not in pages):
            tail = ' (a scanned page is a picture): tick other pages, or upload a PDF printed from CAD.'
        else:
            tail = (': the file is a picture (a scan, or an image saved as PDF) or blank, not a drawing plotted from CAD. '
                    'Upload the DWG or DXF, or a PDF plotted from AutoCAD or Revit.')
        raise PdfStepError('convert_failed' if proposed else 'bad_settings',
                           f'Page{plural} {listed} of {source.get("name", "the PDF")} hold{"" if plural else "s"} no lines '
                           f'or texts to read{tail}')
    which =(f'Read page{"s" if len(pages) != 1 else ""} {listed} of {count} at 1:{scale}'
             + (': the pages that name rooms. Tick the plan pages and confirm the scale on the Files step.'
                if proposed else '.'))
    notes = [which, 'A PDF has lines and texts only, no blocks: furniture and doors are read from their lines, as in a DWG '
                    'without blocks.']
    report = {
        'format': 'conversion-report/1',
        'source': {**source, 'kind': 'pdf', 'formatVersion': R.format_version(reader)},
        'converter': None,
        'dxf': {'sha1': _sha1(plan), 'bytes': plan.stat().st_size, 'acadVersion': 'AC1024', 'insUnits': 4,
                'auditErrors': 0, 'auditFixes': 0},
        'seconds': round(time.time() - t0, 2), 'peakMemoryMB': None, 'exitCode': None, 'messages': [],
        'totals': {'dwgEntities': None, 'dxfEntities': written['entities'], 'missing': 0, 'extra': 0, 'layerChanged': 0,
                   'emptyLayer': 0},
        'byLayer': [], 'lostBlocks': [], 'renamedBlocks': [], 'unknownObjects': 0, 'verdict': 'ok', 'notes': notes,
        'pdf': {'pages': infos},
    }
    jsonfile.write(out_dir / 'conversion.json', report)
    (out_dir / 'convert.log').write_text(
        '\n'.join([which, f'{written["entities"]} entities ({written["texts"]} texts) on {written["layers"]} layers '
                   f'in {written["seconds"]} s.', f'The scan took {scanned.get("seconds", 0)} s.']) + '\n',
        encoding='utf-8')
    log(which)
    return {'pdf': {'pages': pages, 'scale': scale, 'proposed': proposed}, 'entities': written['entities'],
            'formatVersion': report['source']['formatVersion']}
