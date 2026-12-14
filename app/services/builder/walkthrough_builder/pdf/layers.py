"""The DXF layer names a PDF's paths get (step FV, FV-6 point 3; the main session, 14 Dec 2026). No pypdf here: the
suggester reads these names too.

    `<layer> · <width> pt`          a stroked path: its CAD layer (pdf.read.short_layer) and its width through the transform,
                                    to 0.05 pt ('0.7', '0.35', '0.1', '0' for a hairline)
    `<layer> · <width> pt dashed`   the same, drawn with a dash pattern
    `<layer> · fill`                a path only filled (a column's or a wall's solid poche)
    `<layer>`                       texts (room names, tags), which have no width
A path outside every PDF layer takes the layer `PDF`. Characters a DXF layer name cannot hold become `_`.
"""
from __future__ import annotations

import re

SEP = ' · '
NO_LAYER = 'PDF'
WIDTH_STEP = 0.05
_BAD = re.compile(r'[<>/\\":;?*|=`\x00-\x1f\x7f]')
_SPLIT = re.compile(r'^(?P<base>.*) · (?:(?P<w>[0-9]+(?:\.[0-9]+)?) pt(?P<dashed> dashed)?|(?P<fill>fill))$')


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
