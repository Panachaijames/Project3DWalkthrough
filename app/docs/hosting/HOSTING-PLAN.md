# Putting the staff app online: the plan (10 Dec 2026)

For the owner, who asked on 10 Dec to deploy the app to Vercel and chose "the full staff app". Written by the planner.
**Every deploy is the owner's to run**; the work below prepares everything up to that command.

> **Where it ended up (11 Dec): the office PC only, no Vercel.** The PC serves the screens, the server and the client links
> at one address, `https://<pc>.<tailnet>.ts.net`, given free by Tailscale Funnel; one shared staff password. Built and
> committed (H1 to H4); the steps to switch it on are in [RUNBOOK.md](RUNBOOK.md). Google Cloud Run comes later as its own
> batch (about 50-200 baht a month, about 110-150 h of rework). The sections below keep the plan as first written (with
> Vercel and Cloudflare) for the record; the decisions at the end say what changed and why.

## In short

- **Vercel hosts the screens** (the staff app is already a Vite app, so no Next.js is needed) and the clients'
  walkthrough pages. That part is small: a `vercel.json`, a build command, one setting for where the server is.
- **The server cannot run on Vercel.** It converts DWG files with LibreDWG, runs builds that take minutes in a separate
  Python process, and keeps every project in folders on disk. Vercel runs only short functions with no lasting disk. So
  the server needs a second home, and that choice decides most of the cost (below).
- **A sign-in is needed for staff.** Today the server trusts anyone who can reach it (it only listens on this PC). Online,
  without a sign-in, anyone with the address could upload, delete projects and open every client drawing. Client
  walkthrough links stay open links (read only, one per version, hard to guess), as the plan's Phase 2 has them.
- This is the plan's **Phase 2, internal rollout** (~190 h), most of its first half. It can go before or after the
  furniture models batch; the two touch different code.

## Where the server can live (the owner's choice)

| | A. An office Windows PC + Cloudflare Tunnel | B. A small Windows server in the cloud | C. Linux containers in the cloud |
|---|---|---|---|
| What it is | The app runs as today on a PC that stays on; a free Cloudflare Tunnel gives it a safe https address without opening the office network | The same Windows set-up on a rented machine (Google Cloud, Azure or AWS) with its own disk, always on | The server and the builder in containers (Google Cloud Run or Fly.io) with cloud storage for the projects |
| Code changes | Few: sign-in, the server's address and allowed origins, settings for the PC | The same as A, plus an install script for the machine and backups | Many: LibreDWG built for Linux, the builder's job runner on Linux, the project store moved to cloud storage (the code has a seam for it), sign-in |
| Same results as today | Yes (the same files and programs) | Yes | Probably not byte for byte: the build goldens were recorded on Windows; a Linux LibreDWG and maths libraries can change a millimetre here and there, and every golden would need checking again |
| Running cost | Electricity; Cloudflare free | About USD 50-90 a month (machine + Windows licence + disk) [estimate, to check with the provider] | Low when idle, pay per build [estimate] |
| Risk | The PC must stay on and awake; office internet | Someone looks after updates of the machine | Most work; the store's move is the riskiest part |
| Hands-on hours (likely) | ~25 h | ~35 h | ~110 h |

**Recommended: B**, or A first if a PC can stay on and you want it online within days (A moves to B later with no code
change: the same files on another Windows machine).

## What gets built (for A or B)

1. **Staff sign-in** (~12 h): sign in with the company's Google accounts, only the company's email domain allowed (or,
   simpler and weaker, one shared staff password). The server checks it on every request except the client walkthrough
   pages. New: a sign-in screen in the staff app, a session, sign-out.
2. **Client walkthrough links** (~6 h): each saved version can be given a public link (a long random address) that opens
   its walkthrough, read only, and can be switched off. This is where the four projects you picked (Sukhumvit house, the
   Sampeng bank, the presidential suite, the hotel lobby) appear, each only when you switch its link on.
3. **The server online** (~5 h for A, ~12 h for B): the server listens beyond this PC (behind the tunnel or the
   machine's https), allows calls only from the Vercel address, keeps its upload limits; the builder as today; daily
   backups of the project folders; a health page; logs.
4. **The screens on Vercel** (~2 h): `vercel.json` (build `npm run build:web`, the output folder, every page served by
   the app's own router), the setting `VITE_API_BASE` = the server's address (the code already reads it).
5. **Checks** (~4 h): the whole test suite once, then a walk through the screens against the online server, as the
   owner would use it.

Agent time, from the past rounds (10-16 % of the hands-on hours): about 4-6 hours for A or B.

## What you will run yourself (never run by Claude)

- Vercel: `vercel` once to link the folder, then `vercel --prod` from `app/` (or connect the GitHub repository in the
  Vercel dashboard so each push deploys).
- A: install `cloudflared` on the PC and start the tunnel; B: create the cloud machine and run the install script.

## Questions

1. Where should the server live: A, B or C?
2. Sign-in: company Google accounts (recommended) or one shared staff password?
3. Order: this first, or after the furniture models batch?

## Decided by the owner (10 Dec 2026)

1. **Server: A, an office Windows PC with a Cloudflare Tunnel.** (Moves to B later with no code change.)
2. **Sign-in: one shared staff password** (weaker than per-person accounts: nobody can tell who did what; the password is
   changed by the owner on the PC, and every session ends when it changes).
3. **Hosting first**, before the furniture models work goes on (the batch's scaffold, already running, finishes first).
4. The four projects for client links: Sukhumvit house, the Sampeng bank, the presidential suite, the hotel lobby, each
   only when its link is switched on. Client links are open links ("anyone with the link").

**11 Dec: the address is Tailscale Funnel.** The owner chose the cheapest way: Tailscale's free Personal plan includes Funnel,
which gives the PC a public `https://<pc>.<tailnet>.ts.net` address with no domain to buy (non-commercial plan; an
unpublished bandwidth limit). Cloudflare with a domain of the owner's (about USD 11 a year for a .com) is the upgrade path, kept
as an appendix of the runbook. **No code change between the two:** only the address in `vercel.json` changes, and the server's
list of allowed host names (`set-password.mjs --public-host`) when the Host header is passed on. Where this plan says "tunnel"
and "Cloudflare", read "Funnel" until the owner moves.

**11 Dec: PC only, no Vercel.** The owner asked whether Google Cloud Run would be better than the office PC. Cloud Run done
properly would cost about 50-200 baht a month, but it needs about 110-150 h of rework: the projects moved into Cloud Storage
(the code has a seam for it), the builds run as Cloud Run Jobs, and a Linux DWG converter (LibreDWG for Linux, with the build
goldens checked again). So **the PC goes live now, and Cloud Run comes later as its own batch.** Vercel is **not needed**: the
API serves the built screens and the client links itself (`services/api/walkthrough_api/webapp.py`, switched on by
`WALKTHROUGH_WEB_DIR`, which `tools/hosting/run-hosted.mjs` sets to `app/dist/web`), so `https://<pc>.<tailnet>.ts.net` is
the one address for everything. The owner builds the screens on the PC (`npm run build:web`) after every update of the code
and restarts the hosted server (runbook parts e and k). `app/vercel.json` stays in the repository for an optional later set-up
(runbook, Appendix 1).

## How it fits together (planner's decisions)

- **One address for everything (11 Dec):** `https://<pc>.<tailnet>.ts.net`, given by Tailscale Funnel, answers the screens, the
  sign-in page, `/api/...` and the client links `/s/<code>`, all from the server on the PC (it serves the built screens
  itself). The browser sees one site, so the sign-in is an ordinary first-party cookie (HttpOnly, Secure, SameSite=Strict)
  and no cross-site settings are needed. (Planned first: Vercel serving the screens and forwarding `/api/...` and `/s/...`
  to the PC by "rewrites"; that stays possible, see the runbook's Appendix 1, but nobody needs it.)
- **The PC keeps listening only on itself** (127.0.0.1): the tunnel program on the same PC connects to it. Nothing in the
  office network is opened.
- **Uploads go in 4 MiB parts when hosted** (8 MiB today). It was chosen for a request through Vercel's proxy [Vercel's
  documented body limit for functions is 20 MiB (opt-in) or 4.5 MB; for rewrites to another server it is not stated]; with the
  PC only it is harmless (Tailscale publishes no request size limit), so it stays. Builds are not affected: they run in the
  background and the page asks for their progress.
- **Sign-in is off when no password is set** (this PC's `npm run dev` and every existing test work as today); the
  hosted start sets it. Five wrong passwords in ten minutes from one place, or thirty in all, pause sign-in for ten
  minutes.
- **Needed from the owner before it goes live:** a Tailscale account (the free Personal plan; Funnel gives the address, no
  domain to buy) and the password; the screens built on the PC (`npm run build:web`). No Vercel account.

## Work orders (Sonnet codes, the planner reads each before it is committed)

| Order | What | Files |
|---|---|---|
| H1 | Server: the shared password (hash in a local settings file, never in git), the session cookie, the sign-in guard on every route but the sign-in, the health check and the client links; client links per version (switch on, off, a new code); the part size as a setting | `services/api/**` (settings, a new `auth.py`, `routes/session.py`, `routes/share.py`, `main.py`, models, tests), `gen:api` |
| H2 | Screens: the sign-in page, "Sign out", a 401 sends you to sign-in; the version page's "Client link" (on / off, copy); `vercel.json` with the rewrites | `apps/web/**`, `app/vercel.json` |
| H3 | The PC: `tools/hosting/` (set the password, start the hosted server, a nightly backup of the projects), the tunnel's settings file, and `docs/hosting/RUNBOOK.md`: every step the owner runs, in order (install the tunnel program, sign in to Cloudflare, create the tunnel, start it as a Windows service, link Vercel, deploy) | `tools/hosting/**`, `docs/hosting/**` |

Then one check of everything at the end (the full suite, and a walk through the screens against a local stand-in of the
hosted set-up), as for every batch.
