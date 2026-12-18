"""Which pages of a PDF look like plans, and at what scale (step FV, FV-6 point 2; the main session, 14 Dec 2026).

    room_names(page) -> [name, ...]                 the room-name texts of one read page (kept in the scan's cache)
    propose_pages(infos, names) -> (page numbers, scale)

The first reading needs pages to read before staff have ticked any (the Files step then shows the proposal unconfirmed,
as it shows units the reader guessed). The rule, on the scan's texts:

1. a plan names its rooms: the pages with room-name texts (texts of two letters or more, not tags, on a layer the
   suggester would call room names: `*-IDEN`, `*ROOM*NAME*`, `*RNAME*`, `A-TEXT`, `*AREA*`, but grid labels);
2. a page whose room names repeat an earlier chosen page's exactly (the same plan again: an area summary, a finishes
   plan) is left out;
3. no page names rooms: the busiest page whose scale text is between 1:50 and 1:200; else the first PICTURE page (step PI,
   18 Dec 2026: a page the scan titles `Picture <W> × <H> px` with no paths, `is_picture`), so a file with no vector plan
   page proposes its picture; else the busiest page.
The scale: the one most of the chosen pages' texts say, else 1:100 (a picture page's comes from its furniture, convert.py).
"""
from __future__ import annotations

import fnmatch
import re
from collections import Counter
from collections.abc import Sequence
from typing import Any

from .read import Page, short_layer

ROOM_LAYERS = ('*-IDEN', '*ROOM*NAME*', '*RNAME*', 'A-TEXT', '*AREA*')
_TAG = re.compile(r'^[A-Z]{1,3}[-.]?\d{1,3}[A-Z]?$', re.I)
DEFAULT_SCALE = 100
PLAN_SCALES = (50, 200)


def room_names(page: Page) -> list[str]:
    out = []
    for t in page.texts:
        layer = short_layer(t.layer).upper()
        if 'GRID' in layer or 'AXIS' in layer or not any(fnmatch.fnmatchcase(layer, p) for p in ROOM_LAYERS):
            continue
        if sum(1 for ch in t.text if ch.isalpha()) >= 2 and not _TAG.match(t.text):
            out.append(t.text.upper())
    return out


PICTURE_TITLE = re.compile('^Picture ([0-9]+) \u00d7 ([0-9]+) px$')


def is_picture(info: dict[str, Any]) -> bool:
    """Step PI: a page the scan listed as a picture (read.page_info): its title alone marks it, with no paths (the staff
    app's `pictureOf` reads it the same way)."""
    return info.get('paths') == 0 and isinstance(info.get('title'), str) and bool(PICTURE_TITLE.match(info['title']))


def _scale(info: dict[str, Any]) -> int | None:
    s = info.get('scaleText')
    return int(s.split(':')[1]) if isinstance(s, str) and ':' in s else None


def propose_pages(infos: Sequence[dict[str, Any]], names_of: Sequence[Sequence[str]]) -> tuple[list[int], int]:
    chosen: list[int] = []
    seen: list[tuple[str, ...]] = []
    for info, page_names in zip(infos, names_of, strict=True):
        names = tuple(sorted(page_names))
        if len(names) < 2 or names in seen:
            continue
        seen.append(names)
        chosen.append(info['n'])
    if not chosen and infos:
        planlike = [i for i in infos if (s := _scale(i)) is not None and PLAN_SCALES[0] <= s <= PLAN_SCALES[1]]
        pictures = [i for i in infos if is_picture(i)]
        if planlike or not pictures:
            best = max(planlike or list(infos), key=lambda i: (i['paths'], -i['n']))
        else:
            best = min(pictures, key=lambda i: i['n'])
        chosen = [best['n']]
    said = Counter(s for i in infos if i['n'] in chosen and (s := _scale(i)) is not None)
    scale = max(said.items(), key=lambda kv: (kv[1], -kv[0]))[0] if said else DEFAULT_SCALE
    return chosen, scale
