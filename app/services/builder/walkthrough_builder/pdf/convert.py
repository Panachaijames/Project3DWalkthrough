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

Step PI (PI-1 stage B, 18 Dec 2026): a chosen PICTURE page (the scan titles it `Picture <W> × <H> px`, propose.is_picture)
is decoded and read by the picture reader (`picture_page.py`, `picture.py`) BEFORE the scale is settled: on the first
reading, a proposal of picture pages takes its scale from the first picture's furniture (`picture_page.guess_scale`,
1:100 without a guess). Its walls, floors, furniture and line-work go into `plan.dxf` on the four PICTURE layers; the
conversion's notes are the reader's own for staff (with the vector PDF's note too when vector pages were read with it);
the picture itself and `pictures.json` are written beside `plan.dxf` and named in the result (`pictures`). Refused, each
with a sentence: a picture above 40 megapixels or one in which no wall and no floor is read (`convert_failed` on a first
reading, `bad_settings` for staff's choice), a picture that cannot be decoded or is drawn at a slant (`convert_failed`),
pages with no lines, no texts and no picture (blank).

A vector PDF printed through a printer driver has no layers (18 Dec 2026): when every chosen vector page has `layers == 0`
in the scan, the notes carry `NO_LAYERS` after the no-blocks note, and convert.log says "No page read has layers.".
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

SCAN_FORMAT = 'pdf-scan/3'                  # /2: page sizes to 0.001 pt (the proposal's floor boxes are placed from them);
                                            # /3: picture pages titled `Picture <W> × <H> px` (step PI)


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


#: the note on a vector PDF in which no chosen vector page has layers (printed to PDF, not exported with its layers): the third
#: note, after "Read page ..." and the no-blocks note, before any picture notes (notes[0] is read by the plan's source token)
NO_LAYERS = ('This PDF has no layers (it was printed to PDF, not exported with its layers): its lines are grouped by pen width '
             'only, so the app cannot tell walls from furniture. Upload the DWG or DXF when there is one; otherwise give the pen '
             'widths that draw the walls the role Walls on the Layers step.')

#: what a readable plan picture looks like (the refusal of a picture in which nothing is read)
READABLE = ('a plan picture is read by its colours: solid black or dark grey walls on a white or light background, '
            'ideally with each floor a flat colour and the furniture drawn white on it')


def _read_pictures(reader: Any, pages: list[int], infos: list[dict[str, Any]], name: str, code: str,
                   log: Callable[[str], None]) -> dict[int, Any]:
    """Step PI: the chosen picture pages decoded and read -> {n: PicturePage with its read}."""
    from . import picture as PIC  # noqa: PLC0415 - numpy, Pillow, shapely: only a picture page needs them
    from . import picture_page as PP  # noqa: PLC0415
    out = {}
    for n in pages:
        if not P.is_picture(infos[n - 1]):
            continue
        try:
            pp = PP.load(reader, R.read_page(reader, n, keep=False), name)
            pp.read = PIC.read_picture(pp.image)
        except PIC.PictureError as exc:
            raise PdfStepError(code, str(exc)) from exc
        except R.PdfError as exc:
            raise PdfStepError('convert_failed', f'{name[:1].upper()}{name[1:]} cannot be read: {exc}.') from exc
        r = pp.read
        if not r.walls and not r.areas:
            raise PdfStepError(code, f'Page {n} of {name} is a picture in which no walls and no floors could be read: '
                                     f'{READABLE}.')
        log(f'Page {n} is a picture of {pp.size[0]} \u00d7 {pp.size[1]} pixels: {len(r.walls)} walls, {len(r.areas)} '
            f'floor areas, {len(r.furniture)} furniture pieces read in {r.seconds} s.')
        out[n] = pp
    return out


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
    scale_given = scale is not None
    if proposed:
        pages, found = P.propose_pages(infos, scanned['roomNames'])
        scale = scale or found
    assert pages is not None
    pages = sorted(set(int(n) for n in pages))
    bad = [n for n in pages if not 1 <= n <= count]
    if bad:
        raise PdfStepError('bad_settings', f'The PDF has {count} page{"s" if count != 1 else ""}: there is no page {bad[0]}.')
    # step PI: the picture pages are read before the scale is settled (a proposal of pictures takes the first one's guess)
    pictures = _read_pictures(reader, pages, infos, source.get('name') or 'the PDF',
                              'convert_failed' if proposed else 'bad_settings', log)
    all_pictures = bool(pictures) and len(pictures) == len(pages)
    guessed = False
    if proposed and all_pictures and not scale_given:
        from .picture_page import guess_scale  # noqa: PLC0415
        scale = guess_scale(pictures[pages[0]]) or P.DEFAULT_SCALE
        guessed = True
    if scale is None or not R.SCALE_MIN <= int(scale) <= R.SCALE_MAX:
        raise PdfStepError('bad_settings', f'The scale 1:{scale} is outside 1:{R.SCALE_MIN} - 1:{R.SCALE_MAX}.')
    scale = int(scale)
    out_dir.mkdir(parents=True, exist_ok=True)
    plan = out_dir / 'plan.dxf'
    try:
        written = D.write_dxf(reader, pages, scale, plan, pictures=pictures)
    except R.PdfError as exc:
        raise PdfStepError('convert_failed', f'{source.get("name", "The PDF")} cannot be read: {exc}.') from exc
    listed = ', '.join(str(n) for n in pages)
    if not written['entities']:
        plural = 's' if len(pages) != 1 else ''
        # the tail: another page of the file with paths or a picture could be ticked, or none could (a blank file)
        if any(i['paths'] > 0 or P.is_picture(i) for i in infos if i['n'] not in pages):
            tail = f': {"they are" if plural else "it is"} blank. Tick other pages.'
        else:
            tail = (f': {"they are" if plural else "it is"} blank. Upload the DWG or DXF, a PDF plotted from AutoCAD or '
                    f'Revit, or a picture of the plan.')
        raise PdfStepError('convert_failed' if proposed else 'bad_settings',
                           f'Page{plural} {listed} of {source.get("name", "the PDF")} hold{"" if plural else "s"} no lines '
                           f'or texts to read and no picture{tail}')
    which =(f'Read page{"s" if len(pages) != 1 else ""} {listed} of {count} at 1:{scale}'
             + ((': the first picture page' if all_pictures else ': the pages that name rooms')
                + '. Tick the plan pages and confirm the scale on the Files step.' if proposed else '.'))
    notes = [which]
    unlayered = False
    if not all_pictures:
        notes.append('A PDF has lines and texts only, no blocks: furniture and doors are read from their lines, as in a DWG '
                     'without blocks.')
        # a PDF printed through a driver has no layers: every line lands on `PDF · <width> pt`, nothing can be proposed as a
        # wall, and the build would fail later with "holds nothing on a wall or column layer": say it here, once
        flat = [n for n in pages if not P.is_picture(infos[n - 1])]
        unlayered = bool(flat) and all(infos[n - 1].get('layers') == 0 for n in flat)
        if unlayered:
            notes.append(NO_LAYERS)
    sidecar: list[str] = []
    if pictures:
        from . import picture_page as PP  # noqa: PLC0415
        for n in sorted(pictures):
            notes += PP.notes(pictures[n], scale, guessed, len(pictures) > 1)
        sidecar = PP.sidecar(out_dir, list(pictures.values()), scale, D.page_origins(reader))
        sidecar = sidecar[-1:] + sidecar[:-1]                # pictures.json first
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
    lines = [which, f'{written["entities"]} entities ({written["texts"]} texts) on {written["layers"]} layers '
                    f'in {written["seconds"]} s.', f'The scan took {scanned.get("seconds", 0)} s.']
    if unlayered:
        lines.append('No page read has layers.')
    for n in sorted(pictures):
        pp, c = pictures[n], written['pictures'].get(n, {})
        lines.append(f'Page {n}: a picture of {pp.size[0]} x {pp.size[1]} px ({pp.stored}), decoded in {pp.seconds} s and '
                     f'read in {pp.read.seconds} s: {c.get("walls", 0)} wall hatches, {c.get("areas", 0)} floor outlines, '
                     f'{c.get("furniture", 0)} furniture outlines, {c.get("lines", 0)} line outlines '
                     f'({c.get("lineVertices", 0)} vertices); guess {pp.read.px_per_metre_guess} px/m.')
    if sidecar:
        lines.append('Beside the plan: ' + ', '.join(sidecar) + '.')
    (out_dir / 'convert.log').write_text('\n'.join(lines) + '\n', encoding='utf-8')
    log(which)
    return {'pdf': {'pages': pages, 'scale': scale, 'proposed': proposed}, 'entities': written['entities'],
            'formatVersion': report['source']['formatVersion'], 'pictures': sidecar}
