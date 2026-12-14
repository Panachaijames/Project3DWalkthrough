# fixtures/fv/: the first-version-rest batch (step FV)

Made by the scaffold FV0, part FV0b, on 10 Dec 2026 (`docs/fv/FV-DESIGN.md` FV-9.1, FVA-1; record:
`docs/contract-issues/FV0b.md`). Read-only for every later step except the two case files, which their owners grow. The tools
that make or check each file are in `tools/fv/` (see its README).

| File | What | Owner after FV0 | Made by |
|---|---|---|---|
| `versions/<dir>/{model.json, source/pieces.json, version.json, stages.json}` | read-only copies, byte for byte, of the owner's **test-bank v2** (`versions/test-bank-v2/`) and **presidential-suite-layout v1** (`versions/presidential-suite-layout-v1/`) from `app/data/projects/` (both tracked in git). Between them: `mirrorY` 39, `turned180` 2, mirrored inserts 8, no INSERT 35 (FV-9.1's numbers; the real ones are in the manifest and in FV0b.md) | nobody: frozen | `node tools/fv/copy-fv-versions.mjs` (only with the main session's yes: it re-copies from the owner's store) |
| `versions/manifest.json` | the sha1 and size of each copied file, the counts read from each `pieces.json`, the model's floors / furniture / rooms | nobody: frozen | the same tool; `--check` says whether the folder still equals it |
| `choices.cases.json` | which model every furniture box shows (piece > family of this version > family of the library > kind > box), model keys the library lacks, and the frame a model stands in (insertion point, turn, mirror, staff flip, moved or turned boxes). 22 cases, the rules, and the open questions (`open`) nobody has settled | FV1 (viewer: `src/models/resolve.ts`, `place.ts`); FV3 reads it (`fv_models.resolve`) | by hand (the inputs) and a reference worked out from the rules text; FV1 grows it |
| `finish-match.cases.json` | which room and which wall face a saved finish belongs to (by `at`, the 5 cm and 5 degree rule), what is left unmatched, and the finishes each room shows from its own choice, its name rule and a feature wall. 12 cases and the open questions | FV2 (viewer: `src/scene/finishes.ts`); FV3 reads it (the carry) | as above; FV2 grows it |
| `lights-model.cases.json` | the light fittings in the model (FV-3.7, D8): which models the checkers take and where they refuse (rules L1 - L6, 17 cases) | FV2 (the main session, 14 Dec): the viewer's `parse.ts`; the API's `builtmodel.py` reads it (`test_fv_light_kinds.py`) | by hand |
| `scene-before.json` | the scene of today's viewer for each fixture version, recorded BEFORE any FV change (FVA-1): objects by name, type, vertices, triangles and material colours with their counts (merge groups, plates, stairs, edges), colliders, the furniture boxes per floor and kind, the two lights. Checked unedited by `packages/viewer/test/unit/fv/scene-before.test.ts` | nobody: frozen. A step that moves the scene on purpose says so in its note and re-records it | `node tools/fv/scene-summary.mjs --write` |
| `made/` (ignored, never committed) | where `--out fixtures/fv/made` puts the test files the generators make: `*.glb`, `*.fbx`, `*.pdf` and their `*-facts.json` | - | `make-test-glb.mjs`, `make-test-fbx.mjs`, `make-test-pdf.py` |

**Never in git:** every `*.glb`, `*.fbx` and `*.pdf` under `fixtures/fv/` and the whole of `fixtures/fv/made/` (the lines in
`app/.gitignore`): the generators are committed, their outputs are made at test time into a temp folder. The real files in the
project folder (`PROJECT/Chair.glb`, `PROJECT/furniture_test/`, `PROJECT/DH3 TYPE L_Show house.pdf`) are read only and are not
touched by anything here.

**The two case files' format** follows `packages/viewer/test/fixtures/furniture/effective.cases.json`: `format`, `about` (what
the file is, who owns it, how to compare), `rules` (R1 ... / M1 ...: the rules as sentences, the same words as the code's
comments), `open` (the questions nobody has settled: a case is not written for a rule that is not settled), the input data, and
`cases[]` each with `name`, `why`, its inputs and `expect`. A reader that finds the file missing skips; under `WT_INTEGRATION=1`
it fails.

**The path.** `docs/fv/FV-DESIGN.md` FV-2.5 and the comment on `ModelChoices` in `contracts.ts` still say the choices file lives
at `packages/viewer/test/fixtures/fv/choices.cases.json`; FV-9.1 and the work order say `fixtures/fv/`. The file is here.
