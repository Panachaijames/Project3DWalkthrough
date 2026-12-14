"""The company furniture library's pure code (step FV, docs/fv/FV-DESIGN.md FV-2.2, FV-2.7; work order M1a, 11 Dec 2026):

* `glb.py`: reading a GLB in plain Python (12-byte header, JSON chunk, BIN chunk) and the cheap checks of FV-2.7 (no external
  uri, no required extension, identity nodes, triangles counted from the accessors, bounds against `size`, embedded JPEG or
  PNG textures); the FBX original's header check.
* `rules.py`: the 22 kinds and their triangle budgets, the one family form, the field checks of an entry, which blobs an
  index names and which of them are served.
* `known.py`: `knownFamilies` (each family of every project's latest version, computed on request, read only).
* `finishes.py` (work order M3a, 14 Dec 2026): the ten seeded finishes and seven seeded name rules, a finish's key, the checks of
  a finish (its fields and its texture's bytes: JPEG or PNG by the first bytes, pixel size from the header) and of a list of
  name rules, and taking a deleted finish out of the rules.

Nothing here touches a file of the store: the store is `store/library.py`, the routes `routes/library.py`.
"""
