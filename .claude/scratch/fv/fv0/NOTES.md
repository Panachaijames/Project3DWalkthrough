# FV0 (the scaffold) - working notes

Step FV0 of "The rest of the first working version". Branch `first-version-rest` (the main session's; I never commit).
Ports 5790 / 8790 / 4790 / 9790. WT_TMP = C:/Users/DWP2/AppData/Local/Temp/wt-fv0.
Design: app/docs/fv/FV-DESIGN.md (FV-8, FV-9.1, FV-10, FV-14). Record to write: app/docs/contract-issues/FV0.md.

## State (update as I go)

- [ ] read the design, app/CLAUDE.md, BE0.md (the last scaffold's record), the contract copies
- [ ] scene-before.json recorded FIRST (from today's viewer, before any FV change)   <-- FVA-1
- [ ] FV-8 contracts.ts (both copies, byte-equal) + contracts.test-d.ts
- [ ] built-model.schema.json: lights, lightKinds
- [ ] upload-contracts.ts (both copies), models_upload.py, walkthrough_builder/contracts.py
- [ ] models.py, store/base.py
- [ ] routes: library.py (10, 501), versions.py (2, 501), main.py router line, bodyguard.py 64 MiB
- [ ] additive rule widening + 2 test cases
- [ ] npm run gen:api (twice), openapi.json, generated client
- [ ] operation lists (test_openapi.py, test_routes.py, test_smoke.py) 40 -> 52
- [ ] tracers: viewer.ts, offline/entry.ts, testhook/hook.ts, max_fv.py + downloads.py call
- [ ] app/.gitignore: data/library/blobs/
- [ ] FV-9.1: tools/fv/*, fixtures/fv/*, case files' first cases
- [ ] docs/fv/for-3d-team/FOR_3D_TEAM_FV.md
- [ ] app/CLAUDE.md section
- [ ] docs/contract-issues/FV0.md
- [ ] checks (FV-10.1's FV0 list)

## Log

(8 Dec) Started. No earlier notes: a fresh start.
