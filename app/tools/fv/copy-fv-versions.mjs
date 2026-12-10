#!/usr/bin/env node
// FV0b: the fixture versions (docs/fv/FV-DESIGN.md FV-9.1).
//   node tools/fv/copy-fv-versions.mjs                 copy the two versions from the store `app/data` (READ ONLY) into
//                                                      fixtures/fv/versions/, byte for byte, and write the manifest
//   node tools/fv/copy-fv-versions.mjs --from <store>  the same from another store folder (the folder that holds projects/)
//   node tools/fv/copy-fv-versions.mjs --check         the folder still equals its manifest (every file's size and sha1,
//                                                      no file more or less), and the manifest's counts are what the
//                                                      files say; says whether the store still holds the same bytes
//                                                      (information only: the store may change, the fixtures do not)
// The versions are the owner's test-bank v2 and presidential-suite-layout v1 (tracked in git under app/data). Each is
// copied as four files: model.json, source/pieces.json, version.json, stages.json. A file the store lacks is recorded in
// the manifest ("missing"), never invented. The store is only read; nothing is written outside fixtures/fv/versions/.
// Nothing here is random and nothing carries a date but what the copied files carry: the manifest is the same on every run.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, copyFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP, parseArgs } from '../lib.mjs';

export const VERSIONS_DIR = path.join(APP, 'fixtures', 'fv', 'versions');
export const MANIFEST = path.join(VERSIONS_DIR, 'manifest.json');
export const FILES = ['model.json', 'source/pieces.json', 'version.json', 'stages.json'];
/** The two owner's versions: the folder name under fixtures/fv/versions/, the store's project id and version number. */
export const VERSIONS = [
  { dir: 'test-bank-v2', project: 'test-bank', version: 2 },
  { dir: 'presidential-suite-layout-v1', project: 'presidential-suite-layout', version: 1 },
];

const sha1 = buf => createHash('sha1').update(buf).digest('hex');

/** The facts of FV-9.1 counted from a version's pieces.json (placements: furniture-placements/1). */
export function countPieces(pieces) {
  const n = { pieces: pieces.length, mirrorY: 0, turned180: 0, mirroredInserts: 0, noInsert: 0, drawnVariantNull: 0, same: 0 };
  for (const p of pieces) {
    if (p.drawnVariant === 'mirrorY') n.mirrorY++;
    else if (p.drawnVariant === 'turned180') n.turned180++;
    else if (p.drawnVariant === 'same') n.same++;
    else if (p.drawnVariant == null) n.drawnVariantNull++;
    if (p.insertMirrored) n.mirroredInserts++;
    if (p.ins == null) n.noInsert++;
  }
  return n;
}

function readJson(file) { return JSON.parse(readFileSync(file, 'utf8')); }

/** Everything the manifest says about one fixture folder, from the files in it. */
function describe(dir, spec) {
  const files = {};
  for (const rel of FILES) {
    const abs = path.join(dir, ...rel.split('/'));
    if (existsSync(abs)) {
      const buf = readFileSync(abs);
      files[rel] = { bytes: buf.length, sha1: sha1(buf) };
    } else files[rel] = { missing: true };
  }
  const out = { project: spec.project, version: spec.version, files };
  if (!files['source/pieces.json'].missing) {
    const pj = readJson(path.join(dir, 'source', 'pieces.json'));
    out.counts = countPieces(pj.pieces);
  }
  if (!files['model.json'].missing) {
    const m = readJson(path.join(dir, 'model.json'));
    out.model = {
      floors: m.floors.map(f => f.key), furniture: m.furniture.length, furnitureKinds: m.furnitureKinds.length,
      spaces: (m.spaces ?? []).length, namedSpaces: (m.spaces ?? []).filter(s => s.name).length,
      parts: m.parts.length, openings: m.openings.length, offset: m.offset,
    };
  }
  return out;
}

function buildManifest() {
  const versions = {};
  for (const spec of VERSIONS) versions[spec.dir] = describe(path.join(VERSIONS_DIR, spec.dir), spec);
  const total = { mirrorY: 0, turned180: 0, mirroredInserts: 0, noInsert: 0 };
  for (const v of Object.values(versions)) for (const k of Object.keys(total)) total[k] += v.counts?.[k] ?? 0;
  return {
    format: 'fv-fixture-versions/1',
    about: 'Read-only copies of the owner\'s test-bank v2 and presidential-suite-layout v1 (docs/fv/FV-DESIGN.md FV-9.1), '
      + 'byte for byte. Made by tools/fv/copy-fv-versions.mjs; never edit a file here by hand. `counts` are read from '
      + 'each copy\'s source/pieces.json; `between` adds the two. A file the store lacked would read {"missing": true}.',
    versions,
    between: total,
  };
}

function manifestText(m) { return JSON.stringify(m, null, 2) + '\n'; }

function copy(from) {
  const fromAbs = path.resolve(APP, from);
  for (const spec of VERSIONS) {
    const src = path.join(fromAbs, 'projects', spec.project, 'versions', String(spec.version));
    const dst = path.join(VERSIONS_DIR, spec.dir);
    for (const rel of FILES) {
      const s = path.join(src, ...rel.split('/'));
      const d = path.join(dst, ...rel.split('/'));
      if (!existsSync(s)) { console.log(`fv versions: MISSING in the store: ${s} (recorded, not invented)`); continue; }
      mkdirSync(path.dirname(d), { recursive: true });
      copyFileSync(s, d);
    }
  }
  const m = buildManifest();
  writeFileSync(MANIFEST, manifestText(m));
  return m;
}

function check(from) {
  let bad = 0;
  const say = msg => { console.log(`fv versions: ${msg}`); };
  if (!existsSync(MANIFEST)) { say(`no ${MANIFEST}`); return 1; }
  const onDisk = readFileSync(MANIFEST, 'utf8');
  const fresh = manifestText(buildManifest());
  if (onDisk !== fresh) { say('manifest.json differs from what the files say (a file changed, or the manifest was edited)'); bad++; }
  // no file more or less than the four of each version (the manifest names the folders)
  const names = readdirSync(VERSIONS_DIR).filter(n => statSync(path.join(VERSIONS_DIR, n)).isDirectory()).sort();
  const want = VERSIONS.map(v => v.dir).sort();
  if (JSON.stringify(names) !== JSON.stringify(want)) { say(`folders ${names.join(', ')} are not ${want.join(', ')}`); bad++; }
  for (const spec of VERSIONS) {
    const dir = path.join(VERSIONS_DIR, spec.dir);
    const found = [];
    const walk = (d, pre) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        if (e.isDirectory()) walk(path.join(d, e.name), `${pre}${e.name}/`);
        else found.push(`${pre}${e.name}`);
      }
    };
    walk(dir, '');
    if (JSON.stringify(found.sort()) !== JSON.stringify([...FILES].sort())) {
      say(`${spec.dir} holds ${found.join(', ')}, not ${FILES.join(', ')}`); bad++;
    }
  }
  const man = JSON.parse(onDisk);
  // information only: does the store still hold the same bytes
  const fromAbs = path.resolve(APP, from);
  for (const spec of VERSIONS) {
    for (const rel of FILES) {
      const s = path.join(fromAbs, 'projects', spec.project, 'versions', String(spec.version), ...rel.split('/'));
      const rec = man.versions[spec.dir]?.files?.[rel];
      if (!existsSync(s)) { say(`(info) the store has no ${spec.project} v${spec.version} ${rel}`); continue; }
      if (rec && !rec.missing && sha1(readFileSync(s)) !== rec.sha1) say(`(info) the store's ${spec.project} v${spec.version} ${rel} has changed since the copy`);
    }
  }
  const c = man.between;
  say(`${VERSIONS.length} versions, ${FILES.length * VERSIONS.length} files; between them mirrorY ${c.mirrorY}, turned180 ${c.turned180}, `
    + `mirrored inserts ${c.mirroredInserts}, no INSERT ${c.noInsert}`);
  say(bad ? `CHECK FAILED (${bad})` : 'check ok');
  return bad ? 1 : 0;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = parseArgs(process.argv.slice(2), { flags: ['from'], switches: ['check'] });
  const from = args.from ?? 'data';
  if (args.check) process.exit(check(from));
  const m = copy(from);
  for (const [dir, v] of Object.entries(m.versions)) {
    console.log(`fv versions: ${dir}: ${Object.entries(v.files).map(([k, f]) => `${k} ${f.missing ? 'MISSING' : f.bytes + ' B'}`).join(', ')}`);
    if (v.counts) console.log(`fv versions: ${dir}: ${JSON.stringify(v.counts)}`);
  }
  console.log(`fv versions: between them ${JSON.stringify(m.between)}`);
  console.log(`fv versions: wrote ${MANIFEST}`);
}
