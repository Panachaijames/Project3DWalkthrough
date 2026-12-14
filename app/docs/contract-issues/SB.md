# Contract issues and notes: SB, the store in Supabase (14 Dec 2026)

Written only by work order SB (docs/hosting/SUPABASE-DESIGN.md section 9, section 11 "As built"): the API's store that keeps the PC's
folder as a working copy and copies every change up to the owner's free Supabase project. It ran in its own git worktree
(`worktree-agent-...`, fast-forwarded from `main` to `first-version-rest` 51769fd, because the hosting files live there), with
`WT_TMP=%TEMP%\wt-sb`. Nothing was committed, pushed or deployed; **no hosting.env was opened, no network was used** (every test is
`httpx.MockTransport` over an in-memory fake of Storage and PostgREST; the one live test is skipped without `WT_SUPABASE_LIVE=1` and
was never run); no server was started (TestClient only); the main tree's `app/data`, `dist/` and 8710 were not touched. Working
notes: `.claude/scratch/hosting/sb-store/NOTES.md`.

Frozen and untouched: `store/base.py`, `models.py`, `models_upload.py`, every route, `apps/web/openapi.json`,
`apps/web/src/api/generated/**`, both `contracts.ts`, the schema, every `package.json`, config and lock file. With `WALKTHROUGH_STORE`
unset the API is what it was (`create_app` builds the `LocalStore` as before; `supabase_sync` is not even imported; the lifespan
differs by an empty `try/finally`).

## 1. What was built

| File | What |
|---|---|
| `services/api/walkthrough_api/store/supabase_client.py` (new) | the httpx client: Storage (upload, download, stream to a file, list, delete, bucket), the table (paged read, upsert, quoted delete), the retry rules, the errors, `scrub` |
| `services/api/walkthrough_api/store/supabase_sync.py` (new) | `synced()`, the scan, the engine (push, pull, status, check, gc, the delete guard, the log), `SyncedStore`, `make_synced_store`, the command `python -m walkthrough_api.store.supabase_sync setup\|status\|push\|pull\|check\|gc` |
| `services/api/walkthrough_api/settings.py` | `WALKTHROUGH_STORE`, `SUPABASE_URL`, `SUPABASE_SECRET_KEY` (`repr=False`), `SUPABASE_BUCKET`, `SUPABASE_TABLE`; `check_supabase_settings`; property `store_in_supabase` |
| `services/api/walkthrough_api/main.py` | the store made from the setting (lazy import), `app.state.sync`, the lifespan's start (pull or background push) and stop (a last push of at most 20 s), `create_app(..., *, supabase_transport=None)` |
| `tools/hosting/run-hosted.mjs`, `tools/hosting/test-hosting-tools.mjs` | the one line `run-hosted: store: Supabase (<url>), working copy <folder>` / `run-hosted: store: this PC only`, in the dry run and the real start; 5 tests |
| `docs/hosting/RUNBOOK.md` | part l, the owner's steps (design section 8), day to day, going back |
| `docs/hosting/SUPABASE-DESIGN.md` | the two sentences corrected (two rows requests; `setup` cannot see RLS) and section 11 "As built" |
| `services/api/tests/test_supabase_store.py` (new) | 145 cases on the fake (144 run, 1 live test skipped) |

`docs/hosting/supabase-setup.sql` (named in the design's file list) was already on the branch and is unchanged.

## 2. Every method that changes the synced set (read, not guessed from names)

`SyncedStore` wraps, so that each asks for a push **after it succeeds** (a failure asks for nothing):

* **by the prefix rule** (every method of the `Store` and `LibraryStore` protocols named `write_*`, `create_*`, `delete_*`, `put_*`,
  `store_*`; the test builds the list from `vars(Store)` / `vars(LibraryStore)`, so a method added to a protocol later fails the
  test until it is wrapped): `write_overrides`, `create_project`, `create_version`, `write_project_settings`, `write_office`,
  `store_source`, `delete_project`, `delete_version`, `put_share`, `delete_share`, `write_library`, `put_library_blob` (the design's
  twelve) and `create_upload`, `put_upload_part`, `delete_upload`, `create_build`, `write_build`, `write_build_settings`,
  `delete_build` (these touch only `.uploads/` and `builds/**`, which are not synced: the push they ask for finds nothing and
  sends nothing; they are wrapped anyway so the rule has no exception to remember);
* **found by reading `local.py`**, not by a protocol: `write_project_meta` (meta.json; called inside `create_project`, `write_overrides`,
  `create_version`, `delete_version`, and by the seed) and `commit_version` (the swap of a whole version folder; called by
  `create_version`, `delete_version` and the seed).

Not wrapped, on purpose (a test pins it): `stage`, `new_version_staging`, `discard_staging`, `join_upload`, `clean_uploads`,
`new_run_dir`, `run_dir`, `build_dir`, `remove_run`, `remove_build_dir`, `check_path`, `deepest_run_path`, `version_file_path`: they
write only below `.staging/`, `.uploads/`, `versions/.staging-*` or `builds/**`, or write nothing.

`delete_project`, `delete_version`, `delete_share`, `write_library` and `commit_version` also **announce** the folder they remove
to the delete guard (section 3.3).

### The methods that hand out local Paths

Who writes a synced file through a Path, and how it reaches Supabase:

| Method | Callers that write through the Path | Reaches Supabase |
|---|---|---|
| `new_run_dir`, `run_dir`, `build_dir` | the job runner and the builder worker write `builds/<id>/runs/<run>/...` (spec, log, `out/`) | not synced (`builds/**`). The result is synced when the draft is **saved**: `create_version` (wrapped) moves it into `versions/<n>/` |
| `join_upload` | none: the joined upload is `.uploads/<id>/joined-*.tmp` (excluded) | `store_source` (wrapped) moves it into `sources/<sha1>/original.*` and writes `source.json`; it asks for a push itself |
| `source_path` | `drafts/builds.py` hands it to the worker as a file to **read** | nothing to send |
| `version_file_path` | `routes/versions.py`, `views.py`, `max_send.py`, `offline_models.py`: **read only** | nothing to send |
| `check_path`, `deepest_run_path` | none (length checks) | nothing to send |
| `BlobRef.path` of `asset`, `download`, `library_blob` | none (served with `FileResponse`) | nothing to send |
| LocalStore-only `new_version_staging` + `commit_version`, `project_dir`, `version_dir` | `seed/build.py` (`npm run seed`, **another process** with its own `LocalStore`) | the 5-minute full push, or the next start's push (a seed run while the server runs is seen within 5 minutes); `commit_version` and `write_project_meta` are wrapped for the day a seed runs in the API's process |

No caller writes a synced file through a Path in the API's process other than the store's own methods. The surfaces cache writes under
`WALKTHROUGH_CACHE_DIR`, not the data folder.

## 3. Where it departs from the design, and why

1. **Two rows requests** (upsert, then delete), as the work order asked; the design sentence is corrected. A cut between them leaves
   the rows of just-removed files: a pull may bring such a file back; the next push removes the row again (test).
2. **`setup` cannot see row level security** through the Data API: it checks the table answers with the secret key, prints the SQL if
   it does not, and prints a reminder that the dashboard must say "RLS enabled". It also refuses a **public** bucket.
3. **The delete guard does not count what the store deleted on purpose.** The design's guard (more than half of the rows, or every
   row) would refuse the push after the owner deletes the biggest project, and, as a refused push stops every later push too, sync
   would stand still until someone ran `push --allow-deletes`. So `delete_project`, `delete_version`, `delete_share`, a library save's
   sweep and `commit_version` announce their folder; a push whose removals are all announced goes ahead. The announcements live in
   memory until a push succeeds: a server killed between the delete and the push forgets them, and the next start's guard may then
   refuse until `--allow-deletes`. An emptied or wrong data folder announces nothing and is refused (tests). If the main session
   prefers the literal rule, remove `_ANNOUNCE` and `announce_deleted`.
4. **The temporary-file rule is narrower than `*.tmp*`.** Temporary here: a name starting `.tmp-` (`jsonio.atomic_write_bytes`), ending
   `.tmp` (uploads) or `.part` (staging), or ending `.tmp-<id>`. A drawing, picture or model a person named `plan.tmp.png` is a real
   file, and `*.tmp*` would have left it out of the copy without a word.
5. **"Empty" is stricter than "no `projects/`".** The start pulls only when the folder holds nothing but the store's scratch names
   (`.lock`, `.sync`, `.staging`, `.uploads`). A folder with `mappings/` or `library/` and no `projects/` is pushed, and the guard
   decides (it would refuse): a pull must never write over what is there. `pull --data` needs the same.
6. **A pull is staged** in `<folder>/.sync/pull/` and the top folders are moved into place only when every file is whole (temporary
   name, size and sha1 checked, parts joined in order and checked, then renamed). A pull that stops leaves the folder empty: a half-full
   folder would be pushed at the next start and could delete the rows of the files it lacks. A row whose path is not a plain relative
   path (`..`, absolute, a drive letter or colon, a backslash, empty or dot parts, trailing dots, Windows device names) stops the pull
   before anything is written. A safe row that is not a file of the synced set (`notes.txt`) is skipped and counted.
7. **A push with nothing to do writes no log line.** One line per push that sent, removed, skipped a file or failed (at most 200 paths
   per list; the file rotates at 1 MiB). The full push (every 5 minutes) and the retry read the rows again; a push asked for by a change
   uses the rows kept in memory.
8. **A 429 is tried again like a 5xx**, and a Storage answer of HTTP 400 with `statusCode` "404" / "409" in the body (what Storage sends
   for a missing object and an existing name) is taken as 404 / 409.
9. **Debounce is leading-edge**: the push runs one second after the first change that nobody has pushed yet; changes in that second
   are in it, later ones in the next. (A trailing debounce would never push while uploads of 8 MiB parts, each asking for a push,
   keep arriving.) While Supabase is failing, only the one-minute retry runs, not every change.
10. **Blobs sent only when no row has the sha1**: a list of the `files/` objects is read once per push that has new content, so a
    blob a cut-off push left there is not sent twice. An object of the right name and the wrong size is deleted and sent again.
    A file that changed between the scan and its upload is left for the next push (an object is only ever named after the bytes it
    holds); a file over 45 MiB is checked as it is read, and the parts this push made are taken back when it changed.

## 4. Facts of the code worth keeping

* **Threading.** One daemon thread (`supabase-sync`): leading-edge debounce 1 s, a full push every 300 s, a retry every 60 s while it
  fails; `engine.push` holds a lock, so two pushes never overlap (the shutdown push waits for one that runs); `stop(20)` runs the last
  push in its own thread and waits at most 20 s in all (test with a hung Supabase). The store's lock is held only while the folder is
  listed and files up to 4 MiB are read and hashed; bigger files are hashed after it is let go, and hashes are kept by (size, mtime),
  not trusted for a file changed within 2 s (the racy-file rule). Nothing a person does waits for Supabase.
* **A file open in another program** (Windows): not read this round, neither added nor removed, logged as `skipped`, taken next round.
* **Timeouts and tries.** 30 s; 3 tries with 1 s and 3 s back-off on a network error, a timeout, a 5xx or a 429; 401, 402, 403 are not
  retried and say plainly what they mean (key / Free quota / not the secret key); every error is re-raised `from None` with a text
  that passed `scrub` (the key, and anything shaped like `sb_secret_...` or a JWT, becomes `***`).
* **Row reads** page with `Range-Unit: items` and `Range: a-b` and stop at the first empty page or a 416 (a server's max rows below
  1000 is handled; a short page is never taken as the end). **Row delete** quotes each path (`"..."`, `\` and `"` escaped), joins
  with commas, percent-encodes the whole `in.(...)` value and batches so the encoded query stays under 6000 characters.
* **Settings** read as the design's table; `WALKTHROUGH_STORE` other than `local` / `supabase`, a URL that is not `https://<host>` with
  no path, a key with white space, a bad bucket or table name: `ConfigError` naming the setting (never the key).
* **The command** reads `--env-file` (file wins over the shell; relative to the working folder) and `--data` (default
  `WALKTHROUGH_DATA_DIR`, else `app/data`); it needs `SUPABASE_URL` and `SUPABASE_SECRET_KEY`, not `WALKTHROUGH_STORE`, so `setup` can
  run before the owner switches the store on. Exit codes: 0 done, 1 a problem found or the work refused, 2 usage. `gc` refuses when
  the table has no rows but Storage has objects (a wrong table must not make every object look unused).

## 5. Tests that ran (all with `WALKTHROUGH_STORE` unset unless the test sets it)

* `services/api/tests/test_supabase_store.py`: 144 passed, 1 skipped (the live test), about 8 to 14 s, run many times.
* the API's targeted tests, unchanged code, `WALKTHROUGH_STORE` unset: `test_store.py` 13, `test_routes.py` 38, `test_smoke.py` 2,
  `test_h1_hosting.py` 39, `test_h4_webapp.py` 11, `test_openapi.py` 5, `test_o2_settings.py` 71 (+3 failed), `test_u5_settings.py` 8
  (+1 failed): 187 passed, 4 failed. The 4 failures are environmental and not from this change: each opens
  `I1201 - LEVEL 1 GENERAL ARRANGEMENT.dwg` in the project root, an untracked drawing that exists only in the main tree
  (`FileNotFoundError` in the worktree).
* `node --test tools/hosting/test-hosting-tools.mjs`: 68 pass with a stub `app/dist/web/index.html` in the worktree (removed again);
  without `dist/web` one existing test (`the dry run prints the address line with the name...`) fails because it uses the default
  screens folder: that is the worktree having no built screens, not this change.

## 6. Not done, and open questions for the main session

* **The live test was never run** and no real Supabase was contacted: the real Storage and PostgREST answers were taken from the work
  order and the design (the answers the fake gives for "exists" and "not found" follow Storage's documented HTTP 400 + `statusCode`
  body; both the plain 404 / 409 and that form are handled). First real run: the owner's step 3 (`setup`), then `status` / `check`.
* `httpx` is in `pyproject.toml`'s **test** dependency group only (the venv has it, the lock file pins it). The server now needs it at
  run time; moving it to `dependencies` is a config change this order was not allowed to make.
* Empty objects (a zero-byte synced file) are uploaded as an empty object; not tried on the real Storage. The store has none today.
* The delete-guard exemption (3.3), the narrower temporary rule (3.4) and "empty means scratch names only" (3.5) are decisions for
  the main session to keep or undo.
* `npm run seed` while the server runs is caught by the 5-minute full push, not at once.
* Two servers on one Supabase project are not supported (one writer): not enforced by code.

## 7. The main session's review (14 Dec 2026)

Read: `supabase_client.py`, `supabase_sync.py`, the `main.py`, `settings.py` and `run-hosted.mjs` changes, the runbook part l, the
design's corrections and the test list (the live test touches only its own `test-<uuid>/` object and row, and removes them).
Run again by the main session in this worktree: `test_supabase_store.py` with `test_store.py`, `test_routes.py`, `test_smoke.py`,
`test_h1_hosting.py`, `test_h4_webapp.py`, `test_openapi.py`: **252 passed, 1 skipped** (the live test); the hosting tools' tests
67 of 68, the one failure being the worktree's missing `dist/web` (as section 5 says).

Decisions:
* The three departures (the delete guard's exemption for the store's own deletes, the narrower temporary rule, "empty" meaning the
  scratch names only) are **kept**: each is safer or truer than the design's sentence, and the guard still refuses a wrong or
  emptied folder (nothing is announced for it).
* `gc` is run **only with the server stopped** (runbook part l, changed by the main session): a push lists the objects once and
  reuses an old unreferenced one of the same bytes; a gc between that list and the push's rows could remove it (`check` would show
  the row's object missing). Rare and manual, so a rule in the runbook, not code.
* `Stop-ScheduledTask` ends the server without its lifespan, so the 20 s last push does not run then: nothing is lost (the next
  start pushes the PC's copy), as the runbook says.
* `httpx` as a run-time dependency in `pyproject.toml` stays open: the file is frozen and the venv already has the pinned
  version, so nothing breaks today; the owner decides whether the config changes.

## 8. The review FVR's points on the design (reader R6, 14 Dec 2026) and where they stand

R6 read the design before this code was in; its points against the code as built:
* R6-1 (a pull stopped part way leaves a partial folder that the next start pushes): **handled** by the staged pull (section 3.7:
  every file whole before the folders move in) and by the delete guard (a partial folder looks emptied).
* R6-3 (the "one request, one transaction" sentence): **corrected** in the design (two requests).
* R6-4 (bytes hashed in the scan, read again to upload): **handled**: the upload checks the sha1 of the bytes it sends; a file
  changed since the scan waits for the next push.
* R6-5 (parts checked by which name): **handled**: every part is checked by its own name and size.
* R6-6 (the guard stops the whole push, adds included): **kept on purpose** by the main session, after trying the other way: a
  wrong data folder must not send its own files into the master copy either. The store's own deletes are not counted
  (section 3.3), so deleting in the app never trips it; after `push --allow-deletes` (server stopped, runbook part l) the rows
  are read again at the next start, or within 5 minutes by the full push.
* R6-7 (the 30-day undo needs the path -> sha1 link): **fixed** by the main session: each push's log line has `previous`, the
  sha1 every removed or changed path had; the runbook says how to get a file back. Test
  `test_the_log_keeps_the_sha1_a_removed_or_changed_file_had`.
* R6-8 (a row's path is written as given): **handled**: `safe_rel`, the containment check and the synced-set rule.
* R6-9 (run-hosted refuses a missing data folder): the runbook says to make an empty `app\data` first.
* R6-10 (only a manual gc; 402 only logged): **left** for later: `status` shows the Free plan's use, and a 402 is printed in the
  server's window; a warning near the quota could come with the Cloud Run batch.
* R6-11 (a quiet server lets the project pause): **handled**: the 5-minute full push reads the rows (a Data API call) whether
  or not anything changed.

