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
  updated_at timestamptz)`, one row per synced file. A push uploads the new blobs first, then changes the rows in **one
  request** (one transaction: PostgREST bulk upsert, then a delete of the removed paths). The rows are the truth: a pull
  takes exactly the rows, so a push cut off half way leaves Supabase as it was before it (blobs without a row are only
  extra). Every save writing a row is also the "database use" that keeps the Free project awake.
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
  Supabase lacks (a `HEAD`/list check by name first), then the one rows request. The **delete guard**: a push that would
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
| `setup` | creates the private bucket if missing; checks the table is there and has RLS on; prints the SQL of section 8 if not |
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
