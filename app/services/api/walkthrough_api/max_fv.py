"""The 3ds Max download's additions of step FV (docs/fv/FV-DESIGN.md FV-2.9, FV-3.8, FV-4; the scaffold FV0, 10 Dec 2026).
Pure: bytes in, bytes out. TRACER: thin but working. `rewrite` is the identity; step FV6 writes the additions into it:

* a material per structure group with the app's colours (FV-4: after the last `append <PX>_mats` line, and the case lines of
  `#column: #("Columns", "Column")` ... changed; each anchor found exactly once, else 500 store_error, as max_edits does);
* thin finish objects (FV-3.8: a closed spline and an Extrude of 5 mm, output Mesh, never Editable Poly) on
  `<PX>_<floor>_Finishes`, each with a Standard material named `<PX> <finish name>`, unique, in ASCII form;
* each box's model file name and block frame as user properties, and the "Swap in models" button and function (FV-2.9);
  nothing converts, collapses or adds a modifier to the boxes, which stay Box primitives.
Nothing of it has run in 3ds Max 2025 (FV-11 risk 16): the 3D team's run decides (FVA-23, step FVM).

It is called by the download of a version's 3ds Max script after `max_edits.rewrite` (routes/downloads.py), with the script
as B and A left it, the version's model, the live furniture record, the saved overrides file (its FV members are read from
it: model_choices, looks, finishes) and the store with the project and version, which step FV6 reads the library, the
placements and the finish surfaces through. With no FV member in the record every download is byte for byte as before:
`wants` says so, and the identity returns the same bytes in any case.
"""
from __future__ import annotations

from collections.abc import Mapping
from typing import Any

#: The saved record's members the script reads (FV-2.9 modelChoices, FV-3.8 finishes, FV-4 looks). `light`, `lightKindEdits`
#: and `views` never reach the script (no lights in the script, FV-1; the views' cameras are Phase 3).
SCRIPT_MEMBERS = ('model_choices', 'finishes', 'looks')


def wants(saved: Any) -> bool:
    """Whether the saved overrides file holds a member the 3ds Max script reads (a HeightOverridesFile or None). Without one the
    download is exactly as it was before step FV: nothing here is called on a version without furniture."""
    return saved is not None and any(getattr(saved, name, None) for name in SCRIPT_MEMBERS)


def rewrite(script: bytes, model: Mapping[str, Any], record: Mapping[str, Any], saved: Any = None, *, store: Any = None,
            project_id: str = '', version: int = 0) -> bytes:
    """The identity (the scaffold FV0): the script as it is. Step FV6 writes the additions above, from `saved` and what the
    store gives (the library, the placements, the finish surfaces)."""
    return script
