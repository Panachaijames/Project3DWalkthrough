"""The 3ds Max download's edits, A (step BE, 24 Nov 2026; docs/boxes/BE-DESIGN.md BE-5.2 A; record
docs/contract-issues/BE2.md). Pure: bytes in, bytes out.

    script = rewrite(script, model, record)

The download of a version's 3ds Max script stays a transform of the stored script, never a regeneration (the API never
imports the builder; the generator is vendored and pinned): B, the Send additions (max_send_block.add_send), is applied
first, then A, these edits, worked from the derived view of the live record (furniture_edits):

1. deleted boxes: BX's filter (piece_edits.filter_max_script's rule: each removed id has exactly one furnBox line);
2. every drawn box whose line would change (kind, place, floor, name, support, following): its `<PX>_furnBox` line
   written again from the derived piece with the generator's number formats (copied below from the vendored
   furniture_max.py); the object name `<PX>_<id's floor>_Furn_<id's kind>_<id's number>_<the name's ASCII form if
   not empty, else the family's>`, the id's three parts found against the version's floor and kind keys;
3. added boxes: one line each, just before the `    <PX>_wtMarkAll()` line that B puts at the end of `<PX>_furnAll`'s
   body (so the place exists when every drawn box is deleted); family `none` unless copied in 3ds Max;
4. kinds the script lacks (the added kinds): appended to the four arrays, one material line, one spinner (the old last
   spinner first gains `across:2 ` when the count was odd) and one `(fh<k>.value / 1000.0)` in both read lines;
5. recolours: the material line's colour; renames: the spinner caption; saved heights: each spinner's start value;
6. line 3: BX's sentence when the edits are deletions only; else one line that counts what was edited.

Every anchor must be there exactly once, else StoreError "the 3ds Max script does not match its model" (500
store_error). Every text from the drawing or from staff goes through ascii_name (quotes become ', backslashes /, control
characters spaces), as the generator writes its own names. The script stays ASCII with CRLF line ends; nothing here
converts, collapses or adds a modifier: the boxes stay Box primitives.
"""
from __future__ import annotations

import math
import re
import unicodedata
from collections.abc import Mapping
from typing import Any

from . import furniture_edits, piece_edits
from .store.base import StoreError

NONE = 'none'
CAPTION_MAX = 16
MAX_NAMES = 30


# ---- the generator's spellings (vendored furniture_max.py:100-123; copied: the API never imports the builder) ----------
def ascii_name(s: str) -> str:
    """Max object names and text: plain ASCII (furniture_max.ascii_name)."""
    s = s.replace('²', '2').replace('·', '-').replace('Đ', 'D').replace('đ', 'd')
    s = unicodedata.normalize('NFKD', s).encode('ascii', 'ignore').decode()
    return ' '.join(re.sub(r'[\x00-\x1f\x7f]', ' ', s).replace('"', "'").replace('\\', '/').split())


def num(v: float) -> str:
    v = round(v, 4) + 0.0
    return f'({v:.4f})' if v < 0 else f'{v:.4f}'


def numx(v: float) -> str:
    v = round(v, 9) + 0.0
    return f'({v:.9f})' if v < 0 else f'{v:.9f}'


def pt(p: tuple[float, float]) -> str:
    return f'[{num(p[0])},{num(p[1])}]'


def arr(v: list[str]) -> str:
    return '#(' + ','.join(v) + ')'


def layer_suffix(key: str) -> str:
    return ''.join(w.capitalize() for w in key.split('-'))


def txt(s: Any) -> str:
    return ascii_name(s or '') or NONE


def caption(label: str, key: str) -> str:
    s = ascii_name(label or '').replace('&', 'and')
    if not s or len(s) > CAPTION_MAX:
        s = key.replace('-', ' ').capitalize()[:CAPTION_MAX]
    return s + ':'


def name_part(s: Any) -> str:
    """The suffix an object name takes from a text: its ASCII form, at most 40 characters, trailing ' _-' off."""
    return ascii_name(s or '')[:40].rstrip(' _-') if isinstance(s, str) else ''


def mismatch(why: str) -> StoreError:
    return StoreError(f'the 3ds Max script does not match its model: {why}')


# ---- lines ---------------------------------------------------------------------------------------------------------
def box_line(px: str, piece: Mapping[str, Any], fi: int, sup_kind: str, offset: tuple[float, float], name: str,
             family: str) -> str:
    """A furnBox call as furniture_max.fragments writes it, for a piece in the model frame."""
    w, d = piece['w'], piece['d']
    # R10: a placed, following or added box keeps its real turn in the view; the script writes it folded
    rot = (furniture_edits.fold(w, d, piece['rot']) if piece.get('placed') or piece.get('follows') or piece.get('added')
           else piece['rot'])
    a = math.radians(rot)
    ca, sa = math.cos(a), math.sin(a)
    cx, cy = piece['x'] + offset[0], piece['y'] + offset[1]
    cs = [(cx + ca * u - sa * v, cy + sa * u + ca * v) for u, v in ((-w / 2, -d / 2), (w / 2, -d / 2), (w / 2, d / 2),
                                                                    (-w / 2, d / 2))]
    return (f'    {px}_furnBox "{piece["kind"]}" "{name}" {fi} "{ascii_name(piece["id"])}" "{txt(piece.get("on"))}" '
            f'"{sup_kind or NONE}" {pt((cx, cy))} {num(w)} {num(d)} {numx(ca)} {numx(sa)} {arr([pt(q) for q in cs])} '
            f'"{family or NONE}" "{txt(piece.get("block"))}" "{txt(piece.get("layer"))}" "{txt(piece.get("handle"))}"')


def object_name(px: str, pid: str, floors: list[str], kinds: list[str], name: Any, family: Any) -> str:
    """<PX>_<id's floor>_Furn_<id's kind>_<id's number>[_<name, else family>] (BE-5.2 A.2)."""
    parts = furniture_edits.split_id(pid, floors, kinds)
    if parts is None:
        raise mismatch(f'the id {pid!r} is not <floor>-<kind>-<number>')
    fl, kind, n = parts
    suffix = name_part(name) or name_part(family)
    return f'{px}_{fl}_Furn_{kind}_{n}' + (f'_{suffix}' if suffix else '')


def material_line(px: str, key: str, colour: str) -> str:
    rgb = ' '.join(str(int(colour[j:j + 2], 16)) for j in (1, 3, 5))
    return f'    append {px}_furnMats (standardMaterial name:"{px} Furn {key}" diffuse:(color {rgb}))'


def spinner_line(i: int, total: int, label: str, key: str, mm: int) -> str:
    across = 'across:2 ' if i % 2 == 0 and i + 1 < total else ''
    return (f'        spinner fh{i + 1} "{caption(label, key)}" {across}range:[{min(10, mm)}, {max(5000, mm)}, {mm}] '
            f'type:#integer fieldwidth:40')


def whole_mm(v: float) -> int:
    return int(math.floor(v + 0.5))


# ---- the script's anchors --------------------------------------------------------------------------------------------
class _Script:
    """The script's lines (CRLF, the last line end taken off) and the places A changes, each found exactly once."""

    def __init__(self, text: str, px: str) -> None:
        if not text.endswith('\r\n'):
            raise mismatch('it does not end with CRLF')
        self.lines = text[:-2].split('\r\n')
        self.px = px
        self.arrays = {}
        for what in ('Floors', 'Keys', 'Layers', 'Bases', 'Heights'):
            self.arrays[what] = self.one(re.compile(rf'global {re.escape(px)}_furn{what} = #\((.*)\)'), f'the {what} array')
        self.floors = self._texts(self.arrays['Floors'])
        self.keys = self._texts(self.arrays['Keys'])
        mats = re.compile(rf'    append {re.escape(px)}_furnMats \(standardMaterial name:"{re.escape(px)} Furn ([^"]*)" '
                          rf'diffuse:\(color \d+ \d+ \d+\)\)')
        self.mats = {m.group(1): i for i, m in self.matches(mats)}
        if sorted(self.mats) != sorted(self.keys) or len(self.mats) != len(self.keys):
            raise mismatch('its materials are not one per kind')
        spin = re.compile(r'        spinner fh(\d+) "[^"]*" (?:across:2 )?range:\[\d+, \d+, \d+\] type:#integer fieldwidth:40')
        found = [(int(m.group(1)), i) for i, m in self.matches(spin)]
        if [n for n, _ in found] != list(range(1, len(self.keys) + 1)):
            raise mismatch('its height spinners are not one per kind, in order')
        self.spinners = [i for _, i in found]
        read = arr([f'(fh{i + 1}.value / 1000.0)' for i in range(len(self.keys))])
        self.reads = [i for i, x in enumerate(self.lines) if x == f'        {px}_furnHeights = {read}']
        if len(self.reads) != 2:
            raise mismatch(f'the heights are read {len(self.reads)} times, not twice')
        fn = [i for i, x in enumerate(self.lines) if x == f'fn {px}_furnAll =']
        if len(fn) != 1 or fn[0] + 1 >= len(self.lines) or self.lines[fn[0] + 1] != '(':
            raise mismatch(f'fn {px}_furnAll is not there once')
        marks = [i for i, x in enumerate(self.lines) if x == f'    {px}_wtMarkAll()']
        if len(marks) != 1:
            raise mismatch(f'the line {px}_wtMarkAll() is there {len(marks)} times, not once')
        self.mark = marks[0]

    def matches(self, rx: re.Pattern[str]) -> list[tuple[int, re.Match[str]]]:
        return [(i, m) for i, x in enumerate(self.lines) if (m := rx.fullmatch(x))]

    def one(self, rx: re.Pattern[str], what: str) -> int:
        found = self.matches(rx)
        if len(found) != 1:
            raise mismatch(f'{what} is there {len(found)} times, not once')
        return found[0][0]

    def _texts(self, at: int) -> list[str]:
        inner = re.fullmatch(r'global \S+ = #\((.*)\)', self.lines[at])
        assert inner is not None
        body = inner.group(1)
        return re.findall(r'"([^"]*)"', body) if body else []


# ---- the rewrite ------------------------------------------------------------------------------------------------------
def rewrite(script: bytes, model: Mapping[str, Any], record: Mapping[str, Any]) -> bytes:
    """A on a script that has B: the live record's edits (furniture_edits.live, with `heights` as saved) written into it.
    Nothing to write (no edit and no saved height): the bytes as they are."""
    px = model.get('maxPrefix')
    if not isinstance(px, str) or not px:
        raise mismatch('the model has no maxPrefix')
    heights = record.get('heights') if isinstance(record.get('heights'), Mapping) else {}
    live = {k: record.get(k) for k in furniture_edits.RECORD_KEYS}
    if not furniture_edits.has_edits(live) and not heights:
        return script
    view = furniture_edits.effective(model, {**live, 'heights': heights})
    try:
        text = script.decode('ascii')
    except UnicodeDecodeError as exc:
        raise mismatch('it is not plain ASCII') from exc
    sc = _Script(text, px)
    lines = sc.lines
    offset = furniture_edits.offset_of(model)
    kinds = {k['key']: k for k in view['kinds']}
    model_pieces = {p['id']: p for p in piece_edits.pieces_of(model)}
    model_kinds = {k['key']: k for k in furniture_edits.model_kinds(model)}
    kind_keys = [*kinds, *furniture_edits.BUILTIN]
    fi_of = {f: i + 1 for i, f in enumerate(sc.floors)}
    by_id = {p['id']: p for p in view['pieces']}

    def line_of(p: Mapping[str, Any], sup_kind: str, name: Any, family: str) -> str:
        if p['floor'] not in fi_of:
            raise mismatch(f'the floor {p["floor"]} is not in the script')
        return box_line(px, p, fi_of[p['floor']], sup_kind, offset,
                        object_name(px, p['id'], sc.floors, kind_keys, name, family), family)

    # 1, 2: the drawn boxes' lines
    rx = piece_edits.max_line(px)
    seen: dict[str, int] = {}
    removed_names: list[str] = []
    out: list[str] = []
    changed = 0
    for i, x in enumerate(lines):
        m = rx.match(x.encode('ascii'))
        if not m or i > sc.mark:
            out.append(x)
            continue
        pid = m.group(2).decode('ascii')
        seen[pid] = seen.get(pid, 0) + 1
        p = by_id.get(pid)
        if p is None or pid not in model_pieces:
            out.append(x)                                        # not a piece of this model: as stored (checked below)
            continue
        if p.get('removed'):
            removed_names.append(m.group(1).decode('ascii'))
            continue
        mp = model_pieces[pid]
        fam = ascii_name(mp.get('family') or '')
        before = line_of(mp, _sup_kind(model_pieces, mp, model_kinds), None, fam)
        after = line_of(p, _sup_kind(by_id, p, kinds), p.get('name'), fam)
        if after != before:
            out.append(after)
            changed += 1
        else:
            out.append(x)
    wrong = sorted(pid for pid in model_pieces if seen.get(pid, 0) != 1)
    if wrong:
        shown = ', '.join(f'{pid} ({seen.get(pid, 0)} lines)' for pid in wrong[:5]) + (' ...' if len(wrong) > 5 else '')
        raise mismatch(f'every box must have exactly one {px}_furnBox line ({shown})')
    # 3: the added boxes, before the mark line
    added = [p for p in view['pieces'] if p.get('added') and not p.get('removed')]
    mark = out.index(f'    {px}_wtMarkAll()')
    new_lines = [line_of(p, _sup_kind(by_id, p, kinds), p.get('name'), ascii_name(p.get('family') or ''))
                 for p in added]
    out[mark:mark] = new_lines
    # 4, 5: kinds
    missing = [k for k in view['kinds'] if k['key'] not in sc.keys]
    renamed = recoloured = 0
    total = len(sc.keys) + len(missing)

    def at(line: str) -> int:
        return out.index(line)

    for i, key in enumerate(sc.keys):
        k = kinds.get(key)
        mk = model_kinds.get(key)
        if k is None or mk is None:
            continue
        old = material_line(px, key, mk['colour'])
        new = material_line(px, key, k['colour'])
        stored = lines[sc.mats[key]]
        if new != old:
            out[at(stored)] = new
            recoloured += 1
        sp_stored = lines[sc.spinners[i]]
        sp_old = spinner_line(i, len(sc.keys), mk['label'], key, whole_mm(mk['height']))
        sp_new = spinner_line(i, total, k['label'], key, whole_mm(k['height']))
        if k['label'] != mk['label'] and caption(k['label'], key) != caption(mk['label'], key):
            renamed += 1
        if sp_new != sp_old:
            out[at(sp_stored)] = sp_new
    if missing:
        mats = re.compile(rf'    append {re.escape(px)}_furnMats \(standardMaterial name:"[^"]*" diffuse:\(color \d+ \d+ \d+\)\)')
        mat_at = max(i for i, x in enumerate(out) if mats.fullmatch(x))
        out[mat_at + 1:mat_at + 1] = [material_line(px, k['key'], k['colour']) for k in missing]
        last_spin = max(i for i, x in enumerate(out) if re.fullmatch(r'        spinner fh\d+ .*', x))
        start = len(sc.keys)
        out[last_spin + 1:last_spin + 1] = [spinner_line(start + j, total, k['label'], k['key'], whole_mm(k['height']))
                                           for j, k in enumerate(missing)]
        read_old = f'        {px}_furnHeights = ' + arr([f'(fh{i + 1}.value / 1000.0)' for i in range(len(sc.keys))])
        read_new = f'        {px}_furnHeights = ' + arr([f'(fh{i + 1}.value / 1000.0)' for i in range(total)])
        out = [read_new if x == read_old else x for x in out]
        for what, values in (('Keys', [f'"{k["key"]}"' for k in missing]),
                             ('Layers', [f'"{layer_suffix(k["key"])}"' for k in missing]),
                             ('Bases', [num(k['base'] / 1000) for k in missing]),
                             ('Heights', [num(whole_mm(k['height']) / 1000) for k in missing])):
            old = lines[sc.arrays[what]]
            body = re.fullmatch(r'(global \S+ = #\()(.*)\)', old)
            assert body is not None
            out[at(old)] = body.group(1) + ','.join(([body.group(2)] if body.group(2) else []) + values) + ')'
    # 6: line 3
    removed_ids = [p['id'] for p in view['pieces'] if p.get('removed') and p['id'] in model_pieces]
    if len(removed_names) != len(removed_ids):
        raise mismatch('a deleted box has no line of its own')
    saved_heights = sum(1 for k in view['kinds'] if k['key'] in model_kinds
                        and whole_mm(k['height']) != whole_mm(model_kinds[k['key']]['height']))
    if furniture_edits.deletions_only(live) and not (changed or added or renamed or recoloured or missing):
        if not saved_heights:                                   # BX's download exactly (box-delete.spec.ts pins it)
            return piece_edits.filter_max_script(script, px, removed_ids)
        if removed_names:
            comment = _bx_sentence(removed_names)
        else:
            comment = _edits_sentence([], 0, 0, 0, 0, 0, saved_heights)
    elif not (removed_names or changed or added or renamed or recoloured or missing or saved_heights):
        return script                                           # edits that change no line (a name with no ASCII form)
    else:
        comment = _edits_sentence(removed_names, changed, len(added), renamed, recoloured, len(missing), saved_heights)
    out.insert(min(2, len(out)), comment)
    result = '\r\n'.join(out) + '\r\n'
    if any(ord(ch) > 127 for ch in result):
        raise mismatch('the script with the edits is not plain ASCII')
    return result.encode('ascii')


def _sup_kind(by_id: Mapping[str, Mapping[str, Any]], p: Mapping[str, Any], kinds: Mapping[str, Any]) -> str:
    on = p.get('on')
    if not on:
        return ''
    s = by_id.get(on)
    return s['kind'] if s is not None and s.get('kind') in kinds else ''


def _names(names: list[str]) -> str:
    count = len(names)
    return ', '.join(names[:MAX_NAMES]) + (f', and {count - MAX_NAMES} more' if count > MAX_NAMES else '')


def _bx_sentence(names: list[str]) -> str:
    """BX's line 3 (piece_edits.filter_max_script)."""
    count = len(names)
    return (f'-- {count} furniture box{"es" if count != 1 else ""} deleted in the walkthrough app '
            f'{"are" if count != 1 else "is"} left out: {_names(names)}')


def _edits_sentence(names: list[str], changed: int, added: int, renamed: int, recoloured: int, kinds_added: int,
                    heights: int) -> str:
    """Line 3 when the edits are more than deletions: '-- Walkthrough furniture edits: 3 boxes left out (...), 5 changed,
    2 added, 1 kind renamed.'"""
    parts = []
    if names:
        parts.append(f'{len(names)} box{"es" if len(names) != 1 else ""} left out ({_names(names)})')
    if changed:
        parts.append(f'{changed} changed')
    if added:
        parts.append(f'{added} added')
    if renamed:
        parts.append(f'{renamed} kind{"s" if renamed != 1 else ""} renamed')
    if recoloured:
        parts.append(f'{recoloured} kind{"s" if recoloured != 1 else ""} recoloured')
    if kinds_added:
        parts.append(f'{kinds_added} kind{"s" if kinds_added != 1 else ""} added')
    if heights:
        parts.append(f'the window starts at {heights} height{"s" if heights != 1 else ""} saved in the app')
    return '-- Walkthrough furniture edits: ' + (', '.join(parts) if parts else 'none') + '.'
