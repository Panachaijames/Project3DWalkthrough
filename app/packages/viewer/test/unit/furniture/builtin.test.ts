// The viewer step BE1 (docs/boxes/BE-DESIGN.md BE-8.4, BE-10.2): furniture/builtin.ts is the table of
// app/fixtures/boxes/builtin-kinds.json (which the builder's test_be_builtin_kinds.py checks against the vendored kit).
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { BUILTIN_KINDS, DEFAULT_ADD_KIND, builtinKind } from '../../../src/furniture/builtin';
import { MAGENTA } from '../../../src/furniture/effective';
import { APP, FURNISHED, loadModel, readText } from './util';

const FILE = JSON.parse(readText(path.join(APP, 'fixtures/boxes/builtin-kinds.json'))) as { format: string; kinds: unknown[] };

describe('the built-in kinds', () => {
  it('equal fixtures/boxes/builtin-kinds.json, row for row and member for member, in legend order', () => {
    expect(FILE.format).toBe('walkthrough-builtin-kinds/1');
    expect(BUILTIN_KINDS.map(k => ({ ...k }))).toEqual(FILE.kinds);
    expect(BUILTIN_KINDS.length).toBe(22);
  });
  it('look up by key; "Other furniture" is the default kind of a new box; no colour is the selection\'s magenta', () => {
    expect(builtinKind('lamp')).toMatchObject({ label: 'Lamp', onTop: true, support: false });
    expect(builtinKind('nothing')).toBeUndefined();
    expect(builtinKind(DEFAULT_ADD_KIND)!.label).toBe('Other furniture');
    expect(BUILTIN_KINDS.some(k => k.colour === MAGENTA)).toBe(false);
    expect(Object.isFrozen(BUILTIN_KINDS) && Object.isFrozen(BUILTIN_KINDS[0])).toBe(true);
  });
  it('every kind of the four furnished fixture models is a built-in kind with the same label and flags', () => {
    for (const f of FURNISHED) {
      for (const k of loadModel(f.model).furnitureKinds ?? []) {
        const b = builtinKind(k.key);
        expect(b, `${f.model} ${k.key}`).toBeDefined();
        expect([b!.label, b!.onTop, b!.support], `${f.model} ${k.key}`).toEqual([k.label, k.onTop, k.support]);
      }
    }
  });
});
