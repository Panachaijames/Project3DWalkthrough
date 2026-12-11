# Putting the staff app online: the runbook (10 Dec 2026)

For the owner. The server runs on an office Windows PC behind a Cloudflare Tunnel; the screens run on Vercel; staff sign in with
one shared password. Background and decisions: `HOSTING-PLAN.md` (same folder).

**Every install, deploy and scheduled-task command below is yours to run. Claude and the other agents never run them.** They are
marked **YOU RUN**. Where a step says `<api-host>` write the tunnel's address without `https://`, for example
`walkthrough-api.example.com`; `<tunnel-id>` is the long id with dashes that step 3 of part c prints.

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
3. **A domain on Cloudflare**, for the tunnel's fixed address. Either (a) a domain you already own: dash.cloudflare.com >
   Add a domain > Free plan, then change the name servers at the registrar to the two Cloudflare gives you, and wait until the
   domain shows "Active"; or (b) buy a new one in Cloudflare (Domain Registration > Register Domains, about USD 10 a year; it is
   Active at once). The tunnel's address is a subdomain of it, for example `walkthrough-api.<your domain>`: that is `<api-host>`.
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

## c. The tunnel (Cloudflare)

Open PowerShell **as administrator** (right-click Start > Terminal (Admin)) and `cd` to `app` again.

1. **YOU RUN** the install, then close the window and open a new administrator window (so the new program is found):
   ```powershell
   winget install --id Cloudflare.cloudflared
   cloudflared --version
   ```
   The second command prints a version. Not found: the new window was not opened, or winget is missing (install "App Installer"
   from the Microsoft Store).
2. **YOU RUN** `cloudflared tunnel login`. A browser opens: sign in to Cloudflare, pick your domain, press Authorize. The window
   says it saved `cert.pem` in `C:\Users\<you>\.cloudflared\`.
3. **YOU RUN** `cloudflared tunnel create walkthrough`. It prints `Created tunnel walkthrough with id <tunnel-id>` and writes
   `<tunnel-id>.json` in the same `.cloudflared` folder. Write the id down.
4. **YOU RUN** `cloudflared tunnel route dns walkthrough <api-host>`. It prints that it added a CNAME record. ("An A, AAAA or
   CNAME record with that host already exists": pick another `<api-host>`.)
5. The settings file. As a Windows service cloudflared reads its files from the SYSTEM account's folder, so both files go there:
   ```powershell
   $sp = 'C:\Windows\System32\config\systemprofile\.cloudflared'
   New-Item -ItemType Directory -Force $sp | Out-Null
   Copy-Item docs\hosting\cloudflared-config.yml "$sp\config.yml"
   Copy-Item "$env:USERPROFILE\.cloudflared\<tunnel-id>.json" $sp
   notepad "$sp\config.yml"
   ```
   In Notepad replace the three `<...>` places (`<tunnel-id>` twice, `<api-host>` once), save, close. Then check the file:
   ```powershell
   cloudflared tunnel --config "$sp\config.yml" ingress validate
   ```
   It prints `OK`. An error names the line to fix.
6. **YOU RUN** the service (starts by itself at every Windows start):
   ```powershell
   cloudflared service install
   Start-Service cloudflared
   Get-Service cloudflared
   ```
   `Get-Service` shows `Running`. If it says `Stopped`, the service did not find the file: tell it where it is, then start again
   (`Get-WinEvent -LogName Application -MaxEvents 15 | Where-Object ProviderName -like '*cloudflared*'` shows its complaint):
   ```powershell
   $exe = (Get-Command cloudflared).Source
   Set-ItemProperty 'HKLM:\SYSTEM\CurrentControlSet\Services\Cloudflared' -Name ImagePath -Value "`"$exe`" --config `"$sp\config.yml`" tunnel run"
   Restart-Service cloudflared
   ```
7. Check the tunnel. It needs the server, so first do **part d, steps 1 to 3** in a second PowerShell window, then here:
   ```powershell
   curl.exe https://<api-host>/api/health
   ```
   It shows `{"status":"ok",...}`. A Cloudflare page "Bad gateway" or error 502/1033 means the tunnel is fine but the server is not
   running (part d) or cloudflared is not running (`Get-Service cloudflared`); a 400 error about the host means the line
   `httpHostHeader: 127.0.0.1` is missing from `config.yml`.

## d. Start the server, and keep it running

1. If `npm run dev` runs, stop it (Ctrl+C in its window). **The hosted server and `npm run dev` must never run together**: both
   would write the same `app/data`. `run-hosted` refuses to start while something listens on port 8710.
2. Start the hosted server, in `app`:
   ```powershell
   node tools/hosting/run-hosted.mjs
   ```
   It prints `run-hosted: starting the hosted server on http://127.0.0.1:8710 ... sign-in ON`, a reminder that the tunnel must be
   running, and then uvicorn's lines. Leave the window open; Ctrl+C stops it. If it prints
   `not started`: the message says why. `hosting.env does not exist` or `... is missing`: do part b. `something already listens
   on 127.0.0.1:8710`: `npm run dev` or a second copy is running; find it with
   `Get-NetTCPConnection -LocalPort 8710 -State Listen | ForEach-Object { Get-Process -Id $_.OwningProcess }` and stop it.
3. From the same PC: `curl.exe http://127.0.0.1:8710/api/health` shows `{"status":"ok",...}`.
4. **Start by itself at log-on.** Stop the window of step 2 (Ctrl+C), then **YOU RUN**, in PowerShell as administrator, in `app`
   (this uses PowerShell's own task commands, not `schtasks`, because a `schtasks` task is stopped by Windows after 72 hours and
   its default cannot be changed in that command):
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

1. Open `app/vercel.json` (made by step H2). Where it says so, put the tunnel's address `https://<api-host>` in the two forwarding
   rules (`/api/...` and `/s/...`), replacing the placeholder. Save.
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
     Directory** to `app` > Deploy. After that every push to the production branch deploys by itself. Change the tunnel's
     address in `vercel.json` in the repository first, as in step 1.
3. Check, from any computer: open `https://<name>.vercel.app`: the **sign-in page** appears; sign in with the password from part b.
   `curl.exe https://<name>.vercel.app/api/health` shows `{"status":"ok",...}` (Vercel > Cloudflare > this PC).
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
not needed; a forgotten one is replaced the same way.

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
- Stop the tunnel (administrator): `Stop-Service cloudflared`. Remove it for good: `cloudflared service uninstall`, then
  `cloudflared tunnel delete walkthrough`, and delete the `<api-host>` record in the Cloudflare dashboard (DNS).
- Take the screens down: Vercel > the project > Settings > Delete Project. Or only switch the client links off (part f).
- **Local only again:** with nothing listening on 8710, run `npm run dev` as before. It does not read `hosting.env`, so sign-in
  is off and it works exactly as it did. `hosting.env` and `backups\` stay where they are until you delete them.

## j. What is not protected, and the limits

- **One shared password.** Anyone who knows it can upload, change and delete everything; nobody can tell who did what. Five wrong
  passwords in ten minutes from one place, or thirty in all, pause sign-in for ten minutes.
- **Client links are open links.** Anyone who has the address can open that version, until you switch it off or make a new code.
  There is no expiry and no list of who opened it.
- **The PC must stay on, awake and online.** Office internet or power cuts, or a restart nobody signs in after, mean no access.
  There is one PC and no spare. The backups are on it too (part h, step 3).
- **Traffic passes through Cloudflare and Vercel** (encrypted to them, as with any such service). Drawings and builds are stored
  only on this PC; Vercel holds the screens, no projects.
- **Uploads go in 4 MiB parts** (8 MiB when you work locally), so a large drawing takes many requests; a slow office upload line
  makes it slow, not impossible.
- **Vercel waits 120 seconds** for the server to start answering a request. Builds run in the background, so they are not
  affected, but any single request that takes longer than that fails (a "504") even if the server finishes it.
- One server per store: never `npm run dev` and the hosted server at the same time.
