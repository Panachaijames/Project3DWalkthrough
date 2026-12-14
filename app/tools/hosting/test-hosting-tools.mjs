// Tests of the hosting tools (step H3, 10 Dec 2026). Built-in modules only:  node --test tools/hosting/test-hosting-tools.mjs
// Everything runs in a temp folder. Nothing here starts the hosted server (run-hosted is always run with --dry-run and a port
// that is neither 8710 nor 5710), writes app/data, or zips the real store.
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
  backupName, listBackups, pruneBackups, runBackup, stampFor, tarProgram,
} from './backup.mjs';
import {
  APP, COOKIE_KEY, DEFAULT_WEB_DIR, HASH_KEY, HOSTS_KEY, PART_KEY, SECRET_KEY, WEB_KEY, allowedHostsValue, hashFormatProblem, hostNameProblem, makeHash, makeSecret,
  parseEnv, publicHostsIn, secretProblem, updateEnvText,
} from './lib.mjs';
import {
  STARTUP_REMINDER, STORE_KEY, ageText, hostWarning, localStamp, publicAddress, serverEnv, startupReminder, storeLine, webDirFor, webProblem,
} from './run-hosted.mjs';
import { applyPassword, applyPublicHost, passwordProblem, readHidden } from './set-password.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SET_PASSWORD = path.join(HERE, 'set-password.mjs');
const RUN_HOSTED = path.join(HERE, 'run-hosted.mjs');
const BACKUP = path.join(HERE, 'backup.mjs');

// Python's hashlib.pbkdf2_hmac('sha256', password.encode('utf-8'), salt, 600000, 32), base64url without padding, worked out once
// with the API's venv (node tools/run-py.mjs -c "..."), 10 Dec 2026.
const VECTOR_ASCII = {
  password: 'correct horse battery staple',
  salt: Buffer.from(Array.from({ length: 16 }, (_, i) => i)),
  hash: 'pbkdf2_sha256$600000$AAECAwQFBgcICQoLDA0ODw$7xdxRO7JQgy8EJPSqLNEqSvFBtDU7JwCjdGfgyTYweY',
};
const VECTOR_UTF8 = {
  password: 'p\u00e4ssw\u00f6rd-\u65e5\u672c-123',
  salt: Buffer.alloc(16, 255),
  hash: 'pbkdf2_sha256$600000$_____________________w$nCisrMg-8oiGUTV_C3wvgzrEIbrIHWQVZeHMAr8wVk4',
};

let tmpRoot;
let counter = 0;
const fresh = name => { const d = path.join(tmpRoot, `${name}-${++counter}`); mkdirSync(d, { recursive: true }); return d; };
before(() => { tmpRoot = mkdtempSync(path.join(process.env.WT_TMP || os.tmpdir(), 'wt-h3-')); });
after(() => { rmSync(tmpRoot, { recursive: true, force: true }); });

const node = (script, args, input) => spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', input, timeout: 60000 });
const nodeAsync = (script, args) => new Promise(resolve => {
  execFile(process.execPath, [script, ...args], { encoding: 'utf8', timeout: 60000 }, (error, stdout, stderr) => resolve({ status: error ? (error.code ?? 1) : 0, stdout, stderr }));
});
/** a port nothing listens on, never 8710 or 5710 */
const freePort = () => new Promise(resolve => {
  const s = net.createServer();
  s.listen({ port: 0, host: '127.0.0.1' }, () => { const { port } = s.address(); s.close(() => resolve(port)); });
});
/** a built-screens folder (dist/web with an index.html) in a temp folder; run-hosted gets it with --web, never the real app/dist/web */
const makeWeb = (dir = fresh('web')) => {
  const web = path.join(dir, 'dist', 'web');
  mkdirSync(path.join(web, 'assets'), { recursive: true });
  writeFileSync(path.join(web, 'index.html'), '<!doctype html><title>screens</title>');
  return web;
};
let sharedWeb;
const goodWeb = () => (sharedWeb ??= makeWeb());
const GOOD_SECRET = makeSecret();
const GOOD_HASH = makeHash('twelve chars ok', Buffer.alloc(16, 7));
const goodEnvText = () => `${HASH_KEY}=${GOOD_HASH}\n${SECRET_KEY}=${GOOD_SECRET}\n${COOKIE_KEY}=1\n${PART_KEY}=4194304\n`;

describe('the hash format', () => {
  test('matches Python hashlib for a known vector (ASCII password)', () => {
    assert.equal(makeHash(VECTOR_ASCII.password, VECTOR_ASCII.salt), VECTOR_ASCII.hash);
  });
  test('matches Python hashlib for a known vector (UTF-8 password)', () => {
    assert.equal(makeHash(VECTOR_UTF8.password, VECTOR_UTF8.salt), VECTOR_UTF8.hash);
  });
  test('the known vectors pass the format check, a made hash too', () => {
    assert.equal(hashFormatProblem(VECTOR_ASCII.hash), null);
    assert.equal(hashFormatProblem(VECTOR_UTF8.hash), null);
    assert.equal(hashFormatProblem(makeHash('another password here')), null);
  });
  test('a fresh hash has a fresh salt', () => {
    assert.notEqual(makeHash('same password 123'), makeHash('same password 123'));
  });
  test('the format check refuses what is not the format', () => {
    const [scheme, , salt, hash] = VECTOR_ASCII.hash.split('$');
    const cases = {
      empty: '',
      'three parts': `${scheme}$600000$${salt}`,
      'five parts': `${VECTOR_ASCII.hash}$x`,
      'other scheme': VECTOR_ASCII.hash.replace('pbkdf2_sha256', 'pbkdf2_sha1'),
      'other iterations': `${scheme}$1000$${salt}$${hash}`,
      'iterations with text': `${scheme}$600000x$${salt}$${hash}`,
      'padded salt': `${scheme}$600000$${salt}==$${hash}`,
      // the UTF-8 vector's hash has a - in it: the same bytes in standard base64 (+ and /) are not base64url
      'standard base64 hash': VECTOR_UTF8.hash.replace(/-/g, '+').replace(/_/g, '/'),
      'short salt': `${scheme}$600000$AAECAw$${hash}`,
      'short hash': `${scheme}$600000$${salt}$${hash.slice(0, 20)}`,
      'long hash': `${scheme}$600000$${salt}$${hash}AAAA`,
    };
    for (const [name, value] of Object.entries(cases)) assert.notEqual(hashFormatProblem(value), null, name);
    assert.notEqual(hashFormatProblem(undefined), null);
  });
  test('the problem text never contains the hash', () => {
    const bad = VECTOR_ASCII.hash.replace('pbkdf2_sha256', 'other');
    assert.ok(!hashFormatProblem(bad).includes('7xdxRO7J'));
  });
  test('a session secret is 48 random bytes in base64url', () => {
    const a = makeSecret();
    assert.equal(Buffer.from(a, 'base64url').length, 48);
    assert.match(a, /^[A-Za-z0-9_-]{64}$/);
    assert.notEqual(a, makeSecret());
    assert.equal(secretProblem(a), null);
    assert.notEqual(secretProblem('short'), null);
    assert.notEqual(secretProblem(`${a}=`), null);
  });
  test('set-password --check-format answers ok / not ok with an exit code', () => {
    const ok = node(SET_PASSWORD, ['--check-format', makeHash('some long password')]);
    assert.equal(ok.status, 0);
    assert.match(ok.stdout, /format ok/);
    const bad = node(SET_PASSWORD, ['--check-format', 'pbkdf2_sha256$600000$abc']);
    assert.equal(bad.status, 1);
    assert.match(bad.stderr, /not the right format/);
  });
});

describe('the password rules', () => {
  test('under 12 characters is refused, 12 is fine, characters are counted not bytes', () => {
    assert.match(passwordProblem('shortone'), /at least 12/);
    assert.equal(passwordProblem('exactly12chr'), null);
    assert.match(passwordProblem('\u65e5\u672c\u8a9e\u65e5\u672c\u8a9e'), /at least 12/); // 6 characters, 18 bytes
    assert.equal(passwordProblem('\u65e5\u672c\u8a9e\u65e5\u672c\u8a9e\u65e5\u672c\u8a9e\u65e5\u672c\u8a9e'), null);
  });
  test('two different entries are refused', () => {
    assert.match(passwordProblem('a long enough one', 'a long enough two'), /not the same/);
    assert.equal(passwordProblem('a long enough one', 'a long enough one'), null);
  });
});

describe('the hidden prompt (a fake terminal: no real keyboard is read)', () => {
  const fakeTerminal = () => {
    const input = Object.assign(new EventEmitter(), { raw: [], setRawMode(on) { this.raw.push(on); }, resume() {}, pause() {} });
    const shown = [];
    return { input, output: { write: s => shown.push(s) }, shown };
  };
  test('the typed text is not echoed; backspace, a paste and a UTF-8 character work; raw mode is switched off again', async () => {
    const { input, output, shown } = fakeTerminal();
    const p = readHidden('Password: ', input, output);
    input.emit('data', Buffer.from('abc'));
    input.emit('data', Buffer.from('\x7f'));            // backspace removes the c
    input.emit('data', Buffer.from('\x1b[A'));          // an arrow key is ignored
    input.emit('data', Buffer.from('xyz日'));       // typed more, one of them a 3-byte character
    input.emit('data', Buffer.from('\r'));
    assert.equal(await p, 'abxyz日');
    assert.deepEqual(shown, ['Password: ', '\n']);        // only the prompt and the line break were written
    assert.deepEqual(input.raw, [true, false]);
    assert.equal(input.listenerCount('data'), 0);
  });
  test('a UTF-8 character split over two chunks, and Enter inside a paste', async () => {
    const { input, output } = fakeTerminal();
    const p = readHidden('> ', input, output);
    const bytes = Buffer.from('a日b\r');
    input.emit('data', bytes.subarray(0, 2));           // a + the first byte of the 3-byte character
    input.emit('data', bytes.subarray(2));
    assert.equal(await p, 'a日b');
  });
  test('Ctrl+C cancels and leaves raw mode', async () => {
    const { input, output } = fakeTerminal();
    const p = readHidden('> ', input, output);
    input.emit('data', Buffer.from('abc\x03'));
    await assert.rejects(p, /cancelled/);
    assert.deepEqual(input.raw, [true, false]);
  });
});

describe('the env file', () => {
  test('text update: changes in place, adds at the end, keeps comments, other keys and the line ending', () => {
    const { text, changes } = updateEnvText('# note\r\nA=1\r\nB=2\r\n', { A: '9', C: '3', B: '2' });
    assert.equal(text, '# note\r\nA=9\r\nB=2\r\nC=3\r\n');
    assert.deepEqual(changes, { A: 'changed', C: 'added', B: 'unchanged' });
    assert.equal(updateEnvText('', { A: '1' }).text, 'A=1\n');
  });
  test('parse: comments, blank lines, BOM and CR; the value is everything after the first =', () => {
    assert.deepEqual(parseEnv('\uFEFF# c\r\n\r\nA=x=y\r\nB=\r\n  # d\r\n'), { A: 'x=y', B: '' });
    assert.deepEqual(parseEnv(`${HASH_KEY}=a$b$c$d`), { [HASH_KEY]: 'a$b$c$d' });
  });
  test('first write makes the file with all four settings; a hash that passes the format check', () => {
    const file = path.join(fresh('env'), 'hosting.env');
    const r = applyPassword({ envFile: file, password: VECTOR_ASCII.password, salt: VECTOR_ASCII.salt });
    assert.deepEqual([r.hash, r.secret, r.cookie, r.part], ['added', 'created', 'added', 'added']);
    const text = readFileSync(file, 'utf8');
    assert.match(text, /^# app\/hosting\.env/);
    const env = parseEnv(text);
    assert.equal(env[HASH_KEY], VECTOR_ASCII.hash); // the salt was given, so it is the known vector
    assert.equal(secretProblem(env[SECRET_KEY]), null);
    assert.equal(env[COOKIE_KEY], '1');
    assert.equal(env[PART_KEY], '4194304');
    assert.ok(!JSON.stringify(r).includes(env[SECRET_KEY]) && !JSON.stringify(r).includes(env[HASH_KEY]));
  });
  test('a new password changes the hash and keeps the secret and every other line', () => {
    const file = path.join(fresh('env'), 'hosting.env');
    applyPassword({ envFile: file, password: 'first password 123' });
    writeFileSync(file, `${readFileSync(file, 'utf8')}# my own note\nWALKTHROUGH_CACHE_DIR=D:/cache\n`);
    const before1 = parseEnv(readFileSync(file, 'utf8'));
    const r = applyPassword({ envFile: file, password: 'second password 456' });
    assert.deepEqual([r.hash, r.secret, r.cookie, r.part], ['changed', 'kept', 'unchanged', 'unchanged']);
    const text = readFileSync(file, 'utf8');
    const after1 = parseEnv(text);
    assert.notEqual(after1[HASH_KEY], before1[HASH_KEY]);
    assert.equal(after1[SECRET_KEY], before1[SECRET_KEY]);
    assert.equal(after1.WALKTHROUGH_CACHE_DIR, 'D:/cache');
    assert.ok(text.includes('# my own note'));
    assert.equal(text.split('\n').filter(l => l.startsWith(`${HASH_KEY}=`)).length, 1);
  });
  test('--new-secret replaces the secret', () => {
    const file = path.join(fresh('env'), 'hosting.env');
    applyPassword({ envFile: file, password: 'first password 123' });
    const old = parseEnv(readFileSync(file, 'utf8'))[SECRET_KEY];
    const r = applyPassword({ envFile: file, password: 'first password 123', newSecret: true });
    assert.equal(r.secret, 'replaced');
    assert.notEqual(parseEnv(readFileSync(file, 'utf8'))[SECRET_KEY], old);
  });
  test('a bad secret already in the file is replaced, not kept', () => {
    const file = path.join(fresh('env'), 'hosting.env');
    writeFileSync(file, `${SECRET_KEY}=tooshort\n`);
    const r = applyPassword({ envFile: file, password: 'first password 123' });
    assert.equal(r.secret, 'created');
    assert.equal(secretProblem(parseEnv(readFileSync(file, 'utf8'))[SECRET_KEY]), null);
  });
});

describe('set-password as a program', () => {
  test('two equal long passwords: written, and nothing secret is printed', () => {
    const file = path.join(fresh('sp'), 'hosting.env');
    const pw = 'my very private pass';
    const r = node(SET_PASSWORD, ['--password-from-stdin', '--settings', file], `${pw}\r\n${pw}\r\n`);
    assert.equal(r.status, 0, r.stderr);
    const env = parseEnv(readFileSync(file, 'utf8'));
    assert.equal(hashFormatProblem(env[HASH_KEY]), null);
    for (const secret of [pw, env[SECRET_KEY], env[HASH_KEY]]) {
      assert.ok(!r.stdout.includes(secret) && !r.stderr.includes(secret));
    }
    assert.match(r.stdout, /session secret\s+created/);
  });
  test('a short password and a mismatch are refused and write nothing', () => {
    const dir = fresh('sp');
    const file = path.join(dir, 'hosting.env');
    const short = node(SET_PASSWORD, ['--password-from-stdin', '--settings', file], 'tooshort\ntooshort\n');
    assert.equal(short.status, 1);
    assert.match(short.stderr, /at least 12/);
    const mismatch = node(SET_PASSWORD, ['--password-from-stdin', '--settings', file], 'long enough one\nlong enough two\n');
    assert.equal(mismatch.status, 1);
    assert.match(mismatch.stderr, /not the same/);
    assert.deepEqual(readdirSync(dir), []);
  });
  test('without a terminal and without --password-from-stdin it refuses', () => {
    const file = path.join(fresh('sp'), 'hosting.env');
    const r = node(SET_PASSWORD, ['--settings', file], 'long enough one\nlong enough one\n');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /terminal/);
    assert.ok(!existsSync(file));
  });
});

describe('run-hosted refusals (always with --dry-run, never a real start)', () => {
  const run = async (envFile, extra = []) => nodeAsync(RUN_HOSTED, ['--dry-run', '--settings', envFile, '--port', String(await freePort()),
    ...(extra.includes('--web') ? [] : ['--web', goodWeb()]), ...extra]);

  test('no env file: refuses and says what to run', async () => {
    const r = await run(path.join(fresh('rh'), 'hosting.env'));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /does not exist/);
    assert.match(r.stderr, /node tools\/hosting\/set-password\.mjs/);
    assert.match(r.stderr, /not started/);
  });
  test('no password hash: refuses (a server without sign-in must never start by accident)', async () => {
    const file = path.join(fresh('rh'), 'hosting.env');
    writeFileSync(file, `${SECRET_KEY}=${GOOD_SECRET}\n`);
    const r = await run(file);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes(`${HASH_KEY} is missing`));
    assert.ok(!r.stderr.includes(GOOD_SECRET));
  });
  test('an empty hash is a missing hash', async () => {
    const file = path.join(fresh('rh'), 'hosting.env');
    writeFileSync(file, `${HASH_KEY}=\n${SECRET_KEY}=${GOOD_SECRET}\n`);
    const r = await run(file);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes(`${HASH_KEY} is missing`));
  });
  test('no session secret: refuses', async () => {
    const file = path.join(fresh('rh'), 'hosting.env');
    writeFileSync(file, `${HASH_KEY}=${GOOD_HASH}\n`);
    const r = await run(file);
    assert.equal(r.status, 1);
    assert.ok(r.stderr.includes(`${SECRET_KEY} is missing`));
    assert.ok(!r.stderr.includes(GOOD_HASH));
  });
  test('a hash or a secret of the wrong format: refuses', async () => {
    const file = path.join(fresh('rh'), 'hosting.env');
    writeFileSync(file, `${HASH_KEY}=plain-text-password\n${SECRET_KEY}=short\n`);
    const r = await run(file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /is not valid/);
    assert.ok(!r.stderr.includes('plain-text-password'));
  });
  test('the store folder missing: refuses', async () => {
    const dir = fresh('rh');
    const file = path.join(dir, 'hosting.env');
    writeFileSync(file, goodEnvText());
    const r = await run(file, ['--data', path.join(dir, 'no-such-store')]);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /store folder .* does not exist/);
  });
  test('a port already in use: refuses', async () => {
    const dir = fresh('rh');
    const file = path.join(dir, 'hosting.env');
    mkdirSync(path.join(dir, 'store'));
    writeFileSync(file, goodEnvText());
    const holder = net.createServer();
    await new Promise(resolve => holder.listen({ port: 0, host: '127.0.0.1' }, resolve));
    try {
      const r = await nodeAsync(RUN_HOSTED, ['--dry-run', '--settings', file, '--data', path.join(dir, 'store'), '--web', goodWeb(), '--port', String(holder.address().port)]);
      assert.equal(r.status, 1);
      assert.match(r.stderr, /something already listens on 127\.0\.0\.1/);
      assert.match(r.stderr, /npm run dev/);
    } finally {
      await new Promise(resolve => holder.close(resolve));
    }
  });
  test('everything in order: the dry run passes and shows no secret', async () => {
    const dir = fresh('rh');
    const file = path.join(dir, 'hosting.env');
    mkdirSync(path.join(dir, 'store'));
    writeFileSync(file, goodEnvText());
    const r = await run(file, ['--data', path.join(dir, 'store')]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /dry run, all checks passed/);
    assert.match(r.stdout, /run-api\.mjs --port \d+ --data /);
    assert.ok(!r.stdout.includes(GOOD_SECRET) && !r.stdout.includes(GOOD_HASH));
  });
});

describe('run-hosted: the store line (work order SB, 14 Dec; dry runs and pure functions only)', () => {
  const URL_ = 'https://abcdefghijklmnop.supabase.co';
  const KEY_ = 'sb_secret_Test0123456789abcdefghijklmnopqrstuv';
  const DATA = path.join(os.tmpdir(), 'some-store');

  test('without WALKTHROUGH_STORE the line says this PC only', () => {
    assert.equal(storeLine({}, DATA, {}), 'run-hosted: store: this PC only');
    assert.equal(storeLine(null, DATA, {}), 'run-hosted: store: this PC only');
    assert.equal(storeLine({ [STORE_KEY]: 'local', SUPABASE_URL: URL_ }, DATA, {}), 'run-hosted: store: this PC only');
    assert.equal(storeLine({ [STORE_KEY]: '' }, DATA, {}), 'run-hosted: store: this PC only');
  });
  test('with WALKTHROUGH_STORE=supabase it names the project address and the working copy, never the key', () => {
    const line = storeLine({ [STORE_KEY]: 'supabase', SUPABASE_URL: URL_, SUPABASE_SECRET_KEY: KEY_ }, DATA, {});
    assert.equal(line, `run-hosted: store: Supabase (${URL_}), working copy ${DATA}`);
    assert.ok(!line.includes(KEY_) && !line.includes('sb_secret'));
    assert.match(storeLine({ [STORE_KEY]: ' Supabase ', SUPABASE_URL: `${URL_}/` }, DATA, {}), /Supabase \(https:\/\/abcdefghijklmnop\.supabase\.co\), working copy/);
  });
  test('the file wins over the shell, the shell is used for what the file does not have', () => {
    assert.match(storeLine({ [STORE_KEY]: 'local' }, DATA, { [STORE_KEY]: 'supabase', SUPABASE_URL: URL_ }), /this PC only/);
    assert.match(storeLine({}, DATA, { [STORE_KEY]: 'supabase', SUPABASE_URL: URL_ }), /Supabase \(https:\/\/abcdefghijklmnop\.supabase\.co\)/);
    assert.match(storeLine({ [STORE_KEY]: 'supabase' }, DATA, { SUPABASE_URL: URL_ }), /Supabase \(https:\/\/abcdefghijklmnop/);
  });
  test('a missing or odd address is said plainly and never echoed (a key pasted there stays out of the line)', () => {
    assert.match(storeLine({ [STORE_KEY]: 'supabase' }, DATA, {}), /SUPABASE_URL is not set/);
    const odd = storeLine({ [STORE_KEY]: 'supabase', SUPABASE_URL: KEY_ }, DATA, {});
    assert.match(odd, /is not a plain https/);
    assert.ok(!odd.includes(KEY_));
  });
  const dry = async (envText, extra = []) => {
    const dir = fresh('st');
    const file = path.join(dir, 'hosting.env');
    mkdirSync(path.join(dir, 'store'));
    writeFileSync(file, goodEnvText() + envText);
    const env = { ...process.env };
    for (const k of [STORE_KEY, 'SUPABASE_URL', 'SUPABASE_SECRET_KEY']) delete env[k];
    const port = String(await freePort());
    const r = await new Promise(resolve => execFile(process.execPath, [RUN_HOSTED, '--dry-run', '--settings', file, '--data', path.join(dir, 'store'),
      '--web', goodWeb(), '--port', port, ...extra], { encoding: 'utf8', env, timeout: 60000 },
    (error, stdout, stderr) => resolve({ status: error ? (error.code ?? 1) : 0, stdout, stderr })));
    return { ...r, store: path.join(dir, 'store') };
  };

  test('the dry run prints the line for the PC-only store and for Supabase, and no secret', async () => {
    const local = await dry('');
    assert.equal(local.status, 0, local.stderr);
    assert.match(local.stdout, /run-hosted: store: this PC only/);
    const sb = await dry(`${STORE_KEY}=supabase\nSUPABASE_URL=${URL_}\nSUPABASE_SECRET_KEY=${KEY_}\n`);
    assert.equal(sb.status, 0, sb.stderr);
    assert.ok(sb.stdout.includes(`run-hosted: store: Supabase (${URL_}), working copy ${sb.store}`), sb.stdout);
    assert.ok(!sb.stdout.includes(KEY_) && !sb.stderr.includes(KEY_));
    assert.ok(!sb.stdout.includes(GOOD_SECRET) && !sb.stdout.includes(GOOD_HASH));
  });
});

describe('the public host name (Tailscale Funnel, 11 Dec)', () => {
  const NAME = 'mypc.tail1234.ts.net';
  const HOSTS_LINE = `${HOSTS_KEY}=127.0.0.1,localhost,${NAME}`;
  /** a settings file the way set-password makes it, plus a comment and another key of the owner's */
  const madeFile = () => {
    const file = path.join(fresh('ph'), 'hosting.env');
    applyPassword({ envFile: file, password: 'first password 123' });
    writeFileSync(file, `${readFileSync(file, 'utf8')}# my own note\nWALKTHROUGH_CACHE_DIR=D:/cache\n`);
    return file;
  };

  test('the name check accepts plain host names', () => {
    for (const ok of [NAME, 'office-pc.tail-1234.ts.net', 'a.b', 'walkthrough-api.example.com', '  mypc.tail1234.ts.net  ', 'My-PC.Tail1234.TS.net']) {
      assert.equal(hostNameProblem(ok), null, ok);
    }
  });
  test('the name check refuses a scheme, a slash, a port, spaces and the rest, each with a reason', () => {
    const bad = {
      empty: '',
      blanks: '   ',
      scheme: `https://${NAME}`,
      'scheme http': `http://${NAME}`,
      'trailing slash': `${NAME}/`,
      path: `${NAME}/api/health`,
      'backslash': `${NAME}\\`,
      query: `${NAME}?x=1`,
      port: `${NAME}:443`,
      'port 8710': `${NAME}:8710`,
      wildcard: '*.ts.net',
      'two names': `${NAME},other.ts.net`,
      'a space inside': 'my pc.tail1234.ts.net',
      underscore: 'my_pc.tail1234.ts.net',
      'at sign': `me@${NAME}`,
      'non-ASCII': 'm\u00fcpc.tail1234.ts.net',
      'no dot': 'mypc',
      localhost: 'localhost',
      'trailing dot': `${NAME}.`,
      'leading dot': `.${NAME}`,
      'two dots in a row': 'mypc..ts.net',
      'part starting with a hyphen': 'mypc.-tail.ts.net',
      'part ending with a hyphen': 'mypc.tail-.ts.net',
      'part over 63 characters': `${'a'.repeat(64)}.ts.net`,
      'name over 253 characters': `${'a'.repeat(60)}.${'b'.repeat(60)}.${'c'.repeat(60)}.${'d'.repeat(60)}.${'e'.repeat(20)}.net`,
    };
    for (const [what, value] of Object.entries(bad)) {
      const problem = hostNameProblem(value);
      assert.equal(typeof problem, 'string', what);
      assert.ok(problem.length > 5, what);
    }
    assert.notEqual(hostNameProblem(undefined), null);
    assert.notEqual(hostNameProblem(8710), null);
    assert.match(hostNameProblem(`https://${NAME}`), /scheme/);
    assert.match(hostNameProblem(`${NAME}/`), /slash/);
    assert.match(hostNameProblem(`${NAME}:443`), /port/);
  });
  test('the written value is 127.0.0.1,localhost,<name> in lower case; a local name is not added twice', () => {
    assert.equal(allowedHostsValue(NAME), `127.0.0.1,localhost,${NAME}`);
    assert.equal(allowedHostsValue(' My-PC.Tail1234.TS.net '), '127.0.0.1,localhost,my-pc.tail1234.ts.net');
    assert.equal(allowedHostsValue('127.0.0.1'), '127.0.0.1,localhost');
    assert.deepEqual(publicHostsIn('127.0.0.1, LOCALHOST,'), []);
    assert.deepEqual(publicHostsIn(`127.0.0.1,localhost,${NAME.toUpperCase()}`), [NAME]);
    assert.deepEqual(publicHostsIn(undefined), []);
  });

  test('with the password: the line is written; without --public-host an existing line is left alone', () => {
    const file = path.join(fresh('ph'), 'hosting.env');
    const r = applyPassword({ envFile: file, password: 'first password 123', publicHost: NAME });
    assert.equal(r.hosts, 'added');
    assert.equal(r.hostsValue, `127.0.0.1,localhost,${NAME}`);
    assert.ok(readFileSync(file, 'utf8').split('\n').includes(HOSTS_LINE));
    const again = applyPassword({ envFile: file, password: 'second password 456' });
    assert.equal(again.hosts, undefined);
    assert.equal(parseEnv(readFileSync(file, 'utf8'))[HOSTS_KEY], `127.0.0.1,localhost,${NAME}`);
    const other = applyPassword({ envFile: file, password: 'second password 456', publicHost: 'other-pc.tail1234.ts.net' });
    assert.equal(other.hosts, 'changed');
    assert.equal(parseEnv(readFileSync(file, 'utf8'))[HOSTS_KEY], '127.0.0.1,localhost,other-pc.tail1234.ts.net');
  });
  test('without --public-host a first write has no allowed-hosts line at all (the server default stays)', () => {
    const file = path.join(fresh('ph'), 'hosting.env');
    applyPassword({ envFile: file, password: 'first password 123' });
    assert.ok(!(HOSTS_KEY in parseEnv(readFileSync(file, 'utf8'))));
  });
  test('a bad name with the password throws and writes nothing', () => {
    const file = path.join(fresh('ph'), 'hosting.env');
    assert.throws(() => applyPassword({ envFile: file, password: 'first password 123', publicHost: `https://${NAME}` }), /--public-host/);
    assert.ok(!existsSync(file));
  });

  test('--host-only: only the allowed-hosts line is added; password hash, secret, comment and other keys stay byte for byte', () => {
    const file = madeFile();
    const before1 = readFileSync(file, 'utf8');
    const r = applyPublicHost({ envFile: file, host: NAME });
    assert.equal(r.hosts, 'added');
    assert.equal(readFileSync(file, 'utf8'), `${before1}${HOSTS_LINE}\n`);
    const env = parseEnv(readFileSync(file, 'utf8'));
    const old = parseEnv(before1);
    assert.equal(env[HASH_KEY], old[HASH_KEY]);
    assert.equal(env[SECRET_KEY], old[SECRET_KEY]);
  });
  test('--host-only again: a new name replaces the old one (changed), the same name changes nothing (unchanged)', () => {
    const file = madeFile();
    applyPublicHost({ envFile: file, host: NAME });
    const same = applyPublicHost({ envFile: file, host: NAME.toUpperCase() });
    assert.equal(same.hosts, 'unchanged');
    const text1 = readFileSync(file, 'utf8');
    const next = applyPublicHost({ envFile: file, host: 'new-pc.tail1234.ts.net' });
    assert.equal(next.hosts, 'changed');
    const text2 = readFileSync(file, 'utf8');
    assert.equal(text2, text1.replace(HOSTS_LINE, `${HOSTS_KEY}=127.0.0.1,localhost,new-pc.tail1234.ts.net`));
    assert.equal(text2.split('\n').filter(l => l.startsWith(`${HOSTS_KEY}=`)).length, 1);
  });
  test('--host-only refuses a missing file, a file without a password hash and a bad name, and writes nothing', () => {
    const dir = fresh('ph');
    const missing = path.join(dir, 'hosting.env');
    assert.throws(() => applyPublicHost({ envFile: missing, host: NAME }), /does not exist/);
    assert.ok(!existsSync(missing));
    const noHash = path.join(dir, 'no-hash.env');
    writeFileSync(noHash, `${SECRET_KEY}=${GOOD_SECRET}\n`);
    assert.throws(() => applyPublicHost({ envFile: noHash, host: NAME }), new RegExp(`${HASH_KEY} is missing`));
    assert.equal(readFileSync(noHash, 'utf8'), `${SECRET_KEY}=${GOOD_SECRET}\n`);
    const file = madeFile();
    const before1 = readFileSync(file, 'utf8');
    assert.throws(() => applyPublicHost({ envFile: file, host: `${NAME}:443` }), /port/);
    assert.equal(readFileSync(file, 'utf8'), before1);
  });

  test('as a program: --public-host <name> --host-only prints the line, asks for no password, shows no secret', () => {
    const file = madeFile();
    const before1 = readFileSync(file, 'utf8');
    const env = parseEnv(before1);
    const r = node(SET_PASSWORD, ['--public-host', NAME, '--host-only', '--settings', file]);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes(`${HOSTS_LINE} (added)`), r.stdout);
    for (const secret of [env[HASH_KEY], env[SECRET_KEY]]) assert.ok(!r.stdout.includes(secret) && !r.stderr.includes(secret));
    assert.equal(readFileSync(file, 'utf8'), `${before1}${HOSTS_LINE}\n`);
    const second = node(SET_PASSWORD, ['--host-only', '--public-host', NAME, '--settings', file]);
    assert.equal(second.status, 0, second.stderr);
    assert.ok(second.stdout.includes(`${HOSTS_LINE} (unchanged)`), second.stdout);
  });
  test('as a program: a bad name is refused before any password is read, exit 1, nothing written', () => {
    const dir = fresh('ph');
    const file = path.join(dir, 'hosting.env');
    for (const bad of [`https://${NAME}`, `${NAME}/`, `${NAME}:443`, 'no-dot']) {
      const r = node(SET_PASSWORD, ['--public-host', bad, '--password-from-stdin', '--settings', file], 'long enough one\nlong enough one\n');
      assert.equal(r.status, 1, bad);
      assert.match(r.stderr, /--public-host/);
      assert.match(r.stderr, /nothing was changed/);
      const host = node(SET_PASSWORD, ['--public-host', bad, '--host-only', '--settings', madeFile()]);
      assert.equal(host.status, 1, bad);
    }
    assert.deepEqual(readdirSync(dir), []);
  });
  test('as a program: --host-only on its own, without a value, or with --new-secret is a usage error; with no file it refuses', () => {
    const file = madeFile();
    const before1 = readFileSync(file, 'utf8');
    assert.equal(node(SET_PASSWORD, ['--host-only', '--settings', file]).status, 2);
    assert.equal(node(SET_PASSWORD, ['--public-host', '--host-only', '--settings', file]).status, 2);
    assert.equal(node(SET_PASSWORD, ['--public-host', NAME, '--host-only', '--new-secret', '--settings', file]).status, 2);
    const none = node(SET_PASSWORD, ['--public-host', NAME, '--host-only', '--settings', path.join(fresh('ph'), 'hosting.env')]);
    assert.equal(none.status, 1);
    assert.match(none.stderr, /does not exist/);
    assert.equal(readFileSync(file, 'utf8'), before1);
  });
  test('as a program: --public-host with the password writes both', () => {
    const file = path.join(fresh('ph'), 'hosting.env');
    const r = node(SET_PASSWORD, ['--public-host', NAME, '--password-from-stdin', '--settings', file], 'long enough one\nlong enough one\n');
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes(`${HOSTS_LINE} (added)`), r.stdout);
    const env = parseEnv(readFileSync(file, 'utf8'));
    assert.equal(hashFormatProblem(env[HASH_KEY]), null);
    assert.equal(env[HOSTS_KEY], `127.0.0.1,localhost,${NAME}`);
  });
});

describe('run-hosted: the Funnel reminder and the host warning (dry runs only)', () => {
  const NAME = 'mypc.tail1234.ts.net';
  const dry = async hostsLine => {
    const dir = fresh('rw');
    const file = path.join(dir, 'hosting.env');
    mkdirSync(path.join(dir, 'store'));
    writeFileSync(file, goodEnvText() + hostsLine);
    return nodeAsync(RUN_HOSTED, ['--dry-run', '--settings', file, '--data', path.join(dir, 'store'), '--web', goodWeb(), '--port', String(await freePort())]);
  };

  test('the reminder names the Tailscale Funnel and its status command, and the real health answer', () => {
    const text = STARTUP_REMINDER.join('\n');
    assert.ok(text.includes('Tailscale Funnel'));
    assert.ok(text.includes('tailscale funnel status'));
    assert.ok(text.includes('/api/health'));
    assert.ok(text.includes('{"status":"ok"'));
    assert.ok(!/cloudflare/i.test(text));
    assert.ok(!text.includes('{"ok":true}'));
  });
  test('the warning appears when the list names only 127.0.0.1 / localhost (or nothing), in any case or spacing', () => {
    for (const [file, shell] of [[{}, {}], [{ [HOSTS_KEY]: '127.0.0.1,localhost' }, {}], [{ [HOSTS_KEY]: ' 127.0.0.1 , LocalHost ' }, {}],
      [{ [HOSTS_KEY]: '' }, { [HOSTS_KEY]: NAME }], [null, {}]]) {
      const w = hostWarning(file, shell);
      assert.equal(typeof w, 'string', JSON.stringify([file, shell]));
      assert.ok(w.includes('--public-host'));
      assert.ok(w.includes('400 Invalid host header'));
      assert.ok(w.includes(HOSTS_KEY));
    }
  });
  test('no warning once a public name is listed, from the file or (when the file has no such line) the shell', () => {
    assert.equal(hostWarning({ [HOSTS_KEY]: `127.0.0.1,localhost,${NAME}` }, {}), null);
    assert.equal(hostWarning({ [HOSTS_KEY]: NAME }, {}), null);
    assert.equal(hostWarning({}, { [HOSTS_KEY]: `localhost,${NAME}` }), null);
  });
  test('a dry run with only the local names still passes (a warning, not a refusal) and says how to fix it', async () => {
    const r = await dry(`${HOSTS_KEY}=127.0.0.1,localhost\n`);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /dry run, all checks passed/);
    assert.match(r.stderr, /WARNING/);
    assert.match(r.stderr, /set-password\.mjs --public-host <pc>\.<tailnet>\.ts\.net --host-only/);
    assert.match(r.stderr, /400 Invalid host header/);
    assert.ok(!r.stderr.includes(GOOD_SECRET) && !r.stderr.includes(GOOD_HASH));
  });
  test('a dry run with a public name listed prints no warning', async () => {
    const r = await dry(`${HOSTS_KEY}=127.0.0.1,localhost,${NAME}\n`);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!/WARNING/.test(r.stderr), r.stderr);
  });
});

describe('run-hosted: the screens, PC only, no Vercel (11 Dec; dry runs and pure functions only)', () => {
  const NAME = 'mypc.tail1234.ts.net';
  /** a temp app layout: hosting.env (+ extra lines), store/, and dist/web with an index.html unless `withWeb` is false */
  const layout = (extraEnv = '', withWeb = true) => {
    const dir = fresh('web-app');
    const file = path.join(dir, 'hosting.env');
    mkdirSync(path.join(dir, 'store'));
    writeFileSync(file, goodEnvText() + extraEnv);
    if (withWeb) makeWeb(dir);
    return { dir, file, store: path.join(dir, 'store'), web: path.join(dir, 'dist', 'web') };
  };
  const dry = async ({ file, store }, extra = []) =>
    nodeAsync(RUN_HOSTED, ['--dry-run', '--settings', file, '--data', store, '--port', String(await freePort()), ...extra]);

  test('no dist/web/index.html: refuses with a plain message that says to run npm run build:web, and starts nothing', async () => {
    const l = layout('', false);                    // no dist/web at all
    const none = await dry(l, ['--web', l.web]);
    assert.equal(none.status, 1);
    assert.match(none.stderr, /built screens are missing/);
    assert.ok(none.stderr.includes(path.join(l.web, 'index.html')), none.stderr);
    assert.match(none.stderr, /build the screens first: npm run build:web/);
    assert.match(none.stderr, /not started/);
    assert.ok(!/dry run, all checks passed/.test(none.stdout));
    assert.ok(!none.stderr.includes(GOOD_SECRET) && !none.stderr.includes(GOOD_HASH));
    mkdirSync(path.join(l.web, 'assets'), { recursive: true });   // the folder is there but empty of index.html
    const empty = await dry(l, ['--web', l.web]);
    assert.equal(empty.status, 1);
    assert.match(empty.stderr, /npm run build:web/);
    mkdirSync(path.join(l.web, 'index.html'));                    // an index.html that is a folder is no index.html
    assert.equal((await dry(l, ['--web', l.web])).status, 1);
  });
  test('the refusal also names the folder when hosting.env sets another one (WALKTHROUGH_WEB_DIR), and a good one there passes', async () => {
    const bad = layout(`${WEB_KEY}=${path.join(fresh('elsewhere'), 'nothing')}\n`);   // dist/web is fine, the setting points away from it
    const refused = await dry(bad);
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /built screens are missing/);
    assert.match(refused.stderr, /nothing/);
    const other = makeWeb();
    const good = layout(`${WEB_KEY}=${other}\n`, false);                             // no dist/web here, the setting has the screens
    const ok = await dry(good);
    assert.equal(ok.status, 0, ok.stderr);
    assert.ok(ok.stdout.includes(`${WEB_KEY}=${other}`), ok.stdout);
  });
  test('the dry run shows WALKTHROUGH_WEB_DIR (the folder the server will serve), no secret', async () => {
    const l = layout();
    const r = await dry(l, ['--web', l.web]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /dry run, all checks passed/);
    assert.ok(r.stdout.includes(`${WEB_KEY}=${l.web}`), r.stdout);
    assert.ok(!r.stdout.includes(GOOD_SECRET) && !r.stdout.includes(GOOD_HASH));
  });
  test('without --web or a setting the folder is app/dist/web (what npm run build:web writes)', () => {
    assert.equal(DEFAULT_WEB_DIR, path.join(APP, 'dist', 'web'));
    assert.equal(webDirFor(undefined, null), DEFAULT_WEB_DIR);
    assert.equal(webDirFor(undefined, {}), DEFAULT_WEB_DIR);
    assert.equal(webDirFor(undefined, { [WEB_KEY]: '  ' }), DEFAULT_WEB_DIR);
    assert.equal(webDirFor(undefined, { [WEB_KEY]: 'out/screens' }), path.join(APP, 'out', 'screens'));   // relative: from app/
    assert.equal(webDirFor(undefined, { [WEB_KEY]: 'D:/screens' }), path.resolve('D:/screens'));
    assert.equal(webDirFor('C:/x/web', { [WEB_KEY]: 'D:/screens' }), path.resolve('C:/x/web'));              // --web wins
    assert.match(DEFAULT_WEB_DIR.replace(/\\/g, '/'), /\/dist\/web$/);
  });
  test('the environment the server gets has WALKTHROUGH_WEB_DIR, the hosted defaults, the file over the shell', () => {
    const web = path.join(os.tmpdir(), 'x', 'dist', 'web');
    const env = serverEnv({ [HASH_KEY]: 'h', [SECRET_KEY]: 's' }, web, { KEEP: 'yes', [WEB_KEY]: 'from-the-shell', [COOKIE_KEY]: '0' });
    assert.equal(env[WEB_KEY], web);                         // the shell's value is not used
    assert.equal(env[COOKIE_KEY], '1');                      // the file has none: the hosted value, not the shell's 0
    assert.equal(env[PART_KEY], '4194304');
    assert.equal(env.KEEP, 'yes');
    assert.equal(env[HASH_KEY], 'h');
    const own = serverEnv({ [COOKIE_KEY]: '0', [PART_KEY]: '1048576', [WEB_KEY]: 'relative' }, web, {});
    assert.equal(own[COOKIE_KEY], '0');                      // what the file says, it keeps
    assert.equal(own[PART_KEY], '1048576');
    assert.equal(own[WEB_KEY], web);                         // run-hosted passes the resolved folder it checked
  });
  test('webProblem: null with an index.html, a message with the command without', () => {
    assert.equal(webProblem(makeWeb()), null);
    assert.match(webProblem(path.join(fresh('nope'), 'dist', 'web')), /npm run build:web/);
  });

  test('the build time is index.html\'s modified time in local time, with its age', async () => {
    const l = layout();
    const built = new Date(2026, 11, 1, 9, 5, 30);           // 1 Dec 2026, 09:05 local
    utimesSync(path.join(l.web, 'index.html'), built, built);
    const r = await dry(l, ['--web', l.web]);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /the screens were built 2026-12-01 09:05 \(\d+ (days|h|min) ago\)/);
    assert.match(r.stdout, /npm run build:web/);
    assert.equal(localStamp(built), '2026-12-01 09:05');
    assert.equal(localStamp(new Date(2027, 0, 5, 23, 9)), '2027-01-05 23:09');
  });
  test('the age text: just now, minutes, hours, days', () => {
    assert.equal(ageText(20 * 1000), 'just now');
    assert.equal(ageText(5 * 60000), '5 min ago');
    assert.equal(ageText(59 * 60000), '59 min ago');
    assert.equal(ageText(3 * 3600000 + 1000), '3 h ago');
    assert.equal(ageText(47 * 3600000), '47 h ago');
    assert.equal(ageText(49 * 3600000), '2 days ago');
    assert.equal(ageText(10 * 86400000), '10 days ago');
  });

  test('the address: https:// and the ts.net name from the allowed hosts (the file over the shell; none: null)', () => {
    assert.equal(publicAddress({ [HOSTS_KEY]: `127.0.0.1,localhost,${NAME}` }, {}), `https://${NAME}`);
    assert.equal(publicAddress({ [HOSTS_KEY]: `127.0.0.1,localhost,${NAME.toUpperCase()}` }, {}), `https://${NAME}`);
    assert.equal(publicAddress({ [HOSTS_KEY]: `127.0.0.1,other.example.com,${NAME}` }, {}), `https://${NAME}`);   // .ts.net first
    assert.equal(publicAddress({ [HOSTS_KEY]: '127.0.0.1,walkthrough.example.com' }, {}), 'https://walkthrough.example.com');
    assert.equal(publicAddress({}, { [HOSTS_KEY]: `localhost,${NAME}` }), `https://${NAME}`);       // the file has no line: the shell's
    assert.equal(publicAddress({ [HOSTS_KEY]: '127.0.0.1,localhost' }, { [HOSTS_KEY]: NAME }), null);  // the file's line wins
    assert.equal(publicAddress({}, {}), null);
    assert.equal(publicAddress(null, {}), null);
  });
  test('the start messages name the one address (with the name set) and the sign-in page; a placeholder without it', () => {
    const named = startupReminder(`https://${NAME}`).join('\n');
    assert.ok(named.includes(`https://${NAME}/api/health`));
    assert.ok(named.includes('sign-in page'));
    assert.ok(named.includes('tailscale funnel status'));
    assert.ok(!named.includes('<pc>'));
    assert.ok(STARTUP_REMINDER.join('\n').includes('https://<pc>.<tailnet>.ts.net/api/health'));
  });
  test('the dry run prints the address line with the name, and its client link form; a placeholder without a name', async () => {
    const named = await dry(layout(`${HOSTS_KEY}=127.0.0.1,localhost,${NAME}\n`));
    assert.equal(named.status, 0, named.stderr);
    assert.ok(named.stdout.includes(`the one address, for the screens, the API and the client links: https://${NAME} (a client link: https://${NAME}/s/<code>)`), named.stdout);
    assert.ok(!/WARNING/.test(named.stderr), named.stderr);
    const bare = await dry(layout());
    assert.equal(bare.status, 0, bare.stderr);
    assert.ok(bare.stdout.includes('https://<pc>.<tailnet>.ts.net once the host name is set'), bare.stdout);
    assert.ok(!bare.stdout.includes('the one address, for the screens'), bare.stdout);
  });
});

describe('backup', () => {
  const tarOk = (() => { try { return spawnSync(tarProgram(), ['--version'], { encoding: 'utf8' }).status === 0; } catch { return false; } })();

  test('the name is data-<YYYY-MM-DD-HHmm>.zip in local time', () => {
    assert.equal(stampFor(new Date(2026, 11, 10, 2, 0)), '2026-12-10-0200');
    assert.equal(stampFor(new Date(2027, 0, 5, 23, 9)), '2027-01-05-2309');
    assert.equal(backupName('2026-12-10-0200'), 'data-2026-12-10-0200.zip');
    assert.match(backupName(stampFor()), /^data-\d{4}-\d{2}-\d{2}-\d{4}\.zip$/);
  });

  test('pruning keeps the newest N backup zips and touches nothing else', () => {
    const out = fresh('bk');
    const names = [];
    for (let d = 1; d <= 16; d++) names.push(backupName(`2026-12-${String(d).padStart(2, '0')}-0200`));
    for (const n of names) writeFileSync(path.join(out, n), 'x');
    writeFileSync(path.join(out, 'notes.txt'), 'keep me');
    writeFileSync(path.join(out, 'data-2026-01-01-0200.tmp.zip'), 'half');
    writeFileSync(path.join(out, 'data-2026-01-01.zip'), 'other');
    assert.deepEqual(listBackups(out).slice(0, 2), [names[15], names[14]]);
    const removed = pruneBackups(out, 14);
    assert.deepEqual(removed.sort(), [names[0], names[1]]);
    assert.equal(listBackups(out).length, 14);
    assert.equal(listBackups(out).at(-1), names[2]);
    for (const keep of ['notes.txt', 'data-2026-01-01-0200.tmp.zip', 'data-2026-01-01.zip']) assert.ok(existsSync(path.join(out, keep)), keep);
    assert.deepEqual(pruneBackups(out, 14), []);
  });

  test('a backup of a tiny fake store: the zip is named right, holds the files, leaves out the lock and staging, prunes', { skip: !tarOk && 'no tar that can write zip here' }, () => {
    const root = fresh('bk');
    const data = path.join(root, 'data');
    mkdirSync(path.join(data, 'projects', 'p1'), { recursive: true });
    mkdirSync(path.join(data, '.staging'));
    mkdirSync(path.join(data, '.uploads'));
    writeFileSync(path.join(data, 'projects', 'p1', 'project.json'), '{"id":"p1"}');
    writeFileSync(path.join(data, '.lock'), '');
    writeFileSync(path.join(data, '.staging', 'half.bin'), 'half');
    writeFileSync(path.join(data, '.uploads', 'half.bin'), 'half');
    const out = path.join(root, 'backups');
    mkdirSync(out);
    for (let d = 1; d <= 14; d++) writeFileSync(path.join(out, backupName(`2026-11-${String(d).padStart(2, '0')}-0200`)), 'old');

    const r = runBackup({ dataDir: data, outDir: out, stamp: '2026-12-10-0200' });
    assert.equal(path.basename(r.file), 'data-2026-12-10-0200.zip');
    assert.ok(r.bytes > 0);
    assert.deepEqual(r.removed, [backupName('2026-11-01-0200')]);
    assert.equal(listBackups(out).length, 14);
    assert.equal(listBackups(out)[0], 'data-2026-12-10-0200.zip');
    assert.ok(!readdirSync(out).some(n => n.includes('.tmp.')));

    const list = spawnSync(tarProgram(), ['-tf', r.file], { encoding: 'utf8' });
    assert.equal(list.status, 0, list.stderr);
    const entries = list.stdout.split(/\r?\n/).map(l => l.replace(/\/$/, ''));
    assert.ok(entries.includes('data/projects/p1/project.json'), entries.join(','));
    assert.ok(!entries.some(e => e === 'data/.lock' || e.startsWith('data/.staging') || e.startsWith('data/.uploads')), entries.join(','));
  });

  test('the program prints the file and its size; a missing store and a backup folder inside the store are refused', { skip: !tarOk && 'no tar that can write zip here' }, () => {
    const root = fresh('bk');
    const data = path.join(root, 'data');
    mkdirSync(data);
    writeFileSync(path.join(data, 'a.json'), '{}');
    const out = path.join(root, 'out');
    const ok = node(BACKUP, ['--data', data, '--out', out, '--stamp', '2026-12-10-0200']);
    assert.equal(ok.status, 0, ok.stderr);
    assert.ok(ok.stdout.includes('data-2026-12-10-0200.zip'));
    assert.match(ok.stdout, /\(\d+(\.\d+)? (KiB|MiB|GiB)\)/);
    const missing = node(BACKUP, ['--data', path.join(root, 'nope'), '--out', out]);
    assert.equal(missing.status, 1);
    assert.match(missing.stderr, /no store folder/);
    const inside = node(BACKUP, ['--data', data, '--out', path.join(data, 'backups')]);
    assert.equal(inside.status, 1);
    assert.match(inside.stderr, /lies inside the store/);
    assert.ok(!existsSync(path.join(data, 'backups')));
  });
});
