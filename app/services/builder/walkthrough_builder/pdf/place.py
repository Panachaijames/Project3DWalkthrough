"""Where each page of a PDF goes on the sheet (step FV, FV-6 point 3; the main session, 14 Dec 2026): one rule, used by the
DXF writer (`dxf.py`) and by the proposal's floor boxes (`walkthrough_builder/propose.py`), so the two always agree.

* page n's lower left at x = the widths of ALL the document's earlier pages, each followed by a 50 mm paper gap, y = 0;
  its upper right at (x + its width, its height): the page as shown (its /Rotate applied, `read.page_size`);
* millimetres: a page point is 25.4 / 72 mm of paper, times the scale's denominator (1:100: 1 pt = 35.28 mm).
A page keeps its place whichever pages are chosen; every position is paper x scale, so a scale change is a plain factor.
"""
from __future__ import annotations

from collections.abc import Sequence

MM_PER_PT = 25.4 / 72.0
GAP_PT = 50.0 / MM_PER_PT                    # 50 mm of paper between pages


def origins(widths: Sequence[float]) -> list[float]:
    """x of each page's lower left in page points (index 0 = page 1), from every page's shown width in points."""
    out, x = [], 0.0
    for w in widths:
        out.append(x)
        x += float(w) + GAP_PT
    return out


def page_boxes(sizes: Sequence[Sequence[float]], pages: Sequence[int], scale: float) -> list[list[float]]:
    """[x0, y0, x1, y1] in millimetres of each of `pages` (1-based, in the order given), from every page's shown size
    [width, height] in points."""
    k = MM_PER_PT * float(scale)
    xs = origins([s[0] for s in sizes])
    out = []
    for n in pages:
        w, h = sizes[n - 1]
        out.append([xs[n - 1] * k, 0.0, (xs[n - 1] + float(w)) * k, float(h) * k])
    return out
