#!/usr/bin/env node
// FV0b: the scene summary of today's viewer for the two fixture versions (docs/fv/FV-DESIGN.md FVA-1).
//   node tools/fv/scene-summary.mjs            builds the scene headless (the real buildScene, the real installFurniture, the
//                                              lights read from core/context.ts) into a temporary file and prints a digest
//   node tools/fv/scene-summary.mjs --json     prints the whole summary
//   node tools/fv/scene-summary.mjs --write    RE-RECORDS fixtures/fv/scene-before.json (only on purpose: a step that moves the
//                                              scene says so in its note; recorded before any FV change on 10 Dec 2026)
// It runs packages/viewer/test/unit/fv/scene-before.test.ts with WT_FV_RECORD=<file> through vitest (the viewer's TypeScript
// and its extension-less imports need vitest's loader; the test is the one place that builds the scene). Nothing here is
// random: the same file on every run.
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { APP, parseArgs } from '../lib.mjs';
import { makeTempDir, removeDir } from './lib.mjs';

const args = parseArgs(process.argv.slice(2), { switches: ['write', 'json'] });
const target = path.join(APP, 'fixtures', 'fv', 'scene-before.json');
const tmp = args.write ? null : makeTempDir('fv-scene-');
const out = args.write ? target : path.join(tmp, 'scene-before.json');
try {
  const vitest = path.join(APP, 'node_modules', 'vitest', 'vitest.mjs');
  const r = spawnSync(process.execPath, [vitest, 'run', '--project', 'viewer', 'packages/viewer/test/unit/fv/scene-before.test.ts'], {
    cwd: APP, env: { ...process.env, WT_FV_RECORD: out }, stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8',
  });
  if (r.status !== 0 || !existsSync(out)) {
    process.stderr.write(r.stdout + r.stderr);
    console.error('scene-summary: the summary was not made');
    process.exit(1);
  }
  const sum = JSON.parse(readFileSync(out, 'utf8'));
  if (args.json) process.stdout.write(readFileSync(out, 'utf8'));
  else {
    console.log(`scene-summary: lights ${JSON.stringify(sum.lights.hemisphere)} sun ${JSON.stringify(sum.lights.sun)} background ${sum.lights.background}`);
    for (const [name, v] of Object.entries(sum.versions)) {
      console.log(`scene-summary: ${name} (model ${v.modelSha1.slice(0, 12)}): floors ${v.floors.join(', ')}`);
      for (const f of v.parts.floors) {
        const n = f.objects.reduce((a, o) => a + o.count, 0);
        console.log(`  ${f.key} level ${f.level}: ${n} objects in ${f.objects.length} kinds, ${Object.keys(f.colliders).length} collider names, ${Object.keys(f.walkables).length} walkable names`);
      }
      const b = v.furnitureBoxes;
      if (b.installed) {
        for (const [fl, kinds] of Object.entries(b.kinds)) console.log(`  furniture ${fl}: ${Object.entries(kinds).map(([k, e]) => `${k} ${e.count}`).join(', ')}`);
      }
    }
  }
  if (args.write) console.log(`scene-summary: wrote ${target}`);
} finally {
  if (tmp) removeDir(tmp);
}
