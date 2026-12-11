// Shared by the hosting tools (step H3, 10 Dec 2026): the password hash format and the hosting.env file.
// Built-in modules only. The names and the hash format are fixed by the planner (docs/hosting/HOSTING-PLAN.md, work order H3);
// the server side (services/api, step H1) reads the same names.
import { pbkdf2Sync, randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** The app folder (the parent of tools/). */
export const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
/** The hosted server's secrets file (gitignored). */
export const DEFAULT_ENV_FILE = path.join(APP, 'hosting.env');

export const HASH_KEY = 'WALKTHROUGH_STAFF_PASSWORD_HASH';
export const SECRET_KEY = 'WALKTHROUGH_SESSION_SECRET';
export const COOKIE_KEY = 'WALKTHROUGH_COOKIE_SECURE';
export const PART_KEY = 'WALKTHROUGH_UPLOAD_PART_BYTES';
/** The Host names the API answers (services/api settings.py; default `127.0.0.1, localhost`). */
export const HOSTS_KEY = 'WALKTHROUGH_ALLOWED_HOSTS';
export const LOCAL_HOSTS = ['127.0.0.1', 'localhost'];
/** The built screens' folder for the API to serve (services/api webapp.py; PC-only set-up of 11 Dec 2026). */
export const WEB_KEY = 'WALKTHROUGH_WEB_DIR';
/** Where `npm run build:web` writes the screens (apps/web/vite.config.ts outDir). */
export const DEFAULT_WEB_DIR = path.join(APP, 'dist', 'web');

export const HASH_SCHEME = 'pbkdf2_sha256';
export const ITERATIONS = 600000;
export const SALT_BYTES = 16;
export const HASH_BYTES = 32;
export const SECRET_BYTES = 48;
export const PART_BYTES_HOSTED = 4194304;
export const MIN_PASSWORD_CHARS = 12;

const B64URL = /^[A-Za-z0-9_-]+$/;

/** `pbkdf2_sha256$<iterations>$<salt b64url>$<hash b64url>`: PBKDF2-HMAC-SHA256 over the UTF-8 password. */
export function makeHash(password, salt = randomBytes(SALT_BYTES), iterations = ITERATIONS) {
  const key = pbkdf2Sync(Buffer.from(password, 'utf8'), salt, iterations, HASH_BYTES, 'sha256');
  return [HASH_SCHEME, String(iterations), salt.toString('base64url'), key.toString('base64url')].join('$');
}

/** null when `value` has exactly the format makeHash writes, else the reason it does not (never echoes the value). */
export function hashFormatProblem(value) {
  if (typeof value !== 'string' || value === '') return 'the hash is empty';
  const parts = value.split('$');
  if (parts.length !== 4) return `expected 4 parts separated by $, found ${parts.length}`;
  const [scheme, iterations, salt, hash] = parts;
  if (scheme !== HASH_SCHEME) return `the first part must be ${HASH_SCHEME}`;
  if (!/^[0-9]+$/.test(iterations) || Number(iterations) !== ITERATIONS) return `the iteration count must be ${ITERATIONS}`;
  for (const [name, text, bytes] of [['salt', salt, SALT_BYTES], ['hash', hash, HASH_BYTES]]) {
    if (!B64URL.test(text)) return `the ${name} must be base64url without padding (A-Z a-z 0-9 - _)`;
    if (Buffer.from(text, 'base64url').length !== bytes) return `the ${name} must decode to ${bytes} bytes`;
    if (Buffer.from(text, 'base64url').toString('base64url') !== text) return `the ${name} is not canonical base64url`;
  }
  return null;
}

/** null when the session secret is base64url of at least 32 bytes, else the reason. */
export function secretProblem(value) {
  if (typeof value !== 'string' || value === '') return 'the session secret is empty';
  if (!B64URL.test(value)) return 'the session secret must be base64url (A-Z a-z 0-9 - _)';
  if (Buffer.from(value, 'base64url').length < 32) return 'the session secret is shorter than 32 bytes';
  return null;
}

export function makeSecret() {
  return randomBytes(SECRET_BYTES).toString('base64url');
}

/** null when `value` looks like a plain host name (letters, digits, dots, hyphens; at least one dot; no scheme, path, port,
 *  wildcard or spaces), else the reason. Surrounding white space is ignored. Tailscale Funnel's name looks like
 *  `<pc>.<tailnet>.ts.net`. */
export function hostNameProblem(value) {
  if (typeof value !== 'string' || value.trim() === '') return 'the host name is empty';
  const name = value.trim();
  if (name.includes('://')) return 'give the name only, without https:// or any other scheme in front';
  if (/[/\\?#]/.test(name)) return 'give the name only, with no slash or path after it';
  if (name.includes(':')) return 'give the name only, with no port after it (the server answers on any port)';
  if (name.includes('*')) return 'no wildcard: give the one full name';
  if (/[\s,]/.test(name)) return 'one name only, with no spaces or commas';
  if (!/^[A-Za-z0-9.-]+$/.test(name)) return 'only letters, digits, dots and hyphens are allowed';
  if (name.length > 253) return 'the name is longer than 253 characters';
  const labels = name.split('.');
  if (labels.length < 2) return 'a full name with at least one dot is expected, like mypc.tail1234.ts.net';
  for (const label of labels) {
    if (label === '') return 'no empty part (two dots in a row, or a dot at the start or the end)';
    if (label.length > 63) return 'a part between two dots is longer than 63 characters';
    if (label.startsWith('-') || label.endsWith('-')) return 'a part between two dots must not start or end with a hyphen';
  }
  return null;
}

/** Host names are not case sensitive; the server compares them as written, and the browser sends them in lower case. */
export function normalizeHost(value) {
  return String(value).trim().toLowerCase();
}

/** `127.0.0.1,localhost,<name>`: the value of WALKTHROUGH_ALLOWED_HOSTS for a public name (the name checked by the caller). */
export function allowedHostsValue(name) {
  const host = normalizeHost(name);
  return [...LOCAL_HOSTS, ...(LOCAL_HOSTS.includes(host) ? [] : [host])].join(',');
}

/** The names in a WALKTHROUGH_ALLOWED_HOSTS value (comma separated) other than 127.0.0.1 and localhost, in lower case. */
export function publicHostsIn(value) {
  return String(value ?? '').split(',').map(s => s.trim().toLowerCase()).filter(s => s && !LOCAL_HOSTS.includes(s));
}

/** KEY=VALUE lines: blank lines and # comments skipped, a BOM and CR ignored, the value is everything after the first =. */
export function parseEnv(text) {
  const out = {};
  for (const raw of String(text).replace(/^﻿/, '').split('\n')) {
    const line = raw.replace(/\r$/, '');
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq <= 0) continue;
    out[line.slice(0, eq).trim()] = line.slice(eq + 1);
  }
  return out;
}

/** Sets `updates` (an object) in env-file text: a key already there is changed in place, a new one goes at the end. The
 *  other lines, comments included, stay as they are, and so does the file's line ending. Returns { text, changes } with
 *  changes[key] = 'added' | 'changed' | 'unchanged'. */
export function updateEnvText(oldText, updates) {
  const text = String(oldText ?? '').replace(/^﻿/, '');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text === '' ? [] : text.split(/\r?\n/);
  if (lines.length && lines[lines.length - 1] === '') lines.pop();
  const changes = {};
  for (const [key, value] of Object.entries(updates)) {
    const at = lines.findIndex(l => !l.trimStart().startsWith('#') && l.indexOf('=') > 0 && l.slice(0, l.indexOf('=')).trim() === key);
    const line = `${key}=${value}`;
    if (at < 0) { lines.push(line); changes[key] = 'added'; }
    else if (lines[at].slice(lines[at].indexOf('=') + 1) === String(value)) changes[key] = 'unchanged';
    else { lines[at] = line; changes[key] = 'changed'; }
  }
  return { text: lines.join(eol) + eol, changes };
}

/** Writes through a temporary file in the same folder, then renames, so a stop in the middle never leaves half a file. */
export function writeFileAtomic(file, text) {
  mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  writeFileSync(tmp, text, { encoding: 'utf8', mode: 0o600 });
  renameSync(tmp, file);
}

export function readEnvFile(file) {
  return existsSync(file) ? parseEnv(readFileSync(file, 'utf8')) : null;
}

/** True when this module's file is the one node was started with (so a script runs main() only when started directly). */
export function isMain(importMetaUrl) {
  if (!process.argv[1]) return false;
  const norm = p => (process.platform === 'win32' ? p.toLowerCase() : p);
  return norm(path.resolve(process.argv[1])) === norm(fileURLToPath(importMetaUrl));
}
