// FVA-7 (docs/fv/FV-DESIGN.md): which model every live furniture box shows, resolveModels against the shared case file
// fixtures/fv/choices.cases.json (rules R1 - R4; the API's tests/test_fv_choices.py holds fv_models.resolve to the same
// file), and the one family form. Written by the main session, 11 Dec 2026.
import { describe, expect, it } from 'vitest';
import { BOX, familyForm, resolveModels } from '../../../src/models/resolve';
import { caseFile, caseLibrary, livePieces } from './cases';

describe('the case file', () => {
  it('is the format this test reads, with 20 cases or more, each named once', () => {
    expect(caseFile.format).toBe('walkthrough-choices-cases/1');
    const names = caseFile.cases.map(c => c.name);
    expect(names.length).toBeGreaterThanOrEqual(20);
    expect(new Set(names).size).toBe(names.length);
  });

  it('names only models and library entries it holds', () => {
    for (const c of caseFile.cases) {
      expect(caseFile.models[c.model], c.name).toBeDefined();
      for (const name of c.library) expect(caseFile.library[name], `${c.name}: ${name}`).toBeDefined();
    }
  });
});

describe('resolveModels (R1 - R4)', () => {
  it.each(caseFile.cases.map(c => [c.name, c] as const))('%s', (_name, c) => {
    const got = resolveModels(livePieces(c), c.choices, caseLibrary(c));
    expect(Object.fromEntries(got.models)).toEqual(c.expect.models);
    expect(got.gone).toEqual(c.expect.gone ?? []);
  });

  it('gives a box to every live piece when there are no choices and no library', () => {
    const c = caseFile.cases[0]!;
    for (const choices of [undefined, null, {}]) {
      const got = resolveModels(livePieces(c), choices, []);
      expect([...got.models.values()].every(v => v === BOX)).toBe(true);
      expect(got.models.size).toBe(livePieces(c).length);
      expect(got.gone).toEqual([]);
    }
  });

  it('does not read inherited members of the record as choices', () => {
    const c = caseFile.cases[0]!;
    const got = resolveModels([{ id: 'toString', kind: 'constructor', family: null }], {}, caseLibrary(c));
    expect(got.models.get('toString')).toBe(BOX);
    expect(got.gone).toEqual([]);
  });
});

describe('familyForm (R2)', () => {
  it('removes every run of white space and lower-cases, as the builder does', () => {
    expect(familyForm('Mollie_Chair_A685_Revit - A685 2')).toBe('mollie_chair_a685_revit-a6852');
    expect(familyForm('mollie_chair_a685_revit - A685  2')).toBe('mollie_chair_a685_revit-a6852');
    expect(familyForm('  Gruppo-19\t\r\n')).toBe('gruppo-19');
    expect(familyForm('A B　C D\u0085E\u001cF G')).toBe('abcdefg');
  });

  it('keeps what Python does not split on (zero-width space, the Mongolian vowel separator)', () => {
    expect(familyForm('a​b')).toBe('a​b');
    expect(familyForm('a᠎b')).toBe('a᠎b');
  });

  it('gives the empty form for no family', () => {
    expect(familyForm(undefined)).toBe('');
    expect(familyForm(null)).toBe('');
    expect(familyForm(' \t ')).toBe('');
  });

  it('keeps Thai names as they are', () => {
    expect(familyForm('เก้าอี้ ประชุม')).toBe('เก้าอี้ประชุม');
  });
});
