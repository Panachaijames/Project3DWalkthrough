#!/usr/bin/env node
// Sets the staff password of the hosted server (step H3, 10 Dec 2026; docs/hosting/HOSTING-PLAN.md, RUNBOOK.md part b and g).
//   node tools/hosting/set-password.mjs                 asks for the password twice (nothing shows as you type), then
//                                                       writes app/hosting.env: the password hash, a session secret (kept
//                                                       when there is one), WALKTHROUGH_COOKIE_SECURE=1 and
//                                                       WALKTHROUGH_UPLOAD_PART_BYTES=4194304
//   --new-secret                                        also make a new session secret: every sign-in ends at once
//   --public-host <name>                                also write WALKTHROUGH_ALLOWED_HOSTS=127.0.0.1,localhost,<name>
//                                                       (the public name of the PC, for Tailscale Funnel something like
//                                                       mypc.tail1234.ts.net; the API answers only the Host names on that list).
//                                                       The name is checked first: letters, digits, dots, hyphens, no scheme,
//                                                       no slash, no port. The list is replaced, not added to.
//   --public-host <name> --host-only                    only that line: no password is asked, the password hash, the session
//                                                       secret and every other line stay as they are (the file must already
//                                                       have a password hash)
//   --settings <path>                                   another file than app/hosting.env (tests)
//   --password-from-stdin                               read the password twice as two lines from a pipe, not a terminal
//                                                       (tests; the terminal way is the one to use)
//   --check-format <hash>                               checks that a hash string has the format the server reads, prints
//                                                       the result, exits 0 / 1; changes nothing
// The password and the secret are never printed and never written anywhere but as the hash and the secret in the env file.
// Built-in Node modules only.
import { existsSync, readFileSync } from 'node:fs';
import { StringDecoder } from 'node:string_decoder';
import {
  COOKIE_KEY, DEFAULT_ENV_FILE, HASH_BYTES, HASH_KEY, HOSTS_KEY, ITERATIONS, MIN_PASSWORD_CHARS, PART_BYTES_HOSTED, PART_KEY,
  SALT_BYTES, SECRET_KEY, allowedHostsValue, hashFormatProblem, hostNameProblem, isMain, makeHash, makeSecret, parseEnv, secretProblem, updateEnvText, writeFileAtomic,
} from './lib.mjs';

const HEADER = [
  '# app/hosting.env: the hosted server\'s secrets and settings. Made by tools/hosting/set-password.mjs.',
  '# Never commit it, never send it to anyone. Lines are KEY=VALUE.',
].join('\n');

/** Why a password is refused, or null. Length counts characters (code points), not bytes. */
export function passwordProblem(password, again) {
  const chars = [...password].length;
  if (chars < MIN_PASSWORD_CHARS) return `the password must have at least ${MIN_PASSWORD_CHARS} characters (it has ${chars})`;
  if (again !== undefined && password !== again) return 'the two entries are not the same';
  return null;
}

/** Writes the hash (and the rest) into the env file. Returns what changed, never a secret:
 *  { file, hash: 'added'|'changed', secret: 'created'|'kept'|'replaced', cookie, part: 'added'|'changed'|'unchanged',
 *    hosts: 'added'|'changed'|'unchanged' when `publicHost` was given (else undefined: an allowed-hosts line already in the
 *    file is left as it is), hostsValue: the line's value }. A `publicHost` that hostNameProblem refuses throws. */
export function applyPassword({ envFile = DEFAULT_ENV_FILE, password, newSecret = false, salt, secret, publicHost } = {}) {
  if (publicHost !== undefined) checkHost(publicHost);
  const old = existsSync(envFile) ? readFileSync(envFile, 'utf8') : null;
  const existing = old === null ? {} : parseEnv(old);
  const hadSecret = !!existing[SECRET_KEY] && secretProblem(existing[SECRET_KEY]) === null;
  const keepSecret = hadSecret && !newSecret;
  const updates = {
    [HASH_KEY]: makeHash(password, salt),
    [SECRET_KEY]: keepSecret ? existing[SECRET_KEY] : (secret ?? makeSecret()),
    [COOKIE_KEY]: '1',
    [PART_KEY]: String(PART_BYTES_HOSTED),
  };
  if (publicHost !== undefined) updates[HOSTS_KEY] = allowedHostsValue(publicHost);
  const base = old === null || old.trim() === '' ? HEADER : old;
  const { text, changes } = updateEnvText(base, updates);
  writeFileAtomic(envFile, text);
  return {
    file: envFile,
    hash: changes[HASH_KEY] === 'added' ? 'added' : 'changed',
    secret: keepSecret ? 'kept' : hadSecret ? 'replaced' : 'created',
    cookie: changes[COOKIE_KEY],
    part: changes[PART_KEY],
    hosts: changes[HOSTS_KEY],
    hostsValue: updates[HOSTS_KEY],
  };
}

function checkHost(name) {
  const problem = hostNameProblem(name);
  if (problem) throw new Error(`--public-host ${JSON.stringify(String(name))}: ${problem}`);
}

/** Only the allowed-hosts line: `127.0.0.1,localhost,<name>` replaces what the file has for it (anything else, the password
 *  hash and the session secret included, stays byte for byte). The file must exist and hold a password hash (else this is not
 *  the file the hosted server reads, and nothing is written). Returns { file, hosts: 'added'|'changed'|'unchanged', hostsValue }.
 *  Throws (nothing written) for a name hostNameProblem refuses. */
export function applyPublicHost({ envFile = DEFAULT_ENV_FILE, host } = {}) {
  checkHost(host);
  if (!existsSync(envFile)) throw new Error(`${envFile} does not exist: set the password first (run this again without --host-only)`);
  const old = readFileSync(envFile, 'utf8');
  if (!parseEnv(old)[HASH_KEY]) throw new Error(`${HASH_KEY} is missing in ${envFile}: set the password first (run this again without --host-only)`);
  const value = allowedHostsValue(host);
  const { text, changes } = updateEnvText(old, { [HOSTS_KEY]: value });
  if (changes[HOSTS_KEY] !== 'unchanged') writeFileAtomic(envFile, text);
  return { file: envFile, hosts: changes[HOSTS_KEY], hostsValue: value };
}

/** Reads one line from a terminal without echo (raw mode). Backspace works; Ctrl+C cancels. */
export function readHidden(prompt, input = process.stdin, output = process.stdout) {
  return new Promise((resolve, reject) => {
    output.write(prompt);
    const typed = [];
    const decoder = new StringDecoder('utf8');
    const done = err => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      output.write('\n');
      if (err) reject(err); else resolve(typed.join(''));
    };
    const onData = chunk => {
      const text = decoder.write(chunk);
      if (text.startsWith('\x1b')) return; // an arrow key or Delete: ignored
      for (const ch of text) {
        if (ch === '\r' || ch === '\n') return done();
        if (ch === '\x03') return done(new Error('cancelled'));
        if (ch === '\x7f' || ch === '\b') { typed.pop(); continue; }
        if (ch < ' ') continue;
        typed.push(ch);
      }
    };
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}

function readLinesFromPipe(input = process.stdin) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    input.on('data', c => chunks.push(c));
    input.on('end', () => resolve(Buffer.concat(chunks).toString('utf8').split('\n').map(l => l.replace(/\r$/, ''))));
    input.on('error', reject);
  });
}

function takeValue(args, flag) {
  const at = args.indexOf(flag);
  if (at < 0) return undefined;
  const value = args[at + 1];
  if (value === undefined || value.startsWith('--')) { console.error(`set-password: ${flag} needs a value`); process.exit(2); }
  return value;
}

export async function main(args = process.argv.slice(2)) {
  if (args.includes('--help') || args.includes('-h')) {
    console.log('node tools/hosting/set-password.mjs [--new-secret] [--public-host <name>] [--settings <path>]\n'
      + 'node tools/hosting/set-password.mjs --public-host <name> --host-only   (only the allowed-hosts line; no password asked)\n'
      + 'node tools/hosting/set-password.mjs --check-format <hash>');
    return 0;
  }
  if (args.includes('--check-format')) {
    const problem = hashFormatProblem(takeValue(args, '--check-format'));
    if (problem) { console.error(`set-password: not the right format: ${problem}`); return 1; }
    console.log(`set-password: format ok (pbkdf2_sha256, ${ITERATIONS} iterations, ${SALT_BYTES}-byte salt, ${HASH_BYTES}-byte hash)`);
    return 0;
  }
  const envFile = takeValue(args, '--settings') ?? DEFAULT_ENV_FILE;
  const publicHost = takeValue(args, '--public-host');
  const hostOnly = args.includes('--host-only');
  if (hostOnly && publicHost === undefined) {
    console.error('set-password: --host-only goes with --public-host <name>, for example --public-host mypc.tail1234.ts.net --host-only');
    return 2;
  }
  if (hostOnly && (args.includes('--new-secret') || args.includes('--password-from-stdin'))) {
    console.error('set-password: --host-only changes only the allowed-hosts line: it cannot be combined with --new-secret or --password-from-stdin');
    return 2;
  }
  // the name is checked before anything is asked, so a mistyped name costs no typed password
  if (publicHost !== undefined) {
    const hostProblem = hostNameProblem(publicHost);
    if (hostProblem) { console.error(`set-password: --public-host: ${hostProblem}; nothing was changed`); return 1; }
  }
  if (hostOnly) {
    let h;
    try { h = applyPublicHost({ envFile, host: publicHost }); } catch (err) { console.error(`set-password: ${err.message}; nothing was changed`); return 1; }
    console.log(`set-password: wrote ${h.file}`);
    console.log(`  allowed hosts    ${HOSTS_KEY}=${h.hostsValue} (${h.hosts})`);
    console.log('  password hash, session secret and every other line: not touched');
    console.log('A running hosted server keeps the old settings until it is stopped and started again (node tools/hosting/run-hosted.mjs).');
    return 0;
  }
  const fromPipe = args.includes('--password-from-stdin');
  let password;
  let again;
  if (fromPipe) {
    [password = '', again = ''] = await readLinesFromPipe();
  } else {
    if (!process.stdin.isTTY || typeof process.stdin.setRawMode !== 'function') {
      console.error('set-password: this needs a terminal window (it hides what you type). Run it in PowerShell, not from a pipe or a script.');
      return 1;
    }
    console.log(`Choose the staff password: at least ${MIN_PASSWORD_CHARS} characters. Nothing shows on screen as you type.`);
    try {
      password = await readHidden('Password: ');
      if ([...password].length < MIN_PASSWORD_CHARS) { console.error(`set-password: ${passwordProblem(password)}`); return 1; }
      again = await readHidden('Password again: ');
    } catch {
      console.error('set-password: cancelled, nothing was changed');
      return 1;
    }
  }
  const problem = passwordProblem(password, again);
  if (problem) { console.error(`set-password: ${problem}; nothing was changed`); return 1; }
  const r = applyPassword({ envFile, password, newSecret: args.includes('--new-secret'), publicHost });
  console.log(`set-password: wrote ${r.file}`);
  console.log(`  password hash    ${r.hash === 'added' ? 'added' : 'replaced'}`);
  console.log(`  session secret   ${r.secret}${r.secret === 'replaced' ? ' (every sign-in ends)' : ''}`);
  console.log(`  cookie secure    ${COOKIE_KEY}=1 (${r.cookie})`);
  console.log(`  upload part size ${PART_KEY}=${PART_BYTES_HOSTED} (${r.part})`);
  if (r.hosts) console.log(`  allowed hosts    ${HOSTS_KEY}=${r.hostsValue} (${r.hosts})`);
  console.log('A running hosted server keeps the old password until it is stopped and started again (node tools/hosting/run-hosted.mjs).');
  return 0;
}

if (isMain(import.meta.url)) {
  // exitCode, not process.exit: let the output flush (stdin is paused, so nothing keeps the process alive)
  main().then(code => { process.exitCode = code; }, err => { console.error(`set-password: ${err.message}`); process.exitCode = 1; });
}
