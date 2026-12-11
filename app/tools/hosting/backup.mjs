#!/usr/bin/env node
// Backs up the owner's store (step H3, 10 Dec 2026; docs/hosting/RUNBOOK.md part h): app/data -> app/backups/data-<YYYY-MM-DD-HHmm>.zip
// with Windows' own tar (`tar -a -c -f <file>.zip -C app data`), keeps the newest 14 and removes the older ones, prints the size.
//   node tools/hosting/backup.mjs
//   --data <dir>    another folder than app/data (tests)
//   --out <dir>     another folder than app/backups (tests)
//   --keep <n>      how many zips to keep (default 14)
//   --stamp <text>  the YYYY-MM-DD-HHmm part of the name (tests; default: now, local time)
// Left out of the zip: data/.lock (an empty lock file), data/.staging and data/.uploads (half-finished uploads). Everything
// else is in it, the drawings (sources/) and the builds included. The zip is written under a temporary name and renamed when
// tar has finished, so a stopped backup never leaves a broken file that counts as a backup. Built-in Node modules only.
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import path from 'node:path';
import { APP, isMain } from './lib.mjs';

export const DEFAULT_KEEP = 14;
const NAME = /^data-(\d{4}-\d{2}-\d{2}-\d{4})\.zip$/;

/** `YYYY-MM-DD-HHmm` in local time. */
export function stampFor(date = new Date()) {
  const p = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}-${p(date.getHours())}${p(date.getMinutes())}`;
}

export const backupName = stamp => `data-${stamp}.zip`;

/** The backup zips in a folder, newest first (the stamp sorts as text). Other files are never listed. */
export function listBackups(outDir) {
  if (!existsSync(outDir)) return [];
  return readdirSync(outDir).filter(n => NAME.test(n)).sort().reverse();
}

/** Deletes every backup zip but the newest `keep`. Returns the names removed. */
export function pruneBackups(outDir, keep = DEFAULT_KEEP) {
  const old = listBackups(outDir).slice(keep);
  for (const n of old) rmSync(path.join(outDir, n), { force: true });
  return old;
}

/** Windows' own tar (bsdtar) can write zip; Git Bash's tar (GNU) cannot, and comes first on its PATH. */
export function tarProgram() {
  if (process.platform === 'win32') {
    const sys = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tar.exe');
    if (existsSync(sys)) return sys;
  }
  return 'tar';
}

export function humanSize(bytes) {
  return bytes >= 1024 * 1024 * 1024 ? `${(bytes / 1024 ** 3).toFixed(2)} GiB`
    : bytes >= 1024 * 1024 ? `${(bytes / 1024 ** 2).toFixed(1)} MiB`
      : `${Math.max(1, Math.round(bytes / 1024))} KiB`;
}

/** Makes one backup and prunes. Returns { file, bytes, removed } or throws an Error with a plain message. */
export function runBackup({ dataDir = path.join(APP, 'data'), outDir = path.join(APP, 'backups'), keep = DEFAULT_KEEP, stamp = stampFor() } = {}) {
  const data = path.resolve(dataDir);
  const out = path.resolve(outDir);
  if (!Number.isInteger(keep) || keep < 1) throw new Error('--keep must be a whole number, 1 or more');
  if (!/^\d{4}-\d{2}-\d{2}-\d{4}$/.test(stamp)) throw new Error('the stamp must look like 2026-12-10-0200');
  if (!existsSync(data) || !statSync(data).isDirectory()) throw new Error(`there is no store folder at ${data}`);
  if (out === data || out.startsWith(data + path.sep)) throw new Error(`the backup folder ${out} lies inside the store ${data}; choose another`);
  mkdirSync(out, { recursive: true });

  const base = path.basename(data);
  const final = path.join(out, backupName(stamp));
  const tmp = path.join(out, `data-${stamp}.tmp.zip`);
  rmSync(tmp, { force: true });
  const args = ['-a', '-c', '-f', tmp, ...['.lock', '.staging', '.uploads'].flatMap(x => ['--exclude', `${base}/${x}`]), '-C', path.dirname(data), base];
  const r = spawnSync(tarProgram(), args, { encoding: 'utf8' });
  if (r.error || r.status !== 0 || !existsSync(tmp)) {
    rmSync(tmp, { force: true });
    const why = r.error ? r.error.message : (r.stderr || '').trim().split('\n').slice(-3).join(' ') || `tar exit ${r.status}`;
    throw new Error(`tar could not make the zip: ${why}`);
  }
  renameSync(tmp, final);
  return { file: final, bytes: statSync(final).size, removed: pruneBackups(out, keep) };
}

function takeValue(args, flag) {
  const at = args.indexOf(flag);
  if (at < 0) return undefined;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) { console.error(`backup: ${flag} needs a value`); process.exit(2); }
  return value;
}

export function main(args = process.argv.slice(2)) {
  const keepArg = takeValue(args, '--keep');
  try {
    const r = runBackup({
      dataDir: takeValue(args, '--data') ?? undefined,
      outDir: takeValue(args, '--out') ?? undefined,
      keep: keepArg === undefined ? DEFAULT_KEEP : Number(keepArg),
      stamp: takeValue(args, '--stamp') ?? undefined,
    });
    console.log(`backup: wrote ${r.file} (${humanSize(r.bytes)})`);
    console.log(`backup: ${r.removed.length ? `removed ${r.removed.length} older: ${r.removed.join(', ')}` : 'nothing old to remove'}`);
    return 0;
  } catch (err) {
    console.error(`backup: ${err.message}`);
    return 1;
  }
}

if (isMain(import.meta.url)) process.exitCode = main();
