# The store in Supabase (design, 14 Dec 2026)

The owner's choice of 14 Dec 2026: the app saves straight to their own Supabase project (Free plan) while the server stays on
the office PC; Cloud Run comes later. Written by the main session; coded by a Sonnet work order (section 9); the owner runs
the setup and every restart (section 8). Facts checked on Supabase's own pages on 14 Dec 2026 (the hosting check,
`.claude/scratch/hosting/`): Free = 1 GB of files, **at most 50 MB per file (Free cannot raise it)**, 5 GB uncached + 5 GB
cached egress a month, 500 MB database, 2 free projects; over a quota: an email, a grace period, then HTTP 402 (never a
charge); a project with little **database** use for 7 days is paused (data kept a year, "Resume project" in the
dashboard); no backups on Free. The store today: 14.7 MB, 122 files, the largest 2.3 MB.

## 1. The shape: Supabase holds the master copy, the PC a working copy

`LocalStore` (store/local.py, drafts.py, library.py) stays exactly as it is and keeps working on the local data folder
(`app/data`): every read and write, the atomic renames, the locks, the run folders. A new `SyncedStore` (a subclass) adds
one thing: **after every change, the files that changed are copied up to Supabase** within a second or two, and a
server that starts with an empty data folder **fills it from Supabase first**. So:

- pages stay as fast as today (every read is local);
- Supabase holds every saved project: the PC's folder can be lost and is rebuilt from Supabase at the next start;
- Cloud Run later is the same code: a new instance starts empty and fills itself (15 MB: a second or two);
- nothing in the routes, the records or the builder changes; with `WALKTHROUGH_STORE` unset everything is as today.

Rejected: a store that reads and writes Supabase on every request (45 - 70 h: 54 + 6 methods, atomic version publish,
upload sessions; every page load over the internet from the PC; the egress quota spent on reads).

## 2. What is copied (the synced set)

Paths relative to the data folder, `/` separators:

| Copied | Not copied (rebuilt or temporary) |
|---|---|
| `projects/<id>/meta.json`, `project-settings.json` | `.lock`, `.staging/**`, `.uploads/**` |
| `projects/<id>/sources/**` (the uploaded drawings and their source.json) | `projects/<id>/builds/**` (drafts' run folders: see 10) |
| `projects/<id>/versions/<n>/**` (deleted.json tombstones too) | `projects/.del-*/**`, `versions/.staging-*/**`, `versions/.old-*/**` |
| `library/index.json`, `library/blobs/*` | any `*.tmp*`, `*.part` file |
| `mappings/*.json` (office mappings) | everything else at the root |

The rule is one function `synced(rel: str) -> bool` with these patterns, tested on every row of the table.

## 3. How it is kept in Supabase

- **Files as blobs by content**: each file's bytes are one object `files/<sha1>` in a **private** bucket (`walkthrough`).
  The same bytes are stored once (the bank's drawings sit in two projects today). A blob is never overwritten (same name =
  same bytes), so an upload can never damage what is already there.
- **Big files in parts**: a file over 45 MiB is stored as `files/<sha1>.p000`, `.p001`, ... of 45 MiB each (Free refuses
  objects over 50 MB). Uploads to the app may be up to 300 MiB (a DWG), the library's models up to 64 MiB.
- **The list of files in the database**: one table `wt_files (path text primary key, sha1 text, size bigint, parts int,
  updated_at timestamptz)`, one row per synced file. A push uploads the new blobs first, then changes the rows in **two
  requests, upsert first, then delete** (corrected 14 Dec: a PostgREST upsert and a delete cannot share one transaction; the
  upsert is one request for up to 1000 changed rows, so a new version's rows and its `meta.json` row arrive together). The
  rows are the truth: a pull takes exactly the rows, so a push cut off before its rows leaves Supabase as it was (blobs
  without a row are only extra). A cut **between** the two requests leaves the rows of files that were just removed: a pull
  at that moment may bring such a file back, and the next push removes its row again (never a row without its blob). Every
  save writing a row is also the "database use" that keeps the Free project awake.
- **Removed files are not destroyed at once**: a removed path loses its row; its blob stays until `gc` removes blobs no
  row uses that are older than 30 days. That is the undo window (a deleted project can be got back from the blobs and
  the log of section 7).
- **Security**: the bucket is private, the table has row level security on and no policy, so only the secret key (the
  server's, in `hosting.env`) can read or write either. The browser never talks to Supabase; the publishable key is not
  used anywhere. The secret key is never logged, printed or put in an error text (tests check it).

## 4. The sync engine (`walkthrough_api/store/supabase_sync.py`)

- **The client** (`supabase_client.py`): httpx (already pinned in the API's venv: nothing installed), header `apikey:
  <secret key>` (checked 14 Dec: it works alone for Storage and the Data API). Calls: upload object (`POST
  /storage/v1/object/<bucket>/<name>`), download, list (`POST /storage/v1/object/list/<bucket>`), delete objects, create
  bucket (`POST /storage/v1/bucket`, `public: false`), rows read (paged `GET /rest/v1/wt_files?select=*` with `Range`),
  rows upsert (`POST` with `Prefer: resolution=merge-duplicates`), rows delete (`DELETE ...?path=in.(...)`, quoted,
  in batches). Timeouts 30 s; 3 tries with backoff on network errors and 5xx; 402 / 401 / 403 are not retried (the
  quota or the key: logged plainly).
- **The scan**: walks the synced set, keeps (size, mtime_ns) -> sha1 so only changed files are hashed again; gives the
  local list {path: (sha1, size)}. Taken under the store's `exclusive()` lock only while listing and reading small files
  (versions are renamed into place whole, so a scan never sees half a version); a source file is never changed once
  stored, so big ones are read outside the lock.
- **A push**: local list vs the rows known (read once at start, then kept in memory after each push): upload the blobs
  Supabase lacks (a list of the `files/` objects first, so a blob a cut-off push left there is not sent again), then the
  rows upsert, then the rows delete (two requests: see section 3). The **delete guard**: a push that would
  remove more than half of the rows, or every row, refuses, logs "the local copy looks emptied" and waits for `push
  --allow-deletes` (a wrong `WALKTHROUGH_DATA_DIR` must never empty Supabase).
- **When**: every Store method that changes the synced set (`write_overrides`, `create_project`, `create_version`,
  `write_project_settings`, `write_office`, `store_source`, `delete_project`, `delete_version`, `put_share`,
  `delete_share`, `write_library`, `put_library_blob`, and any other `write_*` / `create_*` / `delete_*` / `put_*` /
  `store_*` method of the Store protocols: a test checks every such name is wrapped) asks for a push; a background
  thread waits 1 s for more changes, then pushes once. A full push also runs every 5 minutes (it catches writes that did
  not go through a method, such as `npm run seed`) and once at shutdown (the API's lifespan, at most 20 s).
- **When Supabase cannot be reached**: the change is safe on the PC; the push is tried again every minute until it works;
  the log says how many files wait. Nothing the staff do is refused because of it.
- **At start** (`WALKTHROUGH_STORE=supabase`): the data folder has no `projects/` -> **pull** (download every row's blob,
  check its sha1, write it in place; into an empty folder only) and then serve; a pull that fails stops the start
  (there is nothing to serve). The folder has projects -> serve at once and push in the background (the PC's copy wins:
  it is the one that changed while the server was off). Only one server may use one Supabase project at a time (the
  hosted PC); dev and test runs leave `WALKTHROUGH_STORE` unset and never touch it.

## 5. Settings

| Variable | Meaning |
|---|---|
| `WALKTHROUGH_STORE` | `local` (default: today) or `supabase` |
| `SUPABASE_URL` | `https://<ref>.supabase.co` (the owner's: tevyevogltqdfrhzgbug) |
| `SUPABASE_SECRET_KEY` | `sb_secret_...` (only in `app/hosting.env`, gitignored) |
| `SUPABASE_BUCKET` | default `walkthrough` |
| `SUPABASE_TABLE` | default `wt_files` |

`settings.py` reads them; `supabase` without the URL or the key stops the start with a plain message (never the key).
`tools/hosting/run-hosted.mjs` prints one line "store: Supabase (<url>), working copy <folder>" or "store: this PC
only".

## 6. The command (`node tools/run-py.mjs -m walkthrough_api.store.supabase_sync <command> [--env-file app/hosting.env]
[--data <folder>]`)

| Command | Does |
|---|---|
| `setup` | creates the private bucket if missing (and refuses a public one); checks the table answers with the secret key and prints the SQL of section 8 if it is not there; **cannot see row level security** (the Data API does not show it): it prints a reminder that the dashboard must say "RLS enabled" (corrected 14 Dec) |
| `status` | rows, blobs, sizes, what waits to be pushed, the Free quota used (files) |
| `push [--allow-deletes]` | one push now |
| `pull --data <empty folder>` | the whole store from Supabase into an empty folder (a restore, or a check) |
| `check` | every row's blob exists with the right size; the local copy equals the rows; blobs without a row |
| `gc [--days 30]` | removes blobs no row uses, older than the days |

## 7. The log

Each push appends one line to `<data>/.sync/log.jsonl` (not synced): time, files added / changed / removed (paths), the
bytes sent, ok or the error (never the key). With the blobs kept 30 days, a removed path can be found again by hand.

## 8. The owner's steps (never run by an agent)

1. In the Supabase dashboard, SQL editor, run `docs/hosting/supabase-setup.sql` once (the table and its RLS).
2. `node tools/run-py.mjs -m walkthrough_api.store.supabase_sync setup --env-file hosting.env` (from `app/`): the bucket.
3. Add `WALKTHROUGH_STORE=supabase` to `app/hosting.env`; stop the live server and start it again with
   `run-hosted.mjs` (it pushes today's 14.7 MB in the background).
4. `... supabase_sync status`, then `... check`: every file is in Supabase.
5. A restore test: `... pull --data %TEMP%\wt-sb-restore` and compare (the command prints the result).
Going back: remove the `WALKTHROUGH_STORE` line and restart: the PC's folder is the store again, as today.

## 9. Work order (Sonnet; the main session reviews)

Files: `walkthrough_api/store/supabase_client.py`, `store/supabase_sync.py` (engine, SyncedStore, the command),
`settings.py` (the five variables), `main.py` (the store made from the setting; the lifespan's start and stop),
`tools/hosting/run-hosted.mjs` (the line), `docs/hosting/supabase-setup.sql`, `docs/hosting/RUNBOOK.md` (a section),
`services/api/tests/test_supabase_store.py`. Nothing frozen is touched (store/base.py, models.py, routes, openapi).
Tests on a fake Supabase in `httpx.MockTransport` (no network): the synced-set table; push then pull gives the same
bytes; content-addressed blobs shared; the 45 MiB split (the part size a parameter, small in tests); a push cut off
before its rows changes nothing a pull sees; the delete guard; a mutating method of every Store protocol pushes; a
failed push retried; start with an empty folder pulls, with projects pushes; the key in no log line, error or exception
text. One live test against the owner's project only with `WT_SUPABASE_LIVE=1` (under a `test-<uuid>/` prefix and its
own table rows removed after; never run by an agent without the owner's word). Then the API suite's targeted tests
(`test_store.py`, `test_routes.py`, `test_settings*`) with `WALKTHROUGH_STORE` unset: unchanged.

Estimate: about 12 - 20 h of a developer's work for the code and tests, 2 h for the docs (the design: this file).

## 10. Left for later (Cloud Run)

Drafts in progress (`builds/**`) stay on the PC: a new Cloud Run instance would not have them; the Cloud Run batch moves
the builds to Jobs and decides then. A second server on the same Supabase is not supported (one writer). The free
project still pauses if nobody saves anything for 7 days and the server is off: "Resume project" in the dashboard; the
data is kept.

## 11. As built (work order SB, 14 Dec 2026; the record is `docs/contract-issues/SB.md`)

The code follows sections 1 to 9. Where it differs, and why (the main session decides whether to keep each):

1. **Two rows requests, not one** (section 3, corrected above), and the `setup` command cannot check RLS (section 6, corrected).
2. **The temporary-file rule is narrower than `*.tmp*`**: a file is temporary when its name starts with `.tmp-`, ends with `.tmp`
   or `.part`, or ends with `.tmp-<id>`. A drawing or picture a person named `plan.tmp.png` is a real file and must be backed up.
3. **The delete guard does not count what the store deleted on purpose**: `delete_project`, `delete_version`, `delete_share`, a
   library save's sweep and a version swap announce their folder, and a push whose removals are all announced is not refused. A
   wrong or emptied data folder announces nothing, so it is still refused. Without this, deleting the biggest project (over half
   the rows) would block every later push until someone ran `push --allow-deletes`.
4. **"Empty" means only the store's scratch names** (`.lock`, `.sync`, `.staging`, `.uploads`) at the folder's top. The start
   pulls only then (a folder with `mappings/` but no `projects/` is pushed, and the guard decides); `pull --data` needs the same.
5. **A pull is staged**: every file goes to `<folder>/.sync/pull/` under a temporary name, is checked (size, sha1; parts
   joined in order), renamed there, and only when all are whole are `projects/`, `library/`, `mappings/` moved into place. A pull
   that stops leaves the folder empty, never half full (a half-full folder would be pushed at the next start).
6. **A push that finds nothing to do writes no log line** (a line every 5 minutes would drown the log); a push that sent, removed,
   skipped a file or failed writes one. The full push (every 5 minutes) and the retry read the rows again; a push asked for by a
   change uses the rows in memory.
7. **A 429 is tried again like a 5xx** (a rate limit).
8. **`create_app(settings, jobs, *, supabase_transport=None)`** takes a transport for the tests; `app.state.sync` is the
   `SyncedStore` (None with the local store). `httpx` is in the API's `test` dependency group in `pyproject.toml` only: it is
   installed in the venv (and pinned in the lock file), but it is a runtime dependency now (open question in SB.md).
