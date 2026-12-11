"""`knownFamilies` (docs/fv/FV-DESIGN.md FV-2.7; work order M1a): each furniture family of every project's latest version, with
its kind and how many boxes carry it, for the import's family proposal. Computed on request and read only: model.json's
`furniture` as built (the saved edits of a version are not applied), families compared in the one family form.

A family seen with more than one kind (two projects' settings differ) takes its most frequent kind (ties: the kind that sorts
first) and its most frequent spelling. One version's tally is kept by the model's sha1 (the version.json's `modelSha1`), so a
second request reads no model.json that did not change.
"""
from __future__ import annotations

import logging
from collections import Counter
from typing import Any

from .. import views
from ..models import KnownFamily
from ..store.base import NotFound, Store, StoreError
from .rules import family_form

log = logging.getLogger('walkthrough_api.library')

#: form -> (count, spellings, kinds) per model sha1; bounded
_Tally = dict[str, tuple[int, Counter[str], Counter[str]]]
_TALLIES: dict[str, _Tally] = {}
_TALLIES_MAX = 64


def _tally(model: Any) -> _Tally:
    out: dict[str, tuple[int, Counter[str], Counter[str]]] = {}
    pieces = model.get('furniture') if isinstance(model, dict) else None
    for piece in pieces if isinstance(pieces, list) else []:
        if not isinstance(piece, dict):
            continue
        family, kind = piece.get('family'), piece.get('kind')
        if not isinstance(family, str) or not family.strip() or not isinstance(kind, str):
            continue
        form = family_form(family)
        count, spellings, kinds = out.get(form) or (0, Counter(), Counter())
        spellings[family] += 1
        kinds[kind] += 1
        out[form] = (count + 1, spellings, kinds)
    return out


def _version_tally(store: Store, project_id: str, version: int) -> _Tally | None:
    v = store.get_version(project_id, version)
    if not views.has_furniture(v):
        return None
    hit = _TALLIES.get(v.model_sha1)
    if hit is None:
        hit = _tally(views.model_of(store, v))
        if len(_TALLIES) >= _TALLIES_MAX:
            _TALLIES.clear()
        _TALLIES[v.model_sha1] = hit
    return hit


def known_families(store: Store) -> list[KnownFamily]:
    """The families of every project's latest version: most boxes first, then by name. A project whose files are broken or
    that has no furniture adds none (and never fails the library's list)."""
    total: dict[str, tuple[int, Counter[str], Counter[str]]] = {}
    for project in store.list_projects():
        if project.latest_version not in project.versions:
            continue
        try:
            tally = _version_tally(store, project.id, project.latest_version)
        except (NotFound, StoreError) as exc:
            log.warning('knownFamilies: %s v%s left out: %s', project.id, project.latest_version, exc)
            continue
        for form, (count, spellings, kinds) in (tally or {}).items():
            n, sp, kd = total.get(form) or (0, Counter(), Counter())
            total[form] = (n + count, sp + spellings, kd + kinds)
    out = [KnownFamily(family=min(sp, key=lambda s: (-sp[s], s)), kind=min(kd, key=lambda k: (-kd[k], k)), count=n)
           for n, sp, kd in total.values()]
    out.sort(key=lambda k: (-k.count, k.family.lower(), k.family))
    return out
