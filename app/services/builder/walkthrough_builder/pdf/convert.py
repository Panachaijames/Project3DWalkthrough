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

Step PV (18 Dec 2026): a chosen vector page with no layers is read by the rules of a printed page (`printed.py`) when they
apply (its walls drawn as solid fills): the walls, one floor outline, the furniture outlines and the lettering go on the
four PRINTED layers (`layers.PRINTED_ROLES`, proposed their roles whatever their counts), its other lines stay on the
`PDF · <w> pt` layers. On the first reading with no scale given and no scale written on a chosen page, the scale is the
rules' guess (`printed.guess_scale`: door gaps and the thinnest walls, snapped to a usual scale; 1:100 when they give
none). The notes then say what was read, what a printed PDF cannot give and that the scale is a guess, in place of
`NO_LAYERS`, which stays for a page without layers that the rules cannot read. A page on which the rules fail is written
as before, never refused for it. PV-A follow-up (18 Dec 2026): the rules have a budget (`printed.MAX_PAGE_PATHS` ...
`MAX_TOTAL`), counted, not timed, so a file always reads the same way and the rules never take a reading past its limits:
a page past it is read as before, with `NO_LAYERS` and a note naming the page and why (`budget_note`); a page of too many
stroke lines keeps its walls and floor and its notes say the furniture was left out; each is a line of convert.log.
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


class _Spent(Exception):
    """PV-A follow-up: the printed pages read so far (`used` pages at the limit) leave no room for this one (`share`)."""

    def __init__(self, used: float, share: float) -> None:
        super().__init__(f'{used:.2f} + {share:.2f}')
        self.used, self.share = used, share


def _read_printed(reader: Any, pages: list[int], infos: list[dict[str, Any]], name: str,
                  log: Callable[[str], None], left: dict[int, Any] | None = None,
                  said: list[str] | None = None) -> dict[int, Any]:
    """Step PV: the chosen vector pages with no layers read by the rules of a printed PDF -> {n: printed.PrintedPage}
    (its plate and furniture are added once the scale is settled). A page the rules do not apply to (no wall-like solid
    fills) is left out and written as before; so is one on which the rules fail, said in the log: never a refusal.
    PV-A follow-up: so is a page past the rules' budget (`printed.TooBig`: the scan's count of its paths, checked before
    the page is read again, then its fills), and every page once the pages before it have used printed.MAX_TOTAL of
    the budget (`printed.share`): `left` gets {n: the TooBig, or None for the total}, `said` the convert.log lines."""
    from . import printed as PV  # noqa: PLC0415 - shapely: only a page with no layers needs it
    left = {} if left is None else left
    said = [] if said is None else said
    used = 0.0
    out = {}
    for n in pages:
        info = infos[n - 1]
        if P.is_picture(info) or info.get('layers') != 0 or not info.get('paths'):
            continue
        t0 = time.time()
        try:
            if info['paths'] > PV.MAX_PAGE_PATHS:                   # too large alone: not even read again
                raise PV.TooBig('lines and fills', info['paths'], PV.MAX_PAGE_PATHS)
            if used + info['paths'] / PV.MAX_PAGE_PATHS > PV.MAX_TOTAL:
                raise _Spent(used, info['paths'] / PV.MAX_PAGE_PATHS)
            page = R.read_page(reader, n, keep=True)
            share = PV.share(page, info['paths'])
            if share <= 1:                                          # past 1, read_printed finds it too large
                if used + share > PV.MAX_TOTAL:
                    raise _Spent(used, share)
                used += share
            got = PV.read_printed(page)
        except R.PdfError as exc:
            raise PdfStepError('convert_failed', f'{name[:1].upper()}{name[1:]} cannot be read: {exc}.') from exc
        except _Spent as spent:
            left[n] = None
            said.append(f'Page {n}: the printed pages before it hold as much as the rules of a printed PDF read in time '
                        f'({spent.used:.2f} of {PV.MAX_TOTAL:g} pages at the limit, this page {spent.share:.2f}): read as '
                        f'before.')
            log(said[-1])
            continue
        except PV.TooBig as big:
            left[n] = big
            said.append(f'Page {n} holds {big} of a printed PDF in time: read as before.')
            log(said[-1])
            continue
        except Exception as exc:                                    # noqa: BLE001 - the rules never refuse a page
            log(f'Page {n}: the rules of a printed PDF failed ({type(exc).__name__}: {str(exc)[:120]}); read as before.')
            continue
        if got is None:
            log(f'Page {n} has no layers and no walls drawn as solid fills: read as before.')
            continue
        out[n] = PV.PrintedPage(n=n, page=page, read=got, seconds=round(time.time() - t0, 2))
    return out


def _finish_printed(printed: dict[int, Any], scale: int, log: Callable[[str], None],
                    said: list[str] | None = None) -> dict[int, Any]:
    """Step PV: each printed page's plate and furniture at the settled scale. A page on which they fail is read as before.
    PV-A follow-up: a page of more stroke lines than printed.MAX_FURNITURE_LINES keeps its walls and plate, its furniture
    is not looked for (`lines_left`; `said` gets the convert.log line)."""
    from . import printed as PV  # noqa: PLC0415
    said = [] if said is None else said
    out = {}
    for n, pp in printed.items():
        t0 = time.time()
        try:
            lines = PV.stroke_lines(pp.page)
            pp.plates = PV.floor_outline(pp.read, pp.page, scale, lines)
            if len(lines) > PV.MAX_FURNITURE_LINES:
                pp.lines_left = len(lines)
                said.append(f'Page {n} holds {len(lines):,} stroke lines, more than the {PV.MAX_FURNITURE_LINES:,} '
                            f'searched for furniture: its walls and floor are read, its furniture is not looked for.')
                log(said[-1])
            else:
                pp.furniture = PV.furniture(pp.read, pp.page, scale, pp.plates, lines)
        except Exception as exc:                                    # noqa: BLE001 - the rules never refuse a page
            log(f'Page {n}: the floor or furniture of a printed PDF failed ({type(exc).__name__}: {str(exc)[:120]}); '
                f'read as before.')
            continue
        pp.seconds = round(pp.seconds + time.time() - t0, 2)
        out[n] = pp
    return out


def printed_notes(pp: Any, scale: int, several: bool) -> list[str]:
    """Step PV: what the rules of a printed PDF read on a page, and what such a page cannot give, for staff."""
    from .place import MM_PER_PT  # noqa: PLC0415
    head = f'Page {pp.n}: ' if several else ''
    m = MM_PER_PT * scale / 1000.0                                  # metres a point
    length = sum(p.area for p in pp.read.walls) / max(pp.read.w0, 1e-9) * m
    area = sum(p.area for p in pp.plates) * m * m
    boxes = len(pp.furniture)
    floor = (f'one floor under the walls\' outline ({area:.0f} m\u00b2)' if len(pp.plates) == 1 else
             f'{len(pp.plates)} floors under the walls\' outline ({area:.0f} m\u00b2)' if pp.plates else 'no floor')
    found = (f'{floor} and {boxes} furniture box{"es" if boxes != 1 else ""} from the shapes inside it.' if not pp.lines_left
             else f'{floor}; the furniture was left out, as the page holds too many lines to look for it in time '
                  f'({pp.lines_left:,}).')
    return [f'{head}This PDF has no layers (it was printed to PDF), so it was read by its drawing: the walls from its solid '
            f'black fills (about {length:.0f} m of wall), ' + found,
            f'{head}A printed PDF does not say which lines are doors or glass, nor what the rooms are called (its lettering '
            f'is drawn as shapes, not text): doors and windows are found from their line-work where it is clear, other '
            f'gaps in the walls are left open, and the rooms have no names. The lettering is shown on the plan, not built.']


def printed_scale_note(n: int, ev: dict[str, Any] | None, scale: int, several: bool) -> str:
    """Step PV: the first reading's guess of the scale of printed page `n` (its evidence `ev`), and where to correct it."""
    head = f'Page {n}: ' if several else ''
    ev = ev or {}
    where = ('Correct it on the Files step, or with "Set the scale from a known length" on the Floors step: the plan\'s '
             'own dimension figures give such a length.')
    if ev.get('doors'):
        return (f'{head}The scale 1:{scale} is a guess from the drawing: at 1:{scale}, {ev["doors"]} gaps in the walls are '
                f'a door\'s width (about {ev["doorM"]:.2f} m) and the thinnest walls are about {ev["wallMm"]} mm thick. '
                + where)
    if ev.get('wallMm'):
        return (f'{head}The scale 1:{scale} is a guess from the thinnest walls alone (about {ev["wallMm"]} mm thick at '
                f'1:{scale}); no gap in the walls looks like a door. ' + where)
    return (f'{head}The scale is not known: the page has no scale written on it and its walls fit no usual scale, so it '
            f'was read at 1:{scale}. ' + where)


def budget_note(n: int, big: Any) -> str:
    """PV-A follow-up: why printed page `n` was read as before (`big` a printed.TooBig; None: past printed.MAX_TOTAL)."""
    if big is None:
        return (f'Page {n} was read as a PDF without layers, not by its drawing: the printed pages before it hold as much '
                f'as can be read that way in time.')
    return (f'Page {n} was read as a PDF without layers, not by its drawing: it is too large to read that way in time '
            f'({big.count:,} {big.what}, more than {big.limit:,}).')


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
    # step PV: the vector pages with no layers read by the rules of a printed PDF (walls from the solid fills)
    left: dict[int, Any] = {}                       # PV-A follow-up: the printed pages past the rules' budget ...
    said: list[str] = []                            # ... and the budget's lines of convert.log
    printed = _read_printed(reader, pages, infos, source.get('name') or 'the PDF', log, left, said)
    guessed = False
    printed_guess: tuple[int, dict[str, Any] | None] | None = None
    if proposed and all_pictures and not scale_given:
        from .picture_page import guess_scale  # noqa: PLC0415
        scale = guess_scale(pictures[pages[0]]) or P.DEFAULT_SCALE
        guessed = True
    elif proposed and printed and not scale_given and not any(infos[n - 1].get('scaleText') for n in pages):
        from .printed import guess_scale as guess_printed  # noqa: PLC0415
        first = printed[min(printed)]
        try:
            scale, first.guess = guess_printed(first.read)
        except Exception as exc:                                    # noqa: BLE001 - no guess: 1:100, said plainly
            log(f'Page {first.n}: the scale could not be guessed ({type(exc).__name__}: {str(exc)[:120]}).')
            scale, first.guess = P.DEFAULT_SCALE, {}
        printed_guess = (first.n, first.guess)
    if scale is None or not R.SCALE_MIN <= int(scale) <= R.SCALE_MAX:
        raise PdfStepError('bad_settings', f'The scale 1:{scale} is outside 1:{R.SCALE_MIN} - 1:{R.SCALE_MAX}.')
    scale = int(scale)
    if printed:
        printed = _finish_printed(printed, scale, log, said)
    out_dir.mkdir(parents=True, exist_ok=True)
    plan = out_dir / 'plan.dxf'
    try:
        written = D.write_dxf(reader, pages, scale, plan, pictures=pictures, printed=printed or None)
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
    # which rule proposed the pages: a picture; the pages that name rooms; step PV: when no chosen page names a room at all
    # (a printed page: its lettering is shapes, not text), the page with the most lines - any other wording as before
    names_of = scanned.get('roomNames') or [[]] * count
    named = any(names_of[n - 1] for n in pages if n - 1 < len(names_of))
    how = ': the first picture page' if all_pictures else ': the pages that name rooms' if named else (
        ': the page with the most lines')
    which =(f'Read page{"s" if len(pages) != 1 else ""} {listed} of {count} at 1:{scale}'
             + (how + '. Tick the plan pages and confirm the scale on the Files step.' if proposed else '.'))
    notes = [which]
    unlayered = False
    if not all_pictures:
        notes.append('A PDF has lines and texts only, no blocks: furniture and doors are read from their lines, as in a DWG '
                     'without blocks.')
        # a PDF printed through a driver has no layers: every line lands on `PDF · <width> pt`, nothing can be proposed as a
        # wall, and the build would fail later with "holds nothing on a wall or column layer": say it here, once (step PV:
        # unless the rules of a printed PDF read every such page)
        flat = [n for n in pages if not P.is_picture(infos[n - 1])]
        unlayered = bool(flat) and all(infos[n - 1].get('layers') == 0 for n in flat)
        if unlayered and any(n not in printed for n in flat):
            notes.append(NO_LAYERS)
        notes += [budget_note(n, left[n]) for n in sorted(left)]
        several = len(printed) > 1
        for n in sorted(printed):
            notes += printed_notes(printed[n], scale, several)
        if printed_guess:
            notes.append(printed_scale_note(printed_guess[0], printed_guess[1], scale, several))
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
    lines += said
    for n in sorted(printed):
        pp, c = printed[n], written['printed'].get(n, {})
        r = pp.read
        lines.append(f'Page {n}: printed without layers, read by its drawing in {pp.seconds} s: thinnest walls {r.w0} pt; '
                     f'{len(r.wall_paths)} fills as {c.get("walls", 0)} wall hatches, {len(r.lettering_paths)} fills as '
                     f'lettering and marks, {len(r.furniture_paths)} fills as {len(r.furniture_fills)} solid furniture; '
                     f'{c.get("floors", 0)} floor outlines, '
                     + (f'{c.get("furniture", 0)} furniture outlines' if not pp.lines_left else
                        f'the furniture not looked for ({pp.lines_left:,} stroke lines)') + '; components '
                     + ', '.join(f'{k} {v}' for k, v in r.counts.items()) + '.')
    if printed_guess:
        ev = printed_guess[1] or {}
        lines.append(f'Page {printed_guess[0]}: the scale guessed 1:{scale} from {ev.get("cue") or "nothing"}: '
                     f'{ev.get("gaps", 0)} wall gaps, {ev.get("doors", 0)} of a door\'s width (median {ev.get("doorM")} m), '
                     f'thinnest walls {ev.get("wallMm")} mm.')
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
