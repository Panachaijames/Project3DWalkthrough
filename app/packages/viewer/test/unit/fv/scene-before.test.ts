// @vitest-environment happy-dom
// FV0b (scaffold step FV, 10 Dec 2026; docs/fv/FV-DESIGN.md FVA-1 "nothing old moves"): the scene of today's viewer, for each fixture
// version of fixtures/fv/versions/, against `fixtures/fv/scene-before.json`, which was recorded BEFORE any FV change to the viewer.
// It passes now and keeps passing while nothing FV is switched on: a version with no FV data and an empty library draws
// today's scene (objects, merge groups, materials, furniture boxes, the two lights). When a step moves it ON PURPOSE it says so
// in its note and re-records with `node tools/fv/scene-summary.mjs --write`; a difference nobody meant is the bug.
// WT_FV_RECORD=<file> (set by that tool) writes the summary to <file> instead of comparing.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { FIXTURES, SCENE_BEFORE, loadFixture, lightsFromSource, sceneBefore } from './scene-summary';

const recorded = (): any => JSON.parse(readFileSync(SCENE_BEFORE, 'utf8'));

describe('scene-before.json (FVA-1: the scene of today\'s viewer, recorded before any FV change)', () => {
  const target = process.env.WT_FV_RECORD;
  if (target) {
    it('records the summary (WT_FV_RECORD)', () => {
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, JSON.stringify(sceneBefore(), null, 2) + '\n');
    });
    return;
  }

  it('the two fixture versions are the ones it was recorded for (the manifest\'s model sha1)', () => {
    const rec = recorded();
    expect(Object.keys(rec.versions)).toEqual([...FIXTURES]);
    for (const name of FIXTURES) expect(rec.versions[name].modelSha1, name).toBe(loadFixture(name).modelSha1);
  });

  it('the structure the real core builds is as recorded: merge groups, plates, stairs, materials, colliders', () => {
    const now = sceneBefore() as any;
    const rec = recorded();
    for (const name of FIXTURES) expect(now.versions[name].parts, name).toEqual(rec.versions[name].parts);
  });

  it('the furniture boxes the real furniture module adds are as recorded: per floor and kind, their colours, colliders', () => {
    const now = sceneBefore() as any;
    const rec = recorded();
    for (const name of FIXTURES) {
      expect(rec.versions[name].furnitureBoxes.installed, name).toBe(true);
      expect(now.versions[name].furnitureBoxes, name).toEqual(rec.versions[name].furnitureBoxes);
    }
  });

  it('the lights are today\'s two: a hemisphere light and a sun at (-20, 40, 15), as core/context.ts makes them', () => {
    expect(lightsFromSource()).toEqual(recorded().lights);
    expect(recorded().lights.sun.position).toEqual([-20, 40, 15]);
    expect(recorded().lights.hemisphere).toEqual({ sky: '0xffffff', ground: '0xe4dfd6', intensity: 1.6 });
  });

  it('the file is the whole summary: nothing more, nothing less (a new key is a change to record on purpose)', () => {
    expect(sceneBefore()).toEqual(recorded());
  });
});
