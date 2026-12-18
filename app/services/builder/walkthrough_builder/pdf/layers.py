"""The DXF layer names a PDF's paths get (step FV, FV-6 point 3; the main session, 14 Dec 2026). No pypdf here: the
suggester reads these names too.

    `<layer> · <width> pt`          a stroked path: its CAD layer (pdf.read.short_layer) and its width through the transform,
                                    to 0.05 pt ('0.7', '0.35', '0.1', '0' for a hairline)
    `<layer> · <width> pt dashed`   the same, drawn with a dash pattern
    `<layer> · fill`                a path only filled (a column's or a wall's solid poche)
    `<layer>`                       texts (room names, tags), which have no width
A path outside every PDF layer takes the layer `PDF`. Characters a DXF layer name cannot hold become `_`.

A PICTURE page (step PI, 18 Dec 2026; `picture_page.py`) is written on four layers, the same names on every page, each
proposed its role by the suggester whatever its counts (`PICTURE_ROLES`): PICTURE-WALL (solid hatches) wall,
PICTURE-AREA (the floors' outlines) room-outline, PICTURE-FURNITURE (one outline per piece) furniture, PICTURE-LINES (the
stroke outlines: lettering, line-work) ignore.

A PRINTED page (step PV, 18 Dec 2026; `printed.py`: no layers, its walls solid black fills) keeps its line-work on the
`PDF · <width> pt` layers as any page; what the rules read goes on four layers proposed by name (`PRINTED_ROLES`,
`named_role`): PRINTED-WALL (solid hatches) wall, PRINTED-FLOOR (the plate's outline) room-outline, PRINTED-FURNITURE (one
outline per piece) furniture, PRINTED-LETTERING (the lettering and marks drawn as fills, as they are) ignore.
"""
from __future__ import annotations

import re

SEP = ' · '
NO_LAYER = 'PDF'
WIDTH_STEP = 0.05
_BAD = re.compile(r'[<>/\\":;?*|=`\x00-\x1f\x7f]')
_SPLIT = re.compile(r'^(?P<base>.*) · (?:(?P<w>[0-9]+(?:\.[0-9]+)?) pt(?P<dashed> dashed)?|(?P<fill>fill))$')
PICTURE_WALL, PICTURE_AREA, PICTURE_FURNITURE, PICTURE_LINES = ('PICTURE-WALL', 'PICTURE-AREA', 'PICTURE-FURNITURE',
                                                                'PICTURE-LINES')
#: the picture layers' roles and the evidence the suggester gives for them
PICTURE_ROLES: dict[str, tuple[str, str]] = {
    PICTURE_WALL: ('wall', 'the walls and columns read from a picture (its solid dark shapes)'),
    PICTURE_AREA: ('room-outline', 'the floors read from a picture (its flat coloured areas)'),
    PICTURE_FURNITURE: ('furniture', 'the furniture read from a picture (the white shapes on its floors)'),
    PICTURE_LINES: ('ignore', "the rest of a picture's line-work (lettering, outlines): shown on the plan, not built"),
}
#: step PV (18 Dec 2026): a PRINTED page (a vector page with no layers whose walls are solid black fills, pdf/printed.py)
#: keeps its line-work on the `PDF · <width> pt` layers and its fills that are neither walls nor lettering on `PDF · fill`;
#: what its rules read goes on four layers of fixed names, the same on every page, proposed their roles as a picture's are
PRINTED_WALL, PRINTED_FLOOR, PRINTED_FURNITURE, PRINTED_LETTERING = ('PRINTED-WALL', 'PRINTED-FLOOR', 'PRINTED-FURNITURE',
                                                                    'PRINTED-LETTERING')
PRINTED_ROLES: dict[str, tuple[str, str]] = {
    PRINTED_WALL: ('wall', 'the walls and columns read from the solid black fills of a PDF printed without layers'),
    PRINTED_FLOOR: ('room-outline', 'the floor read from a PDF printed without layers: the outline round its walls, with '
                                    'the door and window gaps closed'),
    PRINTED_FURNITURE: ('furniture', 'the furniture read from a PDF printed without layers: one outline per piece, from its '
                                     'line-work and the solid shapes standing free in the rooms'),
    PRINTED_LETTERING: ('ignore', 'the lettering, dimension figures and small marks of a PDF printed without layers, drawn '
                                  'as solid shapes: shown on the plan, not built'),
}


def named_role(name: str) -> tuple[str, str] | None:
    """(role, evidence) of a layer this reader names for its role (a picture's, step PI; a printed page's, step PV): the
    suggester proposes it whatever the layer holds. None for any other name."""
    return PICTURE_ROLES.get(name) or PRINTED_ROLES.get(name)


def clean(name: str) -> str:
    name = ' '.join(_BAD.sub('_', name).split())
    return name[:200] or NO_LAYER


def width_text(width: float) -> str:
    w = round(round(width / WIDTH_STEP) * WIDTH_STEP, 2)
    return f'{w:.2f}'.rstrip('0').rstrip('.') or '0'


def path_layer(base: str, width: float | None, dashed: bool = False) -> str:
    base = clean(base)
    if width is None:
        return f'{base}{SEP}fill'
    return f'{base}{SEP}{width_text(width)} pt' + (' dashed' if dashed else '')


def split(name: str) -> tuple[str, float | None, bool, bool] | None:
    """(base, width or None, dashed, fill) of a name this module made; None for any other name."""
    m = _SPLIT.match(name)
    if not m:
        return None
    if m.group('fill'):
        return m.group('base'), None, False, True
    return m.group('base'), float(m.group('w')), bool(m.group('dashed')), False
