"""The finishes an offline file carries (step FV, docs/fv/FV-DESIGN.md FV-3.8 "Offline"; the main session, 14 Dec 2026).

A version whose record has finishes on (fv_scene.live_finishes) and whose model has rooms carries, beside the record:

    "library"    its "materials" and "nameRules" members (offline_models.payload_parts writes the key): the finishes the
                 rooms SHOW, by the matching of finish-match.cases.json (fv_finishes.match_finishes, the viewer's rules), as
                 the viewer reads them (contracts.ts LibraryMaterialView: key, name, colour, roughness, texture with its photo
                 as a data: URL and its real size), in the library's order; and the library's name rules as they stand (the
                 viewer matches again with them; a rule naming a finish the file leaves out names one no room shows). A
                 texture whose blob is not stored is left out (the finish shows its colour).
    "surfaces"   the version's finish surfaces (surfaces.surfaces_of, the getFinishSurfaces answer).

A record whose light is Night carries the surfaces too, without finishes: the night lamps stand at the rooms' key points
(scene/light.ts) and a client should see the night the staff saw (the main session's reading of FV-3.8, which names only
"when finishes are on").

Nothing of this is written for a version without finishes and without a night light, so its file keeps today's bytes.
"""
from __future__ import annotations

import base64
from collections.abc import Mapping
from typing import Any

from . import fv_finishes, fv_scene, surfaces
from .library import finishes as library_finishes
from .store.base import NotFound, Store


def _record_member(record: Any, key: str) -> Any:
    return record.get(key) if isinstance(record, Mapping) else None


def _library_lists(store: Store) -> tuple[list[Any], list[Any]]:
    """(finishes, name rules) as every reader takes them (library/finishes.py effective_lists): the seeded ones while no
    index is saved, or for a store without a library side."""
    read = getattr(store, 'read_library', None)
    saved = read() if callable(read) else None
    _, materials, rules = library_finishes.effective_lists(saved)
    return materials, rules


def _texture(store: Store, texture: Any) -> dict[str, Any] | None:
    if not isinstance(texture, Mapping) or not isinstance(texture.get('sha1'), str):
        return None
    media = texture.get('mediaType')
    if media not in ('image/jpeg', 'image/png'):
        return None
    try:
        data = store.library_blob_bytes(texture['sha1'])  # type: ignore[attr-defined]
    except (NotFound, AttributeError):
        return None
    return {'url': f'data:{media};base64,{base64.b64encode(data).decode("ascii")}',
            'width': texture.get('width'), 'height': texture.get('height')}


def parts(store: Store, model: Mapping[str, Any], record: Any) -> tuple[list[dict[str, Any]], list[dict[str, Any]],
                                                                        dict[str, Any] | None]:
    """(materials, name rules, surfaces) for a version's offline payload: ([], [], None) when it needs none."""
    finishes = fv_scene.live_finishes(_record_member(record, 'finishes'))
    light = fv_scene.live_light(_record_member(record, 'light'))
    night = light is not None and light.get('mode') == 'night'
    if (finishes is None and not night) or not model.get('spaces'):
        return [], [], None
    found = surfaces.surfaces_of(model)
    if not found.get('rooms'):
        return [], [], None
    if finishes is None:
        return [], [], found                                          # the night lamps only
    materials, rules = _library_lists(store)
    known = {m['key'] for m in materials if isinstance(m, Mapping) and isinstance(m.get('key'), str)}
    matched = fv_finishes.match_finishes(found['rooms'], model.get('offset') or (0, 0), rules, finishes, known)
    used = {k for shows in matched['rooms'].values() for k in shows.values() if k} | set(matched['faces'].values())
    views: list[dict[str, Any]] = []
    for m in materials:
        if not isinstance(m, Mapping) or m.get('key') not in used:
            continue
        view: dict[str, Any] = {'key': m['key'], 'name': m.get('name'), 'colour': m.get('colour'),
                                'roughness': m.get('roughness')}
        tex = _texture(store, m.get('texture'))
        if tex is not None:
            view['texture'] = tex
        views.append(view)
    if not views:
        return [], [], found
    names = [{k: r[k] for k in ('words', 'floor', 'walls', 'ceiling') if k in r} for r in rules if isinstance(r, Mapping)]
    return views, names, found
