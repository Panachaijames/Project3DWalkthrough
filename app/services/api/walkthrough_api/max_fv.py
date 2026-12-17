"""The 3ds Max download's additions of step FV (docs/fv/FV-DESIGN.md FV-2.9, FV-3.8, FV-4; the scaffold FV0, 10 Dec 2026).
Pure but for what it reads through the store (the library, the placements). C, after B and A (routes/downloads.py):

    script = rewrite(script, model, record, saved, store=store, project_id=..., version=...)

Written so far (step FV1, the main session, 11 Dec 2026): the furniture MODELS (FV-2.9). When some live box of the version
shows a library model (fv_models.shown_models: the saved record's choices and the library's families, as the viewer resolves
them), the script gains, each at an anchor B put there exactly once (else 500 store_error, as max_edits does):

1. before `fn <PX>_furnAll =` (after B's block): MODELS_BLOCK, a note for the 3D team, the table of those boxes
   (`<PX>_wtModelTable`: id, file, where, origin, the model's frame in its box's frame) and the functions;
2. after B's `    <PX>_wtMarkAll()` (the last line of `<PX>_furnAll`'s body): `    <PX>_wtModelMarks <PX>_nodes`, so Build
   (and "Furniture boxes only") gives each such box `<PX>_model` (the .max file) and `<PX>_ins` ("x,y,z,turn,mirror": the
   model's point in the DWG frame, metres; z its base above the floor level; turn in degrees; mirror none, x or y);
3. after B's "Send to walkthrough..." button: `button wtSwap "Swap in models..."`, and its handler after B's.

"Swap in models..." asks for the 3D team's folder (getSavePath), merges each named .max file once (#renameMtlDups: a material
of the file never takes a scene material of the same name), centres a 'centre' model on its plan centre and base first
(as the import centred its copies), and puts an instance of it at every box that names it, on layer `<PX>_<floor>_Models`,
in the box's frame as it stands now (moved or turned in 3ds Max too; its scale ignored) times the model's frame from the
table (a box the table lacks: at its pivot). The boxes stay as they are: live Box primitives; nothing converts, collapses or
adds a modifier. A second press first deletes the models the first put in (they carry `<PX>_modelOf`). Files it cannot
find are named at the end. The team can point a box at another file by changing its `<PX>_model`.

The file is ONE PER MODEL (a reading of FV-2.9's "once per family", recorded in docs/contract-issues/FV1.md): the base name
of the file the 3D team sent for it (they were asked to name each after its family, furniture_test/FOR_3D_TEAM.md item 6),
its characters \\ / : * ? " < > | as _, in ASCII (max_edits.ascii_name), else the model's name, else its key; + '.max'. A
model holding several families is merged once. The names are unique across the library, compared without case (model_files,
FVR R4-7): the first model of the library's order keeps its name, a later model that clashes takes `-<6 hex of its key>`.

The model's frame: fv_models.frame (R5, R6: the INSERT point and turn when the version has placements, the box's centre and
turn otherwise; mirrors; the staff flip) taken into the frame the box was BUILT in (its centre and the turn its furnBox line
writes: folded for a placed, following or added box, max_edits.box_line), so the swap follows the box wherever it is now.

The STRUCTURE COLOURS (FV-4, the main session, 14 Dec 2026), after the models, with or without furniture: for each group the
saved `looks` colour (fv_scene.live_looks), the case lines of its kinds in `fn <PX>_part`'s `case kind of` block
(`        #column: #("Columns", "Wall")`; the kinds of LOOK_KINDS, the viewer's model/looks.ts) name a look material
(`"Look Columns"`), and that material is appended after the last `append <PX>_mats` line: `<PX> Look <Word>` with the
colour as its diffuse, or `<PX> Look <Word> Glass` with the glass settings when the line's own material is see-through
(it has `opacity:`), as the viewer tints a glass mesh and keeps it clear. A kind the script does not have is passed over;
a group none of whose kinds it has adds nothing. The layers and the objects stay as they are.

The FINISH OBJECTS (FV-3.8, the main session, 14 Dec 2026), last, when the saved record has finishes on and the model has
rooms: FINISHES_HEAD's block before `try (destroyDialog <PX>_UI) catch ()` (the material table and one `<PX>_wtFin` line per
object: the room's floor, its ceiling, its walls' pieces, each a closed spline in the drawing frame + Extrude of its height,
output Mesh), a button "Add finishes..." after "Collapse all now" and its handler before `on col pressed do` (it reads the
levels and the shift with the BUILD handler's own two lines). Which finish each surface shows is the viewer's matching
(fv_finishes.match_finishes). The materials are `<PX> <finish name>` (ASCII, made unique with _2 among the finishes and
against the materials the script itself makes: FVR, R4-5), Standard with the finish's colour unless the scene has a material
of that name (the team's V-Ray or Corona one: kept by name when the button is pressed again, R4-3). Every anchor is the generator's
template's (out/maxscript.py), in every stored script, furnished or not.

Nothing of it has run in 3ds Max 2025 (FV-11 risk 16): the 3D team's run decides (FVA-23, step FVM). With no box showing a
model, no colour saved and finishes off, every download is byte for byte as before (`wants` keeps a version without
furniture away; the rest returns the same bytes).
"""
from __future__ import annotations

import hashlib
import math
import re
from collections.abc import Collection, Iterable, Mapping
from typing import Any

from . import furniture_edits, fv_models, fv_scene, offline_models, piece_edits
from .max_edits import ascii_name, mismatch, num, numx, pt, whole_mm

#: The saved record's members the script reads (FV-2.9 modelChoices, FV-3.8 finishes, FV-4 looks). `light`, `lightKindEdits`
#: and `views` never reach the script (no lights in the script, FV-1; the views' cameras are Phase 3).
SCRIPT_MEMBERS = ('model_choices', 'finishes', 'looks')

FILE_MAX = 120
_FORBIDDEN = re.compile(r'[\\/:*?"<>|]')
_EXTENSION = re.compile(r'\.[A-Za-z0-9]{1,5}$')

SEND_BUTTON = '        button wtSend "Send to walkthrough..." width:300'
SWAP_BUTTON = '        button wtSwap "Swap in models..." width:300'
SEND_HANDLER = '    on wtSend pressed do __PX___wtSend()'
SWAP_HANDLER = '    on wtSwap pressed do __PX___wtSwap()'
MARK_LINE = '    __PX___wtMarkAll()'
MODELS_MARK_LINE = '    __PX___wtModelMarks __PX___nodes'

# ---- the MAXScript (prefix __PX__, the table __ROWS__); ASCII only, written with LF here and CRLF in the script -----------
MODELS_BLOCK = r'''-- =====================================================================================================================
-- Swap in models (added by the walkthrough app: __COUNT__ of this version's furniture boxes show a model of the company
-- library, from __FILES__; 11 Dec 2026).
--   * Build (and "Furniture boxes only") gives each of those boxes two user properties: __PX___model, the .max file of the
--     3D team's model (named after the file they sent for it), and __PX___ins, where the model stands as the drawing placed
--     its block: "x,y,z,turn,mirror" (DWG metres, z above the floor level, turn in degrees, mirror none, x or y).
--   * "Swap in models..." asks for the folder of those .max files (one piece per file, at the origin, its front towards -Y,
--     its base on z = 0, as for the .glb files), merges each file once and puts an instance of it at every box that names
--     it, on layer __PX___<floor>_Models, following the box as it stands now (moved or turned here too). The boxes stay
--     as they are: hide their furniture layers to see the models alone. Pressing it again first deletes the models it put
--     in before. A file it cannot find is named at the end; its boxes get no model.
--   * To use another file for a box: change its __PX___model (Object Properties > User Defined), then press it again.
-- Nothing here converts, collapses or adds a modifier: the boxes stay live Box objects.
-- =====================================================================================================================
global __PX___wtModelIds = #()
global __PX___wtModelRows = #()
fn __PX___wtModelAdd pid file ins origin m =
(
    append __PX___wtModelIds pid
    append __PX___wtModelRows #(file, ins, origin, m)
)
-- The boxes that show a model: id, file, where (DWG), the model's origin, the model's frame in its box's frame
fn __PX___wtModelTable =
(
    __PX___wtModelIds = #()
    __PX___wtModelRows = #()
__ROWS__
)
-- A box of the table gets its two user properties
fn __PX___wtModelMark o =
(
    local k = findItem __PX___wtModelIds ((getUserProp o "__PX___furnId") as string)
    if k > 0 do
    (
        setUserProp o "__PX___model" __PX___wtModelRows[k][1]
        setUserProp o "__PX___ins" __PX___wtModelRows[k][2]
    )
)
fn __PX___wtModelMarks nodes =
(
    __PX___wtModelTable()
    for o in nodes where isValidNode o and (getUserProp o "__PX___furnId") != undefined do __PX___wtModelMark o
)
-- The top nodes of a set (those whose parent is not in it)
fn __PX___wtTops ns = (for n in ns where n.parent == undefined or (findItem ns n.parent) == 0 collect n)
-- A 'centre' model: its plan centre and its base to the origin, as the import centred its copies
fn __PX___wtCentre ns =
(
    local lo = undefined
    local hi = undefined
    for n in ns where superClassOf n == GeometryClass do
    (
        local a = n.min
        local b = n.max
        if lo == undefined then ( lo = [a.x, a.y, a.z]; hi = [b.x, b.y, b.z] )
        else
        (
            lo = [amin lo.x a.x, amin lo.y a.y, amin lo.z a.z]
            hi = [amax hi.x b.x, amax hi.y b.y, amax hi.z b.z]
        )
    )
    if lo != undefined do
    (
        local t = transMatrix [0.0 - (lo.x + hi.x) / 2.0, 0.0 - (lo.y + hi.y) / 2.0, 0.0 - lo.z]
        for n in (__PX___wtTops ns) do n.transform = n.transform * t
    )
)
fn __PX___wtSwapRun =
(
    local dir = getSavePath caption:"Swap in models: the folder of the 3D team's .max files"
    if dir == undefined then messageBox "No folder chosen: nothing in this scene has been changed." title:"Swap in models"
    else
    (
        __PX___wtModelTable()
        local boxes = for o in objects where isValidNode o and (getUserProp o "__PX___furnId") != undefined collect o
        for o in boxes where (getUserProp o "__PX___model") == undefined do __PX___wtModelMark o
        local old = for o in objects where (getUserProp o "__PX___modelOf") != undefined collect o
        if old.count > 0 do delete old
        local mfiles = #()
        local msources = #()
        local mmissing = #()
        local placed = 0
        for o in boxes where isValidNode o and (getUserProp o "__PX___model") != undefined do
        (
            local file = (getUserProp o "__PX___model") as string
            local pid = (getUserProp o "__PX___furnId") as string
            local k = findItem __PX___wtModelIds pid
            local origin = if k > 0 then __PX___wtModelRows[k][3] else "insertion"
            local f = findItem mfiles file
            if f == 0 do
            (
                local got = #()
                local full = dir + "\\" + file
                clearSelection()
                if (doesFileExist full) and (mergeMAXFile full #select #mergeDups #renameMtlDups #neverReparent quiet:true) then
                (
                    got = selection as array
                    if origin == "centre" do __PX___wtCentre got
                )
                if got.count == 0 do append mmissing file
                append mfiles file
                append msources got
                f = mfiles.count
            )
            local src = msources[f]
            if src.count > 0 do
            (
                local bt = o.transform
                bt = matrix3 (normalize bt.row1) (normalize bt.row2) (normalize bt.row3) bt.row4
                local place = if k > 0 then (__PX___wtModelRows[k][4] * bt) else bt
                local nn = #()
                maxOps.cloneNodes src cloneType:#instance newNodes:&nn
                for n in (__PX___wtTops nn) do n.transform = n.transform * place
                local fi = __PX___wtIntOf (getUserProp o "__PX___floor")
                local ly = if fi != undefined and fi >= 1 and fi <= __PX___furnFloors.count then (__PX___layer ("__PX___" + __PX___furnFloors[fi] + "_Models")) else (__PX___layer "__PX___Models")
                for n in nn do
                (
                    ly.addNode n
                    setUserProp n "__PX___modelOf" pid
                )
                placed += 1
            )
        )
        for s in msources where s.count > 0 do delete s
        clearSelection()
        local text = (placed as string) + " furniture box(es) now have their model, from " + ((mfiles.count - mmissing.count) as string) + " file(s) in " + dir + "."
        if mmissing.count > 0 do
        (
            text += "\nNot found (or empty), so their boxes have no model:"
            for m in mmissing do text += "\n    " + m
        )
        messageBox text title:"Swap in models"
    )
)
fn __PX___wtSwap =
(
    try (__PX___wtSwapRun())
    catch (messageBox ("Swap in models stopped: " + (getCurrentException()) + "\nPlease send the text of the MAXScript Listener to the walkthrough team.") title:"Swap in models")
)'''

#: The functions MODELS_BLOCK defines (each exactly once), without the prefix.
FUNCTIONS = ('wtModelAdd', 'wtModelTable', 'wtModelMark', 'wtModelMarks', 'wtTops', 'wtCentre', 'wtSwapRun', 'wtSwap')


def wants(saved: Any) -> bool:
    """Whether the saved overrides file holds a member the 3ds Max script reads (a HeightOverridesFile or None). Without one the
    download is exactly as it was before step FV: nothing here is called on a version without furniture."""
    return saved is not None and any(getattr(saved, name, None) for name in SCRIPT_MEMBERS)


def model_file(m: Any) -> str:
    """The .max file of a library model in the team's folder: the base name of the file they sent, else the model's name,
    else its key; Windows' forbidden characters as _, ASCII, at most 120 characters before '.max'."""
    original = getattr(getattr(m, 'original', None), 'name', '') or ''
    for text in (_EXTENSION.sub('', original), getattr(m, 'name', ''), getattr(m, 'key', '')):
        s = ascii_name(_FORBIDDEN.sub('_', text or ''))[:FILE_MAX].strip(' .')
        if s:
            return s + '.max'
    return 'model.max'


def model_files(library: Iterable[Any]) -> dict[str, str]:
    """model key -> its .max file, unique across the whole library (FVR, R4-7). Each model's own name is model_file's; two models
    that would share one (the same base name in two folders, names that differ only in case, which Windows does not tell
    apart, or only in the non-ASCII letters the name drops) would be merged once and one family would get the other's model.
    The first model of the library's order keeps the plain name; a later one that clashes (compared without case) takes a
    short prefix of its key as a suffix, `chair-3f2a1b.max` (the key is 'm' and the first 12 hex of the original's sha1), a
    longer prefix when that name is taken too. The name of a model that clashes with none never changes."""
    out: dict[str, str] = {}
    taken: set[str] = set()
    for m in library:
        key = str(getattr(m, 'key', ''))
        if key in out:
            continue
        name = model_file(m)
        if name.casefold() in taken:
            stem = name[:-len('.max')]
            digits = key[1:] if re.fullmatch(r'm[0-9a-f]{12}', key) else hashlib.sha1(key.encode('utf-8')).hexdigest()
            for n in range(6, len(digits) + 1):
                suffix = '-' + digits[:n]
                name = stem[:FILE_MAX - len(suffix)].rstrip(' .') + suffix + '.max'
                if name.casefold() not in taken:
                    break
            else:
                count = 2
                while name.casefold() in taken:                  # the whole key taken too: numbered
                    suffix = f'-{digits[:6]}-{count}'
                    name = stem[:FILE_MAX - len(suffix)].rstrip(' .') + suffix + '.max'
                    count += 1
        taken.add(name.casefold())
        out[key] = name
    return out


def _point(x: float, y: float, z: float = 0.0) -> str:
    return f'[{numx(x)},{numx(y)},{num(z)}]'


def _mirror_text(mx: int, my: int, turn: float) -> tuple[str, float]:
    """`<PX>_ins`' mirror and turn: two mirrors are a half turn."""
    if mx < 0 and my < 0:
        return 'none', fv_models.wrap_turn(turn + 180.0)
    return ('x' if mx < 0 else 'y' if my < 0 else 'none'), turn


def model_rows(model: Mapping[str, Any], record: Mapping[str, Any], choices: Any, library: list[Any],
               placements: Mapping[str, Any]) -> list[dict[str, Any]]:
    """One row per live box that shows a library model, in the furniture list's order: {'id', 'file', 'ins', 'origin',
    'frame': (a, b, c, d, dx, dy)} with frame the model's 2-D frame in the box's built frame (rows (a, b) and (c, d), then
    the shift). `record`: the live record with the saved heights (views.live_record); `choices`: the saved modelChoices."""
    shown = fv_models.shown_models(model, {**record, 'modelChoices': choices}, library)['models']
    if not shown:
        return []
    files = model_files(library)                          # unique across the whole library, so a version's names do not
    by_key = {m.key: m for m in library}                  # change with the models its boxes show (FVR, R4-7)
    heights = record.get('heights') if isinstance(record.get('heights'), Mapping) else {}
    live = {k: record.get(k) for k in furniture_edits.RECORD_KEYS}
    view = furniture_edits.effective(model, {**live, 'heights': heights})
    kinds = {k['key']: k for k in view['kinds']}
    by_id = {p['id']: p for p in view['pieces']}
    drawn = {p['id']: p for p in piece_edits.pieces_of(model)}
    offset = furniture_edits.offset_of(model)
    flips = choices.get('flips') if isinstance(choices, Mapping) and isinstance(choices.get('flips'), Mapping) else {}
    rows = []
    for p in view['pieces']:
        key = shown.get(p['id'])
        if p.get('removed') or key is None or key not in by_key:
            continue
        m = by_key[key]
        f = fv_models.frame(drawn.get(p['id'], p), p, offset, placements.get(p['id']), m.origin, flips.get(p['id']) is True)
        # the frame the box was built in (max_edits.box_line): its centre and its (folded) turn
        rb = (furniture_edits.fold(p['w'], p['d'], p['rot']) if p.get('placed') or p.get('follows') or p.get('added')
              else p['rot'])
        cx, cy = p['x'] + offset[0], p['y'] + offset[1]
        ca, sa = math.cos(math.radians(rb)), math.sin(math.radians(rb))
        ux, uy = f['at'][0] - cx, f['at'][1] - cy
        dt = math.radians(f['turn'] - rb)
        cd, sd = math.cos(dt), math.sin(dt)
        on = by_id.get(p['on']) if p.get('on') else None
        sk = kinds.get(on['kind']) if on else None
        base = (sk['base'] + whole_mm(sk['height'])) if sk else kinds[p['kind']]['base']
        mirror, turn = _mirror_text(f['mx'], f['my'], f['turn'])
        rows.append({
            'id': p['id'], 'file': files[m.key], 'origin': m.origin,
            'ins': f'{f["at"][0]:.4f},{f["at"][1]:.4f},{base / 1000:.4f},{turn:.2f},{mirror}',
            'frame': (f['mx'] * cd, f['mx'] * sd, -f['my'] * sd, f['my'] * cd, ca * ux + sa * uy, -sa * ux + ca * uy),
        })
    return rows


def _row_line(px: str, r: Mapping[str, Any]) -> str:
    a, b, c, d, dx, dy = r['frame']
    m = f'(matrix3 {_point(a, b)} {_point(c, d)} [0.0,0.0,1.0] {_point(dx, dy)})'
    return f'    {px}_wtModelAdd "{ascii_name(r["id"])}" "{r["file"]}" "{r["ins"]}" "{r["origin"]}" {m}'


def block_lines(px: str, rows: list[dict[str, Any]]) -> list[str]:
    files = sorted({r['file'] for r in rows})
    text = (MODELS_BLOCK.replace('__COUNT__', str(len(rows)))
            .replace('__FILES__', f'{len(files)} file{"s" if len(files) != 1 else ""}')
            .replace('__PX__', px))
    head, tail = text.split('__ROWS__\n')
    return head.split('\n') + [_row_line(px, r) for r in rows] + tail.split('\n')


def _one(lines: list[str], line: str) -> int:
    at = [i for i, x in enumerate(lines) if x == line]
    if len(at) != 1:
        raise mismatch(f'the line {line.strip()!r} is there {len(at)} times, not once')
    return at[0]


def add_models(script: bytes, px: str, rows: list[dict[str, Any]]) -> bytes:
    """The script with the models' additions (1 - 3 above): every line kept, in order; ASCII; CRLF."""
    try:
        text = script.decode('ascii')
    except UnicodeDecodeError as exc:
        raise mismatch('it is not plain ASCII') from exc
    if not text.endswith('\r\n'):
        raise mismatch('it does not end with CRLF')
    lines = text[:-2].split('\r\n')
    if any(x.startswith(f'fn {px}_wtSwap') for x in lines):
        raise mismatch('it has the models\' additions already')
    fn_at = _one(lines, f'fn {px}_furnAll =')
    mark_at = _one(lines, MARK_LINE.replace('__PX__', px))
    button_at = _one(lines, SEND_BUTTON)
    handler_at = _one(lines, SEND_HANDLER.replace('__PX__', px))
    if not fn_at < mark_at < button_at < handler_at:
        raise mismatch('the furniture function and the window are not in the order of the template')
    out = (lines[:fn_at] + block_lines(px, rows) + lines[fn_at:mark_at + 1] + [MODELS_MARK_LINE.replace('__PX__', px)]
           + lines[mark_at + 1:button_at + 1] + [SWAP_BUTTON] + lines[button_at + 1:handler_at + 1]
           + [SWAP_HANDLER.replace('__PX__', px)] + lines[handler_at + 1:])
    result = '\r\n'.join(out) + '\r\n'
    if any(ord(ch) > 127 for ch in result):
        raise mismatch('the script with the models is not plain ASCII')
    return result.encode('ascii')


# ---------------------------------------------------------------------------------------------------- the structure colours
#: FV-4: each look group's kinds in the script's `case kind of` block (the generator's base and extra kinds), as the
#: viewer groups them (packages/viewer/src/model/looks.ts GROUP_OF); single lines and ceilings are in no group
LOOK_KINDS: dict[str, tuple[str, ...]] = {
    'walls': ('wall', 'sill', 'parapet', 'low', 'builtin'),
    'glass': ('glass', 'pane'),
    'columns': ('column', 'post', 'mullion'),
    'lintels': ('lintel',),
    'slabs': ('slab', 'deck'),
    'railings': ('railing', 'balustrade'),
    'stairs': ('step', 'tread', 'landing'),
}
#: the word a group's materials carry: the viewer's label (LOOK_LABELS: the slabs are Floors)
LOOK_WORDS = {'walls': 'Walls', 'glass': 'Glass', 'columns': 'Columns', 'lintels': 'Lintels', 'slabs': 'Floors',
              'railings': 'Railings', 'stairs': 'Stairs'}
#: the generator's glass settings (out/maxscript.py: Glass, Pane, Balustrade), after the diffuse
SEE_THROUGH = 'opacity:30 specularLevel:60 glossiness:60'
_CASE_HEAD = ('(', '    local info = case kind of', '    (')
_CASE_END = '    )'
_CASE_LINE = re.compile(r'        #([a-z]+): #\("([A-Za-z0-9_]+)", "([A-Za-z0-9 ]+)"\)')


def look_name(group: str, clear: bool) -> str:
    """The key of a group's look material (`<PX>_mat key` finds `"<PX> " + key`)."""
    word = LOOK_WORDS[group]
    if group == 'glass':
        return 'Look Glass' if clear else 'Look Glass Solid'
    return f'Look {word} Glass' if clear else f'Look {word}'


def _rgb(colour: str) -> str:
    return f'(color {int(colour[1:3], 16)} {int(colour[3:5], 16)} {int(colour[5:7], 16)})'


def add_looks(script: bytes, px: str, looks: Mapping[str, str]) -> bytes:
    """The script with the structure colours (the docstring's last part): every other line kept, in order; ASCII; CRLF.
    `looks`: fv_scene.live_looks' answer (groups in order, colours '#rrggbb'). 500 store_error (`mismatch`) when the
    materials or the case block are not as the generator writes them, a kind is there twice, or the colours are there
    already."""
    try:
        text = script.decode('ascii')
    except UnicodeDecodeError as exc:
        raise mismatch('it is not plain ASCII') from exc
    if not text.endswith('\r\n'):
        raise mismatch('it does not end with CRLF')
    lines = text[:-2].split('\r\n')
    # the materials: a run of `append <PX>_mats` lines in `fn <PX>_makeMaterials`
    make_at = _one(lines, f'fn {px}_makeMaterials =')
    mat_line = re.compile(rf'    append {re.escape(px)}_mats \(standardMaterial name:"{re.escape(px)} ([^"]+)" (.*)\)')
    mats = [i for i, x in enumerate(lines) if x.startswith(f'    append {px}_mats ')]
    if not mats or mats[0] < make_at or mats[-1] - mats[0] != len(mats) - 1:
        raise mismatch(f'its `append {px}_mats` lines are not one run in {px}_makeMaterials')
    props: dict[str, str] = {}
    for i in mats:
        m = mat_line.fullmatch(lines[i])
        if m is None:
            raise mismatch(f'a material line is not as the generator writes it: {lines[i].strip()[:80]!r}')
        if m.group(1).startswith('Look '):
            raise mismatch('it has the structure colours already')
        props[m.group(1)] = m.group(2)
    # the case block of `fn <PX>_part`
    part = [i for i, x in enumerate(lines) if x.startswith(f'fn {px}_part ')]
    if len(part) != 1:
        raise mismatch(f'the line \'fn {px}_part ...\' is there {len(part)} times, not once')
    head = part[0] + 1
    if tuple(lines[head:head + 3]) != _CASE_HEAD:
        raise mismatch(f'{px}_part does not start with its `case kind of` block')
    try:
        end = lines.index(_CASE_END, head + 3)
    except ValueError as exc:
        raise mismatch(f'{px}_part\'s `case kind of` block has no end') from exc
    at: dict[str, tuple[int, str, str]] = {}
    for i in range(head + 3, end):
        m = _CASE_LINE.fullmatch(lines[i])
        if m is None:
            raise mismatch(f'a line of {px}_part\'s case block is not as the generator writes it: {lines[i].strip()[:80]!r}')
        if m.group(1) in at:
            raise mismatch(f'the kind #{m.group(1)} is in {px}_part\'s case block twice')
        at[m.group(1)] = (i, m.group(2), m.group(3))
    out = list(lines)
    added: list[str] = []
    for group, colour in looks.items():
        made: set[bool] = set()
        for kind in LOOK_KINDS.get(group, ()):
            if kind not in at:
                continue
            i, layer, mat = at[kind]
            if mat not in props:
                raise mismatch(f'the material "{px} {mat}" of #{kind} is not in {px}_makeMaterials')
            clear = 'opacity:' in props[mat]
            name = look_name(group, clear)
            out[i] = f'        #{kind}: #("{layer}", "{name}")'
            if clear not in made:
                made.add(clear)
                added.append(f'    append {px}_mats (standardMaterial name:"{px} {name}" diffuse:{_rgb(colour)}'
                             + (f' {SEE_THROUGH})' if clear else ')'))
    if not added:
        return script
    out[mats[-1] + 1:mats[-1] + 1] = added
    result = '\r\n'.join(out) + '\r\n'
    if any(ord(ch) > 127 for ch in result):
        raise mismatch('the script with the structure colours is not plain ASCII')
    return result.encode('ascii')


def rewrite(script: bytes, model: Mapping[str, Any], record: Mapping[str, Any], saved: Any = None, *, store: Any = None,
            project_id: str = '', version: int = 0) -> bytes:
    """C: the models' additions when some live box shows a library model (the library and the placements read through
    the store), then the structure colours when the saved record has looks, then the finish objects when it has finishes
    on and the model has rooms (FV-3.8: the library's finishes and name rules read through the store); else the script as
    it is."""
    script = _with_models(script, model, record, saved, store=store, project_id=project_id, version=version)
    looks = fv_scene.live_looks(getattr(saved, 'looks', None)) if saved is not None else {}
    finishes = fv_scene.live_finishes(getattr(saved, 'finishes', None)) if saved is not None else None
    rows: list[dict[str, Any]] = []
    keys: list[str] = []
    materials: list[Any] = []
    if finishes is not None and model.get('spaces'):
        from .offline_finishes import library_lists                    # noqa: PLC0415 (only a finished version needs it)
        materials, rules = library_lists(store)
        rows, keys = finish_rows(model, finishes, materials, rules)
    if not looks and not rows:
        return script
    px = model.get('maxPrefix')
    if not isinstance(px, str) or not px:
        raise mismatch('the model has no maxPrefix')
    if looks:
        script = add_looks(script, px, looks)
    if rows:
        script = add_finishes(script, px, rows, keys, materials)
    return script


def _with_models(script: bytes, model: Mapping[str, Any], record: Mapping[str, Any], saved: Any, *, store: Any,
                 project_id: str, version: int) -> bytes:
    """The models' additions (1 - 3 of the docstring) when some live box shows a library model; else the script."""
    if store is None or not piece_edits.pieces_of(model) and not record.get('addedBoxes'):
        return script
    library = offline_models.library_models(store)
    if not library:
        return script
    choices = getattr(saved, 'model_choices', None) if saved is not None else None
    shown = fv_models.shown_models(model, {**record, 'modelChoices': choices}, library)['models']
    if not shown:
        return script
    px = model.get('maxPrefix')
    if not isinstance(px, str) or not px:
        raise mismatch('the model has no maxPrefix')
    placed = offline_models.placements_for(store, project_id, version, store.read_json_bytes(project_id, version, 'model.json'),
                                           set(shown))
    rows = model_rows(model, record, choices, library, placed)
    return add_models(script, px, rows) if rows else script


# ---------------------------------------------------------------------------------------------------- the finish objects
#: FV-3.8: a finish object is this thick (metres): floors on the slab, ceilings under the ceiling, walls in front of the face
FINISH_THICK = 0.005
FIN_AFTER_BUTTON = '        button col "Collapse all now (Editable Mesh)" width:300'
FIN_BUTTON = '        button wtFin "Add finishes..." width:300'
FIN_BEFORE_HANDLER = '    on col pressed do'
FIN_FUNCTIONS = ('wtFinMat', 'wtFin', 'wtFinishes')

FINISHES_HEAD = r'''-- =====================================================================================================================
-- The finishes of the walkthrough (step FV, FV-3.8), added by the download: __COUNT__ finish objects in __MATS__.
-- "Add finishes..." (in "After the build") puts one thin LIVE object per finish surface of the rooms (an editable spline
-- + Extrude, output Mesh: never Editable Poly) on layer __PX___<floor>_Finishes: each floor 5 mm on the slab, each
-- ceiling 5 mm under the ceiling, the walls 5 mm in front of each wall face, cut at its doors and windows. Each takes the
-- material "__PX__ <finish name>": the scene's material of that name when there is one (swap in V-Ray or Corona by name
-- and press again), else a Standard material with the finish's colour. A second press first deletes the finish objects the
-- first made (they carry __PX___finishOf), keeping the materials that sat on them. Press it after BUILD THE MODEL. The levels
-- are read from the window each time, so press it again after "Update levels and heights" to follow a change of LEVELS;
-- the heights of the wall and ceiling finishes are this version's model, baked into this script: after a change of
-- HEIGHTS, download the script again for the finishes.
-- =====================================================================================================================
global __PX___wtFinMats = #()
global __PX___wtFinNodes = #()
fn __PX___wtFinMat nm r g b =
(
    local m = undefined
    for x in sceneMaterials where x.name == nm do m = x
    if m == undefined do for x in __PX___wtFinMats where x.name == nm do m = x
    if m == undefined do
    (
        m = standardMaterial name:nm diffuse:(color r g b)
        append __PX___wtFinMats m
    )
    m
)
fn __PX___wtFin nm fi z0 ht mat loops c part key room =
(
    local o = __PX___shape nm loops
    o.pos = [c.x - __PX___shift.x, c.y - __PX___shift.y, __PX___levels[fi] + z0]
    addModifier o (Extrude amount:ht segs:1 capStart:true capEnd:true output:1 smooth:false)
    o.material = mat
    try (o.wirecolor = mat.diffuse) catch ()
    setUserProp o "__PX___finishOf" part
    setUserProp o "__PX___finish" key
    setUserProp o "__PX___room" room
    (__PX___layer ("__PX___" + __PX___floorNames[fi] + "_Finishes")).addNode o
    append __PX___wtFinNodes o
    o
)
fn __PX___wtFinishes =
(
    if abs(units.systemScale - 1.0) > 0.0001 or units.systemType != #meters then
    (
        messageBox "Build the model first (it sets System Units to metres), then add the finishes." title:"Finishes"
        return false
    )
    local old = for o in objects where getUserProp o "__PX___finishOf" != undefined collect o
    local replaced = old.count
    __PX___wtFinMats = #()
    __PX___wtFinNodes = #()
    for o in old do (if o.material != undefined do appendIfUnique __PX___wtFinMats o.material)
    for x in sceneMaterials do appendIfUnique __PX___wtFinMats x
    delete old'''
FINISHES_TAIL = r'''    format "__PX__ FINISHES ADDED: % objects (% replaced)\n" __PX___wtFinNodes.count replaced
    messageBox ("Added " + (__PX___wtFinNodes.count as string) + " finish objects on the Finishes layers" + (if replaced > 0 then (" (the " + (replaced as string) + " made before were deleted first).") else ".")) title:"Finishes"
    true
)'''
FIN_HANDLER = r'''    on wtFin pressed do
    (
__READ__
        try (__PX___wtFinishes()) catch (messageBox (getCurrentException()) title:"Finishes stopped")
    )'''


def _loop_text(loop: list[tuple[float, float]], c: tuple[float, float]) -> str:
    return '#(' + ','.join(f'[{num(x - c[0])},{num(y - c[1])}]' for x, y in loop) + ')'


def _box_of(loops: list[list[tuple[float, float]]]) -> tuple[float, float]:
    xs = [p[0] for loop in loops for p in loop]
    ys = [p[1] for loop in loops for p in loop]
    return (min(xs) + max(xs)) / 2, (min(ys) + max(ys)) / 2


def finish_rows(model: Mapping[str, Any], finishes: Mapping[str, Any], materials: list[Any],
                rules: list[Any]) -> tuple[list[dict[str, Any]], list[str]]:
    """The finish objects of a version (FV-3.8) and the finish keys they use, in the library's order. Rows: {'name', 'fi',
    'z0', 'ht', 'key', 'loops' (drawing frame, as the parts), 'part' ('floor', 'ceiling', 'walls'), 'room'}: per floor in
    the model's order, per room in the surfaces' order, its floor, its ceiling, then its walls' pieces face by face. Which
    finish each surface shows: the viewer's matching (fv_finishes.match_finishes, finish-match.cases.json)."""
    from . import fv_finishes, surfaces                                  # noqa: PLC0415 (only a finished version needs them)
    found = surfaces.surfaces_of(model)['rooms']
    if not found:
        return [], []
    known = [m['key'] for m in materials if isinstance(m, Mapping) and isinstance(m.get('key'), str)]
    off = furniture_edits.offset_of(model)
    matched = fv_finishes.match_finishes(found, off, rules, finishes, set(known))
    floors = [f['key'] for f in model.get('floors') or []]
    rows: list[dict[str, Any]] = []
    for fi, floor in enumerate(floors, start=1):
        count = 0

        def row(key: str, loops: list[list[tuple[float, float]]], z0: float, ht: float, part: str, room: str) -> None:
            nonlocal count
            count += 1
            rows.append({'name': f'{floor}_Finish_{count:03d}', 'fi': fi, 'z0': z0, 'ht': ht, 'key': key, 'loops': loops,
                         'part': part, 'room': room})

        for r in found:
            if r['floor'] != floor:
                continue
            shows = matched['rooms'][r['id']]
            room = ascii_name(r.get('name') or '') or r['id']
            rings = [[(x + off[0], y + off[1]) for x, y in ring] for ring in [r['o'], *r['h']]]
            if shows['floor']:
                row(shows['floor'], rings, 0.0, FINISH_THICK, 'floor', room)
            if shows['ceiling'] and r['ceilingZ'] is not None:
                row(shows['ceiling'], rings, r['ceilingZ'] + 0.003 - FINISH_THICK, FINISH_THICK, 'ceiling', room)
            for i, face in enumerate(r['faces']):
                key = matched['faces'].get(f'{r["id"]}#{i}') or shows['walls']
                if not key:
                    continue
                (ax, ay), (bx, by), (nx, ny) = face['a'], face['b'], face['n']
                length = math.hypot(bx - ax, by - ay)
                nl = math.hypot(nx, ny)
                if length <= 0 or nl <= 0:
                    continue
                dx, dy, nx, ny = (bx - ax) / length, (by - ay) / length, nx / nl, ny / nl
                for s0, s1, z0, z1 in face['pieces']:
                    p0 = (ax + dx * s0 + off[0], ay + dy * s0 + off[1])
                    p1 = (ax + dx * s1 + off[0], ay + dy * s1 + off[1])
                    t = FINISH_THICK
                    loop = [p0, p1, (p1[0] + nx * t, p1[1] + ny * t), (p0[0] + nx * t, p0[1] + ny * t)]
                    row(key, [loop], z0, z1 - z0, 'walls', room)
    used = {r['key'] for r in rows}
    return rows, [k for k in known if k in used]


def material_names(px: str, keys: list[str], materials: list[Any],
                   reserved: Collection[str] = ()) -> dict[str, tuple[str, tuple[int, int, int]]]:
    """key -> ('<PX> <finish name>' in ASCII, made unique with _2, _3 ...; its colour as 0 - 255). The names are unique among the
    finishes and against `reserved` (compared without case): the names of the materials the script makes itself (FVR, R4-5:
    'BB Glass', 'BB Look Walls', 'BB Furn seat' ... share the scene's namespace, and the lookup by name would hand a finish
    the structure's material); see script_material_names."""
    by_key = {m['key']: m for m in materials if isinstance(m, Mapping) and isinstance(m.get('key'), str)}
    out: dict[str, tuple[str, tuple[int, int, int]]] = {}
    taken: set[str] = {x.lower() for x in reserved}
    for k in keys:
        m = by_key[k]
        base = f'{px} {ascii_name(str(m.get("name") or "")) or k}'
        name, n = base, 1
        while name.lower() in taken:
            n += 1
            name = f'{base}_{n}'
        taken.add(name.lower())
        colour = str(m.get('colour') or '#cccccc')
        out[k] = (name, (int(colour[1:3], 16), int(colour[3:5], 16), int(colour[5:7], 16)))
    return out


def script_material_names(px: str, lines: list[str]) -> set[str]:
    """The materials the script makes itself: every `name:"<PX> ..."` of its lines (the generator's structure and furniture
    materials, and the colours' `<PX> Look ...` when they were added first). Finish materials never take one of these."""
    found = (m.group(1) for x in lines for m in re.finditer(r'\bname:"([^"]+)"', x))
    return {n for n in found if n.startswith(f'{px} ')}


def finishes_block(px: str, rows: list[dict[str, Any]], keys: list[str], materials: list[Any],
                   reserved: Collection[str] = ()) -> list[str]:
    names = material_names(px, keys, materials, reserved)
    var = {k: f'm{i + 1}' for i, k in enumerate(keys)}
    head = (FINISHES_HEAD.replace('__COUNT__', str(len(rows)))
            .replace('__MATS__', f'{len(keys)} material{"s" if len(keys) != 1 else ""}').replace('__PX__', px))
    lines = head.split('\n')
    for k in keys:
        nm, (r, g, b) = names[k]
        lines.append(f'    local {var[k]} = {px}_wtFinMat "{nm}" {r} {g} {b}')
    for row in rows:
        c = _box_of(row['loops'])
        loops = '#(' + ','.join(_loop_text(loop, c) for loop in row['loops']) + ')'
        lines.append(f'    {px}_wtFin "{px}_{row["name"]}" {row["fi"]} {num(row["z0"])} {num(row["ht"])} {var[row["key"]]} '
                     f'{loops} {pt(c)} "{row["part"]}" "{row["key"]}" "{row["room"]}"')
    return lines + FINISHES_TAIL.replace('__PX__', px).split('\n')


def add_finishes(script: bytes, px: str, rows: list[dict[str, Any]], keys: list[str], materials: list[Any]) -> bytes:
    """The script with the finish objects (FV-3.8): the block before `try (destroyDialog <PX>_UI) catch ()`, the button
    after "Collapse all now", its handler before `on col pressed do` (reading the levels and the shift as BUILD does). Every
    line kept, in order; ASCII; CRLF; each anchor found exactly once, else 500 store_error."""
    try:
        text = script.decode('ascii')
    except UnicodeDecodeError as exc:
        raise mismatch('it is not plain ASCII') from exc
    if not text.endswith('\r\n'):
        raise mismatch('it does not end with CRLF')
    lines = text[:-2].split('\r\n')
    if any(x.startswith(f'fn {px}_{f} ') for x in lines for f in FIN_FUNCTIONS):
        raise mismatch('it has the finishes\' additions already')
    _one(lines, f'fn {px}_shape nm loops =')
    _one(lines, f'fn {px}_layer n =')
    block_at = _one(lines, f'try (destroyDialog {px}_UI) catch ()')
    button_at = _one(lines, FIN_AFTER_BUTTON)
    build_at = _one(lines, '    on build pressed do')
    handler_at = _one(lines, FIN_BEFORE_HANDLER)
    if not block_at < button_at < build_at < handler_at:
        raise mismatch('the window is not in the order of the template')
    reads = [x for x in lines[build_at:handler_at]
             if x.startswith(f'        {px}_levels = ') or x.startswith(f'        {px}_shift = if dwg.checked then ')]
    if len(reads) != 2 or not reads[0].startswith(f'        {px}_levels = '):
        raise mismatch('the BUILD handler does not read the levels and the shift as the template does')
    handler = FIN_HANDLER.replace('__PX__', px).replace('__READ__', '\n'.join(reads)).split('\n')
    block = finishes_block(px, rows, keys, materials, script_material_names(px, lines))
    out = (lines[:block_at] + block + lines[block_at:button_at + 1] + [FIN_BUTTON]
           + lines[button_at + 1:handler_at] + handler + lines[handler_at:])
    result = '\r\n'.join(out) + '\r\n'
    if any(ord(ch) > 127 for ch in result):
        raise mismatch('the script with the finishes is not plain ASCII')
    return result.encode('ascii')
