"""The library's rules that need no file (docs/fv/FV-DESIGN.md FV-2.1, FV-2.2; work order M1a): the 22 kinds and their triangle
budgets, the one family form, the field checks of an entry, and which blobs an index names (and which of them are served).

Entries are the index's JSON (camelCase dicts); nothing here changes one.
"""
from __future__ import annotations

import math
import re
from collections.abc import Iterable, Mapping
from typing import Any

from ..models import LibraryModelCreate

#: The triangle budget of a model's every-piece copy, per built-in kind (FV-2.2; the 22 keys of fixtures/boxes/builtin-kinds.json,
#: which test_fv_library.py pins). The close-up copy has CLOSE_MULTIPLE times it. A copy that could not reach its number
#: kept 1.5, 2 or 3 times it: the check's `factor`.
KIND_BUDGETS: dict[str, int] = {
    'seat': 5000, 'sofa': 5000, 'bed': 5000, 'table': 2000, 'coffee-table': 2000, 'bar-table': 2000, 'counter': 2000,
    'computer': 2500, 'printer': 2500, 'phone': 2500, 'appliance': 2500, 'cabinet': 2000, 'tall-cabinet': 2000,
    'plant': 5000, 'sanitary': 2500, 'atm': 5000, 'tv': 500, 'lamp': 2500, 'partition': 2000, 'curtain': 2000,
    'seat-back': 2000, 'other': 2500,
}
KINDS = tuple(KIND_BUDGETS)
CLOSE_MULTIPLE = 2
FACTORS = (1.0, 1.5, 2.0, 3.0)

NAME_MAX = 60
FAMILY_MAX = 200
FAMILIES_MAX = 200
FILE_NAME_MAX = 200
NOTE_MAX = 500
NOTES_MAX = 50
REVIEW_NOTE_MAX = 500
SIZE_MIN_MM = 1.0
SIZE_MAX_MM = 50000.0
SHA1 = re.compile(r'[0-9a-f]{40}')


def family_form(name: str) -> str:
    """The one form a family name is compared in: every run of white space (as str.split() sees it) removed, lower case.
    A copy of services/builder/walkthrough_builder/build/furniture.py `family_form` (the API never imports the builder) and
    of the staff app's `familyForm` (apps/web/src/build/settingsEdit.ts): 'TF2092P', 'TF2092 P' and 'tf2092p' are one family."""
    return ''.join((name or '').split()).lower()


def model_key(original_sha1: str) -> str:
    """'m' + the first 12 hex of the original's sha1."""
    return 'm' + original_sha1[:12]


def copy_limit(kind: str, which: str, factor: float) -> int:
    """The most triangles a copy may have: the kind's budget (twice it for the close-up) times the check's factor."""
    return math.floor(KIND_BUDGETS[kind] * (CLOSE_MULTIPLE if which == 'close' else 1) * factor)


def has_control(text: str) -> bool:
    return any(ord(c) < 32 or ord(c) == 127 for c in text)


def clean_name(name: str) -> tuple[str, list[str]]:
    """(the name with its ends trimmed, the problems): 1 - 60 characters, no control character."""
    text = name.strip()
    if not 1 <= len(text) <= NAME_MAX:
        return text, [f'the name must be 1 to {NAME_MAX} characters (it has {len(text)})']
    if has_control(text):
        return text, ['the name must not hold a control character']
    return text, []


def clean_kind(kind: str) -> list[str]:
    if kind not in KIND_BUDGETS:
        return [f'the kind {kind[:40]!r} is not one of the {len(KIND_BUDGETS)} kinds ({", ".join(KINDS)})']
    return []


def clean_families(families: Iterable[str]) -> tuple[list[str], list[str]]:
    """(the families trimmed, a family given twice in its one form left once, the problems)."""
    out: list[str] = []
    seen: set[str] = set()
    problems: list[str] = []
    items = list(families)
    if len(items) > FAMILIES_MAX:
        return [], [f'a model may have at most {FAMILIES_MAX} families (it has {len(items)})']
    for fam in items:
        text = fam.strip()
        if not text or len(text) > FAMILY_MAX or has_control(text):
            problems.append(f'a family must be 1 to {FAMILY_MAX} characters with no control character ({fam[:30]!r})')
            continue
        form = family_form(text)
        if form not in seen:
            seen.add(form)
            out.append(text)
    return out, problems


def _finite_between(value: float, low: float, high: float) -> bool:
    return math.isfinite(value) and low <= value <= high


def create_problems(body: LibraryModelCreate) -> list[str]:
    """The checks of an entry's own fields (no file is read): what createLibraryModel refuses with 422 before it opens a blob."""
    out: list[str] = []
    out.extend(clean_name(body.name)[1])
    out.extend(clean_kind(body.kind))
    out.extend(clean_families(body.families)[1])
    for axis, value in zip(('width', 'height', 'depth'), body.size, strict=True):
        if not _finite_between(value, SIZE_MIN_MM, SIZE_MAX_MM):
            out.append(f'the {axis} must be between {SIZE_MIN_MM:g} and {SIZE_MAX_MM:g} mm')
    o = body.original
    if not SHA1.fullmatch(o.sha1):
        out.append("the original's sha1 is not 40 lower-case hex characters")
    if o.bytes < 1 or o.triangles < 0:
        out.append("the original's size and triangle count must be positive")
    if not 1 <= len(o.name) <= FILE_NAME_MAX or has_control(o.name):
        out.append(f"the original's file name must be 1 to {FILE_NAME_MAX} characters with no control character")
    for role, copy in (('every-piece', body.copies.piece), ('close-up', body.copies.close)):
        if not SHA1.fullmatch(copy.sha1):
            out.append(f"the {role} copy's sha1 is not 40 lower-case hex characters")
        if copy.bytes < 1 or copy.triangles < 1 or copy.budget < 1:
            out.append(f"the {role} copy's size, triangle count and budget must be positive")
    for role, check in (('every-piece', body.check.piece), ('close-up', body.check.close)):
        if not all(math.isfinite(v) and v >= 0 for v in (check.gap_mm, check.size_pct, check.area_pct)):
            out.append(f"the {role} copy's check numbers must be finite and not negative")
        if check.factor not in FACTORS:
            out.append(f"the {role} copy's factor must be 1, 1.5, 2 or 3 (it is {check.factor:g})")
    if len(body.notes) > NOTES_MAX or any(len(n) > NOTE_MAX or has_control(n) for n in body.notes):
        out.append(f'notes: at most {NOTES_MAX} sentences of at most {NOTE_MAX} characters, with no control character')
    return out


# ------------------------------------------------------------------------------------------------ what an index names
def _sha(entry: Any) -> str | None:
    if isinstance(entry, Mapping):
        sha = entry.get('sha1')
        if isinstance(sha, str) and SHA1.fullmatch(sha):
            return sha
    return None


def blob_refs(models: Iterable[Any], materials: Iterable[Any]) -> set[str]:
    """Every blob the entries name: a model's original and its two copies, a finish's texture."""
    out: set[str] = set()
    for m in models:
        if not isinstance(m, Mapping):
            continue
        if (sha := _sha(m.get('original'))) is not None:
            out.add(sha)
        copies = m.get('copies')
        if isinstance(copies, Mapping):
            for role in ('piece', 'close'):
                if (sha := _sha(copies.get(role))) is not None:
                    out.add(sha)
    for mat in materials:
        if isinstance(mat, Mapping) and (sha := _sha(mat.get('texture'))) is not None:
            out.add(sha)
    return out


def served_blobs(models: Iterable[Any], materials: Iterable[Any]) -> dict[str, str]:
    """The blobs getLibraryBlob serves, with their media types: the copies (model/gltf-binary) and the finishes' textures.
    An original is not in it (even when its bytes were also put as a copy of another model: the copy is served by its role)."""
    out: dict[str, str] = {}
    for m in models:
        copies = m.get('copies') if isinstance(m, Mapping) else None
        if isinstance(copies, Mapping):
            for role in ('piece', 'close'):
                if (sha := _sha(copies.get(role))) is not None:
                    out[sha] = 'model/gltf-binary'
    for mat in materials:
        texture = mat.get('texture') if isinstance(mat, Mapping) else None
        if (sha := _sha(texture)) is not None:
            media = texture.get('mediaType') if isinstance(texture, Mapping) else None
            out[sha] = media if media in ('image/jpeg', 'image/png') else 'application/octet-stream'
    return out


def family_holders(models: Iterable[Any], families: Iterable[str], own_key: str | None = None) -> list[tuple[str, dict[str, Any]]]:
    """(family as given, the model entry that holds it) for each of `families` that another model's list holds, compared in
    the one family form. `own_key`: the model being changed (it may hold its own)."""
    wanted = {family_form(f): f for f in families}
    out: list[tuple[str, dict[str, Any]]] = []
    for m in models:
        if not isinstance(m, dict) or m.get('key') == own_key:
            continue
        held = m.get('families')
        for fam in held if isinstance(held, list) else []:
            if isinstance(fam, str) and (form := family_form(fam)) in wanted:
                out.append((wanted.pop(form), m))
    return out
