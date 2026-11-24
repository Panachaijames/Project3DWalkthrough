# fixtures/boxes/: box editing and the 3ds Max round trip

Made by the scaffold BE0 on 24 Nov 2026 (docs/boxes/BE-DESIGN.md BE-10.2, BE-11.1; record: docs/contract-issues/BE0.md).
Read-only for every later step: a tool below makes each file again, and `--check` says whether a file would change. The
derived view's own case file lives with the viewer: `packages/viewer/test/fixtures/furniture/effective.cases.json` (BE0
wrote its format and first cases; the viewer step BE1 owns it from then on).

| File | What | Made by |
|---|---|---|
| `builtin-kinds.json` | the 22 built-in furniture kinds (furniture_kit.KINDS, legend order): what the staff app offers as "Other kinds" | `node tools/run-builder-py.mjs tools/boxes/make-builtin-kinds.py` |
| `max-scripts/<profile>.ms` | the bank's v2 model (`fixtures/models/bank-v2.model.json`) through today's 3ds Max generator with each profile: `bank-27oct` (byte for byte the prototype's stored bank script), `hotel-2nov`, `upload` (date 24 Nov 2026) | `node tools/run-builder-py.mjs tools/boxes/make-max-oracle.py scripts` |
| `max-cases.json` | the 3ds Max rewriter's cases: a case of `effective.cases.json` each, its record and its derived kinds and pieces copied out, the object names, piece ids and families the rewritten lines must carry, and the four arrays | BE0, from `effective.cases.json` (a test of BE2 checks the copies) |
| `max-oracle/<case>.json` | the vendored generator's lines for each case's derived kinds and live pieces (under the generator's own ids, mapped in `ids`) | `node tools/run-builder-py.mjs tools/boxes/make-max-oracle.py oracle` |
| `max-oracle/tiny.ms` | the stored script of the cases' model `tiny` (the upload profile, no parts): what the rewriter starts from | the same |
| `max-send/keys.json` | every key the Send to walkthrough button writes, and every user property it sets, with what each holds | BE0, by hand; `services/api/tests/test_be_max_send_block.py` holds it and the button's templates together |
| `max-send/<name>.json` | Send to walkthrough files for the bank's v2: what the button would write after each case's changes in 3ds Max (a model of 3ds Max, see the tool's docstring) | `node tools/run-py.mjs tools/boxes/make-send-files.py` |
| `max-send/cases.json` | each Send case: what was done, its files, the page version, the app's record first, the expected counts or refusal | the same |

The early script for the 3D team (`docs/boxes/for-3d-team/`) is made by `node tools/run-py.mjs
tools/boxes/make-send-script.py --docs` from `max-scripts/bank-27oct.ms`.
