"""A build's settings before and at the settings proposal (docs/upload/DESIGN.md U-3.3, U-7.4, U-9.6, U-10.4).

* **Revision 0** (createBuild): the project's names (meta.json), its office and naming (project-settings.json, else
  derived), sources with `units: null`, no floors and no layers, the defaults of U-10.4; or, for a build `from` a
  version or another build, that recipe with the new build's sources (a file the recipe had keeps its units) and its
  floors re-pointed by file name (same name -> same floor; a floor whose file is gone keeps its old source, and the
  Floors step shows it has none). Revision-0 settings exist only on the server.
* **Adoption** (once, when the first prepare is done and validated; under the build's lock): the worker's
  proposed-settings.json with the project's names, office and naming and the pinned offset; for a project with no
  project-settings.json and no project-data.json (the four seeded ones) its latest version gives the naming (photoName,
  maxPrefix from model.json; maxFileName = its .ms download's name), the floor keys and names in model order, and the
  offset (`model.offset`). A recipe build keeps its recipe, takes the units the reads used for the files that had none,
  and adds the proposal's role for every layer the recipe does not name.
* **Units change** (putBuildSettings): everything of that source in sheet metres is rescaled by newFactor / oldFactor
  about the sheet origin: its floors' boxes and pads, alignment points on its sheet, and the opening, outline-edge,
  closing, room and stair fixes of its floors (set-aside keys need nothing); since the door finder's second round also
  its added openings, and each room fix's memory `of` (its centre times the ratio, its area times the ratio squared).

**Which rules a new draft gets** (the rooms milestone, docs/rooms/DESIGN.md R-1.2, R-1.3; step R5). A settings document
without the three keys `options.slabs / ceilings / stairs` means the OLD rules (models_upload.OLD_RULES: the pydantic
defaults fill them, and they are written out at the next save). Every NEW draft gets the NEW rules (NEW_RULES):
* a draft with no recipe (a new project, or a project with no saved recipe: the four seeded ones): revision 0 has them
  (OPTIONS), and `adopt` writes them over the proposal's;
* a draft from a saved version's recipe or another build's settings whose FILE was written before the milestone (its
  raw JSON has none of the three keys: `carries_rules`): `recipe_settings(..., new_rules=True)` writes them into
  revision 0, which `adopt` keeps. createBuild holds the raw file before the defaults are filled in, and is the one
  place that looks;
* a recipe that carries the keys, old or new or any legal mix, is kept as it is (a project put back to the earlier way
  stays there).
Saved versions never change; switching a draft to the earlier way is a settings save with OLD_RULES.

**Which door finder a new draft gets** (the door finder's second round, docs/doors/DESIGN.md DR-3.1.2; step O2). The
finder is a pair of its own, `options.openings` (OLD_FINDER 'v1', NEW_FINDER 'v2'; missing or null: the first finder,
v1), with its own carry rule, read like the rules from the recipe's file AS STORED (`finder_for`):
* a draft with no recipe gets NEW_RULES + NEW_FINDER (OPTIONS at revision 0, and `adopt` writes both over the
  proposal's);
* a recipe written before the rooms milestone (none of the three rule keys) gets NEW_RULES + NEW_FINDER;
* a recipe that carries the rule keys but names no finder (absent or null) gets NEW_FINDER when its slabs are
  'network', and OLD_FINDER, 'v1' written, when they are 'closed-rooms' (a project put back to the earlier way stays
  on the first finder too, C2-2);
* a recipe that names 'v1' or 'v2' keeps it.
An open draft is never rewritten: with no key it builds v1 until staff choose door finder 2 (a settings save). The
declared layers `wallsWithFurniture` (DR-3.7) are carried as far as they are still wall-role layers of the new draft.

**Whether a new draft reads the light fittings** (step FV, FV-3.7, docs/contract-issues/FV5.md part 2 decision 4; M6a). The
option `options.lights` ('read', or None: none are read) is the third pair, NEW_LIGHTS. Every new draft gets it: a draft with
no recipe (OPTIONS at revision 0, and `adopt` writes it over the proposal's), and a draft from a recipe that has no `lights`
key (`recipe_settings`; a settings document leaves a None `lights` out, so "no key" is also a recipe that never read them).
A recipe that names 'read' keeps it. There is no Floors-step control. Saved versions, open drafts and the goldens are never
rewritten: a settings document with no key reads none (OLD_LIGHTS) until a save names 'read'.
"""
from __future__ import annotations

import copy
import re
from dataclasses import dataclass
from typing import Any

from .. import views
from ..models_upload import NEW_FINDER, NEW_LIGHTS, NEW_RULES, OLD_FINDER, OLD_RULES
from ..store.base import NotFound, SourceRecord, Store
from . import naming as names

#: Metres per drawing unit (U-7.4).
FACTORS = {'mm': 0.001, 'cm': 0.01, 'm': 1.0, 'in': 0.0254, 'ft': 0.3048}
DEFAULTS = {'doorHead': 2.1, 'windowSill': 0.9, 'windowHead': 2.1, 'railingHeight': 1.1, 'slabThickness': 0.25,
            'singleLineHeight': 1.0}
FURNITURE = {'heights': {}, 'bases': {}, 'words': {}, 'skip': [], 'minSize': 0.08, 'minDepth': None, 'looseLayers': [],
             'pieceLayer': 'insert'}
#: The options of a draft with no recipe. Since the rooms milestone they differ on purpose from the builder's own
#: (build/settings.py fills the OLD rules for a missing key): every new draft gets the NEW rules (R-1.2, R-1.3), and
#: since the door finder's second round door finder 2 (NEW_FINDER, DR-3.1.2), and since step FV the light fittings read
#: (NEW_LIGHTS, FV-3.7).
OPTIONS = {'revitWallTypes': 'auto', 'parapets': 'auto', 'objectClosures': True, 'liftShafts': True, 'plinth': 'auto',
           'outlineWalls': 'off', 'offset': 'auto', **NEW_RULES, **NEW_FINDER, **NEW_LIGHTS}
#: The three option keys of the rooms milestone (a recipe "carries the keys" when its raw file has any of them).
RULE_KEYS = tuple(NEW_RULES)
_PHOTO = re.compile(r'[A-Za-z0-9_.-]{1,64}')
_PREFIX = re.compile(r'[A-Z]{2,4}')
_MS = re.compile(r'[A-Za-z0-9_.-]{1,60}\.ms')
_KEY = re.compile(r'[A-Za-z0-9_]{1,32}')


@dataclass
class ProjectFrame:
    """What the project gives a new build: its office, naming and pinned offset; `latest_model` is the latest version's
    model when the project has no settings of its own (U-3.3: the floor keys and names come from it)."""
    office: str | None
    naming: dict[str, str]
    offset: list[float] | None
    latest_model: dict[str, Any] | None


def project_frame(store: Store, project_id: str) -> ProjectFrame:
    meta = store.get_project(project_id)
    derived = names.naming(meta.name, meta.short_name)
    ps = store.project_settings(project_id)
    if ps is not None:
        return ProjectFrame(ps.office, {'photoName': ps.naming.photo_name, 'maxPrefix': ps.naming.max_prefix,
                                        'maxFileName': ps.naming.max_file_name},
                            list(ps.offset) if ps.offset is not None else None, None)
    if meta.latest_version in meta.versions:
        v = store.get_version(project_id, meta.latest_version)
        model = views.model_of(store, v)
        offset = model.get('offset')
        pinned = [float(offset[0]), float(offset[1])] if isinstance(offset, list) and len(offset) == 2 else None
        if store.version_project_data(project_id, meta.latest_version) is None:
            photo, prefix, ms = model.get('photoName'), model.get('maxPrefix'), v.downloads.max_script
            return ProjectFrame(None, {
                'photoName': photo if isinstance(photo, str) and _PHOTO.fullmatch(photo) else derived['photoName'],
                'maxPrefix': prefix if isinstance(prefix, str) and _PREFIX.fullmatch(prefix) else derived['maxPrefix'],
                'maxFileName': ms if isinstance(ms, str) and _MS.fullmatch(ms) else derived['maxFileName'],
            }, pinned, model)
        return ProjectFrame(None, derived, pinned, None)
    return ProjectFrame(None, derived, None, None)


def _source(rec: SourceRecord, units: str | None = None, confirmed: bool = False) -> dict[str, Any]:
    return {'sha1': rec.sha1, 'name': rec.name, 'kind': rec.kind, 'units': units, 'unitsConfirmed': confirmed}


def fresh_settings(store: Store, project_id: str, sources: list[SourceRecord], frame: ProjectFrame) -> dict[str, Any]:
    """Revision-0 settings of a build with no recipe."""
    meta = store.get_project(project_id)
    return {
        'format': 'build-settings/1', 'office': frame.office,
        'project': {'name': meta.name, 'shortName': meta.short_name, 'projectNo': meta.project_no, **frame.naming,
                    'exportedFrom': None},
        'sources': [_source(r) for r in sources], 'layers': {}, 'floors': [], 'defaults': dict(DEFAULTS),
        'furniture': copy.deepcopy(FURNITURE), 'vocabulary': {},
        'options': {**OPTIONS, 'offset': frame.offset if frame.offset is not None else 'auto'},
        'fixes': {'setAside': [], 'openings': [], 'outlineEdges': []},
    }


def carries_rules(raw: Any) -> bool:
    """True when a settings document AS STORED (its raw JSON, before the defaults are filled in) names any of the three
    options of the rooms milestone: then its rules are kept as they are. A file written before the milestone names none
    of them (R-1.3)."""
    options = raw.get('options') if isinstance(raw, dict) else None
    return isinstance(options, dict) and any(k in options for k in RULE_KEYS)


def finder_for(raw: Any) -> dict[str, str]:
    """The door finder a new draft from a recipe gets (docs/doors/DESIGN.md DR-3.1.2), from the recipe's settings
    document AS STORED (its raw JSON, before the defaults are filled in, as for `carries_rules`):
    * `options.openings` 'v1' or 'v2' in the file: kept (whatever its rule keys);
    * absent or null in a file written before the rooms milestone (none of the three rule keys): NEW_FINDER, with the
      NEW rules;
    * absent or null with slabs 'network': NEW_FINDER;
    * absent or null with slabs 'closed-rooms' (put back to the earlier way; a missing slabs key is that old rule):
      OLD_FINDER, so 'v1' is written into the new draft (C2-2: the earlier way stays the earlier way)."""
    options = raw.get('options') if isinstance(raw, dict) else None
    options = options if isinstance(options, dict) else {}
    named = options.get('openings')
    if named in (OLD_FINDER['openings'], NEW_FINDER['openings']):
        return {'openings': named}
    if not carries_rules(raw):
        return dict(NEW_FINDER)
    return dict(NEW_FINDER) if options.get('slabs', OLD_RULES['slabs']) == NEW_RULES['slabs'] else dict(OLD_FINDER)


def declared_walls(settings: dict[str, Any]) -> list[str]:
    """The settings' `wallsWithFurniture` (DR-3.7) that are wall-role layers of their own `layers`, each once, in their
    order: what a new draft carries (a layer whose role is no longer wall is dropped, never refused there)."""
    layers = settings.get('layers') or {}
    return list(dict.fromkeys(n for n in settings.get('wallsWithFurniture') or [] if layers.get(n) == 'wall'))


def recipe_settings(recipe: dict[str, Any], sources: list[SourceRecord], frame: ProjectFrame,
                    new_rules: bool = False, finder: dict[str, str] | None = None) -> dict[str, Any]:
    """Revision-0 settings of a build from a version's or another build's recipe: the new sources, the floors re-pointed
    by file name, the pinned offset when the recipe leaves it to 'auto'; the NEW rules when the recipe's file was
    written before the rooms milestone (`new_rules`, from `carries_rules` on the raw file); the door finder `finder`
    (`finder_for` on the raw file; None: the recipe's own, as it is); the light fittings read (NEW_LIGHTS) unless the recipe
    already names 'read' (step FV, FV-3.7); and the recipe's declared layers that are still wall-role layers of the new
    draft (DR-3.7)."""
    s = copy.deepcopy(recipe)
    if s.get('options', {}).get('lights') is None:            # step FV (FV-3.7): no key (or null): the new draft reads them
        s['options'] = {**s.get('options', {}), **NEW_LIGHTS}
    if new_rules:
        s['options'] = {**s.get('options', {}), **NEW_RULES}
    if finder is not None:
        s['options'] = {**s.get('options', {}), **finder}
    if 'wallsWithFurniture' in s:
        s['wallsWithFurniture'] = declared_walls(s)
    old = {src['sha1']: src for src in recipe.get('sources', [])}
    new_by_name = {r.name: r.sha1 for r in sources}
    new = {r.sha1 for r in sources}
    s['sources'] = [_source(r, old[r.sha1]['units'], old[r.sha1]['unitsConfirmed']) if r.sha1 in old else _source(r)
                    for r in sources]
    for f in s.get('floors', []):
        if f['source'] in new:
            continue
        was = old.get(f['source'])
        if was is not None and was['name'] in new_by_name:
            f['source'] = new_by_name[was['name']]
    if frame.offset is not None and s.get('options', {}).get('offset') == 'auto':
        s['options']['offset'] = list(frame.offset)
    return s


def _unique_keys(floors: list[dict[str, Any]]) -> None:
    seen: set[str] = set()
    for f in floors:
        key = f['key']
        n = 2
        while key in seen:
            key = f'{f["key"][:28]}_{n}'
            n += 1
        f['key'] = key
        seen.add(key)


def _units_of(drawing: dict[str, Any] | None) -> tuple[str | None, bool]:
    units = (drawing or {}).get('units') or {}
    used = units.get('used')
    return (used if used in FACTORS else None), units.get('verdict') in ('agree', 'declared-only')


def adopt(current: dict[str, Any], proposal: dict[str, Any], from_kind: str, frame: ProjectFrame,
          drawings: dict[str, dict[str, Any] | None]) -> dict[str, Any]:
    """The settings revision 1 of a build (see the module text). `current` = its revision-0 settings, `proposal` = the
    first prepare's proposed-settings.json, `drawings` = each source's drawing.json (for units the proposal lacks).
    A recipe build keeps its revision 0's rules and door finder (createBuild chose them); a build with no recipe gets
    the NEW rules, door finder 2 and the light fittings whatever the proposal says (a worker of before the rooms milestone,
    or the fake one, proposes no rule; one of before the door finder's second round proposes no finder; one of before step
    FV no lights)."""
    proposed = {src['sha1']: src for src in proposal.get('sources', [])}

    def units_for(src: dict[str, Any]) -> dict[str, Any]:
        if src.get('units') is not None:
            return src
        p = proposed.get(src['sha1'])
        if p is not None and p.get('units') is not None:
            out = {**src, 'units': p['units'], 'unitsConfirmed': bool(p.get('unitsConfirmed'))}
            if src.get('kind') == 'pdf' and isinstance(p.get('pdf'), dict) and not src.get('pdf'):
                out['pdf'] = copy.deepcopy(p['pdf'])          # step FV: the pages the first reading chose, unconfirmed
            return out
        used, confirmed = _units_of(drawings.get(src['sha1']))
        return {**src, 'units': used, 'unitsConfirmed': confirmed and used is not None}

    if from_kind != 'none':                                   # a recipe: it stays, the reads fill the gaps
        s = copy.deepcopy(current)
        s['sources'] = [units_for(src) for src in s['sources']]
        for name, role in proposal.get('layers', {}).items():
            s['layers'].setdefault(name, role)
        return s

    s = copy.deepcopy(proposal)
    s['project'] = {**proposal['project'], **{k: current['project'][k] for k in
                                              ('name', 'shortName', 'projectNo', 'photoName', 'maxPrefix', 'maxFileName')}}
    if current.get('office') is not None or frame.office is not None:
        s['office'] = current.get('office') or frame.office
    s['sources'] = [units_for({**src, 'units': None, 'unitsConfirmed': False}) for src in current['sources']]
    # every new draft: R-1.3; door finder 2, DR-3.1.2; the light fittings read, FV-3.7
    s['options'] = {**s['options'], **NEW_RULES, **NEW_FINDER, **NEW_LIGHTS}
    if frame.offset is not None:
        s['options']['offset'] = list(frame.offset)
    if frame.latest_model is not None:                        # a seeded project: its floor keys and names
        model_floors = frame.latest_model.get('floors') or []
        for f, mf in zip(s['floors'], model_floors, strict=False):
            if isinstance(mf.get('key'), str) and _KEY.fullmatch(mf['key']):
                f['key'], f['name'] = mf['key'], str(mf.get('name') or mf['key'])
        _unique_keys(s['floors'])
    return s


# ---------------------------------------------------------------------------------------------------- units change
def units_changes(old: dict[str, Any], new: dict[str, Any]) -> list[tuple[str, str, str]]:
    """(sha1, old units, new units) of every source whose units a save changes (old ones known)."""
    before = {src['sha1']: src.get('units') for src in old.get('sources', [])}
    out = []
    for src in new.get('sources', []):
        was = before.get(src['sha1'])
        now = src.get('units')
        if was is not None and now is not None and was != now:
            out.append((src['sha1'], was, now))
    return out


def _pdf_key(pdf: Any) -> tuple[tuple[int, ...], float] | None:
    if not isinstance(pdf, dict):
        return None
    return tuple(sorted({int(n) for n in pdf.get('pages') or []})), float(pdf.get('scale') or 0)


def pdf_changes(old: dict[str, Any], new: dict[str, Any]) -> list[tuple[str, dict[str, Any] | None, dict[str, Any]]]:
    """Step FV (FV-6): (sha1, old pdf, new pdf) of every PDF source whose pages or scale a save changes: it is read again,
    and a new scale rescales its sheet like a units change (a page's place is paper x scale, pdf/dxf.py)."""
    before = {src['sha1']: src.get('pdf') for src in old.get('sources', [])}
    out = []
    for src in new.get('sources', []):
        now = src.get('pdf')
        if src.get('kind') == 'pdf' and isinstance(now, dict) and _pdf_key(now) != _pdf_key(before.get(src['sha1'])):
            out.append((src['sha1'], before.get(src['sha1']), now))
    return out


def _scale(point: list[float], r: float) -> list[float]:
    return [point[0] * r, point[1] * r]


def rescale(settings: dict[str, Any], sha1: str, ratio: float) -> None:
    """Everything of source `sha1` in sheet metres times `ratio`, about the sheet origin (in place); a room fix's memory
    `of` (DR-3.5.7): its centre times `ratio`, its area times `ratio` squared."""
    floors = settings.get('floors', [])
    keys = {f['key'] for f in floors if f['source'] == sha1}
    first_on_it = bool(floors) and floors[0]['source'] == sha1
    for f in floors:
        if f['source'] == sha1 and f['area'].get('kind') == 'box':
            f['area']['bbox'] = [v * ratio for v in f['area']['bbox']]
            f['area']['pad'] = f['area']['pad'] * ratio
        if f['align'].get('method') == 'points':
            pairs = f['align']['pairs']
            for pair in pairs:
                if first_on_it:
                    pair[0] = _scale(pair[0], ratio)
                if f['source'] == sha1:
                    pair[1] = _scale(pair[1], ratio)
    fixes = settings.get('fixes', {})
    # the door finder's second round adds the added openings (DR-3.2.6), segments like the opening fixes
    for group in ('openings', 'outlineEdges', 'closings', 'addedOpenings'):
        for fix in fixes.get(group, []):
            if fix['floor'] in keys:
                fix['a'], fix['b'] = _scale(fix['a'], ratio), _scale(fix['b'], ratio)
    # the rooms milestone's room and stair fixes are points too (R-6.3: "a units change rescales the points")
    for fix in fixes.get('rooms', []):
        if fix['floor'] in keys:
            fix['at'] = _scale(fix['at'], ratio)
            of = fix.get('of')
            if of is not None:                                # L: what the fix was made for, in the same sheet metres
                fix['of'] = {**of, 'area': of['area'] * ratio * ratio, 'c': _scale(of['c'], ratio)}
    for fix in fixes.get('stairs', []):
        if fix['floor'] in keys:
            fix['at'] = _scale(fix['at'], ratio)
            if fix.get('bottom') is not None:
                fix['bottom'] = _scale(fix['bottom'], ratio)


def source_records(store: Store, project_id: str, sha1s: list[str]) -> list[SourceRecord]:
    out = []
    for sha1 in sha1s:
        try:
            out.append(store.get_source(project_id, sha1))
        except NotFound:
            raise NotFound('source_not_found', f'project {project_id!r} has no uploaded file {sha1}') from None
    return out
