"""The chosen pages of a PDF as one DXF in real millimetres (step FV, FV-6 point 3; the main session, 14 Dec 2026).

    write_dxf(reader, pages, scale, out) -> {'entities', 'layers', 'texts', 'pages': [{n, x0, width, height}]}

* **Units**: millimetres ($INSUNITS 4): a page point is 25.4 / 72 mm of paper, times the scale's denominator (1:100: 1 pt
  = 35.28 mm).
* **Where each page goes** (`place.py`, the rule the proposal's floor boxes use too): page n's lower left at x = the
  widths of ALL the document's earlier pages, each followed by a 50 mm paper gap (5 m at 1:100), y = 0. A page keeps its
  place whichever pages are chosen, so ticking another page moves no floor's area box; and every position is paper x
  scale, so a scale change is a plain rescale of the sheet.
* **What is written**: a subpath of two points as a LINE, longer ones as an LWPOLYLINE (closed when the PDF closed it), on
  the layer `layers.path_layer`; a text as TEXT (its start, height, angle) on its CAD layer. Paths painted only with `n`
  (clipping) were never read. A PICTURE page (step PI) is the picture reader's walls, floors, furniture and line-work
  on the layers PICTURE-WALL / -AREA / -FURNITURE / -LINES (`picture_page.write`).
R2010 (UTF-8 names and texts); ezdxf (pinned) writes it.
"""
from __future__ import annotations

import time
from pathlib import Path
from typing import Any

import ezdxf

from . import layers as L
from .place import GAP_PT, MM_PER_PT, origins  # noqa: F401 (GAP_PT and MM_PER_PT: this module's names before place.py)
from .read import page_size, read_page, short_layer

TEXT_CHARS = 250


def page_origins(reader: Any) -> list[float]:
    """x of each page's lower left in page points (index 0 = page 1): place.origins of the pages' shown widths."""
    return origins([page_size(page)[0] for page in reader.pages])


def write_dxf(reader: Any, pages: list[int], scale: int, out: Path,
              pictures: dict[int, Any] | None = None) -> dict[str, Any]:
    """`pictures` (step PI): {page number: picture_page.PicturePage, read} of the PICTURE pages among `pages`, written on
    the four PICTURE layers (picture_page.write) at the page's place instead of its (absent) paths and texts."""
    t0 = time.time()
    k = MM_PER_PT * scale
    origins = page_origins(reader)
    doc = ezdxf.new('R2010', setup=False)
    doc.header['$INSUNITS'] = 4
    doc.header['$MEASUREMENT'] = 1
    msp = doc.modelspace()
    made: set[str] = set()
    counts = {'entities': 0, 'texts': 0}
    placed = []

    def layer(name: str) -> str:
        if name not in made:
            if name not in doc.layers:
                doc.layers.add(name)
            made.add(name)
        return name

    picture_counts: dict[int, dict[str, int]] = {}
    for n in pages:
        if pictures and n in pictures:
            from .picture_page import write as write_picture  # noqa: PLC0415 - numpy, shapely: for picture pages only
            x0 = origins[n - 1]
            w, h = page_size(reader.pages[n - 1])
            placed.append({'n': n, 'x0': round(x0 * k, 1), 'width': round(w * k, 1), 'height': round(h * k, 1)})
            got = write_picture(msp, pictures[n], x0, k, layer)
            counts['entities'] += got['entities']
            picture_counts[n] = got
            continue
        p = read_page(reader, n, keep=True)
        x0 = origins[n - 1]
        placed.append({'n': n, 'x0': round(x0 * k, 1), 'width': round(p.size[0] * k, 1), 'height': round(p.size[1] * k, 1)})
        for path in p.paths:
            name = layer(L.path_layer(short_layer(path.layer) or L.NO_LAYER, path.width, path.dashed))
            attrs = {'layer': name}
            for pts, closed in path.subpaths:
                mm = [((x + x0) * k, y * k) for x, y in pts]
                if len(mm) == 2 and not closed:
                    msp.add_line(mm[0], mm[1], dxfattribs=attrs)
                else:
                    if closed and len(mm) > 2 and mm[0] == mm[-1]:
                        mm = mm[:-1]
                    msp.add_lwpolyline(mm, close=closed, dxfattribs=attrs)
                counts['entities'] += 1
        for t in p.texts:
            name = layer(L.clean(short_layer(t.layer) or L.NO_LAYER))
            msp.add_text(t.text[:TEXT_CHARS], height=max(t.height * k, 1.0), rotation=t.angle,
                         dxfattribs={'layer': name, 'insert': ((t.x + x0) * k, t.y * k)})
            counts['entities'] += 1
            counts['texts'] += 1
    out.parent.mkdir(parents=True, exist_ok=True)
    doc.saveas(out)
    return {**counts, 'layers': len(made), 'pages': placed, 'seconds': round(time.time() - t0, 2),
            'pictures': picture_counts}
