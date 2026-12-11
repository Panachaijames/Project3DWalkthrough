"""API models (DESIGN.md 10.3). JSON is camelCase; Python fields are snake_case.

Frozen at the scaffold: a change here changes `apps/web/openapi.json` and the generated client (DESIGN.md 10.1, 18.0).
All URLs in responses are root-relative (`/api/...`); the web app never builds API paths itself.

Step BX (deleting one furniture box, 16 Nov 2026; docs/boxes/DESIGN.md 3.2, docs/contract-issues/BX.md), additive and
authorised by the main session: `PieceEdit`, `HeightOverrides.piece_edits`, `HeightsUpdate.piece_edits`, and
`VersionDetail.carried_edits` (`CarriedEdits`, present only when deleted boxes of the previous version did not carry
over). Fixes after the review (17 Nov 2026), additive: `CarriedEdits.boxes` (`NotCarriedBox`: which boxes, and why).

Step BE (box editing and the 3ds Max round trip, 24 Nov 2026; docs/boxes/BE-DESIGN.md BE-6, docs/contract-issues/BE0.md),
additive and authorised by the main session: `PiecePlace`, `KindEdit`, `AddedKind`, `AddedBox`, `MaxScene` (all
extra='forbid'); `PieceEdit.kind`, `.name`, `.place`; `HeightOverrides` and `HeightsUpdate` gain `kindEdits`,
`addedKinds`, `addedBoxes`, `lastAdded`, `maxScenes`; `NotCarriedBox.what`, `.edit`, `.candidate`; the route
readMaxSend's `MaxSendRequest`, `MaxSendAnswer` and its parts. Every optional member is left out of an answer when it is
None (`exclude_if`, as `NotCarriedBox.new_id`; `PieceEdit.removed` too), and the five new keys of `HeightOverrides` when
they are empty, so no answer carries a null or an empty key it did not carry before. The docstrings and descriptions of
the models that existed before stay as they were: they are the OpenAPI document's texts, which may only grow.

Step FV (the rest of the first working version, 10 Dec 2026; docs/fv/FV-DESIGN.md FV-8, docs/contract-issues/FV0.md),
additive and authorised by the main session: the record's six new members (`ModelChoices`, `Looks`, `Finishes` with
`RoomFinish` and `FaceFinish`, `LightSetting`, `LightKindEdit`, `SavedView`) on `HeightOverrides` (the version detail's
overrides and the saved-heights answer; left out when empty, as step BE) and on `HeightsUpdate` (None = keep); the company
library's models (`LibraryModel` ... `LibraryIndex`, the bodies and answers of the ten library routes) and the two version
answers `Placements` and `FinishSurfaces`. All extra='forbid', numbers strict, every optional member left out of an answer
when None. The text of `PiecePlace.rot` still says [0, 180): a description is an OpenAPI text, which may not change
(docs/contract-issues/FV0.md section 4); since 8 Dec 2026 (WO-4) the turn is kept in [0, 360), as contracts.ts says.

Step H1 (putting the staff app online, 10 Dec 2026; docs/hosting/HOSTING-PLAN.md, docs/contract-issues/H1.md), additive:
`SessionRequest`, `SessionState` (the sign-in routes) and `ShareState` (a version's client link). Nothing before changed.
"""
from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, StrictBool, StrictFloat, StrictInt
from pydantic.alias_generators import to_camel

SourceKind = Literal['cad', 'pictures']


class ApiModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True, serialize_by_alias=True)


class Health(ApiModel):
    status: Literal['ok']
    api_version: str
    projects: int = Field(description='Number of projects in the store.')


class FloorInfo(ApiModel):
    key: str = Field(description='Floor key, ^[A-Za-z0-9_]{1,32}$.')
    name: str
    level: float = Field(description='Level (m) of the floor top above the datum.')


class VersionCounts(ApiModel):
    floors: int
    parts: int
    openings: int
    furniture: int
    furniture_kinds: int
    rooms: int


class ProjectSummary(ApiModel):
    id: str = Field(description='Project id, ^[a-z0-9][a-z0-9-]{1,62}$.')
    name: str
    short_name: str
    project_no: str | None
    source_kind: SourceKind
    floors: list[FloorInfo] = Field(description='Floors of the latest version, lowest first.')
    furniture_count: int = Field(description='Furniture pieces in the latest version.')
    openings_count: int = Field(description='Openings in the latest version.')
    stamp: str = Field(description="The latest version's 12-hex model-data stamp.")
    latest_version: int
    version_count: int
    created_at: str = Field(description='ISO 8601 UTC.')
    updated_at: str = Field(description='ISO 8601 UTC.')
    thumbnail_url: str | None = Field(description="The latest version's top view, or null when it has none.")
    url: str = Field(description='/api/projects/<id>')


class VersionSummary(ApiModel):
    version: int
    label: str
    created_at: str = Field(description='ISO 8601 UTC.')
    stamp: str = Field(description='12-hex model-data stamp, shared with the 3ds Max script.')
    source_kind: SourceKind
    counts: VersionCounts
    has_stages: bool = Field(description='The version has build replay data.')
    has_max_script: bool
    has_furniture: bool
    url: str = Field(description='/api/projects/<id>/versions/<n>')


class ProjectDetail(ProjectSummary):
    versions: list[VersionSummary] = Field(description='Every version, oldest first.')


class AssetInfo(ApiModel):
    name: str = Field(description='File name, ^[A-Za-z0-9._-]+$.')
    role: Literal['plan-picture', 'thumbnail']
    floor: str | None = Field(description='The floor of a plan picture; null for the thumbnail.')
    media_type: str
    bytes: int
    sha1: str
    url: str


class DownloadInfo(ApiModel):
    url: str
    file_name: str
    media_type: str


class VersionUrls(ApiModel):
    model: str = Field(description='URL of model.json (BuiltModel v1).')
    stages: str | None = Field(description='URL of stages.json (ReplayData v1), or null when the version has no replay.')


class VersionDownloads(ApiModel):
    max_script: DownloadInfo | None
    furniture_csv: DownloadInfo | None
    offline_html: DownloadInfo


def _none(v: Any) -> bool:
    """exclude_if: an optional member that says nothing is left out of the answer (no nulls; step BE, BE-6)."""
    return v is None


def _empty(v: Any) -> bool:
    """exclude_if: one of the five keys of step BE is left out of the answer when it is empty (or None)."""
    return not v


class PiecePlace(ApiModel):
    """Where a furniture box stands instead of the model's place (step BE, docs/boxes/BE-DESIGN.md BE-3.2): drawing frame
    (model + offset, as the CSV's x_m / y_m), metres to the mm; rot in degrees to 0.01, in [0, 180) ([0, 90) when
    w - d < 1 mm); w >= d, each 0.01 - 30 m; floor only when it differs from the piece's own floor."""

    model_config = ConfigDict(extra='forbid')
    x: StrictFloat = Field(description='Centre x, metres, drawing frame.')
    y: StrictFloat = Field(description='Centre y, metres, drawing frame.')
    rot: StrictFloat = Field(description='Degrees from +x to the long side, [0, 180); [0, 90) for a square box.')
    w: StrictFloat = Field(description='Long side, metres (0.01 - 30), w >= d.')
    d: StrictFloat = Field(description='Short side, metres (0.01 - 30).')
    floor: str | None = Field(default=None, exclude_if=_none,
                              description="A floor key, only when it differs from the piece's own floor; absent otherwise.")


class PieceEdit(ApiModel):
    """One furniture piece's edit. Later steps add optional fields (re-kind, name, place); a field this server does not
    know is refused (422), never silently dropped."""

    model_config = ConfigDict(extra='forbid')
    removed: StrictBool | None = Field(default=None, exclude_if=_none,
                                       description="true: the box is deleted from this version's view, "
                                                   'furniture list, 3ds Max script and offline file')
    # step BE (BE-3.2), each left out of the answer when None
    kind: str | None = Field(default=None, exclude_if=_none,
                             description="Step BE: the box's kind instead of the model's (a model kind or an added kind); "
                                         'the id keeps its old kind part. Absent when unchanged.')
    name: str | None = Field(default=None, exclude_if=_none,
                             description="Step BE: staff's name for the box, 1 - 60 characters, no control characters "
                                         '(untrusted text). Absent when none.')
    place: PiecePlace | None = Field(default=None, exclude_if=_none,
                                     description="Step BE: where the box stands instead of the model's place. Absent when "
                                                 'it stands as drawn.')


class KindEdit(ApiModel):
    """A model kind's edit (step BE, BE-3.3): its label (1 - 40 characters) and colour ('#rrggbb', lower case, never the
    selection colour #ff2bd6), each absent when it is the model's."""

    model_config = ConfigDict(extra='forbid')
    label: str | None = Field(default=None, exclude_if=_none, description="The kind's label instead of the model's.")
    colour: str | None = Field(default=None, exclude_if=_none, description="The kind's colour instead of the model's, "
                                                                           '#rrggbb.')


class AddedKind(ApiModel):
    """A kind the model does not have (step BE, BE-3.4): the shape of the model's furniture kind without its count. key
    'custom-<n>' or a built-in kind the model does not use; height 10 - 5000 and base 0 - 5000 in whole mm."""

    model_config = ConfigDict(extra='forbid')
    key: str
    label: str = Field(description='1 - 40 characters.')
    colour: str = Field(description='#rrggbb, lower case.')
    height: StrictInt = Field(description='Whole mm, 10 - 5000 (a typed height goes in heights like any other).')
    base: StrictInt = Field(description='Whole mm, 0 - 5000.')
    on_top: StrictBool
    support: StrictBool
    blocks: StrictBool


class AddedBox(ApiModel):
    """A furniture box that is not in the drawing (step BE, BE-3.5), in the order added. Place fields as PiecePlace's
    (drawing frame)."""

    model_config = ConfigDict(extra='forbid')
    id: str = Field(description="'<floor>-<kind at creation>-<n>', n above 900; kept when its kind changes.")
    floor: str
    kind: str = Field(description='A model kind or an added kind.')
    x: StrictFloat
    y: StrictFloat
    rot: StrictFloat
    w: StrictFloat
    d: StrictFloat
    name: str | None = Field(default=None, exclude_if=_none, description="Staff's name, as PieceEdit's.")
    family: str | None = Field(default=None, exclude_if=_none,
                               description='The family of the box it was copied from in 3ds Max.')
    copy_of: str | None = Field(default=None, exclude_if=_none,
                                description='The id of the box it was copied from in 3ds Max.')
    by: Literal['app', 'max'] = Field(description="Where it was added: 'app' (the staff app) or 'max' (a 3ds Max file).")
    max_key: str | None = Field(default=None, exclude_if=_none,
                                description="'<scene key>-<n>': the key 3ds Max holds for a box made or copied there.")


class MaxScene(ApiModel):
    """One 3ds Max scene whose Send was applied in this version (step BE, BE-3.6): the base the next Send from that scene
    is compared with. boxes: id (or key, for a box the scene made) -> [x, y, rot, w, d, floor] (drawing frame)."""

    model_config = ConfigDict(extra='forbid')
    sent: str = Field(description='ISO 8601 UTC: when the scene was sent.')
    boxes: dict[str, list[float | str]] = Field(description='Id or key -> [x, y, rot, w, d, floor]: every box the scene '
                                                            'had changed from its build or made.')
    gone: list[str] = Field(description='The built boxes the scene had deleted.')
    keys: dict[str, str] = Field(description="Each of the scene's keys -> the added box's id it became.")


Vec2 = tuple[StrictFloat, StrictFloat]
Vec3 = tuple[StrictFloat, StrictFloat, StrictFloat]


class ModelChoices(ApiModel):
    """Which model a furniture box shows instead of its coloured box (step FV, docs/fv/FV-DESIGN.md FV-2.5). A value is a
    library model's key ('m' + 12 hex) or 'box'. Resolution for a box, the first that applies: its own choice; its family's
    (this version); the library model whose families hold its family; its kind's; the box. Each map is left out when empty."""

    model_config = ConfigDict(extra='forbid')
    pieces: dict[str, str] | None = Field(default=None, exclude_if=_empty,
                                          description="Piece id (a model piece or an added box) -> model key or 'box'.")
    families: dict[str, str] | None = Field(default=None, exclude_if=_empty,
                                            description="Family form -> model key or 'box' (this version's choice).")
    kinds: dict[str, str] | None = Field(default=None, exclude_if=_empty,
                                         description="Effective kind key -> model key or 'box'.")
    flips: dict[str, Literal[True]] | None = Field(default=None, exclude_if=_empty,
                                                   description="Piece id -> true: its model is mirrored against the "
                                                               "automatic rule (x -> -x in the block's frame: left-right, "
                                                               'its front kept).')


class Looks(ApiModel):
    """A colour per kind of structure (step FV, FV-4): walls = wall, sill, parapet, low, builtin; glass = glass, pane;
    columns = column, post, mullion; lintels = lintel; slabs = slab, deck; railings = railing, balustrade; stairs = step,
    tread, landing. '#rrggbb', lower case, never the selection colour #ff2bd6; a group left out keeps the drawing's colour."""

    model_config = ConfigDict(extra='forbid')
    walls: str | None = Field(default=None, exclude_if=_none)
    glass: str | None = Field(default=None, exclude_if=_none)
    columns: str | None = Field(default=None, exclude_if=_none)
    lintels: str | None = Field(default=None, exclude_if=_none)
    slabs: str | None = Field(default=None, exclude_if=_none)
    railings: str | None = Field(default=None, exclude_if=_none)
    stairs: str | None = Field(default=None, exclude_if=_none)


class RoomFinish(ApiModel):
    """A room's own finishes (step FV, FV-3.4), found again in a new version by `at`: a point inside the room, drawing
    frame, to the mm. A finish is a key of the library's materials; a member left out is "as its name says"."""

    model_config = ConfigDict(extra='forbid')
    floor: str = Field(description='A floor key.')
    at: Vec2 = Field(description='A point inside the room, drawing frame (metres, to the mm).')
    floor_finish: str | None = Field(default=None, exclude_if=_none, description="The floor's finish (a material key).")
    wall_finish: str | None = Field(default=None, exclude_if=_none, description="The walls' finish (a material key).")
    ceiling_finish: str | None = Field(default=None, exclude_if=_none, description="The ceiling's finish (a material key).")


class FaceFinish(ApiModel):
    """A feature wall (step FV, FV-3.4): one wall face of a room, matched to the face within 5 cm whose normal is within 5
    degrees."""

    model_config = ConfigDict(extra='forbid')
    floor: str = Field(description='A floor key.')
    at: Vec2 = Field(description="The face's middle 3 mm into the room, drawing frame.")
    n: Vec2 = Field(description="The face's inward normal, to 0.001.")
    finish: str = Field(description='A material key.')


class Finishes(ApiModel):
    """Finishes per room (step FV, FV-3.4): on, with the rooms' and faces' own choices (at most 500 rooms, 1,000 faces)."""

    model_config = ConfigDict(extra='forbid')
    on: Literal[True]
    rooms: list[RoomFinish] | None = Field(default=None, exclude_if=_empty, description='Rooms with a choice of their own.')
    faces: list[FaceFinish] | None = Field(default=None, exclude_if=_empty, description='Feature walls.')


class LightSetting(ApiModel):
    """The light (step FV, FV-3.4, FV-3.6): mode day or night, north 0 - 359.99, hour 6 - 18 in quarters, the sun-shadows tick."""

    model_config = ConfigDict(extra='forbid')
    mode: Literal['day', 'night']
    north: StrictFloat = Field(description="The compass bearing of the drawing's up, degrees, 0 - 359.99.")
    hour: StrictFloat = Field(description='The hour of the day, 6 - 18 in quarters (Daylight only).')
    shadows: Literal[True] | None = Field(default=None, exclude_if=_none, description='The sun-shadows tick; absent: off.')


class LightKindEdit(ApiModel):
    """Staff's edit of one light-fitting kind (step FV, FV-3.4)."""

    model_config = ConfigDict(extra='forbid')
    label: str | None = Field(default=None, exclude_if=_none, description='1 - 40 characters.')
    colour: str | None = Field(default=None, exclude_if=_none, description='#rrggbb.')
    z: StrictFloat | None = Field(default=None, exclude_if=_none,
                                  description='mm: hanging below the ceiling, or above the floor for a wall light.')
    model: str | None = Field(default=None, exclude_if=_none, description="A library model's key.")


class SavedView(ApiModel):
    """A saved view (step FV, FV-5): the Camera tool's settings; at most 50, in tour order."""

    model_config = ConfigDict(extra='forbid')
    id: str = Field(description="'v<n>'.")
    name: str = Field(description='1 - 60 characters (untrusted text).')
    mode: Literal['orbit', 'walk', 'ghost']
    floor: str = Field(description='The floor walked or looked at (a floor key).')
    floors: str = Field(description="Which floors showed: 'all' or a floor key.")
    at: Vec3 = Field(description='The eye: x, y in the drawing frame, z above the view\'s floor level (metres).')
    yaw: StrictFloat
    pitch: StrictFloat
    target: Vec3 | None = Field(default=None, exclude_if=_none, description='The Orbit point, drawing frame.')
    lens: StrictFloat = Field(description='mm.')
    eye: StrictFloat | None = Field(default=None, exclude_if=_none, description='The eye height in Walk, metres.')
    straight: Literal[True] | None = Field(default=None, exclude_if=_none, description='The straight-verticals tick.')


class HeightOverrides(ApiModel):
    heights: dict[str, int] = Field(description="Furniture kind -> whole mm (10 - 5000), only kinds whose height differs from the model's.")
    piece_edits: dict[str, PieceEdit] = Field(default_factory=dict, description='Furniture piece id -> its edit; today '
                                                                                'only {removed: true}. Empty when none.')
    # step BE (BE-3.3 - 3.6): left out of the answer when empty, so an answer of before keeps its keys
    kind_edits: dict[str, KindEdit] = Field(default_factory=dict, exclude_if=_empty,
                                            description="Step BE: model kind -> its label and colour edit. Absent when "
                                                        'none.')
    added_kinds: list[AddedKind] = Field(default_factory=list, exclude_if=_empty,
                                         description='Step BE: kinds the model does not have, in legend order after the '
                                                     "model's. Absent when none.")
    added_boxes: list[AddedBox] = Field(default_factory=list, exclude_if=_empty,
                                        description='Step BE: boxes that are not in the drawing, in the order added. '
                                                    'Absent when none.')
    last_added: dict[str, int] = Field(default_factory=dict, exclude_if=_empty,
                                       description="Step BE: '<floor>-<kind>' (and 'custom') -> the highest number "
                                                   'handed out; never lower. Absent when none.')
    max_scenes: dict[str, MaxScene] = Field(default_factory=dict, exclude_if=_empty,
                                            description="Step BE: scene key -> what that 3ds Max scene held when its Send "
                                                        'was applied. Absent when none.')
    # step FV (FV-2.5, FV-3.4, FV-4, FV-5): left out of the answer when empty or off
    model_choices: ModelChoices | None = Field(default=None, exclude_if=_none,
                                               description='Step FV: which library model each furniture box shows. Absent '
                                                           'when none is chosen.')
    looks: Looks | None = Field(default=None, exclude_if=_none,
                                description="Step FV: a colour per kind of structure. Absent: the drawing's own colours.")
    finishes: Finishes | None = Field(default=None, exclude_if=_none,
                                      description="Step FV: finishes per room are on, with the rooms' and faces' own "
                                                  'choices. Absent: off.')
    light: LightSetting | None = Field(default=None, exclude_if=_none,
                                       description='Step FV: the light (day or night, north, hour, shadows). Absent: as built.')
    light_kind_edits: dict[str, LightKindEdit] = Field(default_factory=dict, exclude_if=_empty,
                                                       description='Step FV: light-fitting kind -> its label, colour, '
                                                                   'hanging height and model. Absent when none.')
    views: list[SavedView] = Field(default_factory=list, exclude_if=_empty,
                                   description='Step FV: the saved views, in tour order. Absent when none.')
    revision: int = Field(description='+1 per save; 0 when nothing was ever saved.')
    updated_at: str | None = Field(description='ISO 8601 UTC of the last save, or null.')


class NotCarriedBox(ApiModel):
    """One deleted furniture box of the earlier version that did not carry over (fix of 17 Nov 2026, additive)."""

    kind: str = Field(description="The kind's label as that version named it, e.g. 'Chair / stool'.")
    family: str = Field(description='The furniture family (drawing text).')
    floor: str = Field(description="The floor's name as that version named it, e.g. 'Level 2'.")
    reason: str = Field(description="Why it did not carry over, e.g. 'not found in the new drawing', 'its floor changed'.")
    new_id: str | None = Field(default=None, exclude_if=lambda v: v is None,
                               description="The box's id in this version when exactly one box of this version stands "
                                           'where it stood (it shows again there); absent otherwise.')
    # step BE (BE-4), each left out of the answer when None, so BX's rows answer as before
    what: list[Literal['kind', 'name', 'place', 'added']] | None = Field(
        default=None, exclude_if=_none,
        description="Step BE: which of the box's edits did not carry over ('kind', 'name', 'place'; 'added' for a box "
                    'added by hand); absent for a deleted box (as every row of before).')
    edit: dict[str, Any] | None = Field(
        default=None, exclude_if=_none,
        description="Step BE: the edit that did not carry over, as it was saved: the piece's entry (kind, name, place) or "
                    'the whole added box. Absent for a deleted box.')
    candidate: str | None = Field(
        default=None, exclude_if=_none,
        description="Step BE: the one box of this version of the same family within 1 m of the box's old place that no "
                    'carried edit claims: staff can apply the edit to it. Absent otherwise.')


class CarriedEdits(ApiModel):
    """How the deleted furniture boxes of an earlier version fared when this version was saved with the carry tick (from
    versions/<n>/source/carried-edits.json)."""

    from_: int = Field(alias='from', description='The version whose deleted boxes were carried into this one.')
    not_carried: int = Field(description='How many of its deleted boxes did not carry over (not found one-to-one in the '
                                         'same place in this drawing): they show again in this version.')
    boxes: list[NotCarriedBox] = Field(default_factory=list, description='The boxes that did not carry over, one each '
                                                                         "in the furniture list's order (17 Nov 2026).")


class VersionDetail(VersionSummary):
    project_id: str
    model_sha1: str = Field(description='40 hex: sha1 of the stored model.json.')
    stamp_source: str = Field(description="The file (relative to the version folder) whose sha1 gives the stamp: 'model.json' or 'source/<file>'.")
    floors: list[FloorInfo]
    urls: VersionUrls
    assets: list[AssetInfo]
    downloads: VersionDownloads
    presentation: dict[str, Any] = Field(description='Presentation v1 (contracts.ts section 3); the viewer owns its type and parsePresentation checks it.')
    overrides: HeightOverrides
    # Left out of the answer when None (exclude_if): absent unless some deleted boxes did not carry over.
    carried_edits: CarriedEdits | None = Field(
        default=None, exclude_if=lambda v: v is None,
        description='Present only when this version was saved with the carry tick and some deleted boxes of that version '
                    'did not carry over (they show again here).')


class ProjectList(ApiModel):
    projects: list[ProjectSummary] = Field(description='Sorted by updatedAt, newest first.')


class HeightsUpdate(ApiModel):
    # StrictInt (integration, E-2b): a JSON string "600", true or 600.0 is refused (422), not taken as 600; the JSON
    # schema, and so openapi.json and the generated client, are the same as with int.
    heights: dict[str, StrictInt] = Field(description='Furniture kind -> whole mm (10 - 5000); replaces the saved map.')
    piece_edits: dict[str, PieceEdit] | None = Field(default=None, description='Piece id -> edit; replaces the saved edits '
                                                                              'when sent; left out, the saved edits stay.')
    # step BE (BE-7.1): None (left out) keeps what is saved; a value replaces it (empty: none). A body with pieceEdits and
    # none of these five sets and clears `removed` only and keeps every other member (an older tab's body).
    kind_edits: dict[str, KindEdit] | None = Field(default=None, description='Step BE: model kind -> its label and colour '
                                                                              'edit; replaces the saved ones when sent; '
                                                                              'left out, they stay.')
    added_kinds: list[AddedKind] | None = Field(default=None, description='Step BE: kinds the model does not have; replaces '
                                                                          'the saved ones when sent; left out, they stay.')
    added_boxes: list[AddedBox] | None = Field(default=None, description='Step BE: boxes that are not in the drawing; '
                                                                         'replaces the saved ones when sent; left out, '
                                                                         'they stay.')
    last_added: dict[str, StrictInt] | None = Field(default=None, description="Step BE: the counter of added ids and "
                                                                              'custom kinds; the server keeps the maximum '
                                                                              'of the saved one, this one and every '
                                                                              'number in the record.')
    max_scenes: dict[str, MaxScene] | None = Field(default=None, description='Step BE: the applied 3ds Max scenes; '
                                                                             'replaces the saved ones when sent; left out, '
                                                                             'they stay.')
    # step FV: None (left out) keeps what is saved; a value replaces it (an empty one: none / off)
    model_choices: ModelChoices | None = Field(default=None, description='Step FV: which library model each furniture box '
                                                                         'shows; replaces the saved choices when sent; left '
                                                                         'out, they stay.')
    looks: Looks | None = Field(default=None, description='Step FV: a colour per kind of structure; replaces the saved ones '
                                                          'when sent; left out, they stay.')
    finishes: Finishes | None = Field(default=None, description='Step FV: finishes per room; replaces the saved ones when '
                                                                'sent; left out, they stay.')
    light: LightSetting | None = Field(default=None, description='Step FV: the light; replaces the saved one when sent; '
                                                                 'left out, it stays.')
    light_kind_edits: dict[str, LightKindEdit] | None = Field(default=None, description='Step FV: light-fitting kind -> its '
                                                                                        'edit; replaces the saved ones when '
                                                                                        'sent; left out, they stay.')
    views: list[SavedView] | None = Field(default=None, description='Step FV: the saved views, in tour order; replaces the '
                                                                    'saved list when sent; left out, it stays.')


class MaxSendRequest(ApiModel):
    """readMaxSend's body (step BE, BE-7.2): a 3ds Max "Send to walkthrough" file and staff's choices on the panel."""

    model_config = ConfigDict(extra='forbid')
    file: dict[str, Any] = Field(description='The Send file as JSON (format walkthrough-max-send/1, at most 2 MiB in all).')
    keep_app: list[str] | None = Field(default=None, description="Conflict rows (by row key) that keep the app's value; "
                                                                 "the others take 3ds Max's.")
    take_heights: list[str] | None = Field(default=None, description="Kinds whose 3ds Max height is taken.")
    as_version: StrictInt | None = Field(default=None, description='The version a scene built before the Send button is '
                                                                   'read as, chosen by staff; left out, the reader '
                                                                   'chooses.')


class MaxSendSent(ApiModel):
    """When and from where a 3ds Max file was sent (step BE)."""

    at: str = Field(description='When the file was written (as 3ds Max wrote it).')
    scene: str = Field(description="The scene's file name (maxFileName; empty for an unsaved scene).")
    max_version: str = Field(description="3ds Max's version.")


class MaxSendReadAs(ApiModel):
    """Which version of the project the file was read as, and why (step BE, BE-10.4 step 2)."""

    version: int
    identity: Literal['point', 'script'] = Field(description="'point': the scene's hidden point named it; 'script': a scene "
                                                             'built before the Send button, read by its script.')
    why: str = Field(description='The reason in words, for the panel.')


class MaxSendCounts(ApiModel):
    """The panel's summary line (step BE, BE-2.9): boxes per kind of change."""

    moved: int
    turned: int
    resized: int
    deleted: int
    added: int = Field(description='New boxes, copies included.')
    copies: int = Field(description='Of the added boxes, those copied from another box.')
    other_floor: int = Field(description='Boxes moved to another floor.')
    conflicts: int
    kept: int = Field(description="Changed in the app since the scene's base, not in 3ds Max: kept.")
    follows: int = Field(description='Rows of what follows from the changes (supports).')
    not_applied: int
    heights: int = Field(description='Kinds whose 3ds Max height differs from the app.')


class MaxSendRow(ApiModel):
    """One row of the panel (step BE, BE-7.2). Texts from the drawing or the file are untrusted (DOM text only)."""

    key: str = Field(description='The row key: the box id, or the 3ds Max key of a box made there (keepApp names it).')
    id: str | None = Field(default=None, exclude_if=_none, description="The box's id in this version, when it has one.")
    new_id: str | None = Field(default=None, exclude_if=_none, description='The id a new box gets when the file is applied.')
    group: Literal['conflict', 'change', 'follow', 'kept', 'not-applied']
    what: list[str] = Field(description="What changed, in words of the counts: 'moved', 'turned', 'resized', 'deleted', "
                                        "'added', 'copied', 'floor', 'follows', 'kept', 'not-applied'.")
    kind_label: str
    family: str
    name: str | None = Field(default=None, exclude_if=_none, description="Staff's name for the box, when it has one.")
    floor_name: str
    detail: str = Field(description="The row's text: 'moved 1.24 m', '1200 x 600 -> 1400 x 600', 'deleted with Table / "
                                    "desk L1-table-005', the reason a row is not applied ...")
    keep_app: bool | None = Field(default=None, exclude_if=_none, description="On a conflict row: whether it keeps the "
                                                                              "app's value.")


class MaxSendHeight(ApiModel):
    """A kind whose 3ds Max height differs from the app's (step BE, BE-10.4 step 10)."""

    kind: str
    label: str
    max_mm: int
    app_mm: int
    take: bool = Field(description="takeHeights names it: the proposed record takes 3ds Max's height.")


class MaxSendProposed(ApiModel):
    """The whole record to save when the file is applied (step BE, BE-7.2): every furniture edit, with lastAdded and the
    scene's new maxScenes entry, closed and normalised. Each key absent when empty; `heights` only when a 3ds Max height
    is taken (then the saved heights with the taken ones)."""

    heights: dict[str, int] | None = Field(default=None, exclude_if=_none)
    piece_edits: dict[str, PieceEdit] = Field(default_factory=dict, exclude_if=_empty)
    kind_edits: dict[str, KindEdit] = Field(default_factory=dict, exclude_if=_empty)
    added_kinds: list[AddedKind] = Field(default_factory=list, exclude_if=_empty)
    added_boxes: list[AddedBox] = Field(default_factory=list, exclude_if=_empty)
    last_added: dict[str, int] = Field(default_factory=dict, exclude_if=_empty)
    max_scenes: dict[str, MaxScene] = Field(default_factory=dict, exclude_if=_empty)


class MaxSendAnswer(ApiModel):
    """readMaxSend's answer (step BE, BE-7.2): what the file would change, worked against the saved record at `revision`.
    Nothing is written: Apply goes through putFurnitureHeights."""

    revision: int = Field(description="The saved record's revision this answer was worked against.")
    sent: MaxSendSent
    read_as: MaxSendReadAs
    counts: MaxSendCounts
    rows: list[MaxSendRow] = Field(description="In the furniture list's order, conflicts first.")
    heights: list[MaxSendHeight]
    notes: list[str]
    proposed: MaxSendProposed


# ============================================================================================ step FV: the library
# docs/fv/FV-DESIGN.md FV-2.2 (the library), FV-2.7 (routes), FV-3.1 / FV-3.8 (finishes). One library for every project and
# office; `index.json` and content-addressed blobs. Texts (names, families, notes, review notes) are untrusted: DOM text only.

class LibraryOriginal(ApiModel):
    """The model file as the 3D team sent it: kept for 3ds Max, never served to a browser."""

    model_config = ConfigDict(extra='forbid')
    sha1: str = Field(description='40 hex.')
    bytes: StrictInt
    format: Literal['glb', 'fbx']
    name: str = Field(description="The file's own name (untrusted).")
    triangles: StrictInt


class LibraryCopy(ApiModel):
    """A served copy: a plain GLB at /api/library/blobs/<sha1>, slimmed to the kind's budget."""

    model_config = ConfigDict(extra='forbid')
    sha1: str = Field(description='40 hex.')
    bytes: StrictInt
    triangles: StrictInt
    budget: StrictInt = Field(description="The triangle number it was slimmed to (the kind's, or 1.5, 2 or 3 times it).")


class LibraryCopies(ApiModel):
    model_config = ConfigDict(extra='forbid')
    piece: LibraryCopy = Field(description='The copy every piece uses (Orbit).')
    close: LibraryCopy = Field(description='The close-up copy at twice the detail (Walk and Ghost within 2 m).')


class LibraryCheck(ApiModel):
    """One copy checked against the original (FV-2.3 step 6)."""

    model_config = ConfigDict(extra='forbid')
    gap_mm: StrictFloat = Field(description='The 99.5th percentile surface distance, mm.')
    size_pct: StrictFloat = Field(description='The largest bounding-side difference, per cent.')
    area_pct: StrictFloat = Field(description='The surface-area difference, per cent.')
    factor: StrictFloat = Field(description='1, 1.5, 2 or 3 times the kind\'s number: what the copy needed to pass.')


class LibraryChecks(ApiModel):
    model_config = ConfigDict(extra='forbid')
    piece: LibraryCheck
    close: LibraryCheck


class LibraryModel(ApiModel):
    """One library model (FV-2.2): `key` is 'm' + the first 12 hex of the original's sha1."""

    model_config = ConfigDict(extra='forbid')
    key: str
    name: str = Field(description='1 - 60 characters (untrusted text).')
    kind: str = Field(description="A built-in kind key: its triangle budget.")
    families: list[str] = Field(description='CAD family names as drawings write them; a family belongs to at most one model.')
    origin: Literal['insertion', 'centre'] = Field(description="'insertion': the file's origin is the block's insertion "
                                                               "point; 'centre': exported in place, centred on import.")
    size: tuple[StrictFloat, StrictFloat, StrictFloat] = Field(description='[w, h, d] mm after the import\'s frame.')
    original: LibraryOriginal
    copies: LibraryCopies
    check: LibraryChecks
    notes: list[str] = Field(description='Plain sentences the import wrote (untrusted).')
    review: Literal['new', 'ok', 'flagged'] = Field(description="'new': not looked at yet.")
    review_note: str | None = Field(default=None, exclude_if=_none, description='The sentence of a "Flag for the 3D team".')
    reviewed_at: str | None = Field(default=None, exclude_if=_none, description='ISO 8601 UTC.')
    added: str = Field(description='ISO 8601 UTC.')
    updated: str = Field(description='ISO 8601 UTC.')


class LibraryModelCreate(ApiModel):
    """createLibraryModel's body: what the browser's import made (the API re-checks what is cheap, not the geometry); the
    key, the review state and the dates are the server's. The blobs are put first (putLibraryBlob)."""

    model_config = ConfigDict(extra='forbid')
    name: str = Field(description='1 - 60 characters.')
    kind: str
    families: list[str]
    origin: Literal['insertion', 'centre']
    size: tuple[StrictFloat, StrictFloat, StrictFloat]
    original: LibraryOriginal
    copies: LibraryCopies
    check: LibraryChecks
    notes: list[str] = Field(default_factory=list)


class LibraryModelUpdate(ApiModel):
    """putLibraryModel's body: each member None (left out) keeps what is saved; a value replaces it."""

    model_config = ConfigDict(extra='forbid')
    name: str | None = None
    kind: str | None = None
    families: list[str] | None = None
    review: Literal['new', 'ok', 'flagged'] | None = None
    review_note: str | None = Field(default=None, description="'' takes the note away.")


class LibraryTexture(ApiModel):
    """A finish's photo texture (FV-3.1): a JPEG or PNG blob of at most 2 MiB, at most 1,024 px on its long side, at its real
    size in metres."""

    model_config = ConfigDict(extra='forbid')
    sha1: str = Field(description='40 hex.')
    bytes: StrictInt
    media_type: Literal['image/jpeg', 'image/png']
    width: StrictFloat = Field(description='Its real width, metres.')
    height: StrictFloat = Field(description='Its real height, metres.')


class LibraryMaterial(ApiModel):
    """One finish: a name, a colour, a roughness and optionally a texture."""

    model_config = ConfigDict(extra='forbid')
    key: str
    name: str = Field(description='1 - 60 characters (untrusted text).')
    colour: str = Field(description='#rrggbb.')
    roughness: StrictFloat = Field(description='0 - 1.')
    texture: LibraryTexture | None = Field(default=None, exclude_if=_none, description='Absent: a plain colour.')
    added: str
    updated: str


class LibraryMaterialBody(ApiModel):
    """createLibraryMaterial's body, and putLibraryMaterial's (which replaces the whole finish)."""

    model_config = ConfigDict(extra='forbid')
    name: str
    colour: str
    roughness: StrictFloat
    texture: LibraryTexture | None = Field(default=None, exclude_if=_none)


class NameRule(ApiModel):
    """A room-name rule (FV-3.1): a row of words -> floor, walls and ceiling finishes (material keys). The last rule, with no
    words, is the default."""

    model_config = ConfigDict(extra='forbid')
    words: list[str]
    floor: str | None = Field(default=None, exclude_if=_none)
    walls: str | None = Field(default=None, exclude_if=_none)
    ceiling: str | None = Field(default=None, exclude_if=_none)


class NameRulesBody(ApiModel):
    model_config = ConfigDict(extra='forbid')
    rules: list[NameRule]


class KnownFamily(ApiModel):
    """A furniture family of some project's latest version, for the import's family proposal (computed on request)."""

    family: str = Field(description='As the drawing writes it (untrusted).')
    kind: str
    count: int


class LibraryIndex(ApiModel):
    """listLibrary's answer: the library as saved, or the built-in defaults (revision 0, updatedAt null) when no index file
    exists yet; nothing is written by a read."""

    format: Literal['walkthrough-library/1']
    revision: int = Field(description='+1 per save; 0 when nothing was ever saved.')
    updated_at: str | None
    models: list[LibraryModel]
    materials: list[LibraryMaterial]
    name_rules: list[NameRule]
    known_families: list[KnownFamily]


class LibraryModelAnswer(ApiModel):
    """What createLibraryModel and putLibraryModel answer: the model as saved and the library's new revision (the next
    write's If-Match)."""

    revision: int
    model: LibraryModel


class LibraryMaterialAnswer(ApiModel):
    revision: int
    material: LibraryMaterial


class LibraryRevision(ApiModel):
    """What deleteLibraryModel, deleteLibraryMaterial and putNameRules answer: the library's new revision."""

    revision: int


class LibraryBlobAnswer(ApiModel):
    sha1: str
    bytes: int
    created: bool = Field(description='false when the blob was already stored (the same bytes, put again).')


# ===================================================================================== step FV: version answers
class Placement(ApiModel):
    """Where a furniture box's block stood in the drawing (FV-2.4, FV-2.7): drawing frame."""

    x: float = Field(description="The INSERT's insertion point, metres.")
    y: float
    turn: float = Field(description="The INSERT's turn, degrees.")
    flip: Literal['x', 'y'] | None = Field(default=None, exclude_if=_none,
                                           description="The mirrored sign of the INSERT's scale (sx or sy negative).")
    variant: Literal['mirrorX', 'mirrorY', 'turned180'] | None = Field(
        default=None, exclude_if=_none, description="The block variant's mirror against the family's first piece, or 'turned180'.")


class Placements(ApiModel):
    """getPlacements' answer (format model-placements/1): by piece id; pieces without an INSERT are left out."""

    format: Literal['model-placements/1']
    pieces: dict[str, Placement]


class FinishFace(ApiModel):
    at: tuple[float, float] = Field(description="The face's middle 3 mm into the room, drawing frame.")
    n: tuple[float, float] = Field(description='Its inward normal.')
    a: tuple[float, float] = Field(description='The face line\'s ends, model frame.')
    b: tuple[float, float]
    pieces: list[tuple[float, float, float, float]] = Field(description='[s0, s1, z0, z1]: metres along a -> b, heights above the floor.')


class FinishRoom(ApiModel):
    id: str
    floor: str
    name: str = Field(description="The room's name ('' when none; untrusted).")
    at: tuple[float, float] = Field(description='A point inside the room, drawing frame, to the mm.')
    o: list[tuple[float, float]] = Field(description="The room's outline, model frame.")
    h: list[list[tuple[float, float]]] = Field(description='Holes, model frame.')
    ceiling_z: float | None = Field(description='The ceiling underside above the floor level, metres; null: no ceiling.')
    faces: list[FinishFace]


class FinishSurfaces(ApiModel):
    """getFinishSurfaces' answer (format finish-surfaces/1): the floors, ceilings and wall faces finishes apply to, computed
    once per model by the API (FV-3.3)."""

    format: Literal['finish-surfaces/1']
    rooms: list[FinishRoom]


class SessionRequest(ApiModel):
    """signIn's body (step H1, hosting): the shared staff password."""

    password: str = Field(max_length=1000, description='The shared staff password.')


class SessionState(ApiModel):
    """getSession's answer (step H1)."""

    sign_in_required: bool = Field(description='The server has a staff password: calls need the session cookie. False: '
                                               'sign-in is off and every call is open (a local run).')
    signed_in: bool = Field(description='This browser holds a valid session cookie. Always true while sign-in is off.')


class ShareState(ApiModel):
    """A version's client link (step H1): on with its code, or off."""

    on: bool = Field(description='The version has a client link.')
    code: str | None = Field(default=None, exclude_if=lambda v: v is None,
                             description='The link\'s code (32 characters, URL safe): the client opens /s/<code>. Absent '
                                         'when the link is off.')


class ErrorBody(ApiModel):
    code: str = Field(description='Machine-readable error code, e.g. project_not_found.')
    message: str
    details: dict[str, Any] | None = None


class ErrorResponse(ApiModel):
    error: ErrorBody
