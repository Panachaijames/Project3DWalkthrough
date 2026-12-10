// Small helpers shared by the FV fixture tools (FV0b): temp folders, tree listing and the byte-for-byte comparison their
// `--check` modes use (determinism: the tool run twice into two temporary folders makes the same files).
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { crc32 } from 'node:zlib';

export const sha1 = buf => createHash('sha1').update(buf).digest('hex');

/** A new empty temporary folder: under WT_TMP when it is set (every run has its own), else the system temp folder. */
export function makeTempDir(prefix) {
  const base = process.env.WT_TMP ? path.resolve(process.env.WT_TMP) : os.tmpdir();
  mkdirSync(base, { recursive: true });
  return mkdtempSync(path.join(base, prefix));
}

export function removeDir(dir) { rmSync(dir, { recursive: true, force: true }); }

/** Every file and every empty folder under `dir` as sorted '/'-separated relative paths (a folder ends with '/'). */
export function listTree(dir) {
  const out = [];
  const walk = (d, pre) => {
    const entries = readdirSync(d, { withFileTypes: true });
    if (entries.length === 0 && pre) out.push(pre);
    for (const e of entries) {
      if (e.isDirectory()) walk(path.join(d, e.name), `${pre}${e.name}/`);
      else out.push(`${pre}${e.name}`);
    }
  };
  walk(dir, '');
  return out.sort();
}

/** Compares two folders byte for byte. Returns the list of differences (empty: identical) and the file count. */
export function compareTrees(a, b) {
  const la = listTree(a);
  const lb = listTree(b);
  const diffs = [];
  const sb = new Set(lb);
  const sa = new Set(la);
  for (const f of la) if (!sb.has(f)) diffs.push(`only in the first run: ${f}`);
  for (const f of lb) if (!sa.has(f)) diffs.push(`only in the second run: ${f}`);
  let files = 0;
  for (const f of la) {
    if (f.endsWith('/') || !sb.has(f)) continue;
    files++;
    const x = readFileSync(path.join(a, ...f.split('/')));
    const y = readFileSync(path.join(b, ...f.split('/')));
    if (!x.equals(y)) diffs.push(`${f}: ${x.length} B (sha1 ${sha1(x).slice(0, 12)}) against ${y.length} B (sha1 ${sha1(y).slice(0, 12)})`);
  }
  return { diffs, files };
}

/** `--check` of a tool: `make(dir)` returns the names it wrote; it runs twice into two temporary folders and the two
 *  trees must be identical byte for byte. Prints what it found; returns the exit code. */
export function determinismCheck(who, make) {
  const a = makeTempDir(`${who}-a-`);
  const b = makeTempDir(`${who}-b-`);
  try {
    make(a);
    make(b);
    const { diffs, files } = compareTrees(a, b);
    if (diffs.length) {
      console.log(`${who}: DETERMINISM CHECK FAILED`);
      for (const d of diffs) console.log(`  ${d}`);
      return 1;
    }
    console.log(`${who}: check ok (${files} files made twice, identical byte for byte)`);
    return 0;
  } finally {
    removeDir(a);
    removeDir(b);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Bytes that must not depend on the zlib build that made them: the compressed streams below hold STORED blocks only (the
// zlib format's block type 0 is fully specified), so a file made on any machine is the same file. Used for a PNG's IDAT.
export function adler32(buf) {
  let a = 1;
  let b = 0;
  for (let i = 0; i < buf.length; i++) {
    a = (a + buf[i]) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

/** A valid zlib stream of `buf` made of stored blocks (no compression). */
export function zlibStored(buf) {
  const parts = [Buffer.from([0x78, 0x01])];
  let at = 0;
  do {
    const n = Math.min(65535, buf.length - at);
    const last = at + n >= buf.length ? 1 : 0;
    const head = Buffer.alloc(5);
    head[0] = last;
    head.writeUInt16LE(n, 1);
    head.writeUInt16LE(n ^ 0xffff, 3);
    parts.push(head, buf.subarray(at, at + n));
    at += n;
  } while (at < buf.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(adler32(buf), 0);
  parts.push(tail);
  return Buffer.concat(parts);
}

function pngChunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

/** An 8-bit palette PNG: `palette` is an array of [r, g, b], `pixel(x, y)` the palette index. Deterministic bytes. */
export function palettePng(width, height, palette, pixel) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;      // bit depth
  ihdr[9] = 3;      // colour type: palette
  const raw = Buffer.alloc((width + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width + 1)] = 0;                 // filter: none
    for (let x = 0; x < width; x++) raw[y * (width + 1) + 1 + x] = pixel(x, y);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('PLTE', Buffer.from(palette.flat())),
    pngChunk('IDAT', zlibStored(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

/** Rounds a coordinate to 6 decimals: the same float32 on every machine whatever its libm. */
export const r6 = x => Math.round(x * 1e6) / 1e6;
