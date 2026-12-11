#!/usr/bin/env node
// Starts the hosted server (step H3, 10 Dec 2026; docs/hosting/HOSTING-PLAN.md, RUNBOOK.md part d): the same API as
// `npm run dev`, on 127.0.0.1:8710 with the owner's store (app/data), but with the staff sign-in switched on from
// app/hosting.env. It starts the API by running tools/run-api.mjs with the hosting settings added to its environment.
//   node tools/hosting/run-hosted.mjs
//   --settings <path>   another settings file than app/hosting.env (tests)
//   --port <n>          another port than 8710 (tests)
//   --data <dir>        another store than app/data (tests); also WALKTHROUGH_DATA_DIR inside hosting.env
//   --dry-run           make every check, say what would start, start nothing
// It refuses to start when hosting.env is missing, has no password hash or no session secret (the server would then
// run without a sign-in), has a hash or secret of the wrong format, when the store folder is missing, or when something
// already listens on the port (the owner's `npm run dev`, or a second copy of this program: two servers on one store
// must never run together). Built-in Node modules only.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { portIsFree } from '../lib.mjs';
import {
  APP, COOKIE_KEY, DEFAULT_ENV_FILE, HASH_KEY, PART_BYTES_HOSTED, PART_KEY, SECRET_KEY, hashFormatProblem, isMain, readEnvFile,
  secretProblem,
} from './lib.mjs';

export const HOSTED_PORT = 8710;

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

  // the settings file's values win over the shell's; the two hosted settings get their hosted values when the file has none
  const env = { ...process.env, ...fileEnv };
  env[COOKIE_KEY] = fileEnv[COOKIE_KEY] || '1';
  env[PART_KEY] = fileEnv[PART_KEY] || String(PART_BYTES_HOSTED);
  const runApi = path.join(APP, 'tools', 'run-api.mjs');
  const runArgs = [runApi, '--port', String(port), '--data', dataDir];

  if (args.includes('--dry-run')) {
    console.log(`run-hosted: dry run, all checks passed. Would start: node tools/run-api.mjs --port ${port} --data ${dataDir}`);
    console.log(`run-hosted: with the settings ${[HASH_KEY, SECRET_KEY, COOKIE_KEY, PART_KEY].join(', ')} (values not shown)`);
    return 0;
  }

  console.log(`run-hosted: starting the hosted server on http://127.0.0.1:${port} (store ${dataDir}), sign-in ON`);
  console.log('run-hosted: REMINDER: the Cloudflare tunnel (the "cloudflared" Windows service) must be running, or nobody outside this PC can reach it.');
  console.log('run-hosted: check from any computer: https://<your-api-host>/api/health should show {"ok":true}');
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
