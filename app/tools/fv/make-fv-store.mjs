#!/usr/bin/env node
// FV0b: the store the FV browser specs (and the API tests of FV3) start from (docs/fv/FV-DESIGN.md FV-9.1).
//   node tools/fv/make-fv-store.mjs --out <dir> [--force]
//   node tools/fv/make-fv-store.mjs --check          makes the store twice into temporary folders and compares them byte
//                                                    for byte, and every copied file with the manifest's sha1
// Writes the store layout of services/api/walkthrough_api/store/local.py (WALKTHROUGH_DATA_DIR):
//   <out>/projects/<id>/meta.json                     one per project, the versions it holds listed (test-bank holds only 2)
//   <out>/projects/<id>/versions/<n>/{version.json, model.json, stages.json, source/pieces.json}   the fixture copies
//   <out>/library/blobs/                              the company library of FV-2.2, EMPTY: no index.json (listLibrary then
//                                                     answers the built-in defaults and writes nothing on a GET)
//   <out>/.fv-store.json                              a marker: what this folder is (a later run may replace it with --force)
// The projects are the owner's test-bank (version 2 only) and presidential-suite-layout (version 1), from
// fixtures/fv/versions/ (never from app/data). Thumbnails, 3ds Max scripts and the project settings are not part of the
// fixture copies (FV-9.1 names four files), so asset and download routes answer 404 for them; a version page, the model,
// the stages, the furniture edits and (from FV3) the placements work. meta.json is written here: the owner's meta.json
// lists test-bank's versions [1, 2], and only version 2 is copied. Dates in it are the version's own createdAt.
// It refuses app/data and anything inside it, and a non-empty folder that is not an earlier store of this tool.
// Deterministic: no clock, no random numbers; the same files on every run.
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP, parseArgs } from '../lib.mjs';
import { FILES, MANIFEST, VERSIONS, VERSIONS_DIR } from './copy-fv-versions.mjs';
import { determinismCheck, listTree, removeDir, sha1 } from './lib.mjs';

const MARKER = '.fv-store.json';

function json(value) { return JSON.stringify(value, null, 2) + '\n'; }

/** Writes the store into `out` (which must not exist or be empty). Returns the names of what it made. */
export function makeStore(out) {
  mkdirSync(out, { recursive: true });
  const made = [];
  const man = JSON.parse(readFileSync(MANIFEST, 'utf8'));
  const byProject = new Map();
  for (const spec of VERSIONS) {
    const list = byProject.get(spec.project) ?? [];
    list.push(spec);
    byProject.set(spec.project, list);
  }
  for (const [project, specs] of byProject) {
    specs.sort((a, b) => a.version - b.version);
    const projDir = path.join(out, 'projects', project);
    for (const spec of specs) {
      const src = path.join(VERSIONS_DIR, spec.dir);
      const dst = path.join(projDir, 'versions', String(spec.version));
      for (const rel of FILES) {
        const s = path.join(src, ...rel.split('/'));
        const d = path.join(dst, ...rel.split('/'));
        if (!existsSync(s)) throw new Error(`fixture file missing: ${s} (run tools/fv/copy-fv-versions.mjs)`);
        const rec = man.versions[spec.dir].files[rel];
        if (sha1(readFileSync(s)) !== rec.sha1) throw new Error(`${s} does not match the manifest's sha1 (a fixture copy was changed)`);
        mkdirSync(path.dirname(d), { recursive: true });
        copyFileSync(s, d);
        made.push(path.relative(out, d).split(path.sep).join('/'));
      }
    }
    // meta.json from the versions' own version.json (the first version's createdAt, the last one's, the title)
    const vj = specs.map(spec => JSON.parse(readFileSync(path.join(VERSIONS_DIR, spec.dir, 'version.json'), 'utf8')));
    const last = vj[vj.length - 1];
    const meta = {
      format: 'walkthrough-project/1',
      id: project,
      name: last.presentation.documentTitle,
      shortName: last.presentation.documentTitle,
      projectNo: null,
      sourceKind: last.sourceKind,
      createdAt: vj[0].createdAt,
      updatedAt: last.createdAt,
      latestVersion: specs[specs.length - 1].version,
      versions: specs.map(s => s.version),
    };
    writeFileSync(path.join(projDir, 'meta.json'), json(meta));
    made.push(`projects/${project}/meta.json`);
  }
  mkdirSync(path.join(out, 'library', 'blobs'), { recursive: true });
  made.push('library/blobs/');
  const marker = {
    format: 'fv-store/1',
    tool: 'tools/fv/make-fv-store.mjs',
    manifestSha1: sha1(readFileSync(MANIFEST)),
    projects: Object.fromEntries([...byProject].map(([p, specs]) => [p, specs.map(s => s.version)])),
    library: 'empty (library/blobs/ only, no index.json)',
  };
  writeFileSync(path.join(out, MARKER), json(marker));
  made.push(MARKER);
  return made.sort();
}

function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
}

function main() {
  const args = parseArgs(process.argv.slice(2), { flags: ['out'], switches: ['check', 'force'] });
  if (args.check) {
    // makeStore itself throws when a copied file does not match the manifest's sha1, so a pass also says that
    process.exit(determinismCheck('fv-store', dir => { makeStore(dir); }));
  }
  if (!args.out) { console.error('make-fv-store: give --out <dir> (a new folder, or an earlier store of this tool with --force)'); process.exit(2); }
  const out = path.resolve(args.out);
  const appData = path.join(APP, 'data');
  if (isInside(out, appData) || isInside(appData, out)) {
    console.error(`make-fv-store: ${out} is, holds or lies inside app/data: that store holds what staff saved and is never written by a test tool`);
    process.exit(2);
  }
  if (existsSync(out) && readdirSync(out).length > 0) {
    if (!args.force) { console.error(`make-fv-store: ${out} is not empty (use --force to replace an earlier store of this tool)`); process.exit(2); }
    if (!existsSync(path.join(out, MARKER))) {
      console.error(`make-fv-store: --force replaces only an earlier store of this tool (no ${MARKER} in ${out}); not touching it`);
      process.exit(2);
    }
    removeDir(out);
  }
  const made = makeStore(out);
  for (const m of made) console.log(`make-fv-store: ${m}`);
  console.log(`make-fv-store: ${made.length} entries in ${out}; ${listTree(out).filter(f => !f.endsWith('/')).length} files`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
