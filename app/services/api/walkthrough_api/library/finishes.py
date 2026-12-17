"""The company library's finishes and room-name rules, without a file (docs/fv/FV-DESIGN.md FV-3.1, FV-3.8; work order M3a,
14 Dec 2026): the ten seeded finishes and seven seeded name rules, a finish's key, the checks of a finish and of the list of
name rules, and taking a deleted finish out of the rules. Work order M3b (14 Dec 2026) adds `effective_lists` (the library's
three lists as a reader takes them, with the rule for an index saved before the finishes existed: the routes and the record's
PUT both use it) and `material_keys`.

Entries are the index's JSON (camelCase dicts, the shape `LibraryMaterial` and `NameRule` dump to); nothing here changes one
(a function that "removes" or "trims" returns new entries). Nothing here reads or writes the store: the route reads the
texture's blob and hands its bytes in.
"""
from __future__ import annotations

import copy
import hashlib
import math
import re
import struct
from collections.abc import Iterable, Mapping, Sequence
from typing import TYPE_CHECKING, Any

from ..models import LibraryMaterialBody
from .glb import JPEG_MAGIC, PNG_MAGIC, sniff_image
from .rules import SHA1, clean_name

if TYPE_CHECKING:                                               # the store's record, named for the annotation only
    from ..store.base import LibraryIndexFile

#: when the ten plain finishes were written into the code (their `added` and `updated`)
SEEDED_AT = '2026-12-14T00:00:00Z'


def _seed(key: str, name: str, colour: str, roughness: float) -> dict[str, Any]:
    return {'key': key, 'name': name, 'colour': colour, 'roughness': roughness, 'added': SEEDED_AT, 'updated': SEEDED_AT}


#: what the library shows (and saves along with its first write) before any finish was written (FV-3.1): ten plain finishes
SEEDED_MATERIALS: list[dict[str, Any]] = [
    _seed('white-paint', 'White paint', '#f2f0eb', 0.9),
    _seed('warm-white-paint', 'Warm white paint', '#efe6d6', 0.9),
    _seed('light-concrete', 'Light concrete', '#c9c6bf', 0.85),
    _seed('grey-stone', 'Grey stone', '#9a9893', 0.6),
    _seed('beige-stone', 'Beige stone', '#d8cbb3', 0.6),
    _seed('oak', 'Oak', '#b48a5a', 0.55),
    _seed('walnut', 'Walnut', '#6b4a33', 0.5),
    _seed('grey-tile', 'Grey tile', '#a7aaa9', 0.35),
    _seed('white-tile', 'White tile', '#eef0ee', 0.3),
    _seed('grey-carpet', 'Grey carpet', '#85878a', 1.0),
]


def _rule(words: list[str], floor: str, walls: str, ceiling: str) -> dict[str, Any]:
    return {'words': words, 'floor': floor, 'walls': walls, 'ceiling': ceiling}


#: the room-name rules of the same state, the default (no words) last
SEEDED_NAME_RULES: list[dict[str, Any]] = [
    _rule(['bath', 'toilet', 'wc', 'shower'], 'grey-tile', 'white-tile', 'white-paint'),
    _rule(['kitchen', 'pantry'], 'grey-stone', 'white-tile', 'white-paint'),
    _rule(['bed', 'bedroom'], 'oak', 'warm-white-paint', 'white-paint'),
    _rule(['living', 'lounge', 'lobby', 'reception'], 'beige-stone', 'warm-white-paint', 'white-paint'),
    _rule(['corridor', 'hall', 'lift'], 'grey-stone', 'white-paint', 'white-paint'),
    _rule(['office', 'meeting', 'work'], 'grey-carpet', 'white-paint', 'white-paint'),
    _rule([], 'light-concrete', 'white-paint', 'white-paint'),
]

#: the library's three lists as a reader takes them: (models, finishes, name rules), each a list of the index's JSON entries
Lists = tuple[list[Any], list[Any], list[Any]]


def effective_lists(saved: LibraryIndexFile | None) -> Lists:
    """The library's lists as every reader takes them (work order M3b moved this here from routes/library.py `_lists`; the
    rule is the same): no index file yet gives the defaults, copies, so nothing a caller does to its lists reaches the seeded
    constants (no models, the ten seeded finishes, the seven seeded name rules). An index with no name rules was saved before
    the finishes existed (the code of 11 Dec saved empty lists; since M3a putNameRules always keeps the default row and
    deleting a finish keeps the rows): it takes the seeded rules, and the seeded finishes when it has none (the main
    session, 14 Dec 2026). Otherwise the saved lists as they are (new list objects, the entries shared)."""
    seeded_materials, seeded_rules = copy.deepcopy(SEEDED_MATERIALS), copy.deepcopy(SEEDED_NAME_RULES)
    if saved is None:
        return [], seeded_materials, seeded_rules
    if not saved.name_rules:
        return list(saved.models), list(saved.materials) or seeded_materials, seeded_rules
    return list(saved.models), list(saved.materials), list(saved.name_rules)


def material_keys(materials: Iterable[Any]) -> list[str]:
    """The keys of a list of finishes (the index's JSON entries), in order; an odd entry is passed over."""
    return [m['key'] for m in materials if isinstance(m, Mapping) and isinstance(m.get('key'), str)]


SURFACES = ('floor', 'walls', 'ceiling')
SELECTION_COLOUR = '#ff2bd6'                                    # the selection colour (furniture_edits.MAGENTA): no finish takes it
COLOUR = re.compile(r'#[0-9a-f]{6}')

KEY_MAX = 36                                                    # the slug; MaterialKey allows 40, the rest is room for '-2' ...
KEY_LONGEST = 40
TEXTURE_BYTES_MAX = 2 * 1024 * 1024
TEXTURE_PIXELS_MAX = 1024
TEXTURE_METRES_MIN = 0.01
TEXTURE_METRES_MAX = 100.0

RULES_MAX = 30
WORDS_MAX = 20
WORD_MAX = 40
#: one word of a name rule: the viewer splits a room's name at every ASCII character that is not a-z0-9 (after lower-casing
#: A-Z) and matches a rule word against the START of each piece, so a word may hold a-z, 0-9 and characters outside ASCII
#: (not a lone surrogate) and nothing else
_WORD = re.compile('(?:[a-z0-9]|[\u0080-\ud7ff\ue000-\U0010ffff])+')


# ------------------------------------------------------------------------------------------------------------ keys
def material_key(name: str, taken: Iterable[str]) -> str:
    """The key of a new finish: the slug of its name (ASCII letters lower-cased, each run of anything but a-z and 0-9 one '-',
    the ends trimmed of '-', cut to 36 characters and trimmed again), made unique against `taken` with '-2', '-3' ... A name
    with no ASCII letter or digit (every Thai name) has no slug: its key is 'finish-' and the first 8 hex of the sha1 of the
    name (UTF-8), so two such names are told apart and a new finish never takes the key of a deleted one that a saved record
    still names (FVR, R1-4; the record keeps a deleted finish's key, GAPS 4.4). The result always matches MaterialKey
    (^[a-z0-9][a-z0-9-]{0,39}$). The mock API's `materialKey` (apps/web/test/mock-api/library.ts) is a copy of this rule and must follow it."""
    ascii_lower = ''.join(c.lower() if c.isascii() else '-' for c in name)
    slug = re.sub(r'[^a-z0-9]+', '-', ascii_lower).strip('-')[:KEY_MAX].strip('-')
    if not slug:
        slug = 'finish-' + hashlib.sha1(name.encode('utf-8', 'surrogatepass')).hexdigest()[:8]
    used = set(taken)
    if slug not in used:
        return slug
    n = 2
    while True:
        suffix = f'-{n}'
        key = slug[:KEY_LONGEST - len(suffix)].rstrip('-') + suffix
        if key not in used:
            return key
        n += 1


# ------------------------------------------------------------------------------------------------------------ a finish
def _finite_between(value: float, low: float, high: float) -> bool:
    return math.isfinite(value) and low <= value <= high


def image_size(data: bytes, media_type: str) -> tuple[int, int] | None:
    """(width, height) in pixels read from the header of a PNG (its IHDR) or a JPEG (the first SOF0, SOF1 or SOF2 marker, the
    segments walked one by one), None when the header cannot be read. Nothing else of the picture is decoded."""
    if media_type == 'image/png':
        if len(data) < 24 or data[:8] != PNG_MAGIC or data[12:16] != b'IHDR':
            return None
        width, height = struct.unpack_from('>II', data, 16)
        return width, height
    if media_type == 'image/jpeg':
        return _jpeg_size(data)
    return None


def _jpeg_size(data: bytes) -> tuple[int, int] | None:
    n = len(data)
    if data[:3] != JPEG_MAGIC:
        return None
    pos = 2                                                     # after SOI (FF D8)
    while pos < n:
        if data[pos] != 0xFF:
            return None                                         # not a marker
        while pos < n and data[pos] == 0xFF:                    # fill bytes
            pos += 1
        if pos >= n:
            return None
        marker = data[pos]
        pos += 1
        if marker == 0x01 or 0xD0 <= marker <= 0xD7:            # TEM and RSTn: no length
            continue
        if marker in (0x00, 0xD8, 0xD9, 0xDA):                  # stuffed zero, a second SOI, EOI, SOS: no SOF came first
            return None
        if pos + 2 > n:
            return None
        length = struct.unpack_from('>H', data, pos)[0]
        if length < 2:
            return None
        if marker in (0xC0, 0xC1, 0xC2):                        # baseline, extended sequential, progressive
            if length < 8 or pos + 7 > n:
                return None
            height, width = struct.unpack_from('>HH', data, pos + 3)
            return width, height
        pos += length
    return None


def _texture_problems(texture: Any, data: bytes | None) -> list[str]:
    out: list[str] = []
    if not SHA1.fullmatch(texture.sha1):
        out.append("the texture's sha1 is not 40 lower-case hex characters")
    elif data is None:
        out.append("the texture's file is not stored: put it with putLibraryBlob first")
    else:
        if len(data) > TEXTURE_BYTES_MAX:
            out.append(f"the texture's file has {len(data):,} bytes: at most 2 MiB ({TEXTURE_BYTES_MAX:,} bytes) are allowed")
        if len(data) != texture.bytes:
            out.append(f'the texture says {texture.bytes} bytes but the stored file has {len(data)}')
        sniffed = sniff_image(data)
        if sniffed is None:
            out.append("the texture's file is neither a JPEG nor a PNG picture (by its first bytes)")
        else:
            if sniffed != texture.media_type:
                out.append(f'the texture says {texture.media_type} but its bytes are {sniffed}')
            size = image_size(data, sniffed)
            if size is None or size[0] < 1 or size[1] < 1:
                out.append(f"the texture's pixel size cannot be read from its {sniffed[6:].upper()} header")
            elif max(size) > TEXTURE_PIXELS_MAX:
                out.append(f'the texture is {size[0]} x {size[1]} px: at most {TEXTURE_PIXELS_MAX:,} px on the long side are allowed')
    for label, value in (('width', texture.width), ('height', texture.height)):
        if not _finite_between(value, TEXTURE_METRES_MIN, TEXTURE_METRES_MAX):
            out.append(f"the texture's real {label} must be between {TEXTURE_METRES_MIN:g} and {TEXTURE_METRES_MAX:g} metres")
    return out


def material_problems(body: LibraryMaterialBody, texture_bytes: bytes | None) -> list[str]:
    """Every problem of a finish's own fields, one plain sentence each: the name (1 - 60 characters after trimming, no control
    character), the colour (#rrggbb in lower case, never the selection colour), the roughness (0 - 1), and the texture when
    there is one. `texture_bytes`: the stored bytes of the blob the texture names, None when it is not stored."""
    out = list(clean_name(body.name)[1])
    if not COLOUR.fullmatch(body.colour):
        out.append(f'the colour must be #rrggbb in lower-case hex (it is {body.colour[:20]!r})')
    elif body.colour == SELECTION_COLOUR:
        out.append(f'the colour {SELECTION_COLOUR} is the selection colour: choose another')
    if not _finite_between(body.roughness, 0.0, 1.0):
        out.append(f'the roughness must be a number from 0 to 1 (it is {body.roughness:g})')
    if body.texture is not None:
        out.extend(_texture_problems(body.texture, texture_bytes))
    return out


# ------------------------------------------------------------------------------------------------------------ name rules
def rules_problems(rules: Sequence[Mapping[str, Any]], material_keys: Iterable[str]) -> list[str]:
    """Every problem of a whole list of name rules (index JSON), one plain sentence each; a rule is named by its 0-based
    position. At most 30 rules; each rule's words at most 20, each trimmed first (that is what is saved), 1 - 40 characters,
    ONE word (only a-z, 0-9 and characters outside ASCII: a space, a capital or any other ASCII character could never match,
    see _WORD) and not there twice; floor, walls and ceiling, when present, a key of `material_keys`; exactly one rule
    without words and it is the last (so an empty list is refused: the default must be there)."""
    keys = set(material_keys)
    out: list[str] = []
    count = len(rules)
    if count > RULES_MAX:
        out.append(f'there can be at most {RULES_MAX} rules (there are {count})')
    if count == 0:
        return ['the rules need a last rule with no words, the default: the list is empty']
    for i, rule in enumerate(rules):
        words = rule.get('words')
        if not isinstance(words, list):
            out.append(f'rule {i}: the words must be a list')
            words = []
        if len(words) > WORDS_MAX:
            out.append(f'rule {i} has {len(words)} words: at most {WORDS_MAX} are allowed')
        seen: set[str] = set()
        for word in words:
            text = word.strip() if isinstance(word, str) else ''
            shown = repr(text[:30])
            bad = False
            if not 1 <= len(text) <= WORD_MAX:
                out.append(f'rule {i}: a word must be 1 to {WORD_MAX} characters (the word {shown} has {len(text)})')
                bad = True
            if text and not _WORD.fullmatch(text):
                out.append(f'rule {i}: the word {shown} must be ONE word of only a-z, 0-9 and letters outside ASCII '
                           f'(no space, capital letter or other ASCII character)')
                bad = True
            if bad:
                continue
            if text in seen:
                out.append(f'rule {i}: the word {shown} is there twice')
            seen.add(text)
        if not words and i != count - 1:
            out.append(f'rule {i} has no words but is not the last rule: only the last rule, the default, has none')
        for slot in SURFACES:
            value = rule.get(slot)
            if value is not None and not (isinstance(value, str) and value in keys):
                out.append(f'rule {i}: the {slot} finish {str(value)[:40]!r} is not a finish of the library')
    last = rules[-1].get('words')
    if isinstance(last, list) and last:
        out.append(f'the last rule (rule {count - 1}) must have no words: it is the default')
    return out


def trimmed_rules(rules: Iterable[Mapping[str, Any]]) -> list[dict[str, Any]]:
    """The rules as they are saved: each word trimmed; floor, walls and ceiling as given (absent when absent)."""
    out: list[dict[str, Any]] = []
    for rule in rules:
        new: dict[str, Any] = {'words': [w.strip() if isinstance(w, str) else w for w in rule.get('words') or []]}
        for slot in SURFACES:
            if rule.get(slot) is not None:
                new[slot] = rule[slot]
        out.append(new)
    return out


def without_material(rules: Iterable[Mapping[str, Any]], key: str) -> list[dict[str, Any]]:
    """The rules with that finish taken out of each rule's floor, walls and ceiling (the member removed; the rule stays)."""
    return [{k: copy.deepcopy(v) for k, v in rule.items() if not (k in SURFACES and v == key)} for rule in rules]
