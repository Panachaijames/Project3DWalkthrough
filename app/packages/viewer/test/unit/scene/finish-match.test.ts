// The shared finish-match cases (step FV, docs/fv/FV-DESIGN.md FV-3.4, FVA-15): fixtures/fv/finish-match.cases.json, rules
// M1 - M10, against scene/match.ts; the API's tests/test_fv_finish_match.py holds fv_finishes.py to the same file. Written by the
// main session, 14 Dec 2026.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import type { Finishes, NameRule, Vec2 } from '../../../src/contracts';
import { matchFinishes, nameWords, ruleOf, type MatchRoom } from '../../../src/scene/match';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
interface Plan { offset: Vec2; floors: string[]; rooms: MatchRoom[] }
interface Case {
  name: string; why: string; plan: string; nameRules: string; finishes: Finishes; materials?: string[];
  expect: { rooms: Record<string, unknown>; faces: Record<string, string>; unmatched: { rooms: number[]; faces: number[] } };
}
const file = JSON.parse(readFileSync(path.join(APP, 'fixtures', 'fv', 'finish-match.cases.json'), 'utf8')) as {
  format: string; plans: Record<string, Plan>; nameRules: Record<string, NameRule[]>; cases: Case[];
};

describe('finish-match.cases.json', () => {
  it('is the format read here, with unique case names', () => {
    expect(file.format).toBe('walkthrough-finish-match-cases/1');
    expect(new Set(file.cases.map(c => c.name)).size).toBe(file.cases.length);
    expect(file.cases.length).toBeGreaterThanOrEqual(18);
  });
  for (const c of file.cases) {
    it(c.name, () => {
      const plan = file.plans[c.plan]!;
      const got = matchFinishes(plan.rooms, plan.offset, file.nameRules[c.nameRules]!, c.finishes,
        c.materials ? new Set(c.materials) : null);
      expect(got).toEqual(c.expect);
    });
  }
});

describe('name words', () => {
  it('lower-cases A-Z only and splits at ASCII that is not a-z0-9', () => {
    expect(nameWords('Sub-hall / WC2_b')).toEqual(['sub', 'hall', 'wc2', 'b']);
    expect(nameWords('ÉTAGE Ü')).toEqual(['Étage', 'Ü']);
    expect(nameWords('')).toEqual([]);
    expect(nameWords('  --  ')).toEqual([]);
  });
  it('a rule word takes the start of a name word only; the default otherwise; null without one', () => {
    const rules: NameRule[] = [{ words: ['hall'], floor: 'a' }, { words: [], floor: 'd' }];
    expect(ruleOf('Hallway', rules)!.floor).toBe('a');
    expect(ruleOf('STAIRHALL', rules)!.floor).toBe('d');
    expect(ruleOf('x', [{ words: ['hall'] }])).toBeNull();
  });
});
