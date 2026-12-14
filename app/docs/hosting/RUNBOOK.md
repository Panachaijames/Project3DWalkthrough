# Putting the staff app online: the runbook (10 Dec 2026; Tailscale Funnel 11 Dec; PC only, no Vercel 11 Dec)

For the owner. Everything runs on one office Windows PC, the server **and** the screens. One address,
`https://<pc>.<tailnet>.ts.net`, given by a Tailscale Funnel (free, no domain), serves the sign-in page, the staff app, the API and
the client links. Staff sign in with one shared password. Background and decisions: `HOSTING-PLAN.md` (same folder).

**Every install, funnel, deploy, update and scheduled-task command below is yours to run. Claude and the other agents never run
them.** They are marked **YOU RUN**. `<pc>.<tailnet>.ts.net` is the address part c, step 3 shows, e.g. `office-pc.tail1234.ts.net`
(without `https://` in a setting, with it in a browser).

All commands are for Windows PowerShell (the blue window). Unless a step says otherwise, run them **in the `app` folder** of the
repository (the folder with `package.json`):

```powershell
cd "C:\path\to\Project walkthrough\app"
```

## a. What you need

1. **A Windows PC that stays on and never sleeps**, on the office network, with the repository on it and the app set up as
   `app/CLAUDE.md` says (Node, the two Python venvs under `services/`, `vendor/libredwg-0.14-win64`; `npm run check:pins` ends
   without an error). The hosted server serves **this PC's `app/data`**: copy it here first if you worked on another PC.
2. **Power settings** (stops the PC sleeping; the screen may still switch off). Run once, in PowerShell as administrator:
   `powercfg /change standby-timeout-ac 0` and `powercfg /change hibernate-timeout-ac 0`. Set Windows Update's Active hours to
   the office hours, so updates restart the PC at night. After a restart the server starts again **when someone signs in** (part
   d); for that to happen by itself, turn on automatic sign-in (`netplwiz`, untick "Users must enter a user name and password";
   some company policies forbid it).
3. **A Tailscale account** (free Personal plan, tailscale.com). That plan is for non-commercial use and Funnel has a
   bandwidth limit: see part j. Nothing else is needed: no Vercel, no domain.

## b. Set the password

```powershell
node tools/hosting/set-password.mjs
```

You see `Choose the staff password: at least 12 characters. Nothing shows on screen as you type.` Type the password, Enter, type
it again, Enter (nothing appears while you type: that is meant). It prints `set-password: wrote ...\app\hosting.env` and what it
set: password hash, session secret, cookie secure (`WALKTHROUGH_COOKIE_SECURE=1`), upload part size (`4194304`).

- "at least 12 characters" or "not the same": it changed nothing; run it again. "needs a terminal window": use a PowerShell
  window, not an editor's output panel.
- `app/hosting.env` holds the password's hash and the session secret. It is never committed to git and never leaves this PC;
  do not send it to anyone. Tell staff the password by word of mouth, not by e-mail.

## c. The address (Tailscale Funnel)

Open PowerShell **as administrator** (right-click Start > Terminal (Admin)) and `cd` to `app` again.

1. **YOU RUN** the install (or use the installer from tailscale.com/download), then open a new administrator window:
   ```powershell
   winget install --id Tailscale.Tailscale
   tailscale version
   ```
   The second command prints a version. Not found: open a new window, or winget is missing ("App Installer", Microsoft Store).
2. **YOU RUN** the sign-in: open Tailscale from the tray or the Start menu and sign in, or run `tailscale up` (it prints a link
   to open in the browser). `tailscale status` then lists this PC.
3. **YOU RUN** the funnel, in the administrator window, then look at the address:
   ```powershell
   tailscale funnel --bg 8710
   tailscale funnel status
   ```
   The first time, the first command prints a link to Tailscale's admin console, to allow HTTPS certificates and Funnel for your
   tailnet: open it, allow, run the command again. `--bg` keeps the funnel on in the background, also after a restart. `status`
   shows `https://<pc>.<tailnet>.ts.net` marked as Funnel on and forwarding to `http://127.0.0.1:8710` (the wording differs
   between versions). Write the address down: it is `<pc>.<tailnet>.ts.net` everywhere below.
4. Tell the server its public name (Tailscale passes it on, and the server answers only the names on its list):
   ```powershell
   node tools/hosting/set-password.mjs --public-host <pc>.<tailnet>.ts.net --host-only
   ```
   It prints `allowed hosts    WALKTHROUGH_ALLOWED_HOSTS=127.0.0.1,localhost,<pc>.<tailnet>.ts.net (added)` and changes only that
   line of `hosting.env` (password and session secret stay). It refuses a name with `https://`, a slash or a port; a later run
   replaces the name. Without this step the outside address answers `400 Invalid host header`.
5. Check the funnel. It needs the server, which needs the screens: do **part e, step 1** (build) and **part d, steps 1 to 3** in
   a second PowerShell window (restart a running server after step 4). Then, **from outside the office** (a phone on mobile
   data), open this in a browser, or run it with `curl.exe`:
   ```powershell
   curl.exe https://<pc>.<tailnet>.ts.net/api/health
   ```
   It shows `{"status":"ok",...}`. If not:
   - `400` "Invalid host header": step 4 is missing, or the server was not restarted after it. `502` / "Bad Gateway": the funnel
     is fine but the server is not running (part d). No answer or a TLS error, though `status` says it is on: wait a few
     minutes, then check `tailscale version`. One report (a DGX Spark; a Windows 11 user saw the same) says Funnel was
     unreachable on Tailscale 1.102.1 and 1.98.10 fixed it. Not confirmed on your PC.

## d. Start the server, and keep it running

1. If `npm run dev` runs, stop it (Ctrl+C in its window). **The hosted server and `npm run dev` must never run together**: both
   would write the same `app/data`. `run-hosted` refuses to start while something listens on port 8710.
2. Start the hosted server, in `app` (the screens must be built first: part e, step 1):
   ```powershell
   node tools/hosting/run-hosted.mjs
   ```
   It prints `run-hosted: starting the hosted server on http://127.0.0.1:8710 ... sign-in ON`, when the screens were built, the
   one address (`https://<pc>.<tailnet>.ts.net`), a reminder that the Tailscale Funnel must be on, and then uvicorn's lines (a
   WARNING about `WALKTHROUGH_ALLOWED_HOSTS`: do part c, step 4). Leave the window open; Ctrl+C stops it. `not started`: the
   message says why. `hosting.env does not exist` or `... is missing`: part b. `the built screens are missing`: part e, step 1.
   `something already listens on 127.0.0.1:8710`: `npm run dev` or a second copy; find it with
   `Get-NetTCPConnection -LocalPort 8710 -State Listen | ForEach-Object { Get-Process -Id $_.OwningProcess }` and stop it.
3. From the same PC: `curl.exe http://127.0.0.1:8710/api/health` shows `{"status":"ok",...}`.
4. **Start by itself at log-on.** Stop the window of step 2 (Ctrl+C), then **YOU RUN**, in PowerShell as administrator, in `app`
   (PowerShell's own task commands, not `schtasks`: Windows stops a `schtasks` task after 72 hours):
   ```powershell
   $node = (Get-Command node).Source
   $app = (Get-Location).Path
   $action = New-ScheduledTaskAction -Execute $node -Argument "`"$app\tools\hosting\run-hosted.mjs`"" -WorkingDirectory $app
   $trigger = New-ScheduledTaskTrigger -AtLogOn -User "$env:USERDOMAIN\$env:USERNAME"
   $settings = New-ScheduledTaskSettingsSet -ExecutionTimeLimit ([TimeSpan]::Zero) -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 99 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew
   Register-ScheduledTask -TaskName 'Walkthrough hosted server' -Action $action -Trigger $trigger -Settings $settings
   Start-ScheduledTask -TaskName 'Walkthrough hosted server'
   ```
   A black window opens with the same lines as step 2: leave it open (lock the PC, do not sign out). Check:
   `Get-ScheduledTask -TaskName 'Walkthrough hosted server' | Get-ScheduledTaskInfo` shows `LastTaskResult : 267009` (= running).
   `Stop-ScheduledTask` / `Start-ScheduledTask` with the same `-TaskName` stop and start it.

## e. The screens (built on this PC)

The server serves the screens itself (the folder `app/dist/web`) and answers the client links (`/s/<code>`): nothing is hosted
anywhere else. Build the screens first, and again after every update (part k).

1. **YOU RUN** the two builds, in `app` (a minute or two each; no error at the end): the screens (it empties `dist\web` and
   writes it again), then the template every client walkthrough is made from (`dist\offline-template`):
   ```powershell
   npm run build:web
   npm run build:offline:template
   ```
2. **YOU RUN** the (re)start of the hosted server, so that it serves the new files: the first time, part d, step 2; when it
   already runs, Ctrl+C in its window and `node tools/hosting/run-hosted.mjs` again, or, with the task of part d, step 4:
   ```powershell
   Stop-ScheduledTask -TaskName 'Walkthrough hosted server'
   Start-ScheduledTask -TaskName 'Walkthrough hosted server'
   ```
   The start message says when the screens were built: that should be the build of step 1.
3. Open `https://<pc>.<tailnet>.ts.net` from another device (a phone on mobile data): the **sign-in page** appears. Sign in with
   the password from part b: the **projects** appear. If not: `400` "Invalid host header", part c, step 4; "Bad Gateway", the
   server is not running (part d); a 404 or an old page, steps 1 and 2 again.

## f. Share a version with a client

1. Sign in at `https://<pc>.<tailnet>.ts.net`. Open the project, then the **version** to show. In its **Client link** box switch the
   link **on**; press **Copy**. The link looks like `https://<pc>.<tailnet>.ts.net/s/<long code>`.
2. Send it. Check it first in a private browser window (no sign-in is asked; the walkthrough opens, read only). Switch the link
   **off** to stop it at once (also for someone who opened it before: the page is never kept by the browser, only a tab still
   open keeps showing what it had); **a new code** gives a new address and ends the old one. A link that is off shows the
   client a short "This link is not available" page. Switch on only the projects you mean to
   show (the Sukhumvit house, the Sampeng bank, the presidential suite, the hotel lobby).

## g. Change the password

```powershell
node tools/hosting/set-password.mjs --new-secret
Stop-ScheduledTask -TaskName 'Walkthrough hosted server'
Start-ScheduledTask -TaskName 'Walkthrough hosted server'
```

(Without the task: Ctrl+C in the server's window and `node tools/hosting/run-hosted.mjs` again.) `--new-secret` makes a new
session secret, so **every staff member is signed out at once**. The old password is not needed; a forgotten one is replaced the
same way. The public name in `hosting.env` is kept.

## h. Backups and restore

1. A backup now: `node tools/hosting/backup.mjs` zips `app/data` (drawings and builds too) into `app/backups/`, keeps the **newest 14**.
2. **Nightly at 02:00. YOU RUN**, in `app`:
   ```powershell
   $env:WT_NODE = (Get-Command node).Source
   $env:WT_APP = (Get-Location).Path
   schtasks --% /Create /TN "Walkthrough nightly backup" /SC DAILY /ST 02:00 /F /TR "\"%WT_NODE%\" \"%WT_APP%\tools\hosting\backup.mjs\""
   schtasks /Run /TN "Walkthrough nightly backup"
   ```
   The second command tries it now: a new zip appears in `backups\` after a few seconds. It runs only while the PC is on and you
   are signed in; a night the PC is off is missed.
3. The zips are on the same PC. **Once a week copy `app\backups` to somewhere else** (a USB disk, a network share).
4. **Restore** (the store goes back to a backup's state; every change since is lost). In `app`:
   ```powershell
   Stop-ScheduledTask -TaskName 'Walkthrough hosted server'
   Rename-Item data "data-before-restore-$(Get-Date -Format yyyyMMdd-HHmm)"
   & "$env:SystemRoot\System32\tar.exe" -x -f backups\data-<stamp>.zip -C .
   Start-ScheduledTask -TaskName 'Walkthrough hosted server'
   ```
   Use the zip you want for `data-<stamp>.zip`. Check your projects in the app; when satisfied, delete `data-before-restore-...`.

## i. Stop everything, or go back to local only

- Stop the server: `Stop-ScheduledTask -TaskName 'Walkthrough hosted server'` (or Ctrl+C in its window). The screens and the client
  links stop with it. No more start at log-on: `Unregister-ScheduledTask -TaskName 'Walkthrough hosted server' -Confirm:$false`.
  To stop only the client links and keep the rest running, switch them off (part f).
- No more nightly backup: `schtasks /Delete /TN "Walkthrough nightly backup" /F`.
- Switch the funnel off (administrator): `tailscale funnel --bg 8710 off` (or `tailscale funnel reset`); the public address stops
  answering at once. For good: uninstall Tailscale (Settings > Apps) and remove the PC in Tailscale's admin console. (Cloudflare
  appendix: `Stop-Service cloudflared`, `cloudflared service uninstall`, `cloudflared tunnel delete walkthrough`, delete the DNS record.)
- **Local only again:** with nothing listening on 8710, run `npm run dev` as before. It does not read `hosting.env`, so sign-in
  is off and it works exactly as it did. `hosting.env`, `backups\` and `dist\web` stay where they are until you delete them.

## j. What is not protected, and the limits

- **One shared password.** Anyone who knows it can upload, change and delete everything; nobody can tell who did what. Five wrong
  passwords in ten minutes from one place, or thirty in all, pause sign-in for ten minutes.
- **Client links are open links.** Anyone who has the address can open that version, until you switch it off or make a new code.
  There is no expiry and no list of who opened it.
- **One address, one PC.** The screens, the API and the client links all come from this PC. When it is off, asleep or offline,
  **nothing works, the screens included**. Office internet or power cuts, or a restart nobody signs in after, mean no access.
  There is no spare PC, and the backups are on it too (part h, step 3).
- **Tailscale's free Personal plan is for non-commercial use** (tailscale.com/pricing?plan=personal). A company's staff app may
  need a paid plan: check its terms, or take Appendix 2's own address. **Funnel has a bandwidth limit that Tailscale does not
  publish**, so nobody can say how many large uploads or client viewers reach it: if the app turns slow or cuts out when busy,
  suspect it first. Traffic passes through Tailscale's servers; drawings and builds stay on this PC.
- **The address follows this PC's name and your tailnet.** If either is renamed, redo part c (steps 3, 4) and restart the server;
  client links already sent stop working.
- **Uploads go in 4 MiB parts** (8 MiB locally): a large drawing takes many requests. Tailscale publishes no request size
  limit, so 4 MiB does no harm. One server per store: never `npm run dev` and the hosted server together.

## k. After every update of the code

The server runs the code and the screens as they were when it started. **After every update: `git pull`, `npm run build:web` and
`npm run build:offline:template` (part e, step 1), restart the server (part e, step 2).** All three are **YOU RUN**, in `app`. The start message tells when the
screens were built: older than your last `git pull` means the build was skipped.

**One check after going live:** after someone types a wrong password, the server's window shows `a wrong staff password
from <address>`. If that address is `127.0.0.1` for everyone, the tunnel does not pass on who is asking, and five wrong
passwords from anyone pause sign-in for everyone for 10 minutes. Tell Claude if you see that: the limits can be changed.

## l. The store in Supabase (your own project; added 14 Dec)

With this on, the PC keeps its folder (`app/data`) as a **working copy**, and every change is copied up to your own Supabase project
(Free plan) within a second or two: the drawings, the versions, the saved heights, the client links, the library, the offices'
memory. If this PC's folder is lost, the next start fills it again from Supabase. Pages are as fast as before (every read is
local). Background and decisions: `SUPABASE-DESIGN.md`. **Every command below is YOU RUN**, in `app`. The key (`sb_secret_...`)
lives only in `hosting.env`; no program, log line or message prints it.

**Once**

1. In the Supabase dashboard, SQL editor, paste the whole of `docs/hosting/supabase-setup.sql` and Run (it makes the table
   `wt_files` and switches row level security on). Check it: Table editor > `wt_files` says **RLS enabled** and shows no policy
   (the commands below cannot see this; without it anyone holding the publishable key could read the table).
2. `hosting.env` needs these lines (the URL is your project's, e.g. `https://tevyevogltqdfrhzgbug.supabase.co`, no slash at the end;
   the key is the **secret** key, not the publishable one). Optional: `SUPABASE_BUCKET` (default `walkthrough`), `SUPABASE_TABLE` (default `wt_files`):
   ```
   SUPABASE_URL=https://<project>.supabase.co
   SUPABASE_SECRET_KEY=sb_secret_...
   ```
3. Make the private bucket and check the table answers:
   ```powershell
   node tools/run-py.mjs -m walkthrough_api.store.supabase_sync setup --env-file hosting.env
   ```
   It says `made the private bucket walkthrough` (or `is there`), `the table wt_files answers with the secret key`, and repeats the
   RLS reminder. `the table wt_files is not there`: step 1 was not run (it prints the SQL). `the bucket ... is PUBLIC`: switch it
   to private in the dashboard (Storage) and run it again.
4. Add the line `WALKTHROUGH_STORE=supabase` to `hosting.env`. Stop the server (Ctrl+C in its window: it sends what is left, for
   at most 20 seconds; or `Stop-ScheduledTask -TaskName 'Walkthrough hosted server'`) and start it again (part d). The start
   shows `run-hosted: store: Supabase (https://<project>.supabase.co), working copy ...\app\data` (and `store: this PC only`
   when the line is not set). The first start sends today's 14.7 MB in the background; the sign-in page works at once.
5. A minute later: `node tools/run-py.mjs -m walkthrough_api.store.supabase_sync status --env-file hosting.env` shows the files
   listed and `waiting to be pushed: 0 added, 0 changed, 0 removed`; then `... check --env-file hosting.env` ends with
   `every file is in Supabase and the working copy equals the table`.
6. A restore test (writes nothing in `app/data`; the folder must not exist or be empty):
   ```powershell
   node tools/run-py.mjs -m walkthrough_api.store.supabase_sync pull --data "$env:TEMP\wt-sb-restore" --env-file hosting.env
   ```
   It prints how many files it wrote; the number equals `status`'s files listed. Delete the folder afterwards.

**Day to day**

- Nothing to do. A change shows in Supabase after a second or two; `app/data/.sync/log.jsonl` (one line per push: the files
  added, changed, removed, the bytes, ok or the error; never the key) says what was sent. The PC's folder is the copy that works:
  if Supabase cannot be reached the staff still work, the push is tried again every minute, and the server says so in its window.
- **The server stopped without its last push** (the PC lost power, `Stop-ScheduledTask`, a crash): nothing is lost on the PC; the next
  start sends what changed (the PC's copy wins).
- **`the local copy looks emptied`** in the server window: a push would have removed more than half of the files from Supabase
  (a wrong `WALKTHROUGH_DATA_DIR`, or an emptied folder). Nothing was removed. Look at the folder first. If the deletes are real,
  stop the server and run `... supabase_sync push --allow-deletes --env-file hosting.env`. (Projects and versions you delete in the
  app are never refused by this.) Removed files stay in Storage for 30 days.
- **Never run `push` while the server runs** (two writers on one Supabase project); `status` and `check` are always safe. Only one
  server may use one Supabase project at a time: not this PC and a test copy together.
- Free plan: 1 GB of files, at most 50 MB per object (bigger files go up in 45 MiB parts by themselves), 5 GB downloads a month;
  `status` shows the files used. A quota used up (HTTP 402) is logged plainly: the files stay on the PC and go up later. A project with no
  database use for 7 days is **paused** (data kept a year): Supabase dashboard > Resume project. There are no backups on Free: keep
  the nightly zips (part h) too.
- **Getting a removed or overwritten file back** (within 30 days): find its path in `app/data/.sync/log.jsonl`; that line's
  `previous` gives the sha1 the file had. In the Supabase dashboard (Storage, bucket `walkthrough`, folder `files`) the object
  named that sha1 holds its bytes (a file over 45 MiB: the parts `<sha1>.p000`, `.p001` ... joined in order): download it, put it
  back at its path under `app/data`, and the next push sends it up again. Or ask Claude to do it with you.
- Now and then, **with the server stopped**: `... supabase_sync gc --env-file hosting.env` removes the objects no file uses any
  more that are older than 30 days (`--days N` changes the 30). Not while the server runs: a push that reuses an old object at the
  same moment could be left pointing at one gc just removed (`check` would then report it missing).

**Going back to this PC only:** remove the `WALKTHROUGH_STORE` line from `hosting.env` and restart the server. The folder is the
store again, as before; Supabase keeps what it has until you delete the project.

**A new PC, or the folder lost:** make an empty `app\data` folder, keep the same `hosting.env`, start the server: it fills the folder
from Supabase first (a minute for 15 MB), then serves. A failed fill stops the start with the reason; the folder stays empty.

## Appendix 1. Optional: the screens on Vercel

Nobody needs this now: the PC serves the screens itself. It stays for a later set-up in which Vercel (free Hobby plan: non-commercial
use) serves the screens and forwards `/api/...` and `/s/...` to this PC. It adds the 4 MiB upload part limit and a 120 second wait
limit (a request that takes longer fails with a "504"; background builds are not affected) and changes nothing else.

1. In `app/vercel.json` replace `YOUR-PC.YOUR-TAILNET.ts.net` with the address of part c, step 3, in both places. Save.
2. **YOU RUN**, in `app` (`npm i -g vercel` and `vercel login` first; `vercel link` asks for your account, an existing project
   (No), a name such as `walkthrough`, the directory `./`). It prints `Production: https://<name>.vercel.app`:
   ```powershell
   vercel link
   vercel --prod
   ```
3. Open `https://<name>.vercel.app`: the sign-in page (a Vercel login page: Settings > Deployment Protection > allow public
   access). Client links are then `https://<name>.vercel.app/s/<code>`.

## Appendix 2. Later: your own address (Cloudflare, about USD 11 a year for a .com)

For when Funnel's limits (part j) get in the way. Server, scripts, screens and sign-in stay as they are. You need a domain on
Cloudflare (Add a domain > Free plan > change the name servers; or buy one there); the address is a subdomain `<api-host>` (e.g.
`walkthrough.<your domain>`, no `https://`). Administrator PowerShell, in `app`. **Every command is YOU RUN.**

1. `login` opens a browser (pick the domain, Authorize); `create` prints `<tunnel-id>` and writes `<tunnel-id>.json` in
   `C:\Users\<you>\.cloudflared\`; `route` adds the DNS record. Use a new administrator window after the install:
   ```powershell
   winget install --id Cloudflare.cloudflared
   cloudflared tunnel login
   cloudflared tunnel create walkthrough
   cloudflared tunnel route dns walkthrough <api-host>
   ```
2. As a service, cloudflared reads the SYSTEM account's folder: the settings file and the `.json` go there. In the copied
   `config.yml` replace the three `<...>` places and keep `httpHostHeader: 127.0.0.1` (the server then sees its own name and
   `WALKTHROUGH_ALLOWED_HOSTS` needs no change):
   ```powershell
   $sp = 'C:\Windows\System32\config\systemprofile\.cloudflared'
   New-Item -ItemType Directory -Force $sp | Out-Null
   Copy-Item docs\hosting\cloudflared-config.yml "$sp\config.yml"
   Copy-Item "$env:USERPROFILE\.cloudflared\<tunnel-id>.json" $sp
   notepad "$sp\config.yml"
   cloudflared tunnel --config "$sp\config.yml" ingress validate
   cloudflared service install
   Start-Service cloudflared
   Get-Service cloudflared
   ```
   `validate` prints `OK`; `Running` is right. `Stopped`: the service did not find the file (its `ImagePath` needs `--config
   "$sp\config.yml" tunnel run`: Cloudflare's "run as a Windows service" page).
3. With the server running (part d): open `https://<api-host>` (the sign-in page) and `https://<api-host>/api/health`. A Cloudflare
   502 or 1033 page: the server or cloudflared is not running; a 400 about the host: the `httpHostHeader` line is missing. Then
   switch the funnel off (part i). Client links now start with `https://<api-host>/s/`; old links stop working.
