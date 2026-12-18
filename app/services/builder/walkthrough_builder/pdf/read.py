"""The page interpreter of a layered PDF (step FV, FV-6 point 5, FV-14 item 3; the main session, 14 Dec 2026).

    open_pdf(path) -> PdfReader            refuses a protected or unreadable file with a sentence (PdfError)
    page_size(page) -> (w, h)              points, as the page is shown (its /Rotate applied)
    read_page(reader, n, keep=True) -> Page
    scan(reader) -> list[PdfPage]          the Files step's page list (upload-contracts.ts PdfPage)

Coordinates are PAGE POINTS as the page is shown: origin at the shown page's lower left, y up, the page's /Rotate applied
(so a plotted sheet reads as it prints). A path is a list of subpaths (points, closed); Bezier curves are flattened into
8 chords each (a door's swing stays a curve to the eye). A stroked path's width is its line width THROUGH THE CURRENT
TRANSFORM (w x sqrt|det CTM|; a non-uniform transform gives the mean scale), 0 for a hairline. A path only filled has width
None. Painting with `n` (a clipping path) draws nothing.

Layers: `BDC /OC /<name>` looks the name up in the resources' /Properties: an OCG gives its /Name, an OCMD its first
OCG's; other marked content (`BMC`, `BDC` with another tag) inherits the layer around it, and `EMC` closes the innermost.
A form object (`Do`) runs with its own resources (else its caller's), its /Matrix and its own /OC when it has one, at most
12 deep; a form that calls itself stops there. An image (`Do` of an /Image XObject; step PI, 18 Dec 2026) is not drawn but
RECORDED with the transform it is drawn under (`PdfImage`): a page with no painted path, no text and one image covering
half of the page or more is a PICTURE page (`picture_image`), listed by the scan as `Picture <W> × <H> px` (U+00D7; the
pixels as shown), 0 paths, 0 layers, scale text '' (`page_info`). Inline images (`BI ... EI`) are not recorded.

A page has a WORK BUDGET (FVR, R4-6): the operators run over the page and every form it draws, the paths painted plus the
texts shown, and the forms run, each counted once per use (a form drawn 8 times 8 deep is 8^8 paths from a few KB of file).
Past any of MAX_OPS, MAX_ENTITIES or MAX_FORMS the page is refused (PdfError, a sentence naming the page). The numbers are
ten times what the show house's two plan pages 9 and 10 need together (371,284 operators, 92,426 paths and texts, 4 forms).

Texts: `BT ... ET` with `Tf Tm Td TD T* TL Tc Tw Tz Ts Tj TJ ' "`; the bytes go through the font's encoding and
ToUnicode map as pypdf reads them (`pypdf._font.Font`, pinned 6.14.2), the advance through its widths. Pieces shown one
after another on one line, within a text block, are joined into one text (a space where the gap is wider than a fifth of
the height): a room name split into words stays one name. A text's position is its start on the baseline, its height the
font size through the transform, its angle the baseline's direction (degrees, counter-clockwise).
"""
from __future__ import annotations

import math
import re
from collections import Counter
from collections.abc import Iterable
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

from pypdf import PdfReader
from pypdf._font import Font
from pypdf.generic import ContentStream

Matrix = tuple[float, float, float, float, float, float]
Pt = tuple[float, float]
IDENTITY: Matrix = (1.0, 0.0, 0.0, 1.0, 0.0, 0.0)
CURVE_CHORDS = 8
FORM_DEPTH = 12
#: the work one page may take (see the docstring): about 30 s of reading at the limit, never the child's 300 s
MAX_OPS = 4_000_000
MAX_ENTITIES = 1_000_000
MAX_FORMS = 10_000
TITLE_CHARS = 80
#: a scale written on the sheet: 1:100, 1 : 50, 1:1000 (the prototype's pattern, cad_test/src/pdflayers.py, widened to
#: four digits and bounded by the Files step's 1:20 - 1:1000)
SCALE_RE = re.compile(r'(?<![0-9.])1\s*:\s*([0-9]{2,4})(?![0-9]|\.[0-9])')
SCALE_MIN, SCALE_MAX = 20, 1000
_PAINT = {b'S', b's', b'f', b'F', b'f*', b'B', b'B*', b'b', b'b*', b'n'}


class PdfError(ValueError):
    """A PDF the reader cannot read, with a plain sentence for staff."""


class _OverBudget(Exception):
    """The page took more work than its budget; read_page turns it into a PdfError naming the page (it is no ValueError, so
    the interpreter's skip of an odd operator never swallows it)."""

    def __init__(self, what: str) -> None:
        super().__init__(what)
        self.what = what


@dataclass
class PdfPath:
    layer: str
    width: float | None                  # points through the transform; None = filled only
    subpaths: list[tuple[list[Pt], bool]]
    filled: bool = False
    dashed: bool = False
    # step PV (18 Dec 2026), for the rules of a printed page (pdf/printed.py); nothing else reads them:
    tone: float | None = None            # a filled path's fill lightness, 0 black ... 1 white; None: not filled, or a
                                         # colour the reader cannot judge (a pattern, Lab, a separation, an odd operand)
    even_odd: bool = False               # filled by the even-odd rule (`f*`, `B*`, `b*`)
    curved: bool = False                 # drawn with a Bezier curve (`c`, `v`, `y`) somewhere


@dataclass
class PdfText:
    text: str
    x: float
    y: float
    height: float
    angle: float
    layer: str


@dataclass
class PdfImage:
    """An image drawn on the page (step PI): its XObject (pypdf's, for decoding), the transform that maps the unit square
    onto the shown page (row 0 of the image at v = 1, as PDF draws it) and its size in pixels as stored."""
    xobj: Any
    matrix: Matrix
    width: int
    height: int


@dataclass
class Page:
    n: int
    size: tuple[float, float]
    paths: list[PdfPath] = field(default_factory=list)
    texts: list[PdfText] = field(default_factory=list)
    painted: int = 0
    layers: list[str] = field(default_factory=list)
    ops: int = 0                         # the work the page took (the budget's counters)
    forms: int = 0
    images: list[PdfImage] = field(default_factory=list)


# ------------------------------------------------------------------------------------------------------------- matrices
def mul(m: Matrix, n: Matrix) -> Matrix:
    """m then n (PDF's row vectors: p' = p x m x n)."""
    a1, b1, c1, d1, e1, f1 = m
    a2, b2, c2, d2, e2, f2 = n
    return (a1 * a2 + b1 * c2, a1 * b2 + b1 * d2, c1 * a2 + d1 * c2, c1 * b2 + d1 * d2,
            e1 * a2 + f1 * c2 + e2, e1 * b2 + f1 * d2 + f2)


def apply(m: Matrix, x: float, y: float) -> Pt:
    return (m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5])


def scale_of(m: Matrix) -> float:
    return math.sqrt(abs(m[0] * m[3] - m[1] * m[2]))


# ------------------------------------------------------------------------------------------------------------- the file
def open_pdf(path: Path | str) -> PdfReader:
    p = Path(path)
    try:
        with open(p, 'rb') as f:
            head = f.read(1024)
    except OSError as exc:
        raise PdfError(f'the file cannot be opened ({exc.strerror or type(exc).__name__})') from exc
    if b'%PDF-' not in head:
        raise PdfError('it is not a PDF (no %PDF- header)')
    try:
        reader = PdfReader(str(p), strict=False)
        if reader.is_encrypted:
            raise PdfError('the PDF is protected (encrypted): print it again without a password or protection')
        len(reader.pages)
    except PdfError:
        raise
    except Exception as exc:                                   # noqa: BLE001 - pypdf raises many kinds; the sentence says it
        raise PdfError(f'the PDF cannot be read ({type(exc).__name__}: {str(exc)[:120]})') from exc
    return reader


def format_version(reader: PdfReader) -> str | None:
    m = re.match(r'%PDF-([0-9]\.[0-9])', str(getattr(reader, 'pdf_header', '') or ''))
    return m.group(1) if m else None


def _box(page: Any) -> tuple[float, float, float, float]:
    b = page.mediabox
    x0, y0, x1, y1 = float(b.left), float(b.bottom), float(b.right), float(b.top)
    return min(x0, x1), min(y0, y1), max(x0, x1), max(y0, y1)


def _rotation(page: Any) -> int:
    try:
        r = int(page.get('/Rotate') or 0)
    except (TypeError, ValueError):
        r = 0
    return r % 360 if r % 90 == 0 else 0


def page_size(page: Any) -> tuple[float, float]:
    x0, y0, x1, y1 = _box(page)
    w, h = x1 - x0, y1 - y0
    return (h, w) if _rotation(page) in (90, 270) else (w, h)


def display_matrix(page: Any) -> Matrix:
    """Default user space -> the shown page's space (origin lower left, y up)."""
    x0, y0, x1, y1 = _box(page)
    return {0: (1.0, 0.0, 0.0, 1.0, -x0, -y0), 90: (0.0, -1.0, 1.0, 0.0, -y0, x1),
            180: (-1.0, 0.0, 0.0, -1.0, x1, y1), 270: (0.0, 1.0, -1.0, 0.0, y1, -x0)}[_rotation(page)]


def short_layer(name: str) -> str:
    """The CAD layer of a PDF layer's name: after `$0$` (AutoCAD's `<drawing>$0$<layer>`) or the last `|`."""
    if '$0$' in name:
        return name.rsplit('$0$', 1)[1].strip()
    return name.rsplit('|', 1)[-1].strip()


# ------------------------------------------------------------------------------------------------------------- texts
def _raw(operand: Any) -> bytes:
    raw = getattr(operand, 'original_bytes', None)
    if isinstance(raw, bytes):
        return raw
    if isinstance(operand, bytes):
        return operand
    return str(operand).encode('latin-1', 'replace')


class _Fonts:
    def __init__(self) -> None:
        self.cache: dict[int, Font | None] = {}

    def get(self, font_dict: Any) -> Font | None:
        key = id(font_dict)
        ref = getattr(font_dict, 'indirect_reference', None)
        if ref is not None:
            key = hash((ref.idnum, ref.generation))
        if key not in self.cache:
            try:
                self.cache[key] = Font.from_font_resource(font_dict)
            except Exception:                                  # noqa: BLE001 - an odd font: its texts fall back to bytes
                self.cache[key] = None
        return self.cache[key]


def decode(font: Font | None, raw: bytes) -> tuple[str, str]:
    """(the text, the font's own characters for the widths)."""
    if font is None:
        chars = raw.decode('latin-1')
        return chars, chars
    enc = font.encoding
    if isinstance(enc, str):
        try:
            chars = raw.decode(enc, 'surrogatepass')
        except (UnicodeDecodeError, LookupError):
            chars = raw.decode('utf-16-be' if enc == 'charmap' else 'charmap', 'surrogatepass')
    else:
        chars = ''.join(enc.get(b, chr(b)) for b in raw)
    cmap = font.character_map or {}
    text = ''.join(str(cmap.get(ch, ch)) for ch in chars)
    return text, chars


_SURROGATES = re.compile('[\ud800-\udfff]')


def _clean(text: str) -> str:
    """A text as kept: a lone UTF-16 surrogate (a font that decodes a glyph to one: 'surrogatepass' lets it through) is dropped,
    as no JSON or DXF file can hold it (FVR, R4-4); control characters and U+FFFD become spaces; white space is one space."""
    return ' '.join(re.sub(r'[\x00-\x1f\x7f�]', ' ', _SURROGATES.sub('', text)).split())


# ------------------------------------------------------------------------------------------------------------- interpreter
class _Interp:
    def __init__(self, reader: PdfReader, page: Page, keep: bool) -> None:
        self.reader = reader
        self.page = page
        self.keep = keep
        self.ops = 0
        self.forms_run = 0
        self.fonts = _Fonts()
        self.forms: dict[Any, list] = {}
        self.layer_seen: dict[str, None] = {}
        # graphics state
        self.ctm: Matrix = IDENTITY
        self.lw = 1.0
        self.dashed = False
        self.tone: float | None = 0.0       # the fill colour's lightness (step PV): black, DeviceGray, as PDF starts
        self.ncomp: int | None = 1          # the fill colour space's components; None: a space the tone is not judged in
        self.stack: list[tuple[Matrix, float, bool, Any, float, float, float, float, float]] = []
        self.tones: list[tuple[float | None, int | None]] = []
        self.curved = False
        # text state (kept in the graphics state, as PDF says)
        self.font: Any = None
        self.size = 0.0
        self.tc = 0.0
        self.tw = 0.0
        self.th = 1.0
        self.tl = 0.0
        self.rise = 0.0
        self.tm: Matrix = IDENTITY
        self.tlm: Matrix = IDENTITY
        self.run: dict[str, Any] | None = None
        # path
        self.subpaths: list[tuple[list[Pt], bool]] = []
        self.cur: list[Pt] | None = None
        self.at: Pt = (0.0, 0.0)
        self.start: Pt = (0.0, 0.0)
        # layers
        self.marks: list[str | None] = []

    # -- state
    def layer(self) -> str:
        for m in reversed(self.marks):
            if m is not None:
                return m
        return ''

    def push(self) -> None:
        self.stack.append((self.ctm, self.lw, self.dashed, self.font, self.size, self.tc, self.tw, self.th, self.rise))
        self.tones.append((self.tone, self.ncomp))
        self.stack_tl = self.tl

    def pop(self) -> None:
        if self.stack:
            self.ctm, self.lw, self.dashed, self.font, self.size, self.tc, self.tw, self.th, self.rise = self.stack.pop()
            self.tone, self.ncomp = self.tones.pop()

    # -- the fill colour (step PV): its lightness only, for the rules of a printed page
    def _space(self, name: Any, resources: Any) -> int | None:
        """The components of the fill colour space `cs` names: the device spaces, CalGray / CalRGB and ICCBased by /N;
        None for any other (Pattern, Lab, Indexed, Separation, DeviceN) or one that does not read."""
        n = str(name)
        if n in ('/DeviceGray', '/G'):
            return 1
        if n in ('/DeviceRGB', '/RGB'):
            return 3
        if n in ('/DeviceCMYK', '/CMYK'):
            return 4
        obj = self._resource(resources, '/ColorSpace', name)
        try:
            if isinstance(obj, list) and obj:
                kind = str(obj[0])
                if kind == '/ICCBased' and len(obj) > 1:
                    comps = int(obj[1].get_object().get('/N'))
                    return comps if comps in (1, 3, 4) else None
                if kind == '/CalGray':
                    return 1
                if kind == '/CalRGB':
                    return 3
            elif obj is not None and str(obj) in ('/DeviceGray', '/DeviceRGB', '/DeviceCMYK'):
                return {'/DeviceGray': 1, '/DeviceRGB': 3, '/DeviceCMYK': 4}[str(obj)]
        except (TypeError, ValueError, AttributeError, KeyError, IndexError):
            return None
        return None

    def set_tone(self, args: list, comps: int | None) -> None:
        """The fill's lightness from numeric operands in a space of `comps` components (None: not judged)."""
        try:
            v = [float(x) for x in args]
        except (TypeError, ValueError):
            self.tone = None
            return
        if comps is None or len(v) != comps or any(not 0.0 <= x <= 1.0 for x in v):
            self.tone = None
        elif comps == 1:
            self.tone = v[0]
        elif comps == 3:
            self.tone = 0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2]
        else:
            self.tone = max(0.0, 1.0 - min(1.0, 0.3 * v[0] + 0.59 * v[1] + 0.11 * v[2] + v[3]))

    # -- paths
    def _end_sub(self, closed: bool) -> None:
        if self.cur is not None and len(self.cur) >= 2:
            self.subpaths.append((self.cur, closed))
        self.cur = None

    def move(self, x: float, y: float) -> None:
        self._end_sub(False)
        p = apply(self.ctm, x, y)
        self.cur = [p]
        self.at = self.start = p

    def line(self, x: float, y: float) -> None:
        p = apply(self.ctm, x, y)
        if self.cur is None:
            self.cur = [self.at]
        self.cur.append(p)
        self.at = p

    def curve(self, p1: Pt, p2: Pt, p3: Pt) -> None:
        a = self.at
        b, c, d = apply(self.ctm, *p1), apply(self.ctm, *p2), apply(self.ctm, *p3)
        self.curved = True
        if self.cur is None:
            self.cur = [a]
        for i in range(1, CURVE_CHORDS + 1):
            t = i / CURVE_CHORDS
            u = 1 - t
            self.cur.append((u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
                             u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1]))
        self.at = d

    def close(self) -> None:
        if self.cur is not None:
            self._end_sub(True)
        self.at = self.start

    def rect(self, x: float, y: float, w: float, h: float) -> None:
        self._end_sub(False)
        pts = [apply(self.ctm, x, y), apply(self.ctm, x + w, y), apply(self.ctm, x + w, y + h), apply(self.ctm, x, y + h)]
        self.subpaths.append((pts, True))
        self.at = self.start = pts[0]

    def paint(self, op: bytes) -> None:
        if op in (b's', b'b', b'b*'):
            self.close()
        self._end_sub(False)
        subs, self.subpaths = self.subpaths, []
        curved, self.curved = self.curved, False
        if op == b'n' or not subs:
            return
        stroke = op in (b'S', b's', b'B', b'B*', b'b', b'b*')
        fill = op not in (b'S', b's')
        self.page.painted += 1
        if self.page.painted + len(self.page.texts) > MAX_ENTITIES:
            raise _OverBudget(f'{MAX_ENTITIES:,} lines and texts')
        name = self.layer()
        if name and name not in self.layer_seen:
            self.layer_seen[name] = None
        if self.keep:
            width = round(self.lw * scale_of(self.ctm), 4) if stroke else None
            tone = round(self.tone, 4) if fill and self.tone is not None else None
            self.page.paths.append(PdfPath(name, width, subs, fill, self.dashed and stroke, tone,
                                           fill and op in (b'f*', b'B*', b'b*'), curved))

    # -- texts
    def show(self, parts: Iterable[Any]) -> None:
        font = self.fonts.get(self.font) if self.font is not None else None
        trm = mul(self.tm, self.ctm)
        start = apply(trm, 0.0, self.rise)
        pieces: list[str] = []
        for part in parts:
            if isinstance(part, (int, float)) or type(part).__name__ in ('FloatObject', 'NumberObject'):
                adj = float(part)
                self.tm = mul((1.0, 0.0, 0.0, 1.0, -adj / 1000.0 * self.size * self.th, 0.0), self.tm)
                if adj <= -200:
                    pieces.append(' ')
                continue
            raw = _raw(part)
            text, chars = decode(font, raw)
            pieces.append(text)
            widths = getattr(font, 'character_widths', None) or {}
            default = widths.get('default', 500) if widths else 500
            adv = 0.0
            for ch in chars:
                w = widths.get(ch, default) if widths else default
                adv += (float(w) / 1000.0) * self.size + self.tc + (self.tw if ch == ' ' else 0.0)
            self.tm = mul((1.0, 0.0, 0.0, 1.0, adv * self.th, 0.0), self.tm)
        text = ''.join(pieces)
        end = apply(mul(self.tm, self.ctm), 0.0, self.rise)
        height = abs(self.size) * math.hypot(trm[2], trm[3])
        angle = math.degrees(math.atan2(trm[1], trm[0]))
        self._text(text, start, end, height, angle)

    def _text(self, text: str, start: Pt, end: Pt, height: float, angle: float) -> None:
        if not text.strip() or height <= 0:
            return
        r = self.run
        if r is not None and abs(r['angle'] - angle) < 1.0 and r['layer'] == self.layer() and abs(r['height'] - height) <= 0.2 * height:
            ux, uy = math.cos(math.radians(angle)), math.sin(math.radians(angle))
            dx, dy = start[0] - r['end'][0], start[1] - r['end'][1]
            along, across = dx * ux + dy * uy, -dx * uy + dy * ux
            if abs(across) < 0.2 * height and -0.2 * height <= along < 1.0 * height:
                r['text'] += (' ' if along > 0.2 * height and not r['text'].endswith(' ') and not text.startswith(' ') else '') + text
                r['end'] = end
                return
        self._flush()
        self.run = {'text': text, 'start': start, 'end': end, 'height': height, 'angle': angle, 'layer': self.layer()}

    def _flush(self) -> None:
        r, self.run = self.run, None
        if r is None:
            return
        text = _clean(r['text'])
        if text:
            name = r['layer']
            if name and name not in self.layer_seen:
                self.layer_seen[name] = None
            self.page.texts.append(PdfText(text, r['start'][0], r['start'][1], r['height'], r['angle'], name))
            if self.page.painted + len(self.page.texts) > MAX_ENTITIES:
                raise _OverBudget(f'{MAX_ENTITIES:,} lines and texts')

    # -- resources
    def _resource(self, resources: Any, kind: str, name: Any) -> Any:
        try:
            group = resources.get(kind) if resources is not None else None
            group = group.get_object() if group is not None else None
            obj = group.get(name) if group is not None else None
            return obj.get_object() if obj is not None else None
        except Exception:                                      # noqa: BLE001 - a broken reference reads as nothing
            return None

    @staticmethod
    def _oc_name(obj: Any) -> str | None:
        try:
            obj = obj.get_object()
            if obj.get('/Type') == '/OCMD':
                ocgs = obj.get('/OCGs')
                ocgs = ocgs.get_object() if ocgs is not None else None
                if isinstance(ocgs, list):
                    ocgs = ocgs[0].get_object() if ocgs else None
                obj = ocgs
            name = obj.get('/Name') if obj is not None else None
            return _SURROGATES.sub('', str(name)) if name is not None else None
        except Exception:                                      # noqa: BLE001
            return None

    # -- the operators
    def run_ops(self, operations: list, resources: Any, depth: int, seen: tuple) -> None:
        for operands, op in operations:
            self.ops += 1
            if self.ops > MAX_OPS:
                raise _OverBudget(f'{MAX_OPS:,} drawing steps')
            try:
                self._op(op, operands, resources, depth, seen)
            except (TypeError, ValueError, IndexError, AttributeError, KeyError, ZeroDivisionError):
                continue                                       # one odd operator: skip it, as a viewer does

    def _op(self, op: bytes, args: list, resources: Any, depth: int, seen: tuple) -> None:
        if op in (b'm', b'l', b'c', b'v', b'y', b're'):
            a = [float(x) for x in args]
            if op == b'm':
                self.move(a[0], a[1])
            elif op == b'l':
                self.line(a[0], a[1])
            elif op == b'c':
                self.curve((a[0], a[1]), (a[2], a[3]), (a[4], a[5]))
            elif op == b'v':
                inv = _inverse(self.ctm)
                here = apply(inv, *self.at) if inv else (a[0], a[1])
                self.curve(here, (a[0], a[1]), (a[2], a[3]))
            elif op == b'y':
                self.curve((a[0], a[1]), (a[2], a[3]), (a[2], a[3]))
            else:
                self.rect(a[0], a[1], a[2], a[3])
        elif op == b'h':
            self.close()
        elif op in _PAINT:
            self.paint(op)
        elif op in (b'W', b'W*'):
            pass
        elif op == b'q':
            self.push()
        elif op == b'Q':
            self.pop()
        elif op == b'cm':
            self.ctm = mul(tuple(float(x) for x in args[:6]), self.ctm)  # type: ignore[arg-type]
        elif op == b'w':
            self.lw = float(args[0])
        elif op == b'd':
            arr = args[0] if args else []
            self.dashed = bool(arr) and any(float(x) > 0 for x in arr)
        elif op in (b'g', b'rg', b'k'):                      # step PV: the fill colour's lightness, in a device space
            self.ncomp = {b'g': 1, b'rg': 3, b'k': 4}[op]
            self.set_tone(args, self.ncomp)
        elif op == b'cs':                                    # a new fill space starts at its initial colour: black in a
            self.ncomp = self._space(args[0], resources) if args else None   # gray or RGB space and DeviceCMYK; else
            self.tone = 0.0 if self.ncomp in (1, 3) or (args and str(args[0]) == '/DeviceCMYK') else None  # not judged
        elif op in (b'sc', b'scn'):
            if args and not all(isinstance(x, (int, float)) or type(x).__name__ in ('FloatObject', 'NumberObject')
                                for x in args):
                self.tone = None                             # a pattern's name: not a colour the rules can judge
            else:
                self.set_tone(args, self.ncomp)
        elif op == b'BDC':
            name = None
            if len(args) >= 2 and str(args[0]) == '/OC':
                prop = args[1]
                obj = self._resource(resources, '/Properties', prop) if not hasattr(prop, 'keys') else prop
                name = self._oc_name(obj) if obj is not None else None
            self.marks.append(name)
        elif op == b'BMC':
            self.marks.append(None)
        elif op == b'EMC':
            if self.marks:
                self.marks.pop()
        elif op == b'Do':
            self._form(args[0], resources, depth, seen)
        elif op == b'BT':
            self.tm = self.tlm = IDENTITY
        elif op == b'ET':
            self._flush()
        elif op == b'Tf':
            self.font = self._resource(resources, '/Font', args[0])
            self.size = float(args[1])
        elif op == b'Tm':
            self.tm = self.tlm = tuple(float(x) for x in args[:6])  # type: ignore[assignment]
        elif op in (b'Td', b'TD'):
            tx, ty = float(args[0]), float(args[1])
            if op == b'TD':
                self.tl = -ty
            self.tm = self.tlm = mul((1.0, 0.0, 0.0, 1.0, tx, ty), self.tlm)
        elif op == b'T*':
            self.tm = self.tlm = mul((1.0, 0.0, 0.0, 1.0, 0.0, -self.tl), self.tlm)
        elif op == b'TL':
            self.tl = float(args[0])
        elif op == b'Tc':
            self.tc = float(args[0])
        elif op == b'Tw':
            self.tw = float(args[0])
        elif op == b'Tz':
            self.th = float(args[0]) / 100.0
        elif op == b'Ts':
            self.rise = float(args[0])
        elif op == b'Tj':
            self.show([args[0]])
        elif op == b'TJ':
            self.show(list(args[0]))
        elif op == b"'":
            self.tm = self.tlm = mul((1.0, 0.0, 0.0, 1.0, 0.0, -self.tl), self.tlm)
            self.show([args[0]])
        elif op == b'"':
            self.tw, self.tc = float(args[0]), float(args[1])
            self.tm = self.tlm = mul((1.0, 0.0, 0.0, 1.0, 0.0, -self.tl), self.tlm)
            self.show([args[2]])

    def _form(self, name: Any, resources: Any, depth: int, seen: tuple) -> None:
        if depth >= FORM_DEPTH:
            return
        xobj = self._resource(resources, '/XObject', name)
        if xobj is not None and xobj.get('/Subtype') == '/Image':
            self.page.images.append(PdfImage(xobj, self.ctm, int(xobj.get('/Width') or 0), int(xobj.get('/Height') or 0)))
            return
        if xobj is None or xobj.get('/Subtype') != '/Form':
            return
        ref = getattr(xobj, 'indirect_reference', None)
        key = (ref.idnum, ref.generation) if ref is not None else id(xobj)
        if key in seen:
            return
        self.forms_run += 1
        if self.forms_run > MAX_FORMS:
            raise _OverBudget(f'{MAX_FORMS:,} symbols drawn')
        if key not in self.forms:
            try:
                self.forms[key] = list(ContentStream(xobj, self.reader).operations)
            except Exception:                                  # noqa: BLE001 - an unreadable form draws nothing
                self.forms[key] = []
        own = xobj.get('/Resources')
        own = own.get_object() if own is not None else resources
        matrix = xobj.get('/Matrix')
        m: Matrix = tuple(float(x) for x in matrix[:6]) if matrix is not None else IDENTITY  # type: ignore[assignment]
        oc = xobj.get('/OC')
        self.push()
        saved_marks = len(self.marks)
        if oc is not None:
            self.marks.append(self._oc_name(oc))
        self.ctm = mul(m, self.ctm)
        subs, cur = self.subpaths, self.cur
        self.subpaths, self.cur = [], None
        self.run_ops(self.forms[key], own, depth + 1, seen + (key,))
        self.subpaths, self.cur = subs, cur
        del self.marks[saved_marks:]
        self.pop()


def _inverse(m: Matrix) -> Matrix | None:
    a, b, c, d, e, f = m
    det = a * d - b * c
    if abs(det) < 1e-12:
        return None
    ia, ib, ic, id_ = d / det, -b / det, -c / det, a / det
    return (ia, ib, ic, id_, -(e * ia + f * ic), -(e * ib + f * id_))


def read_page(reader: PdfReader, n: int, keep: bool = True) -> Page:
    """Page `n` (1-based) in shown page points: its paths (only counted with keep=False) and texts."""
    if not 1 <= n <= len(reader.pages):
        raise PdfError(f'the PDF has no page {n} (it has {len(reader.pages)})')
    page = reader.pages[n - 1]
    out = Page(n, page_size(page))
    it = _Interp(reader, out, keep)
    it.ctm = display_matrix(page)
    try:
        contents = page.get_contents()
        ops = list(ContentStream(contents, reader).operations) if contents is not None else []
    except Exception as exc:                                   # noqa: BLE001
        raise PdfError(f'page {n} of the PDF cannot be read ({type(exc).__name__}: {str(exc)[:120]})') from exc
    res = page.get('/Resources')
    try:
        it.run_ops(ops, res.get_object() if res is not None else None, 0, ())
        it._flush()
    except _OverBudget as exc:
        raise PdfError(f'page {n} of the PDF draws too much to read (more than {exc.what}): print it again with fewer layers or '
                       f'a simpler sheet, or leave that page out') from exc
    out.layers = list(it.layer_seen)
    out.ops, out.forms = it.ops, it.forms_run
    return out


# ------------------------------------------------------------------------------------------------------------- the scan
def scale_text(texts: Iterable[PdfText]) -> str | None:
    """The scale the page's text says most often ('1:100'), bounded by 1:20 - 1:1000; else None."""
    found: Counter[int] = Counter()
    for t in texts:
        for m in SCALE_RE.finditer(t.text):
            v = int(m.group(1))
            if SCALE_MIN <= v <= SCALE_MAX:
                found[v] += 1
    if not found:
        return None
    best = max(found.items(), key=lambda kv: (kv[1], -kv[0]))[0]
    return f'1:{best}'


def title_of(texts: list[PdfText]) -> str:
    """The largest words on the page, top to bottom and left to right, at most 80 characters ('' when none)."""
    if not texts:
        return ''
    top = max(t.height for t in texts)
    big = sorted((t for t in texts if t.height >= 0.95 * top), key=lambda t: (-round(t.y, 1), t.x))
    title = ' '.join(t.text for t in big)
    return title[:TITLE_CHARS].rstrip()


#: step PI: an image covering this share of the page (its box on the page) makes a page with no path and no text a picture
PICTURE_COVER = 0.5


def image_box(img: PdfImage) -> tuple[float, float, float, float]:
    """The box (x0, y0, x1, y1) in shown page points of the unit square the image is drawn over."""
    pts = [apply(img.matrix, u, v) for u, v in ((0, 0), (1, 0), (1, 1), (0, 1))]
    xs, ys = [p[0] for p in pts], [p[1] for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def shown_pixels(img: PdfImage) -> tuple[int, int]:
    """The image's (width, height) in pixels as it is shown: swapped when it is drawn a quarter turn round."""
    a, b, c, d = img.matrix[:4]
    return (img.height, img.width) if abs(a) + abs(d) < abs(b) + abs(c) else (img.width, img.height)


def picture_image(p: Page) -> PdfImage | None:
    """Step PI: the image of a PICTURE page (no painted path, no text, an image over PICTURE_COVER of the page or more:
    the one covering most), else None."""
    if p.painted or p.texts or not p.images:
        return None
    w, h = p.size
    if w <= 0 or h <= 0:
        return None
    best, cover = None, 0.0
    for img in p.images:
        if img.width <= 0 or img.height <= 0:
            continue
        x0, y0, x1, y1 = image_box(img)
        c = max(0.0, min(x1, w) - max(x0, 0.0)) * max(0.0, min(y1, h) - max(y0, 0.0)) / (w * h)
        if c > cover:
            best, cover = img, c
    return best if cover >= PICTURE_COVER else None


def picture_title(img: PdfImage) -> str:
    """The page list's marker of a picture page (the staff app reads it: PdfPages.tsx `pictureOf`)."""
    W, H = shown_pixels(img)
    return f'Picture {W} \u00d7 {H} px'


def page_info(p: Page) -> dict[str, Any]:
    """PdfPage (upload-contracts.ts). A picture page (step PI): titled `Picture <W> × <H> px`, 0 paths, 0 layers, scale
    text ''."""
    size = [round(p.size[0], 3), round(p.size[1], 3)]
    pic = picture_image(p)
    if pic is not None:
        return {'n': p.n, 'title': picture_title(pic), 'size': size, 'paths': 0, 'layers': 0, 'scaleText': ''}
    return {'n': p.n, 'title': title_of(p.texts), 'size': size,
            'paths': p.painted, 'layers': len(p.layers), 'scaleText': scale_text(p.texts)}


def scan(reader: PdfReader) -> tuple[list[dict[str, Any]], list[Page]]:
    """Every page's PdfPage and its read (texts kept, paths only counted)."""
    infos, pages = [], []
    for n in range(1, len(reader.pages) + 1):
        p = read_page(reader, n, keep=False)
        infos.append(page_info(p))
        pages.append(p)
    return infos, pages
