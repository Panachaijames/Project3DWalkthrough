# tools/fv/: the test tools and fixtures of the first-version-rest batch (step FV)

Made by the scaffold FV0, part FV0b, on 10 Dec 2026 (`docs/fv/FV-DESIGN.md` FV-9.1; record `docs/contract-issues/FV0b.md`).
Run from `app/`. Every generator is **deterministic** (no clock, no random numbers: coordinates are rounded before they become
float32, compressed streams hold stored zlib blocks only, so the bytes do not depend on the zlib build), takes the folder to
write into on its command line, prints what it wrote, and has a `--check` that makes everything twice into two temporary folders
(under `WT_TMP` when it is set) and compares byte for byte. **The generators are committed; what they make is not**
(`app/.gitignore`: `fixtures/fv/made/`, `fixtures/fv/**/*.{glb,fbx,pdf}`, `data/library/blobs/`).

| Tool | Writes | Check |
|---|---|---|
| `node tools/fv/copy-fv-versions.mjs [--from <store>]` | `fixtures/fv/versions/`: the four files of test-bank v2 and presidential-suite-layout v1, copied byte for byte from the owner's store (read only), and `manifest.json` (sha1, sizes, counts). Only with the main session's yes | `--check`: the folder equals its manifest, nothing more or less, and the counts are what the files say; it also says (information only) whether the store's files have changed since |
| `node tools/fv/make-fv-store.mjs --out <dir> [--force]` | a store for the browser specs and the API tests: `projects/<id>/meta.json` and `versions/<n>/{version.json, model.json, stages.json, source/pieces.json}` of both fixture versions, an EMPTY `library/blobs/` (no `index.json`: the layout of FV-2.2; the API answers its built-in defaults and writes nothing on a GET), and a marker `.fv-store.json`. It refuses `app/data` and anything inside it, and a non-empty folder that is not an earlier store of the tool. Thumbnails, 3ds Max scripts and project settings are not part of the fixtures, so those routes answer 404 | `--check`: makes it twice and compares; each copied file is checked against the manifest's sha1 |
| `node tools/fv/make-test-glb.mjs --out <dir>` | `chair-12k.glb` (a chair-like model, exactly 12,000 triangles with every instance counted, three materials, a Z-up root off the origin, a mirrored part, a 256 px texture), `tiny.glb` (12 triangles), the refused `refused-external-uri.glb`, `refused-external-buffer.glb`, `refused-draco.glb`, `refused-not-a-glb.glb`, and `glb-facts.json` (what is in each) | `--check` |
| `node tools/fv/make-test-fbx.mjs --out <dir>` | `cube-2mat.fbx` (an ASCII FBX 7.4: a cube of 40 file units, i.e. 40 cm, two materials) and `fbx-facts.json` | `--check` |
| `node tools/run-builder-py.mjs tools/fv/make-test-pdf.py --out <dir>` | `fv-plan.pdf` (standard library only: two pages, five layers by optional content, walls 0.7 pt and hatch 0.18 pt on one layer, a Bezier door arc, a form object, an object stream and a cross-reference stream, ToUnicode text LIVING, the text 1:100) and `pdf-facts.json` | `--check` |
| `node tools/fv/scene-summary.mjs [--json \| --write]` | the scene summary of today's viewer (prints a digest; `--json` the whole; `--write` re-records `fixtures/fv/scene-before.json`: only on purpose, a step says so in its note) | `npx vitest run --project viewer packages/viewer/test/unit/fv` |

`lib.mjs` holds what the Node tools share (temp folders, the tree comparison, a stored-block zlib stream, a palette PNG writer).
`scene-summary.mjs` runs `packages/viewer/test/unit/fv/scene-before.test.ts` through vitest with `WT_FV_RECORD=<file>` (the
viewer's TypeScript needs vitest's loader); the summary itself is built by `packages/viewer/test/unit/fv/scene-summary.ts`.

**Who reads what.** The Library import tests (FV1: `models/import.test.ts`, `glb-writer.test.ts`) and the API's library tests
(FV3: `test_fv_library.py`) make the GLB and FBX files into a temp folder with `make-test-glb.mjs` / `make-test-fbx.mjs`
(`makeAll(dir)` is exported by each) and read `*-facts.json`; FV5's PDF tests (`test_fv_pdf.py`) make `fv-plan.pdf` with the PDF
tool; the browser specs (FV7) start their API on `make-fv-store.mjs --out <WT_TMP>\fv-store`. The checks of this scaffold:
`services/builder/tests/test_fv_pdf_fixture.py` (pypdf reads the PDF back) and `packages/viewer/test/unit/fv/scene-before.test.ts`.

**Checked by hand, not by a test** (once, on 10 Dec 2026): `chair-12k.glb` and `tiny.glb` load through three's `GLTFLoader` in Node
(12,000 and 12 triangles, three materials, a map of 256 px, one mirrored mesh, 620 x 540 x 800 mm, footprint centre at (4.3, -1.82)
m); the refused GLBs are refused by it too (Draco: no decoder; not a GLB: bad JSON; the external URIs are only named, so the
loader tries them: the API's own check refuses them first); `cube-2mat.fbx` loads through `FBXLoader` (12 triangles, two material
groups, 40 units); `fv-plan.pdf` opens in pypdf and in PyMuPDF (two pages, five layers).
