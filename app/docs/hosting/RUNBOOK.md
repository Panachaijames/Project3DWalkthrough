# Putting the staff app online: the runbook (10 Dec 2026; address switched to Tailscale Funnel 11 Dec)

For the owner. The server runs on an office Windows PC and is reached through a Tailscale Funnel (free, no domain to buy); the
screens run on Vercel; staff sign in with one shared password. Background and decisions: `HOSTING-PLAN.md` (same folder).

**Every install, funnel, deploy and scheduled-task command below is yours to run. Claude and the other agents never run them.**
They are marked **YOU RUN**. `<pc>.<tailnet>.ts.net` is the public address that part c, step 3 shows, for example
`office-pc.tail1234.ts.net` (always written without `https://`).

All commands are for Windows PowerShell (the blue window). Unless a step says otherwise, run them **in the `app` folder** of the
repository (the folder with `package.json`):

```powershell
cd "C:\path\to\Project walkthrough\app"
```

## a. What you need

1. **A Windows PC that stays on and never sleeps**, on the office network, with the repository on it and the app set up as
   `app/CLAUDE.md` says (Node, the two Python venvs under `services/`, `vendor/libredwg-0.14-win64`). Check from `app`:
   `npm run check:pins` must end without an error. The hosted server serves **this PC's `app/data`**: if you worked on
   another PC until now, copy its `app/data` here first.
2. **Power settings** (stops the PC sleeping; the screen may still switch off). Run once, in PowerShell as administrator:
   ```powershell
   powercfg /change standby-timeout-ac 0
   powercfg /change hibernate-timeout-ac 0
   ```
   In Settings > Windows Update > Advanced options > Active hours, set the hours the office works, so updates restart the PC at
   night. After a restart the server starts again **when someone signs in** (part d); to have that happen by itself, turn on
   automatic sign-in (`netplwiz`, untick "Users must enter a user name and password"; some company policies forbid it).
3. **A Tailscale account** (free Personal plan, tailscale.com). That plan is for non-commercial use and Funnel has a
   bandwidth limit: see part j.
4. **A Vercel account** (vercel.com). Vercel's free Hobby plan is for personal, non-commercial use: check its terms and take the
   plan that fits a company's staff app.

## b. Set the password

```powershell
node tools/hosting/set-password.mjs
```

You see `Choose the staff password: at least 12 characters. Nothing shows on screen as you type.` Type the password, Enter, type
it again, Enter (nothing appears while you type: that is meant). Then:

```
set-password: wrote ...\app\hosting.env
  password hash    added
  session secret   created
  cookie secure    WALKTHROUGH_COOKIE_SECURE=1 (added)
  upload part size WALKTHROUGH_UPLOAD_PART_BYTES=4194304 (added)
```

- "at least 12 characters" or "not the same": it changed nothing; run it again.
- "needs a terminal window": run it in a PowerShell window, not inside an editor's output panel.
- `app/hosting.env` holds the password's hash and the session secret. It is never committed to git and never leaves this PC;
  do not send it to anyone. Tell staff the password by word of mouth, not by e-mail.

## c. The address (Tailscale Funnel)

Open PowerShell **as administrator** (right-click Start > Terminal (Admin)) and `cd` to `app` again.

1. **YOU RUN** the install (or use the installer from tailscale.com/download), then open a new administrator window:
   ```powershell
   winget install --id Tailscale.Tailscale
   tailscale version
   ```
   The second command prints a version. Not found: the new window was not opened, or winget is missing (install "App
   Installer" from the Microsoft Store).
2. **YOU RUN** the sign-in: open Tailscale from the tray or the Start menu and sign in, or run `tailscale up` (it prints a link
   to open in the browser). `tailscale status` then lists this PC.
3. **YOU RUN** the funnel, in the administrator window, then look at the address:
   ```powershell
   tailscale funnel --bg 8710
   tailscale funnel status
   ```
   The first time, the first command prints a link to Tailscale's admin console, to allow HTTPS certificates and Funnel for your
   tailnet: open the link, allow, then run it again. `--bg` keeps the funnel running in the background and it comes back by itself
   after a restart. `status` shows `https://<pc>.<tailnet>.ts.net` (the PC's name, then your tailnet's) marked as Funnel on and
   forwarding to `http://127.0.0.1:8710` (the wording differs between versions). Write the address down: it is
   `<pc>.<tailnet>.ts.net` everywhere below.
4. Tell the server its public name (Tailscale passes it on, and the server answers only the names on its list):
   ```powershell
   node tools/hosting/set-password.mjs --public-host <pc>.<tailnet>.ts.net --host-only
   ```
   It prints `allowed hosts    WALKTHROUGH_ALLOWED_HOSTS=127.0.0.1,localhost,<pc>.<tailnet>.ts.net (added)` and changes only that
   line of `hosting.env` (password and session secret stay). It refuses a name with `https://`, a slash or a port; a later run
   replaces the name. Without this step the outside address answers `400 Invalid host header`.
5. Check the funnel. It needs the server: do **part d, steps 1 to 3** in a second PowerShell window (a server already running
   must be stopped and started again after step 4). Then, **from outside the office** (a phone on mobile data), open this in a
   browser, or run it with `curl.exe`:
   ```powershell
   curl.exe https://<pc>.<tailnet>.ts.net/api/health
   ```
   It shows `{"status":"ok",...}`. If not:
   - `400` "Invalid host header": step 4 is missing, or the server was not restarted after it. `502` / "Bad Gateway": the funnel
     is fine but the server is not running (part d).
   - No answer or a TLS error, though `status` says it is on: wait a few minutes and try again, then check
     `tailscale version`. One report (NVIDIA DGX Spark; a Windows 11 user saw the same) says Funnel showed active but was
     unreachable from outside on Tailscale 1.102.1, and going back to 1.98.10 fixed it. Not confirmed on your PC.

## d. Start the server, and keep it running

1. If `npm run dev` runs, stop it (Ctrl+C in its window). **The hosted server and `npm run dev` must never run together**: both
   would write the same `app/data`. `run-hosted` refuses to start while something listens on port 8710.
2. Start the hosted server, in `app`:
   ```powershell
   node tools/hosting/run-hosted.mjs
   ```
   It prints `run-hosted: starting the hosted server on http://127.0.0.1:8710 ... sign-in ON`, a reminder that the Tailscale
   Funnel must be on, and then uvicorn's lines (a WARNING about `WALKTHROUGH_ALLOWED_HOSTS`: do part c, step 4). Leave the window
   open; Ctrl+C stops it. If it prints `not started`: the message says why. `hosting.env does not exist` or `... is missing`: do part b. `something already listens
   on 127.0.0.1:8710`: `npm run dev` or a second copy is running; find it with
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
   A black window opens with the same lines as step 2: leave it open (do not sign out of the PC, lock it instead). Check:
   `Get-ScheduledTask -TaskName 'Walkthrough hosted server' | Get-ScheduledTaskInfo` shows `LastTaskResult : 267009` (= running).
   Stop it with `Stop-ScheduledTask -TaskName 'Walkthrough hosted server'`; start it again with `Start-ScheduledTask ...`.

## e. The screens on Vercel

1. Open `app/vercel.json` (made by step H2). Replace the text `YOUR-PC.YOUR-TAILNET.ts.net` with your address from part c, step 3,
   in both places (the forwarding rules for `/api/...` and `/s/...`); keep everything around it as it is. Save.
2. Pick **one** way to deploy:
   - **From this PC. YOU RUN**, in `app`:
     ```powershell
     npm i -g vercel
     vercel login
     vercel link
     vercel --prod
     ```
     `vercel login` opens a browser. `vercel link` asks a few questions: your account, "Link to existing project?" No, a name
     such as `walkthrough`, and the code directory `./` (the build command and output folder come from `vercel.json`). `vercel
     --prod` builds and prints `Production: https://<name>.vercel.app`. (`npx vercel ...` works in place of the global install.)
   - **From GitHub, no CLI.** Push the repository (your push), then in vercel.com: Add New > Project > import it > set **Root
     Directory** to `app` > Deploy. After that every push to the production branch deploys by itself. Change the address in
     `vercel.json` in the repository first, as in step 1.
3. Check, from any computer: open `https://<name>.vercel.app`: the **sign-in page** appears; sign in with the password from part b.
   `curl.exe https://<name>.vercel.app/api/health` shows `{"status":"ok",...}` (Vercel > Tailscale Funnel > this PC).
   A Vercel login page instead of the app means Deployment Protection covers the production address: Vercel > the project >
   Settings > Deployment Protection > allow public access to production.
4. Optional: your own address for the site (Vercel > the project > Settings > Domains).

## f. Share a version with a client

1. Sign in to the Vercel address. Open the project, then the **version** to show. In its **Client link** box switch the link **on**;
   press **Copy**. The link looks like `https://<name>.vercel.app/s/<long code>`.
2. Send it. Check it first in a private browser window (no sign-in is asked; the walkthrough opens, read only).
3. Switch the link **off** to stop it at once; **a new code** gives a new address and ends the old one. Switch on only the projects
   you mean to show (the Sukhumvit house, the Sampeng bank, the presidential suite, the hotel lobby).

## g. Change the password

```powershell
node tools/hosting/set-password.mjs --new-secret
Stop-ScheduledTask -TaskName 'Walkthrough hosted server'
Start-ScheduledTask -TaskName 'Walkthrough hosted server'
```

(Without the task: Ctrl+C in the server's window and run `node tools/hosting/run-hosted.mjs` again.) `--new-secret` makes a new
session secret, so **every staff member is signed out at once** and signs in again with the new password. The old password is
not needed; a forgotten one is replaced the same way. The public name in `hosting.env` is kept.

## h. Backups and restore

1. A backup now: `node tools/hosting/backup.mjs`. It prints `backup: wrote ...\app\backups\data-2026-12-10-0200.zip (123.4 MiB)`.
   It zips `app/data` (drawings and builds included) into `app/backups/`, keeps the **newest 14** and removes older ones.
2. **Nightly at 02:00. YOU RUN**, in `app`:
   ```powershell
   $env:WT_NODE = (Get-Command node).Source
   $env:WT_APP = (Get-Location).Path
   schtasks --% /Create /TN "Walkthrough nightly backup" /SC DAILY /ST 02:00 /F /TR "\"%WT_NODE%\" \"%WT_APP%\tools\hosting\backup.mjs\""
   schtasks /Run /TN "Walkthrough nightly backup"
   ```
   The second command tries it now: a new zip appears in `backups\` after a few seconds (`Get-ChildItem backups`). It runs only
   while the PC is on and you are signed in; a night the PC is off is missed.
3. The zips are on the same PC. **Once a week copy `app\backups` to somewhere else** (a USB disk, a network share).
4. **Restore** (the store goes back to a backup's state; every change since is lost). In `app`:
   ```powershell
   Stop-ScheduledTask -TaskName 'Walkthrough hosted server'
   Rename-Item data "data-before-restore-$(Get-Date -Format yyyyMMdd-HHmm)"
   & "$env:SystemRoot\System32\tar.exe" -x -f backups\data-<stamp>.zip -C .
   Start-ScheduledTask -TaskName 'Walkthrough hosted server'
   ```
   Use the name of the zip you want for `data-<stamp>.zip`. A new `data` folder appears. Open the app and check your projects; when
   satisfied, delete the `data-before-restore-...` folder.

## i. Stop everything, or go back to local only

- Stop the server: `Stop-ScheduledTask -TaskName 'Walkthrough hosted server'` (or Ctrl+C in its window).
  No more start at log-on: `Unregister-ScheduledTask -TaskName 'Walkthrough hosted server' -Confirm:$false`.
- No more nightly backup: `schtasks /Delete /TN "Walkthrough nightly backup" /F`.
- Switch the funnel off (administrator): `tailscale funnel --bg 8710 off` (or `tailscale funnel reset`); the public address stops
  answering at once. For good: uninstall Tailscale (Settings > Apps) and remove the PC in Tailscale's admin console. (Cloudflare
  appendix: `Stop-Service cloudflared`, `cloudflared service uninstall`, `cloudflared tunnel delete walkthrough`, delete the DNS record.)
- Take the screens down: Vercel > the project > Settings > Delete Project. Or only switch the client links off (part f).
- **Local only again:** with nothing listening on 8710, run `npm run dev` as before. It does not read `hosting.env`, so sign-in
  is off and it works exactly as it did. `hosting.env` and `backups\` stay where they are until you delete them.

## j. What is not protected, and the limits

- **One shared password.** Anyone who knows it can upload, change and delete everything; nobody can tell who did what. Five wrong
  passwords in ten minutes from one place, or thirty in all, pause sign-in for ten minutes.
- **Client links are open links.** Anyone who has the address can open that version, until you switch it off or make a new code.
  There is no expiry and no list of who opened it.
- **Tailscale's free Personal plan is for non-commercial use** (tailscale.com/pricing?plan=personal). A company's staff app may
  need a paid plan: check its terms, or take the appendix's own address.
- **Funnel has a bandwidth limit that Tailscale does not publish**, so nobody can say how many large uploads or client viewers
  reach it. If the app turns slow or cuts out when busy, suspect it first.
- **The address follows this PC's name and your tailnet.** If either is renamed, redo part c (steps 3, 4) and part e, step 1.
- **The PC must stay on, awake and online.** Office internet or power cuts, or a restart nobody signs in after, mean no access.
  There is one PC and no spare. The backups are on it too (part h, step 3).
- **Traffic passes through Tailscale's and Vercel's servers.** Drawings and builds are stored only on this PC; Vercel holds the
  screens, no projects.
- **Uploads go in 4 MiB parts** (8 MiB locally): a large drawing takes many requests, and a slow office upload line makes it slow.
- **Vercel waits 120 seconds** for the server to start answering a request. Builds run in the background, so they are not
  affected, but any single request that takes longer than that fails (a "504") even if the server finishes it.
- One server per store: never `npm run dev` and the hosted server at the same time.

## Appendix. Later: your own address (Cloudflare, about USD 11 a year for a .com)

For when Funnel's limits (part j) get in the way or you want a name of your own. Server, scripts and sign-in stay as they are. You
need a domain on Cloudflare (one you own: Add a domain > Free plan > change the name servers at the registrar, wait for "Active";
or buy one there, Active at once); the address is a subdomain, e.g. `walkthrough-api.<your domain>`: `<api-host>`, no `https://`.
In PowerShell **as administrator**, in `app`. **Every command here is YOU RUN.**

1. Install, then a new administrator window for the rest. `login` opens a browser (sign in, pick the domain, Authorize); `create`
   prints `<tunnel-id>` and writes `<tunnel-id>.json` in `C:\Users\<you>\.cloudflared\`; `route` adds a CNAME record:
   ```powershell
   winget install --id Cloudflare.cloudflared
   cloudflared tunnel login
   cloudflared tunnel create walkthrough
   cloudflared tunnel route dns walkthrough <api-host>
   ```
2. As a Windows service cloudflared reads its files from the SYSTEM account's folder, so the settings file and the `.json` go there:
   ```powershell
   $sp = 'C:\Windows\System32\config\systemprofile\.cloudflared'
   New-Item -ItemType Directory -Force $sp | Out-Null
   Copy-Item docs\hosting\cloudflared-config.yml "$sp\config.yml"
   Copy-Item "$env:USERPROFILE\.cloudflared\<tunnel-id>.json" $sp
   notepad "$sp\config.yml"
   ```
   Replace the three `<...>` places (`<tunnel-id>` twice, `<api-host>` once), save. Keep `httpHostHeader: 127.0.0.1`: the server then
   sees its own name and `WALKTHROUGH_ALLOWED_HOSTS` needs no change. `cloudflared tunnel --config "$sp\config.yml" ingress validate`
   prints `OK` (an error names the line to fix).
3. The service (starts by itself at every Windows start):
   ```powershell
   cloudflared service install
   Start-Service cloudflared
   Get-Service cloudflared
   ```
   `Running` is right. `Stopped`: it did not find the file; point it there and start again:
   ```powershell
   Set-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Services\Cloudflared' -Name ImagePath -Value "`"$((Get-Command cloudflared).Source)`" --config `"$sp\config.yml`" tunnel run"
   Restart-Service cloudflared
   ```
4. With the server running (part d): `curl.exe https://<api-host>/api/health` shows `{"status":"ok",...}`. A Cloudflare 502 or 1033
   page: the server or cloudflared is not running; a 400 about the host: the `httpHostHeader` line is missing.
5. Switch over: put `<api-host>` in the two places of `app/vercel.json` in place of the ts.net name, deploy again (part e), then
   switch the funnel off (part i).
