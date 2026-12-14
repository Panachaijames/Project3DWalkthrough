#!/usr/bin/env node
// Starts the hosted server (step H3, 10 Dec 2026; docs/hosting/HOSTING-PLAN.md, RUNBOOK.md part d): the same API as
// `npm run dev`, on 127.0.0.1:8710 with the owner's store (app/data), but with the staff sign-in switched on from
// app/hosting.env. It starts the API by running tools/run-api.mjs with the hosting settings added to its environment.
//   node tools/hosting/run-hosted.mjs
//   --settings <path>   another settings file than app/hosting.env (tests)
//   --port <n>          another port than 8710 (tests)
//   --data <dir>        another store than app/data (tests); also WALKTHROUGH_DATA_DIR inside hosting.env
//   --web <dir>         another folder for the built screens than app/dist/web (tests); also WALKTHROUGH_WEB_DIR inside hosting.env
//   --dry-run           make every check, say what would start, start nothing
// It refuses to start when hosting.env is missing, has no password hash or no session secret (the server would then
// run without a sign-in), has a hash or secret of the wrong format, when the store folder is missing, when the built screens
// are missing (no dist/web/index.html: build them with `npm run build:web`), or when something already listens on the port
// (the owner's `npm run dev`, or a second copy of this program: two servers on one store must never run together). It only
// WARNS (11 Dec 2026, Tailscale Funnel) when WALKTHROUGH_ALLOWED_HOSTS names nothing but 127.0.0.1 / localhost: the outside
// address would then answer 400 Invalid host header.
// PC-only set-up (11 Dec 2026, no Vercel): the server also serves the built screens and the client links (WALKTHROUGH_WEB_DIR,
// services/api webapp.py), so `https://<pc>.<tailnet>.ts.net` is the one address. The start message says when the screens were
// built (index.html's modified time), so the owner sees whether they are older than the last `git pull`. Built-in Node modules only.
// The store (work order SB, 14 Dec 2026; docs/hosting/SUPABASE-DESIGN.md): the start message and the dry run show one line, `store: Supabase
// (<url>), working copy <folder>` when WALKTHROUGH_STORE=supabase (hosting.env, else the shell) or `store: this PC only`. The settings
// themselves (WALKTHROUGH_STORE, SUPABASE_URL, SUPABASE_SECRET_KEY ...) reach the API through the environment like every other one; the
// secret key is never printed (the line shows the URL only).
import { spawn } from 'node:child_process';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { portIsFree } from '../lib.mjs';
import {
  APP, COOKIE_KEY, DEFAULT_ENV_FILE, DEFAULT_WEB_DIR, HASH_KEY, HOSTS_KEY, PART_BYTES_HOSTED, PART_KEY, SECRET_KEY, WEB_KEY,
  hashFormatProblem, isMain, publicHostsIn, readEnvFile, secretProblem,
} from './lib.mjs';

export const HOSTED_PORT = 8710;
/** The store settings the API reads (services/api settings.py, work order SB). */
export const STORE_KEY = 'WALKTHROUGH_STORE';
export const SUPABASE_URL_KEY = 'SUPABASE_URL';

/** `store: Supabase (<url>), working copy <folder>` when the store is Supabase, else `store: this PC only`. The value is the
 *  settings file's, else the shell's (the file wins, as it does for the server). Only the URL is shown, never the secret key. */
export function storeLine(fileEnv, dataDir, shellEnv = process.env) {
  const pick = key => String((fileEnv && Object.hasOwn(fileEnv, key) ? fileEnv[key] : shellEnv[key]) ?? '').trim();
  if (pick(STORE_KEY).toLowerCase() !== 'supabase') return 'run-hosted: store: this PC only';
  const url = pick(SUPABASE_URL_KEY).replace(/\/+$/, '');
  // only a plain address is echoed (a wrong paste, a key in this setting, is never printed back)
  const shown = !url ? 'SUPABASE_URL is not set' : /^https?:\/\/[A-Za-z0-9.-]+(:[0-9]{1,5})?$/.test(url) ? url : 'SUPABASE_URL is not a plain https://<project>.supabase.co address';
  return `run-hosted: store: Supabase (${shown}), working copy ${dataDir}`;
}

/** The lines printed when the server starts: the Funnel must be on, and where to look. `address` is the public address
 *  (`https://<name>`, see publicAddress) or null, then the placeholder is shown. */
export function startupReminder(address = null) {
  const where = address ?? 'https://<pc>.<tailnet>.ts.net';
  return [
    'run-hosted: REMINDER: the Tailscale Funnel must be on, or nobody outside this PC can reach the server. Check: tailscale funnel status',
    `run-hosted: check from another network: ${where}/api/health should show {"status":"ok",...}, and ${where} the sign-in page`,
  ];
}
export const STARTUP_REMINDER = startupReminder();

/** `https://<name>`: the public address, from the first name in WALKTHROUGH_ALLOWED_HOSTS other than 127.0.0.1 / localhost (a
 *  `.ts.net` name first when there are several), or null. The list is the settings file's, else the shell's, as for the server. */
export function publicAddress(fileEnv, shellEnv = process.env) {
  const value = fileEnv && Object.hasOwn(fileEnv, HOSTS_KEY) ? fileEnv[HOSTS_KEY] : shellEnv[HOSTS_KEY];
  const names = publicHostsIn(value);
  const name = names.find(n => n.endsWith('.ts.net')) ?? names[0];
  return name ? `https://${name}` : null;
}

/** The folder of the built screens: --web, else WALKTHROUGH_WEB_DIR in the settings file, else app/dist/web. The shell's value
 *  is not used (as for the store folder). Relative names are taken from app/, as the server does. */
export function webDirFor(webArg, fileEnv) {
  const chosen = (webArg ?? fileEnv?.[WEB_KEY] ?? '').trim();
  return chosen ? path.resolve(APP, chosen) : DEFAULT_WEB_DIR;
}

/** null when `webDir` holds index.html, else the plain message (what to run). */
export function webProblem(webDir) {
  const index = path.join(webDir, 'index.html');
  try {
    if (statSync(index).isFile()) return null;
  } catch { /* missing: the message below */ }
  return `the built screens are missing (${index} does not exist): build the screens first: npm run build:web`;
}

/** When the screens were built: index.html's modified time (a Date), or null. */
export function screensBuiltAt(webDir) {
  try { return statSync(path.join(webDir, 'index.html')).mtime; } catch { return null; }
}

/** `YYYY-MM-DD HH:mm`, local time. */
export function localStamp(date) {
  const p = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())} ${p(date.getHours())}:${p(date.getMinutes())}`;
}

/** `just now`, `5 min ago`, `3 h ago`, `2 days ago`. */
export function ageText(ms) {
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.floor(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.floor(h / 24)} days ago`;
}

/** The line that says when the screens were built and what to do when that is older than the last update. */
export function builtLine(webDir, now = new Date()) {
  const at = screensBuiltAt(webDir);
  if (!at) return `run-hosted: the screens in ${webDir} have no build time (index.html is missing)`;
  return `run-hosted: the screens were built ${localStamp(at)} (${ageText(now - at)}). Older than your last update (git pull)?`
    + ' Then stop this server, run npm run build:web, and start it again.';
}

/** The environment the API gets: the shell's, the settings file's on top (the file wins), the cookie and part-size settings
 *  with their hosted values when the file has none, and WALKTHROUGH_WEB_DIR = the screens' folder. */
export function serverEnv(fileEnv, webDir, shellEnv = process.env) {
  const env = { ...shellEnv, ...fileEnv };
  env[COOKIE_KEY] = fileEnv?.[COOKIE_KEY] || '1';
  env[PART_KEY] = fileEnv?.[PART_KEY] || String(PART_BYTES_HOSTED);
  env[WEB_KEY] = webDir;
  return env;
}

/** A warning (not a refusal) when the allowed-hosts list the server will get has no name besides 127.0.0.1 and localhost, or
 *  null. The list is the settings file's, else the shell's (the file wins, as it does for the server). A tunnel that rewrites
 *  the Host header to 127.0.0.1 (the Cloudflare template) does not need a name, hence only a warning. */
export function hostWarning(fileEnv, shellEnv = process.env) {
  const value = fileEnv && Object.hasOwn(fileEnv, HOSTS_KEY) ? fileEnv[HOSTS_KEY] : shellEnv[HOSTS_KEY];
  if (publicHostsIn(value).length) return null;
  return `WARNING: ${HOSTS_KEY} names nothing but 127.0.0.1 and localhost. Set it with: node tools/hosting/set-password.mjs --public-host <pc>.<tailnet>.ts.net --host-only`
    + ' (the name `tailscale funnel status` shows). Without it, the outside address answers 400 Invalid host header.'
    + ' (Ignore this if your tunnel sends 127.0.0.1 as the Host header, as the Cloudflare template does.)';
}

/** Reads the env file and checks it. Returns { problems: string[], fileEnv } (fileEnv null when the file is missing).
 *  The messages never contain the hash or the secret. */
export function checkHostingEnv(envFile) {
  const fileEnv = readEnvFile(envFile);
  if (fileEnv === null) {
    return { fileEnv, problems: [`${envFile} does not exist. Run this first, once: node tools/hosting/set-password.mjs`] };
  }
  const problems = [];
  const fix = ' Run: node tools/hosting/set-password.mjs';
  if (!fileEnv[HASH_KEY]) problems.push(`${HASH_KEY} is missing in ${envFile}: the server would start with no sign-in at all.${fix}`);
  else {
    const p = hashFormatProblem(fileEnv[HASH_KEY]);
    if (p) problems.push(`${HASH_KEY} in ${envFile} is not valid (${p}).${fix}`);
  }
  if (!fileEnv[SECRET_KEY]) problems.push(`${SECRET_KEY} is missing in ${envFile}.${fix}`);
  else {
    const p = secretProblem(fileEnv[SECRET_KEY]);
    if (p) problems.push(`${SECRET_KEY} in ${envFile} is not valid (${p}).${fix}`);
  }
  return { fileEnv, problems };
}

function takeValue(args, flag) {
  const at = args.indexOf(flag);
  if (at < 0) return undefined;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) { console.error(`run-hosted: ${flag} needs a value`); process.exit(2); }
  return value;
}

export async function main(args = process.argv.slice(2)) {
  const envFile = path.resolve(takeValue(args, '--settings') ?? DEFAULT_ENV_FILE);
  const port = Number(takeValue(args, '--port') ?? HOSTED_PORT);
  if (!Number.isInteger(port) || port <= 0) { console.error('run-hosted: bad --port'); return 2; }

  const { fileEnv, problems } = checkHostingEnv(envFile);
  const dataArg = takeValue(args, '--data') ?? fileEnv?.WALKTHROUGH_DATA_DIR ?? 'data';
  const dataDir = path.resolve(APP, dataArg);
  if (fileEnv && !existsSync(dataDir)) problems.push(`the store folder ${dataDir} does not exist (the hosted server serves the owner's projects from app/data)`);
  const webDir = webDirFor(takeValue(args, '--web'), fileEnv);
  const noScreens = webProblem(webDir);
  if (noScreens) problems.push(noScreens);
  if (problems.length) {
    for (const p of problems) console.error(`run-hosted: ${p}`);
    console.error('run-hosted: not started.');
    return 1;
  }
  if (!(await portIsFree(port))) {
    console.error(`run-hosted: something already listens on 127.0.0.1:${port}. It is either \`npm run dev\` (stop it with Ctrl+C in its window)`
      + ' or a second copy of this program. Two servers on one store must never run together, so this one is not started.');
    return 1;
  }

  const warning = hostWarning(fileEnv);
  if (warning) console.error(`run-hosted: ${warning}`);

  // the settings file's values win over the shell's; the hosted settings get their hosted values when the file has none;
  // WALKTHROUGH_WEB_DIR makes the API serve the built screens and the client links too (one address for everything)
  const env = serverEnv(fileEnv, webDir);
  const address = publicAddress(fileEnv);
  const runApi = path.join(APP, 'tools', 'run-api.mjs');
  const runArgs = [runApi, '--port', String(port), '--data', dataDir];
  const addressLine = address
    ? `run-hosted: the one address, for the screens, the API and the client links: ${address} (a client link: ${address}/s/<code>)`
    : 'run-hosted: the public address is not known yet: https://<pc>.<tailnet>.ts.net once the host name is set (RUNBOOK part c, step 4)';

  if (args.includes('--dry-run')) {
    console.log(`run-hosted: dry run, all checks passed. Would start: node tools/run-api.mjs --port ${port} --data ${dataDir}`);
    console.log(`run-hosted: with the settings ${[HASH_KEY, SECRET_KEY, COOKIE_KEY, PART_KEY].join(', ')} (values not shown)`);
    console.log(`run-hosted: and ${WEB_KEY}=${env[WEB_KEY]} (the built screens, served by the API)`);
    console.log(storeLine(fileEnv, dataDir));
    console.log(builtLine(webDir));
    console.log(addressLine);
    return 0;
  }

  console.log(`run-hosted: starting the hosted server on http://127.0.0.1:${port} (store ${dataDir}, screens ${webDir}), sign-in ON`);
  console.log(storeLine(fileEnv, dataDir));
  console.log(builtLine(webDir));
  console.log(addressLine);
  for (const line of startupReminder(address)) console.log(line);
  console.log('run-hosted: leave this window open. Ctrl+C stops the server.');
  const child = spawn(process.execPath, runArgs, { cwd: APP, env, stdio: 'inherit' });
  // Ctrl+C reaches run-api and the API on the same console by itself: do not kill run-api here (that would skip its own
  // clean-up); only make sure we do not wait for ever
  process.on('SIGINT', () => setTimeout(() => child.kill(), 15000).unref());
  for (const sig of ['SIGTERM', 'SIGBREAK', 'SIGHUP']) process.on(sig, () => child.kill());
  return new Promise(resolve => {
    child.on('error', err => { console.error(`run-hosted: ${err.message}`); resolve(1); });
    child.on('exit', (code, signal) => resolve(code ?? (signal ? 1 : 0)));
  });
}

if (isMain(import.meta.url)) {
  main().then(code => { process.exitCode = code; }, err => { console.error(`run-hosted: ${err.message}`); process.exitCode = 1; });
}
