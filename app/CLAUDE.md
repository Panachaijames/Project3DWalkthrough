# app/: rules for agents (scaffold, 3 Nov 2026)

The real application of the CAD-to-3D walkthrough tool: the viewer package, the staff web app and the API. The design is
final in `docs/` (read these first): `DESIGN.md` (behaviour; sections cited as D-n), `contracts.ts` (types),
`built-model.schema.json` (the model format), `WORK_BREAKDOWN.md` (who owns which files). Where `DESIGN.md` and
`contracts.ts` disagree, `contracts.ts` wins for types and `DESIGN.md` for behaviour.

## Hard rules

* **Never deploy, publish or release anything** (`~/.claude/CLAUDE.md`): no gcloud, firebase, wrangler, vercel, netlify,
  docker push, kubectl, terraform apply, npm publish, gh release, no CI that ships. Local builds, tests and local servers
  only. No cloud accounts. No git commits (the folder is not a repository). Any deploy later is the owner's to run.
* **Write only inside `app/`** (and your own temp folder `%TEMP%\wt-<step>`). The prototype folders (`..`) are the
  reference: read them, run their tests, never change them, never add a file there (that includes `__pycache__`).
* **No installs.** No `npm install`, `npx <new package>`, `pip install`. The library list below is frozen; nothing is added,
  removed or upgraded without the owner. `npx` may run only binaries already in `node_modules/.bin`. Exact versions only.
* **Frozen after the scaffold:** `docs/contracts.ts` (and its copy `packages/viewer/src/contracts.ts`), the schema, the
  API's routes (paths, operationIds, parameters, decorator texts) and `models.py`, every `package.json`, the configs
  (`tsconfig*.json`, `vite*.config.ts`, `vitest.config.ts`, `tests/e2e/playwright.config.ts`, `openapi-ts.config.ts`,
  `components.json`, `pyproject.toml`), the lock files and `apps/web/openapi.json`. A defect goes in **your own**
  `docs/contract-issues/<step>.md` (S, A ... F, I; never another step's); work around it in your own files and say so.
* **Drawing text is untrusted** (room, layer, block, family, floor names, captions): into the DOM with `textContent` only
  (`packages/viewer/src/ui/dom.ts` `el()` has no HTML input), never `innerHTML`.
* **Windows:** the Bash tool collapses double backslashes: put code with backslashes in files written with the Write tool.
  Python prints through cp1252: set `PYTHONIOENCODING=utf-8` (`tools/run-py.mjs` does).
* **Python:** the app's own Python runs through `node tools/run-py.mjs ...` (the venv, `PYTHONDONTWRITEBYTECODE=1`). Python
  that imports or runs prototype code uses the **system** Python 3.14.3 with `-B` (it has shapely; the venv does not).
* **Servers bind 127.0.0.1, URLs use 127.0.0.1**, never `localhost` (Vite's `localhost` is `[::1]` only here). Use only your
  ports (below); every runner checks its port is free first and stops with a message if not.
* **One headless Edge at a time** (`tools/edge-lock.mjs`, `%TEMP%\wt-edge.lock`): Playwright's globalSetup and every CDP
  runner (`tools/cdp.mjs`) hold it; when a run waits, let it wait. Software WebGL runs at 10 - 20 fps: a timed check that
  failed (below 12 fps) is re-run alone before diagnosing.
* **PC first:** phone and tablet layout work is parked; the touch controls are ported as they are.

## Frozen library list (DESIGN.md 4; `npm run check:pins` verifies all of it)

Node 24.14.1, npm 11.11.0, Python 3.14.3 (`services/api/.venv`).

| npm package | Version | Where |
|---|---|---|
| three | 0.186.1 | packages/viewer |
| three-mesh-bvh | 0.9.16 | packages/viewer |
| react, react-dom | 19.3.1 | apps/web |
| react-router | 8.5.0 | apps/web (data mode; `RouterProvider` from `react-router/dom`) |
| @tanstack/react-query | 5.104.5 | apps/web |
| radix-ui | 1.8.1 | apps/web (shadcn new-york components) |
| class-variance-authority | 0.7.1 | apps/web |
| cn | 0.5.0 | apps/web (the shadcn CLI's own copy, 0.2.6, sits in `app/node_modules/cn`: never import it from outside apps/web) |
| lucide-react | 1.59.0 | apps/web |
| tailwindcss | 4.3.3 | apps/web |
| tw-animate-css | 1.4.0 | apps/web |
| typescript | 6.0.3 | root (not 7.x: Hey API needs the compiler API, D-4.3) |
| vite | 8.3.4 | root |
| @vitejs/plugin-react | 6.1.2 | root |
| vite-plugin-singlefile | 2.3.4 | root |
| @tailwindcss/vite | 4.3.3 | root |
| @types/three | 0.186.0 | root |
| @types/react, @types/react-dom | 19.3.0 | root |
| @types/node | 24.19.2 | root |
| @hey-api/openapi-ts | 0.99.0 | root |
| shadcn (CLI) | 4.22.1 | root (run once by the scaffold; do not re-run it) |
| concurrently | 10.0.6 | root |
| vitest | 5.0.5 | root |
| happy-dom | 21.0.3 | root (not jsdom: it needs Node 24.15) |
| @playwright/test | 1.64.1 | root (installed Edge, `channel: 'msedge'`; no downloaded browsers) |
| ajv | 8.20.0 | root (tests only; the viewer has no validator at run time) |

| PyPI package (`services/api/requirements.lock.txt`, 28 pins) | Version |
|---|---|
| fastapi | 0.150.0 (fallback 0.142.4 if a fault shows; owner's call) |
| starlette | 1.9.0 |
| pydantic / pydantic-core | 2.14.1 / 2.50.1 |
| uvicorn | 0.54.0 (plain) |
| pytest | 9.1.1 |
| httpx / httpcore | 0.28.1 / 1.0.9 |
| jsonschema | 4.26.0 |
| closure | annotated-doc 0.0.5, annotated-types 0.8.0, anyio 4.15.1, attrs 26.1.0, certifi 2026.10.18, click 8.5.0, colorama 0.4.6, h11 0.16.0, idna 3.20, iniconfig 2.3.1, jsonschema-specifications 2025.9.1, opentelemetry-api 1.45.1, packaging 26.3, pluggy 1.7.0, pygments 2.21.0, referencing 0.37.0, rpds-py 2026.9.1, typing-extensions 4.16.0, typing-inspection 0.4.4 |

## Ports and temp folders (DESIGN.md 3)

| Who | Web dev / harness | API | Preview | CDP | `WT_TMP` |
|---|---|---|---|---|---|
| `npm run dev`, `preview` (owner, integration) | 5710 | 8710 | 4710 | - | - |
| Playwright e2e (integration) | 5711 | 8711 | 4711 | - | `%TEMP%\wt-e2e` |
| Scaffold | 5700 | 8700 | 4700 | 9700 | `%TEMP%\wt-scaffold` |
| A viewer core | 5721 | - | 4721 | 9721 | `%TEMP%\wt-a` |
| B modes | 5722 | - | 4722 | 9722 | `%TEMP%\wt-b` |
| C furniture + UI | 5723 | - | 4723 | 9723 | `%TEMP%\wt-c` |
| D replay | 5724 | - | 4724 | 9724 | `%TEMP%\wt-d` |
| E API, store, seed | - | 8725 | - | 9725 | `%TEMP%\wt-e` |
| F web app | 5726 | 8726 (mock) | 4726 | 9726 | `%TEMP%\wt-f` |

Set `WT_WEB_PORT`, `WT_API_PORT` and `WT_TMP` to your row for every test run. The prototype tests use 9333 - 9421:
nothing here uses 93xx - 94xx.

## Who owns what (WORK_BREAKDOWN.md; read anything, write only what you own)

* **A** viewer core: `packages/viewer/src/{index,viewer,address,version}.ts`, `src/model/**`, `src/core/**` (not
  `disposer.ts`, `events.ts`), `src/testhook/**`, `src/offline/**`, `packages/viewer/offline/**`, `scripts/make-offline.mjs`,
  `test/unit/{model,core,testhook}/**`, `test/harness/core/**`, `test/fixtures/features.model.json`,
  `tests/e2e/{structure,offline,leak}.spec.ts`.
* **B** modes: `src/modes/**`, `test/unit/modes/**`, `test/harness/modes/**`, `tests/e2e/modes.spec.ts`.
* **C** furniture + panel UI: `src/ui/{root,css,panel}.ts`, `src/furniture/**`, `test/unit/{ui,furniture}/**`,
  `test/harness/furniture/**`, `test/fixtures/furniture/**`, `tests/e2e/furniture.spec.ts`.
* **D** replay: `src/replay/**`, `test/unit/replay/**`, `test/harness/replay/**`, `tests/e2e/replay.spec.ts`.
* **E** API: `services/api/walkthrough_api/**` (bodies only for routes; never `models.py`, decorators, paths),
  `services/api/tests/**`, the contents of `data/` (by the seed only).
* **F** web app: `apps/web/src/**` (not `src/api/generated/**`), `apps/web/test/**`, `apps/web/index.html`,
  `tests/e2e/{web,web-leak}.spec.ts`, the shadcn files in `src/components/ui/`.
* **Scaffold (nobody edits):** `src/contracts.ts`, `src/core/disposer.ts`, `src/core/events.ts`, `src/ui/dom.ts`,
  `test/contracts.test-d.ts`, `test/harness/context.ts` (the shared test context), `test/unit/scaffold/**`,
  `test/harness/scaffold/**`, `test/harness/index.html`, `tests/e2e/lib/**`, the e2e config and global setup / teardown,
  `tools/**`, `fixtures/**`, the configs and `package.json` files.

## Commands (from `app/`)

| Command | Does |
|---|---|
| `npm run dev` | API on 127.0.0.1:8710 and the web app on 127.0.0.1:5710 together (Ctrl+C stops both); the API does not reload on code changes (no `--reload` since 10 Nov 2026, `docs/upload/contract-issues/UI.md` UI-5): restart it after an API change |
| `npm run seed` | rebuilds `data/` from the prototype folders (saved heights kept unless `--reset-overrides`) |
| `npm run build` | typecheck, `dist/web/`, the offline template and one offline HTML per version |
| `npm run build:offline:template` | `dist/offline-template/viewer-template.html` (one file) |
| `npm run gen:api` | `apps/web/openapi.json` from FastAPI, the typed client into `apps/web/src/api/generated/`, then a check |
| `npm run typecheck` | the five tsconfigs, strict |
| `npm run test:unit` | vitest, both projects (`npx vitest run --project viewer` or `web` for one) |
| `npm run test:api` | pytest (`services/api/tests`) |
| `npm run test:e2e` | Playwright `e2e` project (needs `seed` and `build:offline` first) |
| `npm run harness -- --port <yours>` | the viewer's browser harness pages (`packages/viewer/test/harness/**`) |
| `npm run check:pins` | installed versions == the frozen list (npm and pip) |
| `npm run capture:prototype` | re-reads the prototype facts into `fixtures/prototype/` (scaffold tool) |

Playwright runs, with your row's ports and temp folder (Git Bash syntax):

```
WT_WEB_PORT=5722 WT_TMP="$TEMP/wt-b" E2E_TARGET=prototype npx playwright test -c tests/e2e/playwright.config.ts --project=e2e tests/e2e/modes.spec.ts
WT_WEB_PORT=5722 WT_TMP="$TEMP/wt-b" npx playwright test -c tests/e2e/playwright.config.ts --project=harness
```

Write `--project=<name>` with the `=` when a spec path follows: Playwright 1.64.1 reads `--project e2e tests/e2e/x.spec.ts`
as two project names and stops (`Project(s) "tests/e2e/x.spec.ts" not found`; B-9, C-9, D-1). For the same reason
`npm run test:e2e` (its script ends in `--project e2e`) runs every e2e spec and takes no spec path: run one spec with the
`npx` form above.

`E2E_TARGET` = `app` (default: `dist/offline/*.html` and the web app) or `prototype` (the prototype pages, their selectors
and the shim; `@app-only` checks skipped). `WT_SERVE` = comma list of `api`, `web`, `harness` (servers to start; the default
follows the project and target). `WT_SKIP_STORE_CHECK=1` skips globalSetup's seed / offline check. Timed checks go inside
`timedDescribe()` (`tests/e2e/lib/fps.ts`).

## The shared test kit (scaffold)

* `packages/viewer/test/harness/context.ts`: `makeTestContext({ model, presentation?, stages?, renderer?, container? })`, a
  naive but working `ViewerContext` (renderer `'fake'` in Node or happy-dom, `'webgl'` in a harness page). Clean up with
  `ctx.disposer.dispose()`.
* `tests/e2e/lib/`: `target.ts` (file URLs, the selector map for both targets, `isOn`, `hasFlag`, `meshIs` / `meshClass`,
  `fittedNames`, `plates`, `noNetwork`, `waitReady`, `openVersion`), `prototype-shim.ts`, `page.ts` (keys, mouse, touch and
  tap through CDP), `walks.ts` (doorWalks, glassWalks, wallWalks, walkThrough, installPageHelpers), `fps.ts`.
* `fixtures/` (see its README): models (incl. `broken/` with `expected.json`), stages, pictures, CSVs and goldens,
  presentation, prototype facts.

---

# The upload milestone (4 Nov 2026): upload a DWG and build it in the app

Design: `docs/upload/DESIGN.md` (cited U-n), `docs/upload/ACCEPTANCE.md` (A-1 ... A-11), `docs/upload/WORK_BREAKDOWN.md`
(owners, ports; its section 0 binds every step), `docs/upload/upload-contracts.ts` (shapes; copied verbatim to
`apps/web/src/upload/contracts.ts`). Contract issues: `docs/upload/contract-issues/<U0 ... U7, UI, UR>.md`, each step its
own. Everything above still holds; this adds:

* **The builder** is its own process in its own pinned Python, `services/builder/.venv` (Python 3.14.3; approved by the
  owner on 4 Nov). It never imports `walkthrough_api` and the API never imports it: they meet only through a run folder's
  JSON files. Run it with `node tools/run-builder-py.mjs ...` (`-B -P`, cwd `app/`, `PYTHONPATH=services/builder`,
  UTF-8, no bytecode, one OpenBLAS / OpenMP thread, `MPLBACKEND=Agg`, pytest's cache under `WT_TMP`; never `-I`, `-E`,
  `-s`). The venv is the only supported path; `WALKTHROUGH_BUILDER_PYTHON=C:\Python314\python.exe` (user-site
  libraries, no pytest) stands in for a diagnosis only. **No installs after the scaffold.**
* **LibreDWG** lives in `vendor/libredwg-0.14-win64/`, extracted unchanged from `vendor/libredwg-0.14-win64.zip` (the
  release zip, sha1 `edb5c011...`; both gitignored) by `npm run vendor:libredwg -- --zip <zip>`; the tracked
  `vendor/libredwg.manifest.json` lists every file's size and sha1 and `npm run check:pins` verifies them. GPL-3.0-or-later
  (`vendor/LIBREDWG-LICENCE.txt`): it runs ONLY as a separate program (`dwg2dxf.exe`, `dwgread.exe`), never linked or
  loaded, and never ships in the web app or the offline files. The full licence text is the owner's to fetch.
* **Drawings and DXFs are never served to clients and never put in git** (the root `.gitignore` ignores `*.dwg`,
  `*.dxf`; `app/.gitignore` ignores the store's `sources/`, `builds/`, `.uploads/`). Drawing text is untrusted.
* **The machine run lock** `%TEMP%\walkthrough-run.lock` (`WALKTHROUGH_RUN_LOCK`): one run at a time on the machine. A
  builder test that converts, reads or builds a real drawing in the test process is marked `heavy` (its fixture takes the
  lock); a test that spawns the worker is marked `worker` (never takes the lock: the worker does). Never both.
* **The reference** `WT_REF` (default `%TEMP%\wt-u0\ref`) is the scaffold's `npm run make:reference` output: the
  prototype chain run in a scratch copy with the vendored LibreDWG and the builder Python (the six drawings' DXFs and
  `prims.pkl` caches under `proj/detector/<name>/`, their detector outputs under `proj/detector/output/`, the bank's v2
  outputs under `proj/bank_test/`; `manifest.json`). Shared and read-only: a builder that needs a fresh copy of one
  drawing runs `npm run make:reference -- --only <bank|house|suite|tower> --out <WT_TMP>\ref`.
* Set for every run: `WT_TMP=%TEMP%\wt-u<n>`, `WALKTHROUGH_DATA_DIR=<WT_TMP>\data`, `WALKTHROUGH_CACHE_DIR=<WT_TMP>\cache`
  and your ports. Never `app/data` or the default cache in a test. The API's pytest wants `<WT_TMP>\api-tests` to exist
  (`mkdir` it once).

## Builder library list (`services/builder/requirements.lock.txt`, 20 pins; `npm run check:pins` imports each)

| Package | Version | | Package | Version |
|---|---|---|---|---|
| ezdxf | 1.4.4 | | contourpy | 1.4.0 |
| shapely | 2.1.2 (GEOS 3.13.1) | | cycler | 0.12.1 |
| numpy | 2.4.4 | | fonttools | 4.62.1 |
| matplotlib | 3.11.2 (freetype 2.14.3) | | kiwisolver | 1.5.1 |
| pillow | 12.2.0 | | packaging, pyparsing | 26.3, 3.3.3 |
| pytest | 9.1.1 | | python-dateutil, six | 2.9.0.post0, 1.17.0 |
| iniconfig, pluggy | 2.3.1, 1.7.0 | | typing_extensions | 4.15.0 |
| pygments, colorama | 2.21.0, 0.4.6 | | pypdf (added 8 Dec, the owner's approval; layered PDF only) | 6.14.2 |

The prototypes' own versions: the byte-identical goldens (the bank's model `c3a9408304a2`, stages, CSV, top view, `.ms`)
depend on them. Builder tests do NOT turn warnings into errors (that would change the vendored detector's control flow).

## Ports and temp folders (docs/upload/WORK_BREAKDOWN.md section 1)

Nothing of the foundation's 57x0 - 5726, 87x0 - 8726, 47x0 - 4726, 97x0 - 9726, nothing of the prototypes' 93xx - 94xx.

| Step | Web dev / harness | API | Preview | CDP | `WT_TMP` |
|---|---|---|---|---|---|
| U0 scaffold | 5730 | 8730 | 4730 | 9730 | `%TEMP%\wt-u0` |
| U1 intake and jobs | 5731 | 8731 | 4731 | 9731 | `%TEMP%\wt-u1` |
| U2 reader and suggestions | 5732 | 8732 | 4732 | 9732 | `%TEMP%\wt-u2` |
| U3 model builder | 5733 | 8733 | 4733 | 9733 | `%TEMP%\wt-u3` |
| U4 outputs | 5734 | 8734 | 4734 | 9734 | `%TEMP%\wt-u4` |
| U5 API | 5735 | 8735 | 4735 | 9735 | `%TEMP%\wt-u5` |
| U6 web screens | 5736 | 8736 (mock) | 4736 | 9736 | `%TEMP%\wt-u6` |
| U7 plan canvas | 5737 | 8737 | 4737 | 9737 | `%TEMP%\wt-u7` |
| UI integration | 5711 (e2e), 5710 (dev) | 8711 (e2e), 8710 (dev) | 4711 / 4710 | 9738 | `%TEMP%\wt-ui` |
| UR review and fix | 5739 | 8739 | 4739 | 9739 | `%TEMP%\wt-ur` |

## Who owns what in this milestone (docs/upload/WORK_BREAKDOWN.md; read anything, write only what you own)

* **U0 scaffold (frozen after it; nobody edits):** `services/builder/{pyproject.toml, requirements.lock.txt}`,
  `walkthrough_builder/{__init__, roles, names, keys, contracts}.py`, `walkthrough_builder/vendor/**`,
  `services/builder/tests/{conftest, kit, test_vendor, test_roles, test_names, test_keys, test_jsonfile, test_oslock,
  test_contracts}.py`; `services/api/walkthrough_api/models_upload.py` and the route decorators of
  `routes/{uploads, builds, offices}.py` and `createProject`; `apps/web/src/upload/contracts.ts`,
  `apps/web/src/plan/index.ts`'s signatures, `apps/web/test/upload-{contracts-copy.test.ts, fixtures.test-d.ts,
  generated-types.test-d.ts}`; `tools/{vendor-libredwg.py, run-builder-py.mjs, check-openapi-additive.mjs}`,
  `tools/upload/**` (except `gap-report.py`, U4's), `vendor/{libredwg.manifest.json, LIBREDWG-LICENCE.txt}`, the
  configs, `package.json` and `fixtures/upload/**` (except as below).
* **U1** `walkthrough_builder/{job, step, isolate, convert, losscheck, cache, runio}.py` and, after the scaffold,
  `jsonfile.py`, `oslock.py`; `services/builder/tests/test_u1_*.py`.
* **U2** `walkthrough_builder/{read, drawing, plangeom, units, levels, grid, areas, suggest, propose}.py`;
  `tests/test_u2_*.py`.
* **U3** `walkthrough_builder/build/**`, `tests/test_u3_*.py`, `fixtures/upload/settings/**` (after the scaffold).
* **U4** `walkthrough_builder/out/**`, `tests/test_u4_*.py`, `fixtures/upload/max-texts/**` (after the scaffold),
  `tools/upload/gap-report.py`.
* **U5** `services/api/walkthrough_api/**` except `models.py`, `models_upload.py` and the route decorators (bodies only:
  the 24 new routes answer 501 until then; `settings_check.py`, `jobs/**`, `bodyguard.py`, `check_file.py` are U5's
  after the scaffold), and `services/api/tests/**`.
* **U6** `apps/web/src/**` except `src/plan/**`, `src/api/generated/**`, `src/upload/contracts.ts`; `apps/web/test/**`
  except `test/plan/**` and the scaffold's three contract tests; `tests/e2e/upload.spec.ts`; the count lines of
  `web.spec.ts` / `web-leak.spec.ts`.
* **U7** `apps/web/src/plan/**` (bodies behind the scaffold's signatures), `apps/web/test/plan/**`,
  `tests/e2e/{plan-canvas, upload-walk}.spec.ts`, the viewer's CSV function in `furniture/logic.ts` and its test.

## Commands added (from `app/`)

| Command | Does |
|---|---|
| `npm run test:builder` | the builder's pytest (`services/builder/tests`) in the builder Python |
| `npm run make:reference -- --out <dir> [--only bank house suite tower]` | the prototype chain in a scratch copy (see above); exit 1 when a check fails |
| `npm run vendor:libredwg -- --zip <zip>` | copy, check, extract and (the first time) write the LibreDWG manifest; `-- --verify` checks the extraction; `-- --add-licence <file>` records the GPL text |
| `node tools/check-openapi-additive.mjs` | the API change is additive against the last commit (paths, schemas; the generated client by exported symbol) and the two contract copies are equal |
| `node tools/run-py.mjs -m walkthrough_api.check_file <kind> <file> [--model <model.json>]` | the API's record checks on one worker file (model, stages, presentation, drawing, plan, overlay, conversion, suggestions, settings, job, spec, launch, diff, pieces, openings, api, office, inputs) |
| `node tools/run-builder-py.mjs tools/upload/make-test-dxf.py small` or `hostile <out.dxf>` | the synthetic test drawings (deterministic) |
| `node tools/run-builder-py.mjs tools/upload/check-derived-mapping.py` | each settings fixture's derived detector mapping against `detector/output/` |
| `node tools/run-builder-py.mjs tools/upload/make-fixtures.py [--only <part>]` | re-makes `fixtures/upload/` (scaffold tool) |
| `node tools/run-api.mjs --port <p> --data <dir> --seed-fresh` | serves a freshly seeded store (the e2e config does this; refuses `app/data`) |

---

# The rooms milestone (10 - 11 Nov 2026): rooms and slabs, then stairs you can climb

Design: `docs/rooms/DESIGN.md` (cited R-n), `docs/rooms/ACCEPTANCE.md` (RA-1 ... RA-18), `docs/rooms/WORK_BREAKDOWN.md`
(owners, ports; its section 0 binds every step). Contract issues: `docs/rooms/contract-issues/<R0 ... R7, RI, RR>.md`, each
step its own. Everything above still holds; this adds:

* **Git**: the folder is a repository now, the branch is `milestone-rooms`. No step commits, switches branches, stashes
  or pushes; the main session commits. `git show`, `git diff` and `git status` are fine.
* **Never start a server on 5710 or 8710** (the owner's `npm run dev`). **Never write `app/data`** (the owner's store)
  and never the default cache: `WALKTHROUGH_DATA_DIR=<WT_TMP>\data`, `WALKTHROUGH_CACHE_DIR=<WT_TMP>\cache`. Browser specs
  run with `WT_DATA_DIR` and `WT_OFFLINE_DIR` on a freshly seeded temp store; a project a spec makes has an `e2e-` id.
* **No reload**: `npm run dev` and `node tools/run-api.mjs` do not reload the API when its code changes. After a change
  to `services/api/**`, stop your server and start it again: a check made before the restart tested the old code.
  Builder code needs no restart (the worker is a new process for every build); the web dev server still hot-reloads.
* **Nobody writes `dist/` while the builders run in parallel.** A builder that needs the viewer template builds it into
  its own temp folder (`--outDir`, as `packages/viewer/test/harness/core/make-e2e-offline.mjs:5-9`).
* **The new rules switch on through three options** (`BuildSettings.options.slabs / ceilings / stairs`). A missing key is
  the old rule (`OLD_RULES`: `closed-rooms`, `off`, `lines`); every new draft gets `NEW_RULES` (`network`, `auto`,
  `climb`). Both sets are named once in each contract (both TypeScript copies, `models_upload.py`,
  `walkthrough_builder/contracts.py`). A model is BuiltModel v2 when it has the `stairways` key.
* **Nothing old moves.** `services/builder/tests/test_r_old_rule.py` pins every output file of the five old-rule builds
  (`fixtures/rooms/old-rule.sha1.json`); `packages/viewer/test/unit/modes/walk-parity.test.ts` pins how the six old
  models walk (`test/fixtures/walk-parity.json`, within 1e-9 m). Both stay green after every change; nobody edits them
  or records them again. The door finder is frozen (`test_vendor.py`).
* **The tracer** (R-12.3): `build/network.py`, `rooms.py`, `slabs.py`, `xmarks.py`, `ceilings.py` (R1's) and
  `build/stairs_read.py`, `stairs_build.py` (R2's) are thin but working, wired into `bank.build_floors_network` behind
  `slabs: 'network'`. `services/builder/tests/test_r_tracer.py` builds `make-stair-dxf.py straight` through the app's
  reader, `build()`, the outputs and the API's checks: it stays green while the bodies are replaced.
* **The reference building** (`tools/rooms/make-reference-building.py`) and everything derived from it are the contract
  (`fixtures/README.md`, the rooms section): the builder's output must equal its model's treads, landings, well and
  stairway within 1 mm.
* **Shared and read-only**: `WT_REF` (`%TEMP%\wt-u0\ref`), `WT_REF_R0` (`%TEMP%\wt-r0\ref`: the new suite read by the
  app's reader; `node tools/run-builder-py.mjs tools/rooms/make-suite-cache.py` makes it again), the copy of the upload
  acceptance store `%TEMP%\wt-r0\acc-9nov`, and `docs/rooms/reference/**`.
* **`WT_INTEGRATION=1`**: a missing reference or worker fails instead of skipping. **`WT_ACCEPTANCE=1`**: runs the tests
  marked `acceptance` (every door undone, the two-process builds, `upload-walk` on 13 files); without it they are
  deselected, so a plain run skips nothing.
* **Frozen after the scaffold R0, for everyone** (besides the contracts of R-12.7, which R0 changed once): `services/
  builder/tests/{conftest, kit, rooms_kit, test_contracts, test_u3_helpers, test_r_old_rule, test_r_tracer,
  test_r_fixtures}.py`, `fixtures/rooms/old-rule.sha1.json`, `package.json`, `tools/make-broken-fixtures.mjs`,
  `tools/check-openapi-additive.mjs` and its rules, `tools/rooms/make-reference-building.py` and what is derived from it
  (`fixtures/models/{rooms-reference, stairs-*}.model.json`, `fixtures/rooms/**` except `keys/{house, suite}.json`),
  `apps/web/src/build/testids.ts`, the signatures of `apps/web/src/plan/index.ts`, `apps/web/test/rooms-testids.test.ts`,
  the parity golden, its recorder and its test, `docs/rooms/reference/**`.

## Ports and temp folders (docs/rooms/WORK_BREAKDOWN.md section 1)

Nothing of 5710 - 5739 / 8710 - 8739 / 4710 - 4739 / 9710 - 9739, nothing of the prototypes' 93xx - 94xx.

| Step | Web dev / harness | API | Preview | CDP | `WT_TMP` |
|---|---|---|---|---|---|
| R0 scaffold | 5740 | 8740 | 4740 | 9740 | `%TEMP%\wt-r0` |
| R1 network, rooms, slabs, ceilings | 5741 | 8741 | 4741 | 9741 | `%TEMP%\wt-r1` |
| R2 stairs | 5742 | 8742 | 4742 | 9742 | `%TEMP%\wt-r2` |
| R3 outputs | 5743 | 8743 | 4743 | 9743 | `%TEMP%\wt-r3` |
| R4 viewer | 5744 | 8744 | 4744 | 9744 | `%TEMP%\wt-r4` |
| R5 API | 5745 | 8745 | 4745 | 9745 | `%TEMP%\wt-r5` |
| R6 staff app, plan canvas and their specs | 5746 | 8746 (mock) | 4746 | 9746 | `%TEMP%\wt-r6` |
| R7 viewer browser tests | 5747 | 8747 | 4747 | 9747 | `%TEMP%\wt-r7` |
| RI integration | 5748 (the owner's path), the e2e config's 5711 / 8711 | 8748 | 4748 | 9748 | `%TEMP%\wt-ri` |
| RR review and fix | 5749 | 8749 | 4749 | 9749 | `%TEMP%\wt-rr` |

## Who owns what in this milestone (docs/rooms/WORK_BREAKDOWN.md; read anything, write only what you own)

* **R1** `walkthrough_builder/build/{network, rooms, slabs, xmarks, ceilings}.py`, `build/__init__.py`, the
  `slabs: 'network'` branch of `build/bank.py` (`build_floors_network`, `apply_cuts`; `floor_walls` and the
  `'closed-rooms'` loop untouched), `build/{model, settings, fixes, report}.py`, `propose.py`,
  `services/builder/tests/test_r1_*.py`, `fixtures/upload/settings/*-rooms.json`, `fixtures/rooms/keys/house.json`.
* **R2** `build/{stairs_read, stairs_build}.py`, `tests/test_r2_*.py`, `tools/rooms/make-stair-dxf.py`.
* **R3** `walkthrough_builder/out/**`, `fixtures/upload/max-texts/upload.json`, `tools/upload/gap-report.py`,
  `tests/test_r3_*.py`.
* **R4** `packages/viewer/src/**` except `furniture/**` and `contracts.ts`; `packages/viewer/test/**` except the parity
  golden, its recorder and its test.
* **R5** `services/api/walkthrough_api/**` except `models.py`, `models_upload.py`, `store/base.py`'s records and the
  route decorators; `services/api/tests/**`.
* **R6** `apps/web/src/**` except `src/api/generated/**`, `src/upload/contracts.ts`, `src/build/testids.ts` and the
  signatures of `src/plan/index.ts`; `apps/web/test/**` except the scaffold's contract tests;
  `tests/e2e/{rooms, plan-canvas}.spec.ts` and the change in `tests/e2e/upload.spec.ts`.
* **R7** `tests/e2e/stairs.spec.ts`, the `stairWalks` addition to `tests/e2e/lib/walks.ts`, `tests/e2e/lib/target.ts`,
  `tests/e2e/upload-walk.spec.ts`.
* **RI** integration; `services/builder/tests/test_r_rooms_golden.py`, `fixtures/rooms/keys/suite.json`,
  `docs/rooms/GAPS.md`, the new steps of `tools/rooms/acceptance/run.mjs`. **RR** review and fix.

## Commands added (from `app/`)

| Command | Does |
|---|---|
| `node tools/run-builder-py.mjs tools/rooms/make-stair-dxf.py <variant>\|all <dir>` | the synthetic stair drawings (straight, L, U, two-floor, no-direction, down-up-pair, split-level), one DXF per floor and a manifest of what was drawn and what is expected |
| `node tools/run-builder-py.mjs tools/rooms/make-reference-building.py dxf <dir>` | the reference building's two plans and its manifest (`fixtures` and `stairs` re-make the frozen fixtures: the scaffold's, not for builders) |
| `node tools/rooms/make-fixture-store.mjs --out <dir> [--stairs]` | a tiny store holding the reference building as one saved version (the browser specs' store) |
| `node tools/rooms/reference.mjs versions\|outside --check` | every saved version of `app/data` and every file outside `app/` is as it was when the milestone started |
| `node tools/rooms/reference.mjs store <dir> --check docs/rooms/reference/acc-9nov.versions.sha1` | the same for the upload acceptance store's copy |
| `node tools/rooms/acceptance/run.mjs --list` / `[--only ...] [--tmp <dir>]` | the upload milestone's acceptance scripts, pointed at your temp folder and ports, one JSON result (RI adds the new steps) |
| `node tools/check-openapi-additive.mjs [--base 9eb2d58]` | additive against `66b4c06` (the default: the API before this milestone) or the foundation |
| `node tools/run-builder-py.mjs tools/rooms/make-suite-cache.py` | the new suite's reader cache into `%TEMP%\wt-r0\ref\suite-revit` |
| `WT_ACCEPTANCE=1 npm run test:builder` | also the tests marked `acceptance` |

---

# The door finder's second round (17 - 18 Nov 2026): door finder 2, the door-symbol flag, K and L

Design: `docs/doors/DESIGN.md` (sections cited DR-n, criteria DRA-1 ... DRA-24; its section 6 binds every step: the
work packages, owners, ports and order). The owner said yes to both questions on 17 Nov: the Layers step's tick "also
holds loose furniture" (Q1, DR-3.7) and adding a door by hand (Q2, DR-3.2.6) are built. Contract issues:
`docs/doors/contract-issues/<O0 ... O4, OI, OR>.md`, each step its own (OD keeps its record in
`detector/fix_round_<date>/`). Everything above still holds; this adds:

* **Git**: the branch is `doors-round`, the main session's. No step commits, switches branches, stashes or pushes, and
  nothing is pushed by the agents. `git show`, `git diff` and `git status` are fine.
* **The owner's app serves this working tree** (no worktree, DR-6.1). Its `npm run dev` (5710 / 8710) keeps the API's old
  code until it is restarted: from O1 on, a new upload's reading fails there (the old API refuses `options.openings`),
  and from O3 on, saving a room fix does too (`of`). The owner was told; STATUS and the hand-over say "restart
  `npm run dev` after the merge". Never start a server on 5710 or 8710, never write `app/data`, `dist/` or the default
  cache: every run sets `WT_TMP`, `WALKTHROUGH_DATA_DIR=<WT_TMP>\data`, `WALKTHROUGH_CACHE_DIR=<WT_TMP>\cache` and your
  ports. One headless Edge at a time (`tools/edge-lock.mjs`); heavy builder tests take the machine run lock themselves.
* **One batch, tested once, reviewed once** (the owner's way since 16 Nov): each step runs quick targeted checks only (its
  new tests, the existing tests of the files it touches, the typecheck), never the full suites or the full e2e run.
  OI runs everything once (DRA-23) and OR reviews once (DR-7.7).
* **The door finder is an option** (DR-3.1): `BuildSettings.options.openings` is `'v1' | 'v2' | null`. Missing, null or
  `'v1'`: the first finder (`vendor/openings.py`, 28 Oct) and today's floors rules, byte for byte. `'v2'`: door finder 2
  and the floors rules that read it. Its two sets are named once in each of the four contracts (both TypeScript copies,
  `models_upload.py`, `walkthrough_builder/contracts.py`): `OLD_FINDER = {openings: 'v1'}`, `NEW_FINDER = {openings:
  'v2'}`, a pair of their own beside `OLD_RULES` / `NEW_RULES`, which stay as pinned. New drafts get `NEW_RULES` +
  `NEW_FINDER`; "the earlier way" writes `OLD_RULES` + `OLD_FINDER`; an open draft is never rewritten (DR-3.1.2's
  table). The other new members (all optional): `BuildSettings.wallsWithFurniture`, `RoomFix.of` (`RoomFixMemory`),
  `Fixes.addedOpenings` (`AddedOpening`), the flag kinds `door-symbol`, `room-fix-moved`, `loose-furniture`,
  `Flag.ref.across`, `BuildResultInfo.doorFinder`; the builder's report classes `FloorReportDoors`, `FixesReportDoors`.
* **Door finder 2** is `detector/openings_v2.py` (OD's: never edit anything under `detector/`), vendored byte for byte as
  `walkthrough_builder/vendor/openings_v2.py`. `load('openings_v2')` loads it beside the first finder: both need
  OPENINGS_DATA and share one `geomkit` and one `prims`, and either loads first or alone. Its interface is DR-2.8:
  `Floor`, `scaled`, `detect_floor(fl, furniture_layers=())`, `finish`, `SLOW_FLOOR` 60, `FRAME_ROWS_MAX` 3000, and the
  new `extras(fl, ops)` -> `symbolsUnmatched`, `swingItems`, `furnitureItems`; its input checks raise `ValueError`.
  Drop 1 (sha1 `71f71477fed1`, gate-checked) is vendored by O0. Drop 2 changes rule internals only: OI copies it in at
  its start (the copy and its `VENDOR.json` row only). After the review (OR, 19 Nov) the vendored file is sha1
  `0b9b7f77f77a`: rule fixes, gate run again (`docs/doors/contract-issues/OR.md` section 4). Its row in `test_vendor.py`'s `EXPECTED` has no sha1 prefix, so
  `test_vendor.py` is not edited again. Reference outputs: `detector/output_v2/`.
* **Nothing old moves** (DR-5), green and unedited after every change: `test_r_old_rule.py` with
  `fixtures/rooms/old-rule.sha1.json`; `walk-parity.test.ts`; `test_r_rooms_golden.py` (the `-rooms` settings name no
  finder, so they build v1); `test_u3_detect.py` (the v1 oracle, 24 / 25 / 86 / 25 / 31 / 34); `BANK_NEW_RULE_SHA1` in
  both files; `test_contracts.py`, `test_r_tracer.py`, `test_r_fixtures.py`, `rooms-testids.test.ts`,
  `upload-contracts-copy.test.ts`; `node tools/rooms/reference.mjs versions --check` and `store %TEMP%\wt-r0\acc-9nov
  --check docs/rooms/reference/acc-9nov.versions.sha1`; `git status --porcelain -- . ":(exclude)app"` lists only OD's
  detector files. A guarded or frozen file is edited only where DR-5's "Updated on purpose" table names it for your
  step, with the reason in your note.
* **The round's test drawings and fixtures** (O0's): `tools/doors/make-door-dxf.py` (six variants, each a DXF and a
  manifest of what is drawn and what is expected: `measured` figures read off the vendored finders, `design` ones for
  the steps to make true); `fixtures/upload/settings/<bank, house, suite, tower, suite-revit>-doors.json` (the `-rooms`
  ones plus `options.openings: 'v2'`; `suite-revit-doors.json` also `wallsWithFurniture: ["0"]`);
  `fixtures/doors/room-names.cases.json` (the one names rule of DR-3.5.6, written out step by step: the web and the
  builder each pass every case, and the API takes every case's `names`).
* **Drawing text is untrusted**, as everywhere: layer names, room names (also in `of`), a symbol's layer into the DOM as
  text only.
* **Frozen after O0, for everyone**: the four contract copies, `apps/web/openapi.json` and `src/api/generated/**`;
  `walkthrough_builder/vendor/**` (but for OI's drop 2, and OR's re-vendor if a fix touches door finder 2) and
  `test_vendor.py`; `with_doors_defaults` and the fixture round trip in `services/api/tests/test_upload_scaffold.py`;
  `fixtures/upload/settings/*-doors.json`, `fixtures/doors/**`, `tools/doors/make-door-dxf.py`; and everything the
  earlier milestones froze. A defect goes in your own
  `docs/doors/contract-issues/<step>.md`: work around it in your own files and say so.

## Ports and temp folders (docs/doors/DESIGN.md DR-6.2)

This round's block, free in every table above and in the docs: 5770 - 5776, 8770 - 8776, 4770 - 4776, 9770 - 9776.
Nothing of the prototypes' 93xx - 94xx.

| Step | Web dev / harness | API | Preview | CDP | `WT_TMP` |
|---|---|---|---|---|---|
| OD detector | - | - | - | - | `%TEMP%\wt-od` |
| O0 scaffold | 5770 | 8770 | 4770 | 9770 | `%TEMP%\wt-o0` |
| O1 builder | 5771 | 8771 | 4771 | 9771 | `%TEMP%\wt-o1` |
| O2 API | 5772 | 8772 | 4772 | 9772 | `%TEMP%\wt-o2` |
| O3 staff app | 5773 | 8773 (mock) | 4773 | 9773 | `%TEMP%\wt-o3` |
| O4 browser specs | 5774 | 8774 | 4774 | 9774 | `%TEMP%\wt-o4` |
| OI integration | 5775; the e2e config's 5711 / 8711 | 8775 | 4775 | 9775 | `%TEMP%\wt-oi` |
| OR review and fix | 5776 | 8776 | 4776 | 9776 | `%TEMP%\wt-or` |

## Who owns what in this round (docs/doors/DESIGN.md DR-6.2; read anything, write only what you own)

* **OD** detector: private work in `%TEMP%\wt-od`; in the project only at its drops: `detector/openings_v2.py`,
  `detector/output_v2/**`, `detector/mappings/suite_revit.json`, `detector/fix_round_<date>/**`, the detector README's
  section.
* **O0** scaffold (frozen after it): the contract change of DR-4 in the four copies and the generated client;
  `walkthrough_builder/vendor/**` (drop 1) and `services/builder/tests/test_vendor.py`; the `FLAG_KIND_TEXT`
  placeholders; `test_upload_scaffold.py`'s helper; `fixtures/upload/settings/*-doors.json`, `fixtures/doors/**`,
  `tools/doors/make-door-dxf.py`; `docs/doors/contract-issues/O0.md`; this section.
* **O1** builder: `walkthrough_builder/build/{detect, settings, doors (new), report, network, rooms, bank,
  __init__}.py`, `propose.py`, `out/overlay.py`; `services/builder/tests/test_o1_*.py`.
* **O2** API: `walkthrough_api/drafts/{adopt, builds}.py`, `settings_check.py`; `services/api/tests/test_o2_*.py` and the
  lines DR-5 updates on purpose (`test_r5_rules.py:113`, `test_r5_builder.py:45-51` and `:151-157`). No route, decorator
  or path changes.
* **O3** staff app: `apps/web/src/build/**` (the `FLAG_KIND_TEXT` words are O3's from now on), `src/plan/{controller,
  hit, draw, colours, marks}.ts` (no signature of `plan/index.ts` changes), `apps/web/test/doors/**`, the mock API, and
  the rooms tests' updates DR-5 names. Test ids are declared where they are used (`testids.ts` is frozen).
* **O4** browser specs: `tests/e2e/doors.spec.ts`; `plan-canvas.spec.ts`'s box test (DR-5); checks of `rooms.spec.ts`
  and `upload.spec.ts`.
* **OI** integration: drop 2 (the copy and its `VENDOR.json` row only); `test_o_doors_golden.py` (provisional, marked
  acceptance); `test_o2_builder.py::test_bank_new_draft_v2`; the acceptance tools' updates and figures (DR-5); the one
  full run; `docs/doors/GAPS.md`, the STATUS section, the plan row. **OR**: the one review and its fixes, the affected
  tests again; a re-vendor if a fix touches `openings_v2.py`.

## Commands added (from `app/`)

| Command | Does |
|---|---|
| `node tools/run-builder-py.mjs tools/doors/make-door-dxf.py <variant>\|all <dir>` | the synthetic door drawings (found, fill, lines-across, casement, terrace, folded), one DXF per variant (floor L1, mm) and a manifest of what is drawn and what is expected; deterministic; `services/builder/tests/rooms_kit.py`'s `_plan` and `plan_settings` read a manifest as they read a stair drawing's |
| `node tools/check-openapi-additive.mjs --base 8195ec1` | the API change is additive against the API before this round (the default base, `66b4c06`, must pass too) |

---

# Box editing and the 3ds Max round trip (24 Nov 2026 -): step BE

Design: `docs/boxes/BE-DESIGN.md` (sections cited BE-n, criteria BEA-1 ... BEA-19; BE-12 binds every step: the work
packages, owners, ports and order; BE-16 records the main session's decisions). It builds on the delete-one-box step
(`docs/boxes/DESIGN.md`, cited BX-n; record `docs/contract-issues/BX.md`). The owner asked for speed on 24 Nov, so
BE-15's three recommended answers are built: about 122 h recorded, a 3ds Max file saved in the same version with Undo,
and moving, turning and sizing drawn boxes in the app. Contract issues: `docs/contract-issues/<BE0 ... BE4, BEI, BER,
BEM>.md`, each step its own. Everything above still holds; this adds:

* **Git**: the branch is `box-edit`, the main session's. No step commits, switches branches, stashes or pushes; the main
  session commits a checkpoint after BE0, after BE1 - BE4, after BEI and after BER. `git show`, `git diff` and
  `git status` are fine.
* **The owner's app serves this working tree** (5710 / 8710): never start a server there, never write `app/data`,
  `dist/` or the default cache. Every run sets `WT_TMP`, `WALKTHROUGH_DATA_DIR=<WT_TMP>\data`,
  `WALKTHROUGH_CACHE_DIR=<WT_TMP>\cache` and your ports; keep `WT_TMP` paths short. One headless Edge at a time
  (`tools/edge-lock.mjs`); heavy builder tests take the machine run lock themselves.
* **Another run works at the same time** (BE-16 item 6): the held-out test of door finder 2 writes only under
  `PROJECT/detector/blind_run_pres3/`, `PROJECT/detector/keys/pres3/` and `%TEMP%\wt-h6`. No BE step touches
  `PROJECT/detector/`.
* **One batch, tested once, reviewed once**: each step runs only its targeted checks (BE-12.1) and the tests it adds;
  BEI runs everything once (BEA-1's guards included), BER reviews once (four reviewers, one fixer).
* **Nothing old moves** (BEA-1): saved versions and every file outside `app/`; `test_r_old_rule.py`,
  `walk-parity.test.ts`, `test_vendor.py`, `test_u4_maxscript.py`, `test_furniture_csv.py`, the rooms and doors goldens,
  `close-removed.cases.json`, the reference checks (`node tools/rooms/reference.mjs versions --check`, `outside
  --check`); BX's promises the design keeps. A pinned or guarded test is edited only where BE-11.3 names it for your
  step, with the reason in your note; before finishing, grep the test tree for the pins your change touches.
* **No builder change** (BE-10.1): nothing under `services/builder/walkthrough_builder/` changes. The API never
  imports the builder; the builder never imports `walkthrough_api`. The fixture tools below use the builder's code read
  only.
* **The record** is the BX file `versions/<n>/overrides.json`: `pieceEdits` entries gain `kind`, `name`, `place`; five
  sibling keys `kindEdits`, `addedKinds`, `addedBoxes`, `lastAdded`, `maxScenes`, each absent when empty, never a null
  (BE-3). **One derived view** (BE-3.7), `effectiveFurniture` in TypeScript and `furniture_edits.effective` in Python,
  feeds every output; both pass `packages/viewer/test/fixtures/furniture/effective.cases.json` (its header states the
  rules R0 - R10; BE1 owns it after BE0, BE2 reads it).
* **The 3ds Max download** is the stored script with B, the Send to walkthrough additions (`max_send_block.py`, BE0's;
  constant per version), then A, the edits (`max_edits.py`, BE2's). The MAXScript stays thin; every number is worked
  out by the API (`max_send.py`). It is ASCII with CRLF, never converts or collapses anything (the boxes stay Box
  primitives), and escapes every text from the drawing or from staff. Nothing of it has run in 3ds Max: the 3D team's
  run (BEA-18, step BEM) decides; their files become tests.
* **Drawing text, kind labels, box names and anything read from a 3ds Max file are untrusted**: DOM text only (React
  text, `textContent`), never `innerHTML`; the formula guard in the CSV.
* **The contract change of BE-6 was made once, by BE0** (`docs/contract-issues/BE0.md`): `PiecePlace`, `PieceEdit.kind
  / name / place`, `KindEdit`, `AddedKind`, `AddedBox`, `MaxScene`, `FurnitureEdits`, the five keys on
  `HeightOverridesFile` and `ViewerProject`, `boxeschange` / `pieces` with `edits` and `'edited'`,
  `Viewer.getFurnitureEdits` / `setFurnitureEdits`, the twelve `FurnitureApi` members (with `PlaceChange`, `NewBox`,
  `BoxOutline`), the view flags, `FurnitureCsv`'s `edits`, `EffectiveFurniture`; `models.py` likewise (answers without
  nulls), the store record, the route `readMaxSend` (`POST .../furniture-max-send`, 501 until BE2 writes its body),
  40 operations. The new `Viewer` and `FurnitureApi` methods are optional in the contract only so the scaffold's
  typecheck held before the viewer has them: the viewer of step BE has every one.

## Ports and temp folders (docs/boxes/BE-DESIGN.md BE-12)

This milestone's block, free in every table above and in the docs: 5780 - 5787, 8780 - 8787, 4780 - 4787, 9780 - 9787.
Nothing of the prototypes' 93xx - 94xx.

| Step | Web dev / harness | API | Preview | CDP | `WT_TMP` |
|---|---|---|---|---|---|
| BE0 scaffold | 5780 | 8780 | 4780 | 9780 | `%TEMP%\wt-be0` |
| BE1 viewer | 5781 | - | 4781 | 9781 | `%TEMP%\wt-be1` |
| BE2 API | - | 8782 | - | 9782 | `%TEMP%\wt-be2` |
| BE3 staff app | 5783 | 8783 (mock) | 4783 | 9783 | `%TEMP%\wt-be3` |
| BE4 browser specs | 5784 | 8784 | 4784 | 9784 | `%TEMP%\wt-be4` |
| BEI integration | 5785; the e2e config's 5711 / 8711 | 8785 | 4785 | 9785 | `%TEMP%\wt-bei` |
| BER review and fix | 5786 | 8786 | 4786 | 9786 | `%TEMP%\wt-ber` |
| BEM the 3D team's run | 5787 | 8787 | 4787 | 9787 | `%TEMP%\wt-bem` |

## Who owns what in this milestone (docs/boxes/BE-DESIGN.md BE-12; read anything, write only what you own)

* **BE0** scaffold (frozen after it, for everyone): BE-6 in every copy (both `contracts.ts`, `models.py`,
  `store/base.py`'s record and protocol, the route decorator of `readMaxSend`, `apps/web/openapi.json` and the generated
  client, the three frozen operation lists, the three typed literals' stubs); `walkthrough_api/max_send_block.py` and
  `services/api/tests/test_be_max_send_block.py`; `effective.cases.json`'s format and first cases (BE1's after BE0);
  `fixtures/boxes/**` (`builtin-kinds.json`, `max-cases.json`, `max-oracle/`, `max-scripts/`, `max-send/`);
  `tools/boxes/**`; `services/builder/tests/test_be_builtin_kinds.py`; `docs/boxes/for-3d-team/**` (the early script and
  the draft `FOR_3D_TEAM.md`); `docs/contract-issues/BE0.md`; this section.
* **BE1** viewer: `packages/viewer/src/furniture/**`, `viewer.ts`, `offline/entry.ts`, `testhook/hook.ts`; their unit
  tests (`viewer-events.test.ts` if a line moves); `effective.cases.json` after BE0; the harness specs
  `furniture/{box-edit (new), furniture, box-delete}.spec.ts`.
* **BE2** API: `furniture_edits.py`, `max_edits.py`, `max_send.py`, `piece_edits.py`, `furniture_csv.py`, `views.py`,
  the route bodies, `store/local.py`'s `write_overrides` and carry call, `seed/**`; `services/api/tests/test_be_*.py`
  (not BE0's two) and BE-11.3's API pins.
* **BE3** staff app: `apps/web/src/**` (not generated), `apps/web/test/**` (mock API, fake viewer, `web-kit.ts`).
* **BE4** browser specs: `tests/e2e/{box-edit, max-send}.spec.ts`, BE-11.3's lines in `web.spec.ts`,
  `upload.spec.ts:215-223`, `box-delete.spec.ts` (if a line moves), `leak.spec.ts`.
* **BEI** integration: the one full run, the guards, `docs/boxes/BE-GAPS.md`, `docs/boxes/FOR_3D_TEAM.md` (final), the
  team's file as a fixture if it came, STATUS (the plan and the product doc are the main session's). **BER**: the one
  review and its fixes. **BEM**: the 3D team's run: their files as fixtures, fixes in `max_send_block.py` /
  `max_send.py`, `test_the_3d_teams_file`, the affected tests.

Order: BE0 (the early script goes to the 3D team at once); BE1, BE2 and BE3 side by side (BE3 against the mock API and
the fake viewer; BE1 and BE2 meet only in the case file); BE4 when BE1 - BE3 are in; BEI; BER; BEM when the team's report
is in.

## Commands added (from `app/`)

| Command | Does |
|---|---|
| `node tools/check-openapi-additive.mjs` / `--base 9eb2d58` / `--base 8195ec1` | the API change is additive against the API before rooms (default), the foundation, and before the doors round (BEA-15: all three must pass) |
| `node tools/run-builder-py.mjs tools/boxes/make-builtin-kinds.py [--check]` | `fixtures/boxes/builtin-kinds.json` from the vendored `furniture_kit.KINDS` |
| `node tools/run-builder-py.mjs tools/boxes/make-max-oracle.py [scripts] [oracle] [--check]` | `fixtures/boxes/max-scripts/<profile>.ms` (the bank v2 model through today's generator, three profiles) and `fixtures/boxes/max-oracle/` (the vendored generator's lines for each case of `max-cases.json`, and the cases' model script `tiny.ms`) |
| `node tools/run-py.mjs tools/boxes/make-send-files.py [--check]` | the Send to walkthrough input files of the bank's v2 and their manifest (`fixtures/boxes/max-send/`), from a model of 3ds Max and the button's own JSON templates |
| `node tools/run-py.mjs tools/boxes/make-send-script.py [--out <dir>] [--docs]` | the early script for the 3D team (the bank's v2 script with the Send additions) and the draft `FOR_3D_TEAM.md` into `%TEMP%\wt-be0\for-3d-team\` (and with `--docs` into `docs/boxes/for-3d-team/`), after the anchor checks |
| `node tools/run-py.mjs -m pytest services/api/tests/test_be_max_send_block.py -q` | the Send additions: anchors once in every furnished script, stored lines kept, JSON templates against `keys.json`, refusals |
| `node tools/run-builder-py.mjs -m pytest services/builder/tests/test_be_builtin_kinds.py -q` | the kit's kinds table equals `builtin-kinds.json` |

---

# The rest of the first working version (8 Dec 2026 -): step FV

Design: `docs/fv/FV-DESIGN.md` (sections cited FV-n, criteria FVA-1 ... FVA-23; FV-10 binds every step: the work packages,
owners, ports and order; FV-14 records the main session's decisions and wins over the earlier sections). What to look at
first and where the code can go wrong: `docs/FOCUS-AND-RISKS.md`. The owner chose all of it as one batch (8 Dec) and
added pypdf for the layered PDF. Contract issues: `docs/contract-issues/<FV0, FV0b, FV1 ... FV7, FVI, FVR, FVM>.md`, each
step its own. Everything above still holds; this adds:

* **The owner's way (8 Dec): the planner writes the work orders, Sonnet writes the code.** The session model plans (the
  focus, the risks, each work order: what to build, in which files, what can go wrong there, how to check it) and reads
  each result before the next order goes out; Sonnet agents write the code and run only the quick checks of what they
  touched. **One full test run (FVI) and one review (FVR: five readers, then one fixer) at the very end**, no fresh check
  of the fixes, nothing left over from a step is retested before then; what is left goes to the next batch. No large
  automatic workflow starts without the owner's go.
* **Git**: the branch is `first-version-rest`, the main session's (from `main` 3e8ff3b, where box editing was merged on
  8 Dec). No step commits, switches branches, stashes or pushes, and nothing is deployed (the owner deploys, always); the
  main session commits a checkpoint after FV0, after each group, after FV7, after FVI and after FVR. `git show`, `git
  diff` and `git status` are fine.
* **The owner's app serves this working tree** (5710 / 8710): never start a server there, never write `app/data`, `dist/`
  or the default cache. Every run sets `WT_TMP=%TEMP%\wt-fv<n>`, `WALKTHROUGH_DATA_DIR=<WT_TMP>\data`,
  `WALKTHROUGH_CACHE_DIR=<WT_TMP>\cache` and your ports; one headless Edge at a time (`tools/edge-lock.mjs`); heavy
  builder tests take the machine run lock themselves. **Two folders per step** (FV-10): notes, logs and results (a
  `NOTES.md` kept as you work, so a cut-off loses nothing) in `PROJECT\.claude\scratch\fv\<step>\`; `WT_TMP` holds only what
  a run rebuilds (stores, caches, pytest folders) and stays short (the store refuses paths past 259 characters; Windows
  empties `%TEMP%` after some days).
* **Nothing old moves** (FVA-1): saved versions and every file outside `app/` (`node tools/rooms/reference.mjs versions
  --check`, `outside --check`); `test_r_old_rule.py`, `walk-parity.test.ts`, `test_vendor.py`, `test_u4_maxscript.py`,
  `test_furniture_csv.py`, the rooms and doors goldens, `test_u3_detect.py`, `BANK_NEW_RULE_SHA1`, `close-removed.cases.json`,
  heights-only `overrides.json` bytes and PUT body, the offline file's Node = Python equality without FV data, the
  furniture harness's pixel checks, `fixtures/fv/scene-before.json`. **A version with no FV data and an empty library draws,
  walks and downloads exactly as today.** A guarded or frozen test is edited only where FV-9.3 names it for your step, with
  the reason in your note; before finishing, grep the test tree for the pins your change touches.
* **The record**: `versions/<n>/overrides.json` gains six keys beside BE's: `modelChoices` (inside `FurnitureEdits`, so it
  travels with `boxeschange`, undo and the saver), `looks`, `finishes`, `light`, `lightKindEdits`, `views` (the
  `SceneEdits`), each absent when empty or off, never a null (FV-2.5, FV-3.4, FV-4, FV-5). **The library** is one for every
  project: `data/library/index.json` and content-addressed `data/library/blobs/<sha1>` (never in git: `app/.gitignore`);
  an original model is never served. Finishes, light and colours start "as built" in every version.
* **Rules written twice** (TypeScript and Python; `FOCUS-AND-RISKS.md` T5): the model resolution (`resolveModels` /
  `fv_models.resolve`, against `fixtures/fv/choices.cases.json`) and the finish matching (against
  `fixtures/fv/finish-match.cases.json`), and the place rule of `effective.cases.json` (a place keeps its real turn in
  [0, 360), built 8 Dec). A change starts as a case in the shared file, then both languages; the place rule also lives in
  three test doubles (the mock API, the fake viewer, the mock 3ds Max reader).
* **Light fittings are an option, as the door finder** (FV-3.7): `BuildSettings.options.lights` is `'read' | null`. Missing
  or null: no fitting is read, today's build byte for byte. `'read'`: fittings are read from the lighting layers and the
  model gains `lights` and `lightKinds` (written only when at least one fitting is read). The two sets are named once in
  each of the four contracts (both TypeScript copies, `models_upload.py`, `walkthrough_builder/contracts.py`):
  `OLD_LIGHTS = {lights: null}`, `NEW_LIGHTS = {lights: 'read'}`, a pair of their own beside the rule and finder sets,
  which stay as pinned. New drafts get `NEW_LIGHTS`; an open draft is never rewritten.
* **The layered PDF** (FV-6): `SourceKind` is `'dwg' | 'dxf' | 'pdf'` (in `upload-contracts.ts`, `models_upload.py`,
  `store/base.py`'s `SourceRecord`; not the viewer's `SourceKind`). **pypdf 6.14.2** (BSD, no dependencies) is pinned in
  the builder's venv (`services/builder/requirements.lock.txt`, `pyproject.toml`, `npm run check:pins`) for this alone; the
  builder library list stays at 20 pins, the API never imports it, and the builder never imports `walkthrough_api`. A PDF
  has lines only, no blocks (furniture and doors are read from their lines, as in a DWG without blocks); only one test PDF
  exists, so the reader is not called general.
* **Models are made in the staff browser** (FV-2.3): the import (frame, slimming, the check against the original, the GLB
  writer) lives in the viewer package (`src/models/import.ts`) and runs on three's installed loaders; no server tool and no
  install is involved. Walk still stops at a box that shows a model (the box stays, unseen). Library names, families,
  notes, finish names, view names and anything read from a model file are untrusted: DOM text only.
* **Everything of 3ds Max here has never run** (FV-11 risk 16): the new MAXScript (group materials, finish objects, model
  properties, Swap in models) is thin, in `try ... catch`, with the numbers worked out by Python (`max_fv.py`), ASCII with
  CRLF, every anchor found exactly once; the boxes stay Box primitives and nothing is converted or collapsed. FVA-23 (the 3D
  team's run, step FVM) must pass before the Max parts are called done. The note for the team is
  `docs/fv/for-3d-team/FOR_3D_TEAM_FV.md` (the models to export, their model folder, a later run); FVI makes it final.
* **The contract change was made once, by FV0** (`docs/contract-issues/FV0.md`): in `contracts.ts` (both copies) the record's
  new members (`ModelChoices`, `Looks`, `Finishes`, `LightSetting`, `LightKindEdit`, `SavedView`, `SceneEdits`), the
  library views (`ViewerLibrary`, `Placement`, `FinishSurfaces`), `BuiltModel.lights` / `lightKinds`, the `Viewer` members
  (`getSceneEdits`, `setSceneEdits`, `getView`, `goToView`, `present`, `presenting`, `setLibrary`), three events, the panel
  slots `'views'` and `'lights'`, `FurnitureApi.budget`, `ModelsApi`, `SceneApi`, `ViewerContext.models` and `.scenery`
  (FV-8 says `.scene`, which is three's Scene); the doc lines of `PiecePlace.rot` and `editBoxes`;
  `built-model.schema.json` (and its copy in the API) `lights`, `lightKinds`; the upload contracts' `'pdf'`, `PdfSetting`,
  `PdfPage`, `options.lights`, `BuildResultInfo.lights`; `models.py`, `store/base.py` (the record's keys, `LibraryStore`),
  `routes/library.py` (ten operations) and `getPlacements` / `getFinishSurfaces` in `routes/versions.py` (501
  `not_implemented` until FV3), `bodyguard.py`'s 64 MiB for library blobs, `apps/web/openapi.json` and the generated client
  (**52 operations**), the three operation lists, and the one recorded widening of the additive rule. **The new members of
  `Viewer`, `FurnitureApi`, `ViewerContext` and `TestHookHost` are optional in the contract only** so the other steps' typed
  literals compile; the viewer of step FV has every one.
* **The additive rule's one widening** (FV-14 item 4): `tools/openapi-additive-rules.mjs` lets an enum PROPERTY of a schema
  gain values and a string-literal union MEMBER of the generated client gain literals (a layered PDF is a third kind of
  source file); nothing else moves, and a top-level enum or union alias is still 'changed'. Two cases in
  `packages/viewer/test/unit/scaffold/openapi-additive.test.ts`.
* **The tracers** (FV0, thin but working; their files belong to the step named): `viewer.ts` calls `installModels`
  (`src/models/index.ts`, FV1's folder) and `installScene` (`src/scene/index.ts`, FV2's folder), both stubs that answer null;
  `offline/entry.ts` passes the new payload and record members only when present; `testhook/hook.ts` exposes both modules
  (`__host.models`, `__host.scenery`); `max_fv.py` (FV6's file) is the identity, called after `max_edits.rewrite` in
  `routes/downloads.py`. With no FV member in a record every download is byte for byte as before.
* **Frozen after FV0, for everyone**: `docs/contracts.ts` and `packages/viewer/src/contracts.ts`, the schema and its copy,
  the four upload-contract copies, `models.py`, `models_upload.py`, `store/base.py`'s records and protocols, the route
  decorators and paths of `routes/library.py`, `getPlacements` and `getFinishSurfaces`, `apps/web/openapi.json` and
  `src/api/generated/**`, the three operation lists, `tools/openapi-additive-rules.mjs`, and everything the earlier
  milestones froze. The upload routes' decorator texts still say "DWG or DXF" (the additive check compares them; the kind
  texts of the screens and mocks change in FV4 and FV7, FV-9.3). A defect goes in your own
  `docs/contract-issues/<step>.md`: work around it in your own files and say so.

## Ports and temp folders (docs/fv/FV-DESIGN.md FV-10)

This batch's block, free in every table above and in the docs: 5790 - 5799, 8790 - 8799, 4790 - 4799, 9790 - 9799. Nothing of
the prototypes' 93xx - 94xx.

| Step | Web dev / harness | API | Preview | CDP | `WT_TMP` |
|---|---|---|---|---|---|
| FV0 scaffold | 5790 | 8790 | 4790 | 9790 | `%TEMP%\wt-fv0` |
| FV1 viewer: furniture and models | 5791 | - | 4791 | 9791 | `%TEMP%\wt-fv1` |
| FV2 viewer: scene | 5792 | - | 4792 | 9792 | `%TEMP%\wt-fv2` |
| FV3 API | - | 8793 | - | 9793 | `%TEMP%\wt-fv3` |
| FV4 staff app | 5794 | 8794 (mock) | 4794 | 9794 | `%TEMP%\wt-fv4` |
| FV5 builder: PDF and fittings | - | 8795 | - | 9795 | `%TEMP%\wt-fv5` |
| FV6 3ds Max additions | - | 8796 | - | 9796 | `%TEMP%\wt-fv6` |
| FV7 browser specs | 5797 | 8797 | 4797 | 9797 | `%TEMP%\wt-fv7` |
| FVI integration | 5798; e2e 5711 / 8711 | 8798 | 4798 | 9798 | `%TEMP%\wt-fvi` |
| FVR review and fix | 5799 | 8799 | 4799 | 9799 | `%TEMP%\wt-fvr` |
| FVM the 3D team's run | after FVR's row | | | | `%TEMP%\wt-fvm` |

## Who owns what in this batch (FV-10; read anything, write only what you own)

* **FV0** scaffold (frozen after it, for everyone): FV-8 in every copy (the list above), the route decorators,
  `apps/web/openapi.json` and the generated client, the three operation lists, the additive rule and its two cases, the
  tracers' first versions, `services/api/tests/test_fv0_scaffold.py`; **FV0b**: `tools/fv/**`, `fixtures/fv/**` (the case
  files' first cases, the fixture versions with their sha1 manifest, `scene-before.json`), `app/.gitignore`'s lines,
  `packages/viewer/test/unit/fv/**`, `services/builder/tests/test_fv_pdf_fixture.py`; `docs/fv/for-3d-team/FOR_3D_TEAM_FV.md`
  (first version); `docs/contract-issues/FV0.md` and `FV0b.md`; this section.
* **FV1** viewer, furniture and models: `packages/viewer/src/furniture/**`, `src/models/**` (load, place, resolve, budget,
  import, GLB writer, preview), their unit tests, the harness `models/**` and `furniture/{furniture, box-edit,
  box-delete}.spec.ts`; `effective.cases.json` and `choices.cases.json` after FV0.
* **FV2** viewer, scene: `src/scene/**` (looks, finishes, light, fittings, views, present); in `src/core/build.ts` the look
  groups, `core/context.ts` the light hook, `ui/panel.ts` the slots, `modes/{input, index, camera}.ts` views and present,
  `model/parse.ts` lights; their tests; the harness `scene/**`; `finish-match.cases.json` after FV0.
* **FV3** API: `walkthrough_api/**` but FV0's frozen parts and `max_fv.py`: `library/**` (new), the route bodies,
  `furniture_edits.py`, `piece_edits.py`, `views.py`, `max_send.py` (R1-6's comparisons only), `offline.py`,
  `furniture_csv.py`, `surfaces.py` (new), `drafts/**` (PDF intake), `seed/**`, `store/local.py`; `tests/test_fv_*.py` and
  FV-9.3's API pins.
* **FV4** staff app: `apps/web/src/**` (not generated): the Library page, the panels, the budget line, the saver's members,
  the Files step for PDFs; `apps/web/test/**` (mock API, fake viewer).
* **FV5** builder: `walkthrough_builder/pdf/**` (new), `job.py` and `convert.py` (the PDF branch), `suggest.py` (the width
  rule), `build/lights.py` (new), `build/{settings, __init__}.py`, `propose.py`, the model writer's two keys;
  `services/builder/tests/test_fv_*.py`.
* **FV6** 3ds Max additions: `walkthrough_api/max_fv.py` (after FV0's stub), `tests/test_fv_max.py`, `fixtures/fv/max/**`.
* **FV7** browser specs: `tests/e2e/fv-{models, scene, pdf}.spec.ts` (about 12 tests, untimed), one case in `leak.spec.ts`,
  FV-9.3's lines, `rooms.spec.ts` RA-12's poll. **FVI** integration: the references remade first (`WT_REF`, the suite
  cache), the one full run, the guards, `docs/fv/GAPS.md`, `FOR_3D_TEAM_FV.md` final, STATUS's section (the plan and the
  product doc are the main session's). **FVR**: the one review and its fixes, the affected tests again. **FVM**: the 3D
  team's report and files; fixes in `max_fv.py` (and BEM's list if theirs comes too).

Order: FV0; then FV1, FV3 and FV5 (at most three at a time); then FV2, FV4 and FV6 (FV6 after FV3: it reads `surfaces.py`
and the Python resolution); then FV7; FVI; FVR; FVM when the team reports.

## Commands added (from `app/`)

| Command | Does |
|---|---|
| `node tools/check-openapi-additive.mjs` / `--base 9eb2d58` / `--base 8195ec1` / `--base 3e8ff3b` | the API change is additive against the API before rooms (default), the foundation, before the doors round, and before this batch (FVA-21: all four must pass; the one widening above is the only rule added) |
| `node tools/fv/make-fv-store.mjs --out <dir> [--force]` / `--check` | a store of the two fixture versions (test-bank v2, presidential-suite-layout v1) and an empty library, the one the browser specs and FV3's API tests start from (FV0b) |
| `node tools/fv/copy-fv-versions.mjs [--from <store>]` / `--check` | the fixture versions copied from `app/data` (read only) with their sha1 manifest, and the check that the folder still equals it (FV0b) |
| `node tools/fv/make-test-glb.mjs --out <dir>` / `--check`, `node tools/fv/make-test-fbx.mjs --out <dir>` / `--check` | the synthetic GLB and FBX files of the library's tests, made at test time, deterministic, never committed (`*.glb` and `fixtures/fv/made/` are ignored) (FV0b) |
| `node tools/run-builder-py.mjs tools/fv/make-test-pdf.py --out <dir>` / `--check` | the synthetic layered PDF of the PDF tests (standard library only), made at test time, never committed (FV0b) |
| `node tools/run-py.mjs -m pytest services/api/tests/test_fv0_scaffold.py -q` | the scaffold's own API checks: the twelve operations answer 501, the 64 MiB rule, the record's new members, the 3ds Max download unchanged |
