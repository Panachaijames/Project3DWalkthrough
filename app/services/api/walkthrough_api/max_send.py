"""The Send reader: a 3ds Max "Send to walkthrough" file read against a version (step BE, 24 Nov 2026;
docs/boxes/BE-DESIGN.md BE-2.9, BE-7.2, BE-10.4; record docs/contract-issues/BE2.md).

    answer = answer(store, version_meta, request)     the route readMaxSend's body: what applying the file would change

It writes nothing: Apply saves `proposed` through the furniture PUT with If-Match = `revision` (BE-8.3). The button's
MAXScript (max_send_block.py) is kept thin; every number is worked out here, in the steps of BE-10.4:

 1. the file is checked: its format and every field the button writes (fixtures/boxes/max-send/keys.json), else 422
    invalid_max_send (details.reason 'not-a-send-file', 'bad-field', 'not-finite'); units metres, the model's prefix,
    this project, else 422 max_send_refused (details.reason 'not-metres', 'other-prefix', 'other-project');
 2. identity: the scene's hidden point when the Build made it, else the script's (a scene built before the button,
    identity 'script'); the version it names must exist with that model sha1 ('no-version', 'no-model'); a file of a
    later version than the page's is refused ('later-version', details.version); the scene's boxes must be that
    version's (more than 2 % of the id rows of another family: 'not-this-version'); a pre-button scene is read as
    another furnished version when that one fits clearly better (families and places), or as staff choose (asVersion).
    A version with the same model sha1 takes the ids as they are; an earlier version's ids go through BX's matcher and
    the carried added-box maps, version by version (a box not found: "not applied: not found in v3");
 3. frames: drawing frame = world - the hidden datum (marks: the datum where the build put it, measured from the
    marks against the model's places, so a scene moved WITH its datum reads as unmoved);
 4. geometry from objectTransform: the axes, sizes (the Box's own width, length, height times the row lengths), centre,
    turn; tilted and skewed boxes are not applied, a mirrored one is (noted);
 5. a scene moved as a whole (at least 80 % and 10 of the marked boxes by one rigid move that is not nothing) is
    refused ('scene-moved', details.move);
 6. floors from the scene's levels and each box's bottom;
 7. which box is which: an id, a known key, a copy, a new box of its layer's kind (the place fallback for a key given
    again by a scene that was not saved);
 8. the base of each box: the scene's maxScenes entry, else its build mark, else (a pre-button scene) the model place;
 9. three-way per box: 3ds Max only -> change; app only -> kept; both and different -> conflict (3ds Max's unless
    keepApp); a delete on one side and any change on the other -> conflict;
10. heights per kind (the most common Box height against the app's; takeHeights), a box's own height noted;
11. what stands on what: a dependent that moved with its moved support follows it, one that stayed keeps its place,
    one kept while its support was deleted keeps its place;
12. the proposed record (new ids minted from lastAdded, the scene's new maxScenes entry), through
    furniture_edits.canonical; rows in the furniture list's order, conflicts first; counts.

Every text read from the file is untrusted: it only ever goes into a row's or a note's text (the staff app shows them
as DOM text).
"""
from __future__ import annotations

import math
import statistics
from collections import Counter, defaultdict
from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

from . import furniture_edits as fe
from . import piece_edits, views
from .errors import ApiError
from .jsonio import JsonError, loads_strict, read_bytes
from .max_edits import ascii_name, layer_suffix
from .models import (AddedBox, AddedKind, KindEdit, MaxScene, MaxSendAnswer, MaxSendCounts, MaxSendHeight,
                     MaxSendProposed, MaxSendReadAs, MaxSendRequest, MaxSendRow, MaxSendSent, PieceEdit)
from .store.base import NotFound, Store, VersionMeta

FORMAT = 'walkthrough-max-send/1'
TOL_M = 0.005                         # a centre or a side moved this much or less: unchanged
TOL_DEG = 0.5                         # a turn this much or less: unchanged
FLOOR_SLACK_M = 0.05                  # a box's floor: the highest level at or below its bottom + 5 cm
TILT_COS = math.cos(math.radians(1.0))
SKEW_SIN = math.sin(math.radians(0.5))
SCENE_MOVED_SHARE, SCENE_MOVED_MIN = 0.80, 10
FAMILY_SHARE = 0.02                   # more than 2 % of the id rows of another family: not this version's boxes
PLACE_FIT_MARGIN = 0.10               # a pre-button scene is read as another version that fits 10 points better
MAX_SHOWN = 10


def invalid(reason: str, message: str) -> ApiError:
    return ApiError(422, 'invalid_max_send', message, {'reason': reason})


def refused(reason: str, message: str, **more: Any) -> ApiError:
    return ApiError(422, 'max_send_refused', message, {'reason': reason, **more})


# ---------------------------------------------------------------------------------------------------- step 1: the file
@dataclass
class Row:
    """One row of the file (keys.json's row), as read."""

    i: int
    id: str | None
    key: str | None
    key_new: bool
    copy_of: str | None
    node: int
    name: str
    built_name: str | None
    layer: str
    cls: str
    family: str | None
    furn_kind: str | None
    floor_prop: int | None
    floor_now: int | None
    built: list[float | None] | None
    tm: list[list[float]]
    wlh: list[float] | None
    bbox: list[list[float]] | None
    hidden: bool


@dataclass
class SendFile:
    sent_at: str
    scene: str
    max_version: str
    units: str
    prefix: str
    script: dict[str, Any]
    point: dict[str, Any] | None
    datum: list[float] | None
    levels: list[tuple[str, int, float]]
    skipped: list[tuple[str, str]]
    rows: list[Row]


class _Check:
    """The file's fields, each checked as keys.json says it is written."""

    def __init__(self) -> None:
        self.path = ''

    def bad(self, where: str, what: str) -> ApiError:
        return invalid('bad-field', f'This is not a complete Send to walkthrough file: {where} {what}.')

    def obj(self, v: Any, where: str) -> Mapping[str, Any]:
        if not isinstance(v, Mapping):
            raise self.bad(where, 'is not an object')
        return v

    def text(self, v: Any, where: str, null: bool = False) -> str | None:
        if v is None and null:
            return None
        if not isinstance(v, str) or len(v) > 4000:
            raise self.bad(where, 'is not a text')
        return v

    def whole(self, v: Any, where: str, null: bool = False) -> int | None:
        if v is None and null:
            return None
        if isinstance(v, float) and not math.isfinite(v):
            raise invalid('not-finite', f'The Send to walkthrough file has a number that is not finite at {where}.')
        if isinstance(v, bool) or not isinstance(v, int | float) or v != int(v):
            raise self.bad(where, 'is not a whole number')
        return int(v)

    def number(self, v: Any, where: str) -> float:
        if v is None:
            raise invalid('not-finite', f'The Send to walkthrough file has a number that is not finite at {where} '
                                        '(3ds Max wrote null).')
        if isinstance(v, bool) or not isinstance(v, int | float):
            raise self.bad(where, 'is not a number')
        if not math.isfinite(v):
            raise invalid('not-finite', f'The Send to walkthrough file has a number that is not finite at {where}.')
        return float(v)

    def flag(self, v: Any, where: str) -> bool:
        if not isinstance(v, bool):
            raise self.bad(where, 'is not true or false')
        return v

    def vec(self, v: Any, n: int, where: str, null: bool = False) -> list[float] | None:
        if v is None and null:
            return None
        if not isinstance(v, list) or len(v) != n:
            raise self.bad(where, f'is not a list of {n} numbers')
        return [self.number(x, f'{where}[{i}]') for i, x in enumerate(v)]

    def list(self, v: Any, where: str) -> list[Any]:
        if not isinstance(v, list):
            raise self.bad(where, 'is not a list')
        return v


def parse(file: Any) -> SendFile:
    """Step 1: the file as the button writes it (keys.json), else 422 invalid_max_send."""
    if not isinstance(file, Mapping) or file.get('format') != FORMAT:
        raise invalid('not-a-send-file', 'This is not a Send to walkthrough file (it should come from the 3ds Max '
                                         "script's Send to walkthrough button).")
    c = _Check()
    script = c.obj(file.get('script'), 'script')
    sc = {'project': c.text(script.get('project'), 'script.project'),
          'version': c.whole(script.get('version'), 'script.version'),
          'modelSha1': c.text(script.get('modelSha1'), 'script.modelSha1'),
          'stamp': c.text(script.get('stamp'), 'script.stamp')}
    point = file.get('point')
    pt = None
    if point is not None:
        point = c.obj(point, 'point')
        built = c.list(point.get('built'), 'point.built')
        pt = {'project': c.text(point.get('project'), 'point.project', null=True),
              'version': c.whole(point.get('version'), 'point.version', null=True),
              'modelSha1': c.text(point.get('modelSha1'), 'point.modelSha1', null=True),
              'stamp': c.text(point.get('stamp'), 'point.stamp', null=True),
              'sceneKey': c.text(point.get('sceneKey'), 'point.sceneKey'),
              'nextKey': c.whole(point.get('nextKey'), 'point.nextKey'),
              'built': [c.text(b, f'point.built[{i}]') for i, b in enumerate(built)],
              'madeBySend': c.flag(point.get('madeBySend'), 'point.madeBySend')}
    levels = []
    for i, lv in enumerate(c.list(file.get('levels'), 'levels')):
        lv = c.obj(lv, f'levels[{i}]')
        levels.append((c.text(lv.get('floor'), f'levels[{i}].floor'), c.whole(lv.get('index'), f'levels[{i}].index'),
                       c.number(lv.get('level'), f'levels[{i}].level')))
    skipped = []
    for i, s in enumerate(c.list(file.get('skipped'), 'skipped')):
        s = c.obj(s, f'skipped[{i}]')
        skipped.append((c.text(s.get('name'), f'skipped[{i}].name'), c.text(s.get('layer'), f'skipped[{i}].layer')))
    rows = []
    for i, r in enumerate(c.list(file.get('rows'), 'rows')):
        w = f'rows[{i}]'
        r = c.obj(r, w)
        tm = c.list(r.get('tm'), f'{w}.tm')
        if len(tm) != 4:
            raise c.bad(f'{w}.tm', 'is not 4 rows')
        bbox = r.get('bbox')
        if bbox is not None:
            bbox = c.list(bbox, f'{w}.bbox')
            if len(bbox) != 2:
                raise c.bad(f'{w}.bbox', 'is not 2 corners')
            bbox = [c.vec(b, 3, f'{w}.bbox[{j}]') for j, b in enumerate(bbox)]
        built_text = c.text(r.get('built'), f'{w}.built', null=True)
        rows.append(Row(
            i=i, id=c.text(r.get('id'), f'{w}.id', null=True), key=c.text(r.get('key'), f'{w}.key', null=True),
            key_new=c.flag(r.get('keyNew'), f'{w}.keyNew'), copy_of=c.text(r.get('copyOf'), f'{w}.copyOf', null=True),
            node=c.whole(r.get('node'), f'{w}.node') or 0, name=c.text(r.get('name'), f'{w}.name') or '',
            built_name=c.text(r.get('builtName'), f'{w}.builtName', null=True),
            layer=c.text(r.get('layer'), f'{w}.layer') or '', cls=c.text(r.get('cls'), f'{w}.cls') or '',
            family=c.text(r.get('family'), f'{w}.family', null=True),
            furn_kind=c.text(r.get('furnKind'), f'{w}.furnKind', null=True),
            floor_prop=c.whole(r.get('floorProp'), f'{w}.floorProp', null=True),
            floor_now=c.whole(r.get('floorNow'), f'{w}.floorNow', null=True),
            built=_mark(built_text, f'{w}.built', c), tm=[c.vec(t, 3, f'{w}.tm[{j}]') for j, t in enumerate(tm)],
            wlh=c.vec(r.get('wlh'), 3, f'{w}.wlh', null=True), bbox=bbox, hidden=c.flag(r.get('hidden'), f'{w}.hidden')))
    datum = c.vec(file.get('datum'), 3, 'datum', null=True)
    return SendFile(sent_at=c.text(file.get('sentAt'), 'sentAt') or '', scene=c.text(file.get('scene'), 'scene') or '',
                    max_version=c.text(file.get('maxVersion'), 'maxVersion') or '',
                    units=c.text(file.get('units'), 'units') or '', prefix=c.text(file.get('prefix'), 'prefix') or '',
                    script=sc, point=pt, datum=datum, levels=levels, skipped=skipped, rows=rows)  # type: ignore[arg-type]


def _mark(text: str | None, where: str, c: _Check) -> list[float | None] | None:
    """A build mark: 15 numbers (objectTransform's 12, then the Box's width, length, height, or none none none)."""
    if text is None:
        return None
    parts = text.split()
    if len(parts) != 15:
        raise c.bad(where, 'is not 15 numbers')
    out: list[float | None] = []
    for j, s in enumerate(parts):
        if j >= 12 and s == 'none':
            out.append(None)
            continue
        try:
            v = float(s)
        except ValueError:
            raise c.bad(where, 'is not 15 numbers') from None
        if not math.isfinite(v):
            raise invalid('not-finite', f'The Send to walkthrough file has a number that is not finite at {where}.')
        out.append(v)
    return out


# ---------------------------------------------------------------------------------------------------- step 4: geometry
@dataclass
class Geo:
    """A box as 3ds Max has it: the place in the drawing frame (normalised; None when it cannot be one), the raw turn
    (degrees, for rigid moves), its own height, its bottom z, and what is odd about it."""

    cx: float
    cy: float
    turn: float
    place: dict[str, float] | None
    h: float | None
    bottom: float
    tilted: bool = False
    skewed: bool = False
    mirrored: bool = False


def _norm(v: list[float]) -> float:
    return math.sqrt(sum(x * x for x in v))


def geometry(tm: list[list[float]], wlh: list[float | None] | None, bbox: list[list[float]] | None,
             frame: tuple[float, float]) -> Geo:
    """Step 4: axes = the normalised rows; sizes = the Box's width x |row1|, length x |row2|, height x |row3| (not a Box:
    the bbox's extents x the row lengths); centre = row 4 (a Box's base middle; else the bbox's centre through tm);
    turn = atan2 of row 1; tilted when the normalised row 3's z < cos 1 degree; skewed when |row1n . row2n| > sin 0.5
    degree; mirrored when the determinant is negative; then BE-3.2's normalisation."""
    r1, r2, r3, r4 = tm
    s1, s2, s3 = _norm(r1), _norm(r2), _norm(r3)
    n1 = [x / s1 for x in r1] if s1 > 1e-12 else [1.0, 0.0, 0.0]
    n2 = [x / s2 for x in r2] if s2 > 1e-12 else [0.0, 1.0, 0.0]
    n3 = [x / s3 for x in r3] if s3 > 1e-12 else [0.0, 0.0, 1.0]
    det = (r1[0] * (r2[1] * r3[2] - r2[2] * r3[1]) - r1[1] * (r2[0] * r3[2] - r2[2] * r3[0])
           + r1[2] * (r2[0] * r3[1] - r2[1] * r3[0]))
    tilted = n3[2] < TILT_COS
    skewed = abs(sum(a * b for a, b in zip(n1, n2, strict=True))) > SKEW_SIN
    if wlh is not None and all(v is not None for v in wlh):
        w, d, h = wlh[0] * s1, wlh[1] * s2, wlh[2] * s3              # type: ignore[operator]
        c = r4
        bottom = r4[2]
    elif bbox is not None:
        lo, hi = bbox
        w, d, h = (hi[0] - lo[0]) * s1, (hi[1] - lo[1]) * s2, (hi[2] - lo[2]) * s3
        lx, ly, lz = (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]
        c = [lx * r1[k] + ly * r2[k] + lz * r3[k] + r4[k] for k in range(3)]
        bottom = c[2]
    else:
        w = d = 0.0
        h = None
        c = r4
        bottom = r4[2]
    turn = math.degrees(math.atan2(n1[1], n1[0]))
    cx, cy = c[0] - frame[0], c[1] - frame[1]
    place = fe.normalise(cx, cy, turn, abs(w), abs(d)) if w and d else None
    return Geo(cx=cx, cy=cy, turn=turn, place=place, h=abs(h) if h is not None else None, bottom=bottom, tilted=tilted,
               skewed=skewed, mirrored=det < 0)


def mark_tm(mark: list[float | None]) -> tuple[list[list[float]], list[float | None]]:
    nums = [float(v) for v in mark[:12]]                              # type: ignore[arg-type]
    return [nums[0:3], nums[3:6], nums[6:9], nums[9:12]], list(mark[12:15])


# ---------------------------------------------------------------------------------------------------- places
Place = dict[str, Any]                 # {x, y, rot, w, d, floor}: drawing frame, normalised


def same(a: Place | None, b: Place | None) -> bool:
    """Two states of a box within the reader's tolerances (5 mm centre and sides, 0.5 degree, the same floor); None is
    deleted."""
    if a is None or b is None:
        return a is None and b is None
    return not what_changed(a, b)


def turn_diff(a: Place, b: Place) -> float:
    period = 90.0 if round(a['w'] * 1000) == round(a['d'] * 1000) and round(b['w'] * 1000) == round(b['d'] * 1000) \
        else 180.0
    t = abs(a['rot'] - b['rot']) % period
    return min(t, period - t)


def real_turn(app: Place, mx: Place) -> float:
    """The turn a box keeps when 3ds Max's place is taken (the review FVR, R1-1). The script writes a turn folded into
    [0, 180), or [0, 90) for a square (furniture_edits.fold), while the app keeps a place's real turn in [0, 360) (R1-6), so
    3ds Max's turn says nothing about the half turn: the app's real turn is kept and only 3ds Max's change within the fold
    is added (a box 3ds Max did not turn keeps the app's turn exactly). A half turn made in 3ds Max is not seen (a box looks
    the same; left for the 3D team's run, FVR R4-2)."""
    if turn_diff(app, mx) <= TOL_DEG + 1e-9:
        return app['rot']
    period = 90.0 if round(app['w'] * 1000) == round(app['d'] * 1000) and round(mx['w'] * 1000) == round(mx['d'] * 1000) \
        else 180.0
    d = (mx['rot'] - app['rot']) % period
    if d > period / 2:
        d -= period
    return fe.turn_of(app['rot'] + d)


def what_changed(old: Place, new: Place) -> list[str]:
    """'moved', 'turned', 'resized', 'floor': what differs beyond the tolerances."""
    out = []
    if math.hypot(new['x'] - old['x'], new['y'] - old['y']) > TOL_M + 1e-9:
        out.append('moved')
    if turn_diff(old, new) > TOL_DEG + 1e-9:
        out.append('turned')
    if abs(new['w'] - old['w']) > TOL_M + 1e-9 or abs(new['d'] - old['d']) > TOL_M + 1e-9:
        out.append('resized')
    if new['floor'] != old['floor']:
        out.append('floor')
    return out


def as_list(p: Place) -> list[Any]:
    return [p['x'], p['y'], p['rot'], p['w'], p['d'], p['floor']]


def from_list(v: list[Any]) -> Place:
    return {'x': v[0], 'y': v[1], 'rot': v[2], 'w': v[3], 'd': v[4], 'floor': v[5]}


# ---------------------------------------------------------------------------------------------------- the reader
@dataclass
class Box:
    """A box of the page's version the file speaks about: its row (None: not in the scene now), its base, its state in
    3ds Max and in the app, and what is decided for it."""

    ident: str                         # the row key: the P id, or the 3ds Max key of a box made there
    pid: str | None                    # the P id (drawn or added), None for a new box
    row: Row | None = None
    base: Place | None = None          # None: deleted in the base (gone) or no base
    has_base: bool = False
    max_place: Place | None = None     # None: deleted in 3ds Max
    app_place: Place | None = None     # None: deleted (or not there) in the app
    kind: str = ''
    new: str | None = None             # 'copy' or 'new' for a box made in 3ds Max
    copy_of: str | None = None         # its original's P id (a copy)
    family: str = ''
    geo: Geo | None = None
    notes: list[str] = field(default_factory=list)


class Reader:
    """BE-10.4 for one request."""

    def __init__(self, store: Store, v: VersionMeta, body: MaxSendRequest) -> None:
        self.store, self.v, self.body = store, v, body
        self.project = v.project_id
        self.P = v.version
        self.model = views.model_of(store, v)
        self.keep_app = set(body.keep_app or [])
        self.take = set(body.take_heights or [])
        self.notes: list[str] = []

    # -------------------------------------------------------------------------------------------- 1, 2
    def run(self) -> MaxSendAnswer:
        f = self.f = parse(self.body.file)
        if f.units != 'meters':
            raise refused('not-metres', "This file's 3ds Max scene is not in metres (System Units): the boxes would be "
                                        'read at the wrong size. Set the System Units to metres and send again.')
        prefix = self.model.get('maxPrefix')
        if f.prefix != prefix:
            raise refused('other-prefix', f'This file comes from a 3ds Max script with the prefix {ascii_name(f.prefix)!r}, '
                                          f'not {prefix!r}: it is not a scene of this project.')
        identity, ident = self.identity()
        if ident['project'] != self.project:
            raise refused('other-project', f'This file is from the project {ascii_name(str(ident["project"]))!r}, not '
                                           f'{self.project!r}.')
        F = ident['version']
        if F > self.P:
            if identity == 'script' and self.body.as_version is not None:   # chosen on the panel (review R2-5)
                raise refused('later-version', f'v{F} is later than this page (v{self.P}): choose v{self.P} or an '
                                               'earlier version.', version=F, identity=identity)
            raise refused('later-version', f'This file is from v{F}: open v{F} to read it.', version=F)
        self.saved = self.store.read_overrides(self.project, self.P)
        self.rec = views.live_record(self.saved, self.model)
        self.F, self.model_F, why = self.which_version(identity, ident)
        self.identity = identity
        self.read_as = MaxSendReadAs(version=self.F, identity=identity, why=why)
        self.map_ids()
        self.frames()
        self.scene_moved()
        self.levels()
        self.app_state()
        self.identify()
        self.decide()
        return self.result()

    def identity(self) -> tuple[str, dict[str, Any]]:
        """The point's identity when the Build made it, else the script's (a scene built before the button). A point
        with no built list in a scene with no build mark was made by an earlier Send of a scene built before the button
        (saved since): it holds the identity of the script that Send ran, not the scene's, so it is read as the script's
        too (review R3-3)."""
        pt, sc = self.f.point, self.f.script
        made_by_a_send = pt is not None and not pt['built'] and not any(r.built is not None for r in self.f.rows)
        if pt is not None and not pt['madeBySend'] and not made_by_a_send \
                and all(pt.get(k) is not None for k in ('project', 'version', 'modelSha1')):
            return 'point', {'project': pt['project'], 'version': pt['version'], 'modelSha1': pt['modelSha1']}
        if self.body.as_version is not None:
            return 'script', {'project': sc['project'], 'version': self.body.as_version, 'modelSha1': None}
        return 'script', {'project': sc['project'], 'version': sc['version'], 'modelSha1': sc['modelSha1']}

    def version_model(self, n: int) -> tuple[VersionMeta, dict[str, Any]] | None:
        try:
            vm = self.store.get_version(self.project, n)
        except NotFound:
            return None
        return vm, views.model_of(self.store, vm)

    def family_share(self, model: Mapping[str, Any]) -> tuple[float, float, int]:
        """(the share of id rows whose family is not their piece's, the share within 5 mm of their piece's place, how
        many id rows) against a version's model: the scene against the version it names (step 2)."""
        pieces = {p['id']: p for p in piece_edits.pieces_of(model)}
        off = fe.offset_of(model)
        datum = self.f.datum[:2] if self.f.datum else [0.0, 0.0]
        bad = near = n = 0
        for r in self.f.rows:
            if r.id is None or r.copy_of is not None or r.key is not None and r.key_new:
                continue
            p = pieces.get(r.id)
            if p is None:
                if fe.added_id_parts(r.id, fe.model_floors(model)) is not None:
                    continue                               # an added box built from a download: not the drawing's
                n += 1
                bad += 1
                continue
            n += 1
            if (r.family or 'none') != (ascii_name(p.get('family') or '') or 'none'):
                bad += 1
            x, y = r.tm[3][0] - datum[0], r.tm[3][1] - datum[1]
            if math.hypot(x - (p['x'] + off[0]), y - (p['y'] + off[1])) <= TOL_M + 1e-9:
                near += 1
        return (bad / n if n else 0.0), (near / n if n else 0.0), n

    def which_version(self, identity: str, ident: Mapping[str, Any]) -> tuple[int, dict[str, Any], str]:
        F = ident['version']
        got = self.version_model(F)
        if got is None:
            raise refused('no-version', f'This file is from v{F}, which this project does not have (deleted?).',
                          version=F)
        vm, model = got
        if ident['modelSha1'] is not None and vm.model_sha1 != ident['modelSha1']:
            raise refused('no-model', f"This file's model is not v{F}'s model any more (the drawing was built again "
                                      'since): build the scene again from a new download.', version=F)
        bad, near, n = self.family_share(model)
        if identity == 'point':
            why = f"the scene's hidden point {self.model.get('maxPrefix')}_WALKTHROUGH names v{F}"
        elif self.body.as_version is not None:
            why = f'chosen on the panel: v{F}'
        else:
            why = f'its script names v{F}'
            best = (F, bad, near, model)
            for other in sorted(self.store.get_project(self.project).versions):
                if other == F or other > self.P:
                    continue
                g = self.version_model(other)
                if g is None or not views.has_furniture(g[0]):
                    continue
                b2, n2, _ = self.family_share(g[1])
                if b2 <= best[1] and n2 >= best[2] + PLACE_FIT_MARGIN:
                    best = (other, b2, n2, g[1])
            if best[0] != F:
                F, bad, near, model = best
                why = f'its boxes fit v{F} better than v{ident["version"]}, which its script names'
        if n and bad > FAMILY_SHARE:
            fix = ('Choose another version or build the scene again from a new download.' if identity == 'script' else
                   'Build the scene again from a new download.')
            raise refused('not-this-version', f"This scene's boxes are not the boxes of v{F}: {round(bad * 100)} % of "
                                              f'them have another family. {fix}', version=F, identity=identity)
        marked = any(r.built is not None for r in self.f.rows)
        if identity == 'script' and marked:
            # the scene was built with the button, but its hidden point is gone: this Send made a new one, without the
            # list of the boxes built (review R3-5)
            px = self.model.get('maxPrefix')
            self.notes.append(f"This scene's hidden point {px}_WALKTHROUGH was missing, so this Send made a new one: the "
                              'boxes deleted in 3ds Max since the build cannot be read (none is deleted here). Merge the '
                              f'point back from the saved scene, or build the furniture boxes again ("Furniture boxes '
                              f'only"), and send again; it is read as v{F} ({why}).')
        elif identity == 'script':
            self.notes.append(f'This scene was built before the button (Send to walkthrough) was in its script: it is read '
                              f'as v{F} ({why}; another version can be chosen). Changes made in the app since it was built '
                              'cannot be told from changes made in 3ds Max.')
        return F, model, why

    # -------------------------------------------------------------------------------------------- 2: ids F -> P
    def map_ids(self) -> None:
        """F's ids -> P's ids: the same model sha1, the drawn ids as they are; an earlier version, BX's matcher for drawn
        boxes. An added box of F is P's only when P got it from F through the carry, version by version along the
        carried-edits.json records' `from` (review R1-5: two versions mint their added ids from separate counters). F's
        floor keys -> P's: where a box STANDS follows the carry's rule for kept boxes, furniture_edits.added_floor_map
        (floor_map, else the same position in the stack, else the nearest level: a floor whose level was corrected is
        still that floor; a note says so, once per floor). floor_map alone (the same level within 10 mm) is the rule for
        matching DRAWN boxes, and stays inside fe._Matcher (review R1-4, the stopped check's F1)."""
        self.same_model = self.F == self.P or self.store.get_version(self.project, self.F).model_sha1 == self.v.model_sha1
        self.idmap: dict[str, str | None] = {}
        self.f_ids = {p['id'] for p in piece_edits.pieces_of(self.model_F)}
        afloors: dict[str, tuple[str, str | None]] = {} if self.same_model else fe.added_floor_map(self.model_F, self.model)
        self.fmap: dict[str, str] = {key: key for key, _s, _l in piece_edits._floors(self.model_F)} if self.same_model \
            else {key: new for key, (new, _why) in afloors.items()}
        self.added_chain = self.carry_chain() if self.F != self.P else []
        if self.same_model:
            return
        m = fe._Matcher(self.model_F, self.model)
        for p in piece_edits.pieces_of(self.model_F):
            q, _why, _found = m.match(p)
            self.idmap[p['id']] = q['id'] if q is not None else None
        self.notes.append(f'This file is from v{self.F}, read on v{self.P}: its boxes were found in v{self.P} by where '
                          f'they stand in the drawing.')
        levels_f = {key: level for key, _s, level in piece_edits._floors(self.model_F)}
        levels_p = {key: level for key, _s, level in piece_edits._floors(self.model)}
        names_f = {f.get('key'): f.get('name') for f in self.model_F.get('floors') or [] if isinstance(f, Mapping)}
        for key, (new, why) in afloors.items():
            if why is not None:                               # the level moved: the floor is the same, one note
                self.notes.append(f'{names_f.get(key) or key} was at {levels_f[key]:.3f} m in v{self.F} and is at '
                                  f'{levels_p[new]:.3f} m in v{self.P}: its boxes are read on the corrected floor.')

    def carry_chain(self) -> list[tuple[dict[str, str], bool]] | None:
        """The carries from F to P (each version's carried-edits.json names the version it came `from`): per carry, the
        added ids it took (old -> new) and whether that map is the whole list (`addedIds`, every carried added box) or
        only the ids minted again (`added`, a record written before the review: the other ids kept as they were).
        None: P did not come from F by carries."""
        chain: list[tuple[dict[str, str], bool]] = []
        n = self.P
        while n != self.F:
            try:
                path = self.store.version_file_path(self.project, n, f'source/{piece_edits.CARRIED_FILE}')
                rec = loads_strict(read_bytes(path))
            except (OSError, JsonError, NotFound):
                return None
            src = rec.get('from') if isinstance(rec, Mapping) else None
            if not isinstance(src, int) or isinstance(src, bool) or not self.F <= src < n:
                return None
            ids, added = rec.get('addedIds'), rec.get('added')
            if isinstance(ids, Mapping):
                chain.append(({str(k): str(v) for k, v in ids.items()}, True))
            else:
                chain.append(({str(k): str(v) for k, v in added.items()} if isinstance(added, Mapping) else {}, False))
            n = src
        chain.reverse()
        return chain

    def to_p(self, fid: str) -> str | None:
        """An id of F's scene -> P's id, or None (not found in P)."""
        if self.F == self.P:
            return fid
        if fid in self.f_ids:                                   # a drawn box of F
            return fid if self.same_model else self.idmap.get(fid)
        if self.added_chain is None:                            # an added box of F: P's only through the carries
            return None
        cur: str | None = fid
        for amap, whole in self.added_chain:
            cur = amap.get(cur) if whole else amap.get(cur, cur)  # type: ignore[arg-type]
            if cur is None:
                return None
        return cur if any(b['id'] == cur for b in self.rec['addedBoxes']) else None

    def p_floor(self, key: str | None) -> str | None:
        """F's floor key -> P's (None: that floor has no pair in P)."""
        return self.fmap.get(key) if key is not None else None

    # -------------------------------------------------------------------------------------------- 3, 4
    def frames(self) -> None:
        f = self.f
        # where the build put the datum, measured from the marks against F's model places (a scene moved WITH its datum
        # then reads as unmoved); the datum now when they agree within 5 mm or nothing can be measured
        pieces = {p['id']: p for p in piece_edits.pieces_of(self.model_F)}
        off = fe.offset_of(self.model_F)
        dxs, dys = [], []
        for r in f.rows:
            if r.built is None or r.id is None or r.copy_of is not None or r.id not in pieces:
                continue
            p = pieces[r.id]
            dxs.append(float(r.built[9]) - (p['x'] + off[0]))         # type: ignore[arg-type]
            dys.append(float(r.built[10]) - (p['y'] + off[1]))        # type: ignore[arg-type]
        measured = (statistics.median(dxs), statistics.median(dys)) if dxs else None
        px = self.model.get('maxPrefix')
        if f.datum is None:
            agree = sum(1 for x, y in zip(dxs, dys, strict=True) if measured is not None
                        and math.hypot(x - measured[0], y - measured[1]) <= TOL_M)
            if measured is not None and agree >= SCENE_MOVED_MIN and 2 * agree >= len(dxs) \
                    and math.hypot(*measured) > TOL_M:
                # a centred build whose datum is gone (merged into another scene, or deleted): the build's place, as
                # the boxes' marks give it, stands for the datum (review R3-4)
                self.datum_now = measured
                self.notes.append(f'The scene has no {px}_ORIGIN_DWG (the hidden datum): the build\'s place was measured '
                                  f'from the boxes ({measured[0]:.2f}, {measured[1]:.2f} m). Merge the datum back into '
                                  'the scene before the next Send.')
            else:
                self.datum_now = (0.0, 0.0)
                self.notes.append(f"The scene has no {px}_ORIGIN_DWG (the hidden datum): its "
                                  f'coordinates are taken as the drawing\'s own.')
        else:
            self.datum_now = (f.datum[0], f.datum[1])
        build = measured if measured is not None else self.datum_now
        if f.datum is None or math.hypot(build[0] - self.datum_now[0], build[1] - self.datum_now[1]) <= TOL_M:
            build = self.datum_now
        self.datum_build = build
        for r in f.rows:
            r.geo = geometry(r.tm, r.wlh, r.bbox, self.datum_now)  # type: ignore[attr-defined]
            if r.built is not None:
                tm, wlh = mark_tm(r.built)
                r.mark = geometry(tm, wlh, None, self.datum_build)  # type: ignore[attr-defined]
            else:
                r.mark = None                                         # type: ignore[attr-defined]

    # -------------------------------------------------------------------------------------------- 5
    def scene_moved(self) -> None:
        """At least 80 % (and at least 10) of the marked rows fit one rigid move from their marks (best fit in the plan,
        within 5 mm and 0.5 degree) that is not nothing: refused, with the measured move."""
        marked = [r for r in self.f.rows if r.mark is not None and r.copy_of is None]  # type: ignore[attr-defined]
        if len(marked) < SCENE_MOVED_MIN:
            return
        moves = []
        for r in marked:
            a, b = r.mark, r.geo                                    # type: ignore[attr-defined]
            th = (b.turn - a.turn + 180.0) % 360.0 - 180.0
            c, s = math.cos(math.radians(th)), math.sin(math.radians(th))
            moves.append((th, b.cx - (c * a.cx - s * a.cy), b.cy - (s * a.cx + c * a.cy)))
        best, best_n = None, 0
        tried: set[tuple[int, int, int]] = set()
        for th, tx, ty in moves:
            key = (round(th * 10), round(tx * 200), round(ty * 200))
            if key in tried:
                continue
            tried.add(key)
            c, s = math.cos(math.radians(th)), math.sin(math.radians(th))
            n = 0
            for r in marked:
                a, b = r.mark, r.geo                                # type: ignore[attr-defined]
                dth = abs((b.turn - a.turn - th + 180.0) % 360.0 - 180.0)
                px, py = c * a.cx - s * a.cy + tx, s * a.cx + c * a.cy + ty
                if dth <= TOL_DEG + 1e-6 and math.hypot(b.cx - px, b.cy - py) <= TOL_M + 1e-6:
                    n += 1
            if n > best_n:
                best, best_n = (th, tx, ty), n
        if best is None or best_n < SCENE_MOVED_SHARE * len(marked) or best_n < SCENE_MOVED_MIN:
            return
        th, tx, ty = best
        if abs(th) <= TOL_DEG and math.hypot(tx, ty) <= TOL_M:
            return
        px = self.model.get('maxPrefix')
        turned = f' and turned {abs(round(th, 1))} degrees' if abs(th) > TOL_DEG else ''
        raise refused('scene-moved', f'Every box has moved by {tx:.2f}, {ty:.2f} m{turned} since the build: move '
                                     f'{px}_ORIGIN_DWG (hidden, layer {px}_Datums) with them and send again.',
                      move=[round(tx, 3), round(ty, 3)], turn=round(th, 2))

    # -------------------------------------------------------------------------------------------- 6
    def levels(self) -> None:
        """The scene's levels (the file's) for the rows now; the model's (F's) for the marks (Update levels and heights
        may have moved the boxes with their levels since the build)."""
        stacks = {key: stack for key, stack, _lv in piece_edits._floors(self.model_F)}
        self.stack_of = stacks                                       # F's floor keys (the file's and the marks')
        self.p_stack = {key: stack for key, stack, _lv in piece_edits._floors(self.model)}   # P's
        self.scene_levels = {floor: level for floor, _i, level in self.f.levels if floor in stacks}
        for key, _stack, level in piece_edits._floors(self.model_F):
            self.scene_levels.setdefault(key, level)
        self.model_levels = {key: level for key, _stack, level in piece_edits._floors(self.model_F)}

    def floor_at(self, z: float, stack: str, levels: Mapping[str, float]) -> str | None:
        """The highest level at or below z + 5 cm among the floors of the stack (None: below every floor): F's key."""
        best = None
        for key, level in levels.items():
            if self.stack_of.get(key) == stack and level <= z + FLOOR_SLACK_M + 1e-9 and (best is None or level > best[1]):
                best = (key, level)
        return best[0] if best else None

    def place_of(self, g: Geo | None, stack: str, levels: Mapping[str, float]) -> Place | None:
        """Where a box stands (drawing frame, P's floor key): None below every floor, or on a floor of F that P does not
        have (why_not says which)."""
        if g is None or g.place is None:
            return None
        fl = self.p_floor(self.floor_at(g.bottom, stack, levels))
        if fl is None:
            return None
        return {**g.place, 'floor': fl}

    def why_not(self, g: Geo | None, stack: str, levels: Mapping[str, float]) -> str:
        """Why place_of gave None for a box 3ds Max has."""
        fl = self.floor_at(g.bottom, stack, levels) if g is not None and g.place is not None else None
        if fl is not None and self.p_floor(fl) is None:
            return f'its floor is not in v{self.P}'
        return 'below every floor'

    # -------------------------------------------------------------------------------------------- the app's state
    def app_state(self) -> None:
        """P's record and its derived view (drawing frame): where each box is in the app now."""
        rec = {**self.rec, 'heights': self.rec.get('heights') or {}}
        self.view = fe.effective(self.model, rec)
        off = fe.offset_of(self.model)
        self.app: dict[str, Place | None] = {}
        self.piece: dict[str, dict[str, Any]] = {}
        for p in self.view['pieces']:
            self.piece[p['id']] = p
            pl = None if p.get('removed') else {'x': fe.r_mm(p['x'] + off[0]), 'y': fe.r_mm(p['y'] + off[1]),
                                                'rot': p['rot'], 'w': p['w'], 'd': p['d'], 'floor': p['floor']}
            self.app[p['id']] = pl
        self.kinds = {k['key']: k for k in self.view['kinds']}
        self.added = {b['id']: b for b in self.rec['addedBoxes']}
        self.by_key = {b['maxKey']: b['id'] for b in self.rec['addedBoxes'] if b.get('maxKey')}
        scene_key = (self.f.point or {}).get('sceneKey')
        self.scene_key = scene_key if isinstance(scene_key, str) and fe.SCENE_KEY.fullmatch(scene_key) else None
        self.scene = self.rec['maxScenes'].get(self.scene_key) if self.scene_key else None
        # this scene's keys whose added box is gone from the record (deleted in the app since): a row with such a key
        # is that box, deleted in the app, never a new box (review R1-3)
        self.gone_keys: dict[str, str] = {}
        if self.scene:
            for k, aid in self.scene['keys'].items():
                if aid in self.added:
                    self.by_key.setdefault(k, aid)
                elif k not in self.by_key:
                    self.gone_keys[k] = aid

    # -------------------------------------------------------------------------------------------- 7, 8
    def stack_for(self, pid: str | None, floor: str | None) -> str:
        """The stack of floors a box is looked for in: its layer's (an F floor key), else its P piece's."""
        if floor is not None and floor in self.stack_of:
            return self.stack_of[floor]
        if pid is not None and pid in self.piece:
            return self.p_stack.get(self.piece[pid]['floor'], piece_edits.DEFAULT_STACK)
        return piece_edits.DEFAULT_STACK

    def kind_of_row(self, r: Row) -> str:
        """The kind a box of the file was built as (its furnKind when it is a kind here), else its layer's."""
        if r.furn_kind and (r.furn_kind in self.kinds or r.furn_kind in fe.BUILTIN):
            return r.furn_kind
        return self.layer_parts(r.layer)[1] or 'other'

    def layer_parts(self, layer: str) -> tuple[str | None, str | None]:
        """(floor key, kind key) of a `<PX>_<floor>_Furn_<Kind>` layer (None: not one; a kind of no known layer suffix:
        'other')."""
        px = self.model.get('maxPrefix') or ''
        if not layer.startswith(f'{px}_') or '_Furn_' not in layer:
            return None, None
        mid, _, suffix = layer[len(px) + 1:].rpartition('_Furn_')
        floor = mid if mid in self.stack_of else None
        kinds = {layer_suffix(k): k for k in [*self.kinds, *fe.BUILTIN]}
        return floor, kinds.get(suffix, 'other')

    def identify(self) -> None:
        """Step 7: which box each row is; step 8: the base of each box."""
        self.boxes: dict[str, Box] = {}
        self.lost: list[Box] = []
        claimed: set[str] = set()
        rows = list(self.f.rows)
        keynew_rows = []
        for r in rows:
            r.box = None                                            # type: ignore[attr-defined]
            if r.key is not None and not r.key_new and r.key in self.by_key:
                b = self.box(self.by_key[r.key], r.key)
                b.row = r
                r.box = b                                           # type: ignore[attr-defined]
                claimed.add(b.pid or '')
            elif r.key is not None and not r.key_new and r.key in self.gone_keys:
                aid = self.gone_keys[r.key]                         # made or copied here, applied, deleted in the app
                b = self.boxes.get(aid) or Box(ident=r.key, pid=aid)
                self.boxes[aid] = b
                b.row = r
                r.box = b                                           # type: ignore[attr-defined]
                claimed.add(aid)
            elif r.key is not None:
                # a key given by this Send, or by an earlier one that was never applied: the place fallback, else a
                # copy or a new box
                keynew_rows.append(r)
            elif r.id is not None and r.copy_of is None:
                pid = self.to_p(r.id)
                if pid is None:                                    # an earlier version's box not found in this one
                    lost = Box(ident=r.id, pid=None, row=r)
                    lost.notes.append('lost')
                    r.box = lost                                    # type: ignore[attr-defined]
                    self.lost.append(lost)
                    continue
                b = self.box(pid, pid)
                if b.row is not None:                              # two rows for one box: the second is a copy
                    keynew_rows.append(r)
                    continue
                b.row = r
                r.box = b                                           # type: ignore[attr-defined]
                claimed.add(pid)
        # a key given by this Send: the place fallback for a scene not saved after the last Send (a box of this scene
        # added in 3ds Max that no row claims, within 5 mm, 0.5 degree and 5 mm of size, is that box; also one that was
        # applied and deleted in the app since, which stands where the scene's base has it: review R1-3, the stopped
        # check's F5); else a copy or a new box
        mine = {aid for k, aid in self.by_key.items() if self.scene_key and k.startswith(self.scene_key + '-')}
        for r in sorted(keynew_rows, key=lambda r: r.i):
            g = self.place_of(r.geo, self.stack_for(None, self.layer_parts(r.layer)[0]),  # type: ignore[attr-defined]
                              self.scene_levels)
            hit = None
            if g is not None:
                for aid in sorted(mine - claimed):
                    a = self.app.get(aid)
                    base = self.scene_base(self.key_of(aid))
                    for ref in (base, a):
                        if ref is not None and same(ref, g):
                            hit = aid
                            break
                    if hit:
                        break
            if hit is not None:
                b = self.box(hit, self.key_of(hit) or hit)
                b.row = r
                r.box = b                                           # type: ignore[attr-defined]
                claimed.add(hit)
                continue
            gone: tuple[str, str] | None = None
            if g is not None:
                for gkey, gid in sorted(self.gone_keys.items()):
                    base = self.scene_base(gkey)
                    if gid not in claimed and base is not None and same(base, g):
                        gone = (gkey, gid)
                        break
            if gone is not None:                                    # that added box, deleted in the app since (R1-3)
                gkey, aid = gone
                b = self.boxes.get(aid) or Box(ident=gkey, pid=aid)
                self.boxes[aid] = b
                b.row = r
                r.box = b                                           # type: ignore[attr-defined]
                claimed.add(aid)
                continue
            b = Box(ident=r.key or f'node-{r.node}', pid=None, row=r)
            b.new = 'copy' if r.copy_of is not None else 'new'
            r.box = b                                               # type: ignore[attr-defined]
            self.boxes[b.ident] = b
        # any other row (one the button would have keyed: neither id nor key, or a copy without a key): a new box
        for r in rows:
            if r.box is None:                                       # type: ignore[attr-defined]
                b = Box(ident=f'node-{r.node}', pid=None, row=r, new='copy' if r.copy_of is not None else 'new')
                r.box = b                                           # type: ignore[attr-defined]
                self.boxes[b.ident] = b
        self.rows_by_box = {id(r.box): r for r in rows if r.box is not None}  # type: ignore[attr-defined]

    def key_of(self, aid: str) -> str | None:
        return next((k for k, v in self.by_key.items() if v == aid), None)

    def scene_base(self, ident: str | None) -> Place | None:
        if ident is None or not self.scene:
            return None
        v = self.scene['boxes'].get(ident)
        return from_list(v) if v else None

    def box(self, pid: str, _ident: str | None = None) -> Box:
        """The box of a P id (drawn or added): its row key is its id (a new box's row key is its 3ds Max key)."""
        b = self.boxes.get(pid)
        if b is None:
            b = Box(ident=pid, pid=pid)
            self.boxes[pid] = b
        return b

    # -------------------------------------------------------------------------------------------- 8, 9, 11
    def decide(self) -> None:
        pt = self.f.point or {}
        built_f = [] if pt.get('madeBySend') else list(pt.get('built') or [])
        self.pre_button = not any(r.mark is not None for r in self.f.rows) and not built_f  # type: ignore[attr-defined]
        if self.pre_button:
            built = [pid for pid, pl in self.app.items() if pid in self.piece and not self.piece[pid].get('added')
                     and pl is not None]
            # nothing says which boxes were built, so every live box is taken as built: a scene that holds none of them
            # was not built with them (or is another project's), and would delete every one (review R3-1); one that
            # holds some but fewer than half may be a scene whose floor was cleared to lay it out again: it is read, with
            # a note first (the stopped check's F4)
            built_set = set(built)
            found = {pid for r in self.f.rows if r.id is not None and r.copy_of is None
                     for pid in [self.to_p(r.id)] if pid in built_set}
            if 2 * len(found) < len(built) and found:
                self.notes.insert(0, f"This scene holds {len(found)} of v{self.P}'s {len(built)} furniture boxes and does "
                                     f'not say which were built: the other {len(built) - len(found)} are listed as '
                                     'deleted. If it was built without its furniture boxes, do not apply this file.')
            if built and not found:
                read_as = f', read as v{self.F},' if self.F != self.P else ''
                raise refused('no-boxes', f"This scene{read_as} holds {len(found)} of v{self.P}'s {len(built)} furniture "
                                          'boxes, and nothing in it says which were built: it was most likely built '
                                          "without them (\"Build furniture boxes\" unticked), for another version, or "
                                          "is another project's scene. Run \"Furniture boxes only\" in it, or build it "
                                          'again from a new download, and send again.',
                              version=self.F, identity=self.identity)
        else:
            built = [p for p in (self.to_p(b) for b in built_f) if p is not None]
        scene_ids: set[str] = set()
        if self.scene:
            scene_ids = {self.by_key.get(k, k) for k in self.scene['keys']} | \
                        {self.by_key.get(k, self.to_p(k) or k) for k in self.scene['boxes']}
        # every box the scene had: built, made or copied there and applied, or there now
        for pid in [*built, *sorted(scene_ids)]:
            if pid in self.piece or pid in self.added:
                self.box(pid, self.key_of(pid) or pid)
        f_pieces = {p['id']: p for p in piece_edits.pieces_of(self.model_F)}
        off_f = fe.offset_of(self.model_F)
        for b in list(self.boxes.values()):
            r = b.row
            if b.new is not None:
                continue
            # the base: the scene's entry, else the build mark, else (a pre-button scene) the model place
            key = self.key_of(b.pid) if b.pid else None
            ident_f = (r.key if r is not None and r.key else None) or key or (r.id if r is not None else None) or b.pid
            sb = None
            if self.scene and ident_f is not None:
                if ident_f in self.scene['boxes']:
                    sb = from_list(self.scene['boxes'][ident_f])
                    b.base, b.has_base = sb, True
                elif ident_f in self.scene['gone'] or (b.pid is not None and b.pid in self.scene['gone']):
                    b.base, b.has_base = None, True
            if not b.has_base and r is not None and r.mark is not None:  # type: ignore[attr-defined]
                b.base = self.place_of(r.mark, self.stack_for(b.pid, None), self.model_levels)  # type: ignore[attr-defined]
                b.has_base = b.base is not None
            if not b.has_base and b.pid is not None and (self.pre_button or (r is None and b.pid in built)):
                fid = r.id if r is not None and r.id else b.pid
                p = f_pieces.get(fid) if not self.same_model or fid in f_pieces else None
                if p is not None and self.p_floor(p['floor']) is not None:
                    b.base = {**(fe.normalise(p['x'] + off_f[0], p['y'] + off_f[1], p['rot'], p['w'], p['d']) or {}),
                              'floor': self.p_floor(p['floor'])}
                    b.has_base = True
                    if r is None and not self.pre_button:
                        b.notes.append('base-model')                # the app's change may predate the build (R1-9)
                elif b.pid in self.app and self.app[b.pid] is not None and self.pre_button:
                    b.base, b.has_base = self.app[b.pid], True
            if not b.has_base and r is None and b.pid in built:
                # built, and no mark (a mark is only on a row): the app's place at the build is unknown; take the app's
                b.base, b.has_base = self.app.get(b.pid), True
            # 3ds Max now
            if r is not None:
                b.geo = r.geo                                       # type: ignore[attr-defined]
                b.max_place = self.place_of(r.geo, self.stack_for(b.pid, None), self.scene_levels)  # type: ignore[attr-defined]
            else:
                b.max_place = None
            b.app_place = self.app.get(b.pid) if b.pid else None
            if b.pid is not None and b.pid not in self.piece and r is not None:
                b.kind = self.kind_of_row(r)                        # an added box the record no longer holds (R1-1)
        self.new_boxes = [b for b in self.boxes.values() if b.new is not None]

    # -------------------------------------------------------------------------------------------- 10, 12
    def result(self) -> MaxSendAnswer:
        return _Result(self).answer()


class _Result:
    """Steps 9 - 12: the rows, the heights, the proposed record and the counts."""

    def __init__(self, rd: Reader) -> None:
        self.rd = rd
        self.rows: list[dict[str, Any]] = []
        self.rec = fe.json_value({k: rd.rec[k] for k in fe.RECORD_KEYS})
        self.heights = dict(rd.rec.get('heights') or {})
        self.scene_boxes: dict[str, list[Any]] = {}
        self.scene_gone: set[str] = set()
        self.scene_keys: dict[str, str] = {}
        self.counter = dict(self.rec['lastAdded'])
        for k, n in fe.numbers_in(rd.model, self.rec['addedBoxes'], self.rec['addedKinds']).items():
            self.counter[k] = max(self.counter.get(k, 0), n)
        self.px = rd.model.get('maxPrefix') or ''
        self.model_ids = {p['id'] for p in piece_edits.pieces_of(rd.model)}

    # -------------------------------------------------------------------------------------------- texts
    def floor_name(self, key: str | None) -> str:
        for f in self.rd.model.get('floors') or []:
            if isinstance(f, Mapping) and f.get('key') == key:
                return str(f.get('name') or key)
        return str(key or '')

    def kind_label(self, key: str) -> str:
        k = self.rd.kinds.get(key) or fe.BUILTIN.get(key)
        return str(k['label']) if k else key

    def row(self, b: Box, group: str, what: list[str], detail: str, **more: Any) -> dict[str, Any]:
        rd = self.rd
        p = rd.piece.get(b.pid or '') if b.pid else None
        floor = (b.max_place or b.app_place or b.base or {}).get('floor') or (p or {}).get('floor')
        kind = (p or {}).get('kind') or b.kind or 'other'
        out = {'key': b.ident, 'id': b.pid, 'group': group, 'what': what, 'kindLabel': self.kind_label(kind),
               'family': (p or {}).get('family') if p else b.family, 'name': (p or {}).get('name'),
               'floorName': self.floor_name(floor), 'detail': detail, **more}
        out['_order'] = self.order_key(b, floor, kind)
        self.rows.append(out)
        return out

    def order_key(self, b: Box, floor: str | None, kind: str) -> tuple[Any, ...]:
        floors = fe.model_floors(self.rd.model)
        kinds = list(self.rd.kinds)
        return (floors.index(floor) if floor in floors else len(floors), kinds.index(kind) if kind in kinds else len(kinds),
                b.pid or b.ident)

    def describe(self, old: Place | None, new: Place | None, what: list[str]) -> str:
        if new is None:
            return 'deleted'
        if old is None:
            return 'added'
        parts = []
        if 'moved' in what:
            parts.append(f'moved {math.hypot(new["x"] - old["x"], new["y"] - old["y"]):.2f} m')
        if 'turned' in what:
            parts.append(f'turned {round(turn_diff(old, new))} degrees')
        if 'resized' in what:
            parts.append(f'{round(old["w"] * 1000)} x {round(old["d"] * 1000)} -> {round(new["w"] * 1000)} x '
                         f'{round(new["d"] * 1000)}')
        if 'floor' in what:
            parts.append(f'to {self.floor_name(new["floor"])}')
        return '; '.join(parts)

    # -------------------------------------------------------------------------------------------- record edits
    def set_place(self, pid: str, pl: Place | None, b: Box | None = None) -> None:
        """The box's place in the proposed record (drawn: its pieceEdits place, None to take it away; added: its row; an
        added box the record no longer holds, deleted in the app: back, under its own id: review R1-1)."""
        now = self.rd.app.get(pid) if pl is not None else None    # FVR R1-1: the app's real turn, 3ds Max's change within the fold
        if pl is not None and now is not None:
            pl = {**pl, 'rot': real_turn(now, pl)}
        if pid in self.rd.added:
            for a in self.rec['addedBoxes']:
                if a['id'] == pid and pl is not None:
                    a.update({k: pl[k] for k in ('x', 'y', 'rot', 'w', 'd', 'floor')})
            return
        if pid not in self.model_ids:
            if pl is not None and b is not None:
                self.readd(pid, pl, b)
            return
        e = self.rec['pieceEdits'].setdefault(pid, {})
        if pl is None:
            e.pop('place', None)
        else:
            place = {k: pl[k] for k in ('x', 'y', 'rot', 'w', 'd')}
            mp = next((p for p in piece_edits.pieces_of(self.rd.model) if p['id'] == pid), None)
            if mp is not None and pl['floor'] != mp['floor']:
                place['floor'] = pl['floor']
            e['place'] = place
            e.pop('removed', None)

    def delete(self, pid: str) -> None:
        if pid in self.rd.added:
            self.rec['addedBoxes'] = [a for a in self.rec['addedBoxes'] if a['id'] != pid]
            return
        if pid not in self.model_ids:                        # an added box the record no longer holds: gone already
            return
        self.rec['pieceEdits'].setdefault(pid, {})['removed'] = True

    def readd(self, pid: str, pl: Place, b: Box) -> None:
        """An added box deleted in the app that 3ds Max changed, 3ds Max's side taken: it comes back as an added box
        under its own id (the PUT takes an id the saved record once held under a current If-Match: review R4-3), with
        the kind it was built as, made by 3ds Max; its 3ds Max key when a row of this scene's keys named it."""
        if any(a['id'] == pid for a in self.rec['addedBoxes']):
            return
        kind = b.kind or 'other'
        self.ensure_kind(kind)
        box: dict[str, Any] = {'id': pid, 'floor': pl['floor'], 'kind': kind, 'x': pl['x'], 'y': pl['y'],
                               'rot': pl['rot'], 'w': pl['w'], 'd': pl['d']}
        family = b.row.family if b.row is not None else None
        if family and family != 'none':
            box['family'] = family
        box['by'] = 'max'
        if b.ident != pid and b.row is not None and b.row.key == b.ident:
            box['maxKey'] = b.ident
        self.rec['addedBoxes'].append(box)

    def mint(self, floor: str, kind: str) -> str:
        prefix = f'{floor}-{kind}'
        n = max(self.counter.get(prefix, 0), fe.FIRST_ADDED - 1) + 1
        taken = {p['id'] for p in piece_edits.pieces_of(self.rd.model)} | {a['id'] for a in self.rec['addedBoxes']}
        while f'{prefix}-{n}' in taken:
            n += 1
        self.counter[prefix] = n
        return f'{prefix}-{n}'

    def ensure_kind(self, kind: str) -> None:
        """A kind a new box takes that the version lacks (only 'other' or a built-in one): an added kind row."""
        if kind in self.rd.kinds or any(a['key'] == kind for a in self.rec['addedKinds']):
            return
        row = dict(fe.BUILTIN[kind])
        self.rec['addedKinds'].append(row)

    # -------------------------------------------------------------------------------------------- the scene's entry
    def note_scene(self, b: Box) -> None:
        """The scene's new maxScenes entry: every row that differs from its build or was made in 3ds Max; the built
        boxes it deleted; which added box each of its keys became."""
        r = b.row
        if r is None:
            if b.has_base and (b.base is not None or b.pid is not None):
                ident = (self.rd.key_of(b.pid) if b.pid else None) or b.pid
                if ident is not None:
                    self.scene_gone.add(self.f_id(ident))
            return
        if b.max_place is None:
            return
        ident = r.key if r.key else (r.id or b.ident)
        mark = self.rd.place_of(r.mark, self.rd.stack_for(b.pid, None), self.rd.model_levels) \
            if r.mark is not None and r.copy_of is None and not r.key else None  # type: ignore[attr-defined]
        # what the scene was built with: its mark, else (a scene built before the button) the base, the model place
        ref = mark if mark is not None else (b.base if self.rd.pre_button else None)
        if r.key or ref is None or not same(ref, b.max_place):
            self.scene_boxes[ident] = as_list(b.max_place)

    def f_id(self, ident: str) -> str:
        """A P id back to the scene's own id (F's), for the scene's entry."""
        if self.rd.same_model:
            return ident
        back = {v: k for k, v in self.rd.idmap.items() if v}
        return back.get(ident, ident)

    # -------------------------------------------------------------------------------------------- steps 9 - 12
    def answer(self) -> MaxSendAnswer:
        rd = self.rd
        changes: dict[str, tuple[Box, list[str], Place | None]] = {}
        moved_supports: dict[str, tuple[Place, Place]] = {}
        deleted_supports: set[str] = set()
        not_applied = 0
        # what was decided for each box (step 11 acts only on a dependent the app did not change, or whose conflict 3ds
        # Max wins: review R1-2 / R4-1)
        decided: dict[str, str] = {}
        for b in sorted(rd.boxes.values(), key=lambda b: (b.pid or b.ident)):
            if b.new is not None:
                continue
            r = b.row
            if r is not None and 'lost' in b.notes:
                continue
            g = b.geo
            if r is not None and g is not None and (g.tilted or g.skewed):
                if b.base is None or b.max_place is None or not same(b.base, b.max_place) or g.tilted or g.skewed:
                    reason = 'tilted' if g.tilted else 'skewed'
                    tip = ('turn boxes about Z only' if g.tilted else
                           'scale it in Local coordinates or use the Modify panel')
                    self.row(b, 'not-applied', ['not-applied'], f'{reason} in 3ds Max: not applied ({tip})')
                    rd.notes.append(f'{b.pid} is {reason} in 3ds Max: not applied ({tip}).')
                    not_applied += 1
                decided[b.pid or b.ident] = 'not-applied'
                continue
            if r is not None and b.max_place is None:
                why = rd.why_not(r.geo, rd.stack_for(b.pid, None), rd.scene_levels)  # type: ignore[attr-defined]
                self.row(b, 'not-applied', ['not-applied'], f'{why} in 3ds Max: not applied' if why == 'below every floor'
                         else f'not applied: {why}')
                not_applied += 1
                decided[b.pid or b.ident] = 'not-applied'
                continue
            if r is not None and r.cls != 'Box' and b.pid is not None:
                # not a Box any more (converted or collapsed): read from its bounding box in its transform's frame; after
                # a Reset XForm that frame is the world's, so a box built turned off the right angles reads turned and
                # larger: not applied (review R3-7)
                mark = r.mark                                       # type: ignore[attr-defined]
                if g is not None and mark is not None and _right_angle(g.turn) and not _right_angle(mark.turn):
                    self.row(b, 'not-applied', ['not-applied'], f'not a Box any more ({ascii_name(r.cls)}) and its turn '
                                                                'was reset in 3ds Max: not applied (turn and size it in '
                                                                'the app)')
                    not_applied += 1
                    decided[b.pid] = 'not-applied'
                    continue
                rd.notes.append(f'{b.pid} is not a Box any more ({ascii_name(r.cls)}): read from its bounding box; check '
                                'its turn and size.')
            self.note_scene(b)
            if not b.has_base:
                continue
            max_changed = not same(b.base, b.max_place)
            app_changed = not same(b.base, b.app_place)
            if g is not None and g.mirrored and max_changed:
                rd.notes.append(f'{b.pid} is mirrored in 3ds Max: its place is applied, the mirror is not.')
            if max_changed and not app_changed:
                changes[b.pid or b.ident] = (b, self.what(b.base, b.max_place), b.max_place)
                decided[b.pid or b.ident] = 'change'
            elif app_changed and not max_changed:
                self.row(b, 'kept', ['kept'], 'changed in the app since: kept'
                         if b.app_place is not None else 'deleted in the app since: kept')
                decided[b.pid or b.ident] = 'kept'
            elif max_changed and app_changed and not same(b.max_place, b.app_place):
                keep = b.ident in rd.keep_app or (b.pid or '') in rd.keep_app
                what = self.what(b.base, b.max_place)
                detail = (f'3ds Max: {self.describe(b.base, b.max_place, what)}; the app: '
                          f'{self.describe(b.base, b.app_place, self.what(b.base, b.app_place))}')
                if 'base-model' in b.notes:                         # review R1-9
                    detail += ' (the change in the app may be from before the scene was built)'
                self.row(b, 'conflict', what, detail, keepApp=keep)
                decided[b.pid or b.ident] = 'conflict-app' if keep else 'conflict-max'
                if not keep:
                    self.apply(b, b.max_place)
            elif max_changed and app_changed:
                decided[b.pid or b.ident] = 'same'                  # both changed it the same way: nothing to do
        # notes on boxes 3ds Max holds in an odd way: on another kind's or floor's layer (kinds change in the app), or on
        # another floor than the Send's own simpler rule put it (two stacks)
        index = {rd.p_floor(floor) or floor: i for floor, i, _lv in rd.f.levels}
        f_pieces = {p['id']: p for p in piece_edits.pieces_of(rd.model_F)}
        for b in sorted(rd.boxes.values(), key=lambda b: b.pid or b.ident):
            r = b.row
            if b.new is not None or r is None or b.pid is None or b.max_place is None:
                continue
            floor_l, kind_l = rd.layer_parts(r.layer)
            floor_l = rd.p_floor(floor_l)
            kind = rd.piece.get(b.pid, {}).get('kind')
            # the kind the box was built as (its layer then): a layer the box was not moved to says nothing, nor one
            # of the kind the app gave it since (review R4-6)
            built_as = r.furn_kind or f_pieces.get(r.id or '', {}).get('kind') or kind
            if kind_l is not None and kind is not None and kind_l != kind and kind_l != built_as:
                rd.notes.append(f'{b.pid} is on the {ascii_name(r.layer)} layer in 3ds Max, still a '
                                f'{self.kind_label(kind)}: change kinds in the app.')
            elif floor_l is not None and floor_l != b.max_place['floor']:
                rd.notes.append(f'{b.pid} is on {self.floor_name(floor_l)}\'s layer in 3ds Max but stands on '
                                f'{self.floor_name(b.max_place["floor"])}: it is read where it stands.')
            if r.floor_now is not None and index.get(b.max_place['floor']) not in (None, r.floor_now):
                rd.notes.append(f'{b.pid}: the Send set its floor to {r.floor_now}, the app reads '
                                f'{self.floor_name(b.max_place["floor"])} (two stacks of floors): check it in 3ds Max.')
        # an earlier version's box that is not in this one: a change of it cannot be applied
        off_f = fe.offset_of(rd.model_F)
        for b in rd.lost:
            r = b.row
            assert r is not None
            fp = f_pieces.get(r.id or '')
            stack = rd.stack_of.get(fp['floor'], piece_edits.DEFAULT_STACK) if fp else piece_edits.DEFAULT_STACK
            if r.mark is not None:                                  # type: ignore[attr-defined]
                b.base = rd.place_of(r.mark, stack, rd.model_levels)  # type: ignore[attr-defined]
            elif fp is not None:
                n = fe.normalise(fp['x'] + off_f[0], fp['y'] + off_f[1], fp['rot'], fp['w'], fp['d'])
                fl = rd.p_floor(fp['floor'])
                b.base = {**n, 'floor': fl} if n and fl else None
            b.max_place = rd.place_of(r.geo, stack, rd.scene_levels)  # type: ignore[attr-defined]
            if fp is not None:
                b.kind, b.family = fp['kind'], fp.get('family') or ''
            if b.base is not None and not same(b.base, b.max_place):
                self.row(b, 'not-applied', ['not-applied'], f'not applied: not found in v{rd.P}')
        # step 11: what stands on what (dependents of supports 3ds Max moved or deleted)
        for pid, (b, what, pl) in list(changes.items()):
            kind = rd.kinds.get(rd.piece.get(pid, {}).get('kind') or '')
            if kind is None or not kind['support']:
                continue
            if pl is None:
                deleted_supports.add(pid)
            elif b.base is not None and ('moved' in what or 'turned' in what or 'floor' in what):
                moved_supports[pid] = (b.base, pl)
        follows: dict[str, tuple[str, str, Place | None]] = {}
        for p in rd.view['pieces']:
            on = p.get('on')
            if p.get('removed') or not on or (on not in moved_supports and on not in deleted_supports):
                continue
            d = rd.boxes.get(p['id'])
            if d is None or d.row is None:
                continue                                     # deleted in 3ds Max too: its own change
            if decided.get(p['id']) in ('kept', 'conflict-app', 'not-applied', 'same'):
                continue                                     # the app's edit of it stands (R1-2): no follow of its own
            if on in deleted_supports:
                follows[p['id']] = ('place', f'stays where it was; {self.kind_label(rd.piece[on]["kind"])} {on} was '
                                             'deleted in 3ds Max', d.max_place)
                continue
            sb, sm = moved_supports[on]
            want = carried_by(d.base, sb, sm) if d.base is not None else None
            if want is not None and d.max_place is not None and same(want, d.max_place):
                follows[p['id']] = ('follow', f'moves with its {self.kind_label(rd.piece[on]["kind"]).lower()}', None)
            elif d.max_place is not None and (d.base is None or same(d.base, d.max_place)):
                follows[p['id']] = ('place', f'stays where it was; its {self.kind_label(rd.piece[on]["kind"]).lower()} '
                                             'moved', d.max_place)
        for pid, (b, what, pl) in changes.items():
            if pid in follows:
                continue
            group_what = list(what)
            if pl is None:
                detail = 'deleted'
            elif b.base is None:
                detail, group_what = 'back in 3ds Max', ['added']
            else:
                detail = self.describe(b.base, pl, what)
            self.row(b, 'change', group_what, detail)
            self.apply(b, pl)
        for pid, (how, text, pl) in follows.items():
            d = rd.boxes[pid]
            if decided.get(pid) != 'conflict-max':          # a conflict 3ds Max wins has its row already: one per box
                self.row(d, 'follow', ['follows'], text)
            if how == 'follow':
                self.set_place(pid, None, d)
            else:
                self.set_place(pid, pl, d)
        # new boxes (copies and boxes made in 3ds Max)
        self.add_new()
        # heights per kind (step 10)
        height_rows = self.heights_of()
        # the scene's entry
        self.scene_entry()
        # the closure's own rows: what the proposed record removes or puts elsewhere that no row names
        proposed = self.propose(height_rows)
        self.closure_rows()
        if rd.f.skipped:
            names = ', '.join(f'{ascii_name(n)} on layer {ascii_name(lay)}' for n, lay in rd.f.skipped[:MAX_SHOWN])
            more = f', and {len(rd.f.skipped) - MAX_SHOWN} more' if len(rd.f.skipped) > MAX_SHOWN else ''
            rd.notes.append(f'Boxes the button skipped (not on a furniture layer, so not read): {names}{more}.')
        rows = sorted(self.rows, key=lambda x: (x['group'] != 'conflict', x['_order']))
        counts = self.count(rows, height_rows)
        out_rows = []
        for x in rows:
            x = {k: v for k, v in x.items() if not k.startswith('_')}
            out_rows.append(MaxSendRow.model_validate({k: v for k, v in x.items() if v is not None}))
        sent = MaxSendSent(at=rd.f.sent_at, scene=rd.f.scene, max_version=rd.f.max_version)
        return MaxSendAnswer(revision=rd.saved.revision if rd.saved else 0, sent=sent, read_as=rd.read_as,
                             counts=counts, rows=out_rows,
                             heights=[MaxSendHeight.model_validate(h) for h in height_rows],
                             notes=_unique(rd.notes), proposed=proposed)

    def what(self, old: Place | None, new: Place | None) -> list[str]:
        if new is None:
            return ['deleted']
        if old is None:
            return ['added']
        return what_changed(old, new)

    def apply(self, b: Box, pl: Place | None) -> None:
        if b.pid is None:
            return
        if pl is None:
            self.delete(b.pid)
        else:
            self.set_place(b.pid, pl, b)

    # -------------------------------------------------------------------------------------------- new boxes
    def add_new(self) -> None:
        rd = self.rd
        made: dict[str, str] = {}                            # key -> new id (a copy of a copy names its original's key)
        pending = sorted(rd.new_boxes, key=lambda b: b.row.i if b.row else 0)
        for _ in range(3):                                   # copies of copies made in this same Send come after
            rest = []
            for b in pending:
                r = b.row
                assert r is not None
                origin = None
                if r.copy_of is not None:
                    origin = made.get(r.copy_of) or rd.by_key.get(r.copy_of) or rd.to_p(r.copy_of)
                    if origin is None and any(x.row is not None and x.row.key == r.copy_of for x in pending):
                        rest.append(b)
                        continue
                self.new_box(b, origin, made)
            pending = rest
            if not pending:
                break
        for b in pending:
            self.new_box(b, None, made)

    def new_box(self, b: Box, origin: str | None, made: dict[str, str]) -> None:
        rd = self.rd
        r = b.row
        assert r is not None
        g = r.geo                                            # type: ignore[attr-defined]
        floor_l, kind_l = rd.layer_parts(r.layer)
        if origin is not None and (origin in rd.piece or any(a['id'] == origin for a in self.rec['addedBoxes'])):
            src = rd.piece.get(origin) or next(a for a in self.rec['addedBoxes'] if a['id'] == origin)
            kind, family = src['kind'], src.get('family') or ''
        else:
            kind, family = kind_l or 'other', ''
            if kind_l == 'other' and floor_l is not None:
                rd.notes.append(f'A new box on layer {ascii_name(r.layer)}: no kind of this version has that layer, so it '
                                f'is {self.kind_label("other")}.')
        pl = rd.place_of(g, rd.stack_for(None, floor_l), rd.scene_levels)
        b.kind, b.family = kind, family
        # a box made in 3ds Max stands on the floor its bottom is on, as the button's own floor (BB_floor, which
        # "Update levels and heights" keeps) and every later Send read it (review R3-6); a layer of another floor is a note
        layer_floor = rd.p_floor(floor_l)
        if b.new == 'new' and pl is not None and layer_floor is not None and layer_floor != pl['floor']:
            rd.notes.append(f"A new box on {self.floor_name(layer_floor)}'s layer ({ascii_name(r.layer)}) stands on "
                            f'{self.floor_name(pl["floor"])} in 3ds Max: it is put where it stands.')
        if g is None or g.place is None or g.tilted or g.skewed or pl is None:
            why = ('tilted' if g is not None and g.tilted else 'skewed' if g is not None and g.skewed
                   else rd.why_not(g, rd.stack_for(None, floor_l), rd.scene_levels))
            self.row(b, 'not-applied', ['not-applied'], f'a new box {why} in 3ds Max: not applied'
                     if why in ('tilted', 'skewed', 'below every floor') else f'a new box: not applied ({why})')
            return
        self.ensure_kind(kind)
        new_id = self.mint(pl['floor'], kind)
        b.max_place = pl
        box: dict[str, Any] = {'id': new_id, 'floor': pl['floor'], 'kind': kind, 'x': pl['x'], 'y': pl['y'],
                               'rot': pl['rot'], 'w': pl['w'], 'd': pl['d']}
        if family:
            box['family'] = family
        if origin is not None:
            box['copyOf'] = origin
        box['by'] = 'max'
        if r.key:
            box['maxKey'] = r.key
            made[r.key] = new_id
            self.scene_keys[r.key] = new_id
            self.scene_boxes[r.key] = as_list(pl)
        self.rec['addedBoxes'].append(box)
        what = ['added', 'copied'] if origin is not None else ['added']
        detail = f'copied from {origin}' if origin is not None else 'added'
        b.pid = None
        self.row(b, 'change', what, detail, newId=new_id)
        self.rows[-1]['_order'] = self.order_key(Box(ident=new_id, pid=new_id), pl['floor'], kind)
        own = rd.kinds.get(kind) or fe.BUILTIN.get(kind)
        if g.h is not None and own is not None and abs(g.h * 1000 - own['height']) > 1:
            rd.notes.append("The new boxes' heights in 3ds Max are not used: each takes its kind's height.")

    # -------------------------------------------------------------------------------------------- heights
    def heights_of(self) -> list[dict[str, Any]]:
        """Step 10: per kind, the most common Box height of its rows against the app's height; a box whose height
        differs from its own mark's and its kind's is a note."""
        rd = self.rd
        per_kind: dict[str, list[int]] = defaultdict(list)
        for b in rd.boxes.values():
            if b.new is not None or b.row is None or b.geo is None or b.geo.h is None or b.pid not in rd.piece:
                continue
            per_kind[rd.piece[b.pid]['kind']].append(round(b.geo.h * 1000))
        out = []
        most: dict[str, int] = {}
        for key, k in rd.kinds.items():
            hs = per_kind.get(key)
            if not hs:
                continue
            common = Counter(hs).most_common()
            top = max(n for _, n in common)
            mm = min(h for h, n in common if n == top)
            most[key] = mm
            app_mm = int(math.floor(k['height'] + 0.5))
            if mm != app_mm and fe.MIN_MM <= mm <= fe.MAX_MM:
                take = key in rd.take
                out.append({'kind': key, 'label': k['label'], 'maxMm': mm, 'appMm': app_mm, 'take': take})
                if take:
                    self.heights[key] = mm
        for b in rd.boxes.values():
            r = b.row
            if b.new is not None or r is None or b.geo is None or b.geo.h is None or b.pid not in rd.piece:
                continue
            mm = round(b.geo.h * 1000)
            mark_h = r.mark.h if r.mark is not None else None       # type: ignore[attr-defined]
            kind = rd.piece[b.pid]['kind']
            if mark_h is not None and abs(mm - round(mark_h * 1000)) > 1 and abs(mm - most.get(kind, mm)) > 1:
                rd.notes.append(f'{b.pid} has its own height in 3ds Max ({mm} mm): the app keeps one height per kind '
                                f'({self.kind_label(kind)} {most.get(kind, mm)} mm).')
        return out

    # -------------------------------------------------------------------------------------------- the scene's entry
    def scene_entry(self) -> None:
        rd = self.rd
        if rd.scene_key is None:
            return
        for b in rd.boxes.values():
            if b.new is not None or b.row is not None or not b.has_base or b.base is None:
                continue
            ident = (rd.key_of(b.pid) if b.pid else None) or b.pid
            if ident is not None:
                self.scene_gone.add(self.f_id(ident))
        if rd.scene:
            for k in rd.scene['gone']:
                if not any(x.row is not None and (x.row.id == k or x.row.key == k) for x in rd.boxes.values()):
                    self.scene_gone.add(k)
        keys = dict(self.scene_keys)
        for b in rd.boxes.values():
            if b.new is None and b.row is not None and b.row.key and b.pid:
                keys[b.row.key] = b.pid
        entry = {'sent': (rd.f.sent_at or 'unknown')[:40], 'boxes': dict(sorted(self.scene_boxes.items())),
                 'gone': sorted(self.scene_gone - set(self.scene_boxes)), 'keys': dict(sorted(keys.items()))}
        scenes = dict(self.rec['maxScenes'])
        scenes[rd.scene_key] = entry
        ordered = sorted(scenes.items(), key=lambda kv: (kv[1]['sent'], kv[0]))
        self.rec['maxScenes'] = dict(ordered[-fe.MAX_SCENES:])

    # -------------------------------------------------------------------------------------------- the proposal
    def propose(self, height_rows: list[dict[str, Any]]) -> MaxSendProposed:
        rd = self.rd
        rec = dict(self.rec)
        rec['pieceEdits'] = {k: v for k, v in rec['pieceEdits'].items() if v}
        last = dict(rec['lastAdded'])
        for k, n in self.counter.items():
            last[k] = max(last.get(k, 0), n)
        rec['lastAdded'] = last
        # worked against the saved record at its revision, and applied with If-Match = that revision: an added box the
        # file brings back keeps its own id (review R1-1, R4-3)
        out = fe.canonical(rd.model, rec, views.record_json(rd.saved), reuse=True)
        self.proposed_rec = out
        taken = any(h['take'] for h in height_rows)
        heights = None
        if taken:
            kinds = fe.derived_kinds(rd.model, out)
            heights = views.canonical_heights(rd.model, self.heights, kinds)
        return MaxSendProposed(
            heights=heights,
            piece_edits={pid: PieceEdit.model_validate(e) for pid, e in out['pieceEdits'].items()},
            kind_edits={k: KindEdit.model_validate(e) for k, e in out['kindEdits'].items()},
            added_kinds=[AddedKind.model_validate(a) for a in out['addedKinds']],
            added_boxes=[AddedBox.model_validate(b) for b in out['addedBoxes']],
            last_added=dict(out['lastAdded']),
            max_scenes={k: MaxScene.model_validate(s) for k, s in out['maxScenes'].items()})

    def closure_rows(self) -> None:
        """What the closure does that no row names: a box removed with what it stood on ("deleted with ..."), a box that
        now stands on something else ("now stands on the floor")."""
        rd = self.rd
        named = {x['id'] for x in self.rows if x.get('id')}
        after = fe.effective(rd.model, {**self.proposed_rec, 'heights': self.heights})
        before = {p['id']: p for p in rd.view['pieces']}
        for p in after['pieces']:
            old = before.get(p['id'])
            if old is None or p['id'] in named or old.get('removed'):
                continue
            b = rd.boxes.get(p['id']) or Box(ident=p['id'], pid=p['id'])
            if p.get('removed'):
                on = old.get('on')
                label = self.kind_label(before[on]['kind']) if on in before else ''
                self.row(b, 'follow', ['follows'], f'deleted with {label} {on}'.replace('  ', ' ').strip())
            elif p.get('on') != old.get('on'):
                on = p.get('on')
                self.row(b, 'follow', ['follows'], f'now stands on {self.kind_label(after_kind(after, on))} {on}'
                         if on else 'now stands on the floor')

    def count(self, rows: list[dict[str, Any]], height_rows: list[dict[str, Any]]) -> MaxSendCounts:
        ch = [x for x in rows if x['group'] == 'change']
        return MaxSendCounts(
            moved=sum('moved' in x['what'] for x in ch), turned=sum('turned' in x['what'] for x in ch),
            resized=sum('resized' in x['what'] for x in ch), deleted=sum('deleted' in x['what'] for x in ch),
            added=sum('added' in x['what'] for x in ch), copies=sum('copied' in x['what'] for x in ch),
            other_floor=sum('floor' in x['what'] for x in ch),
            conflicts=sum(x['group'] == 'conflict' for x in rows), kept=sum(x['group'] == 'kept' for x in rows),
            follows=sum(x['group'] == 'follow' for x in rows), not_applied=sum(x['group'] == 'not-applied' for x in rows),
            heights=len(height_rows))


def after_kind(view: Mapping[str, Any], pid: str | None) -> str:
    p = next((p for p in view['pieces'] if p['id'] == pid), None)
    return p['kind'] if p else ''


def carried_by(dep: Place, s_old: Place, s_new: Place) -> Place | None:
    """Where a dependent stands when its support moves from s_old to s_new with it (turned about the support's old
    centre by its change of direction, moved with its centre, onto its floor)."""
    dl = s_new['rot'] - s_old['rot']
    a = math.radians(dl)
    rx, ry = dep['x'] - s_old['x'], dep['y'] - s_old['y']
    n = fe.normalise(s_new['x'] + rx * math.cos(a) - ry * math.sin(a), s_new['y'] + rx * math.sin(a) + ry * math.cos(a),
                     dep['rot'] + dl, dep['w'], dep['d'])
    return {**n, 'floor': s_new['floor']} if n else None


def _right_angle(turn: float) -> bool:
    """A turn that is a multiple of 90 degrees within the reader's 0.5 degree."""
    t = turn % 90.0
    return min(t, 90.0 - t) <= TOL_DEG + 1e-9


def _unique(xs: list[str]) -> list[str]:
    seen: set[str] = set()
    out = []
    for x in xs:
        if x not in seen:
            seen.add(x)
            out.append(x)
    return out


def answer(store: Store, v: VersionMeta, body: MaxSendRequest) -> MaxSendAnswer:
    """readMaxSend's body: the version must have furniture (the route checks); the file read against it."""
    return Reader(store, v, body).run()
