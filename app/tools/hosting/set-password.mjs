#!/usr/bin/env node
// Sets the staff password of the hosted server (step H3, 10 Dec 2026; docs/hosting/HOSTING-PLAN.md, RUNBOOK.md part b and g).
//   node tools/hosting/set-password.mjs                 asks for the password twice (nothing shows as you type), then
//                                                       writes app/hosting.env: the password hash, a session secret (kept
//                                                       when there is one), WALKTHROUGH_COOKIE_SECURE=1 and
//                                                       WALKTHROUGH_UPLOAD_PART_BYTES=4194304
//   --new-secret                                        also make a new session secret: every sign-in ends at once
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
  COOKIE_KEY, DEFAULT_ENV_FILE, HASH_BYTES, HASH_KEY, ITERATIONS, MIN_PASSWORD_CHARS, PART_BYTES_HOSTED, PART_KEY, SALT_BYTES,
  SECRET_KEY, hashFormatProblem, isMain, makeHash, makeSecret, parseEnv, secretProblem, updateEnvText, writeFileAtomic,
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
 *  { file, hash: 'added'|'changed', secret: 'created'|'kept'|'replaced', cookie, part: 'added'|'changed'|'unchanged' }. */
export function applyPassword({ envFile = DEFAULT_ENV_FILE, password, newSecret = false, salt, secret } = {}) {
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
  const base = old === null || old.trim() === '' ? HEADER : old;
  const { text, changes } = updateEnvText(base, updates);
  writeFileAtomic(envFile, text);
  return {
    file: envFile,
    hash: changes[HASH_KEY] === 'added' ? 'added' : 'changed',
    secret: keepSecret ? 'kept' : hadSecret ? 'replaced' : 'created',
    cookie: changes[COOKIE_KEY],
    part: changes[PART_KEY],
  };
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
    console.log('node tools/hosting/set-password.mjs [--new-secret] [--settings <path>]\n'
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
  const r = applyPassword({ envFile, password, newSecret: args.includes('--new-secret') });
  console.log(`set-password: wrote ${r.file}`);
  console.log(`  password hash    ${r.hash === 'added' ? 'added' : 'replaced'}`);
  console.log(`  session secret   ${r.secret}${r.secret === 'replaced' ? ' (every sign-in ends)' : ''}`);
  console.log(`  cookie secure    ${COOKIE_KEY}=1 (${r.cookie})`);
  console.log(`  upload part size ${PART_KEY}=${PART_BYTES_HOSTED} (${r.part})`);
  console.log('A running hosted server keeps the old password until it is stopped and started again (node tools/hosting/run-hosted.mjs).');
  return 0;
}

if (isMain(import.meta.url)) {
  // exitCode, not process.exit: let the output flush (stdin is paused, so nothing keeps the process alive)
  main().then(code => { process.exitCode = code; }, err => { console.error(`set-password: ${err.message}`); process.exitCode = 1; });
}
