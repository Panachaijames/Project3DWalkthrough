// O3 (docs/doors/DESIGN.md DR-3.5.6, DRA-16): the one names rule, written in the web against the shared case file
// fixtures/doors/room-names.cases.json (O0's; the builder passes the same file): every case's kept names and keys, the
// rule changes nothing in a clean name, what the web stores passes the API's rule (200 code points, no control
// character, 50 names), and a room name staff type is cleaned by the same rule.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cleanName, cleanNames, cleanRoomName, MAX_NAME_CHARS, MAX_NAMES, memoryOf, nameKey, roomsIssues, sameNames } from '@/build/settingsEdit';
import type { BuildSettings } from '@/upload/contracts';
import { FIXTURES_DIR } from '../mock-api/fixtures';

interface Case { id: string; why: string; input: string[]; names: string[]; keys: string[] }
const FILE = JSON.parse(readFileSync(path.join(FIXTURES_DIR, 'doors', 'room-names.cases.json'), 'utf8')) as {
  format: string; rule: { maxChars: number; maxNames: number }; cases: Case[];
};
// eslint-disable-next-line no-control-regex
const API_CONTROL = /[\u0000-\u001f\u007f-\u009f]/;
const codePoints = (s: string) => Array.from(s).length;

describe('the case file (DRA-16)', () => {
  it('is the round\'s format, with the rule\'s limits the web uses', () => {
    expect(FILE.format).toBe('room-names-cases/1');
    expect(FILE.rule.maxChars).toBe(MAX_NAME_CHARS);
    expect(FILE.rule.maxNames).toBe(MAX_NAMES);
    expect(FILE.cases.length).toBeGreaterThanOrEqual(19);
    // the cases DRA-16 names are there
    for (const id of ['long-250', 'c1-control-9f', 'tabs-and-line-breaks', 'sixty-names']) expect(FILE.cases.map(c => c.id)).toContain(id);
  });

  for (const c of FILE.cases) {
    it(`${c.id}: the names kept and their keys`, () => {
      const names = cleanNames(c.input);
      expect(names).toEqual(c.names);
      expect(names.map(nameKey)).toEqual(c.keys);
      // cleaning a clean name changes nothing
      expect(cleanNames(names)).toEqual(names);
      for (const n of names) expect(cleanName(n)).toBe(n);
      // what the web stores passes the API's rule
      expect(names.length).toBeLessThanOrEqual(50);
      for (const n of names) {
        expect(codePoints(n)).toBeLessThanOrEqual(200);
        expect(API_CONTROL.test(n)).toBe(false);
        expect(n).not.toBe('');
      }
    });
  }

  it('the counts the file states: 155 names in, 137 kept', () => {
    expect(FILE.cases.reduce((a, c) => a + c.input.length, 0)).toBe(155);
    expect(FILE.cases.reduce((a, c) => a + cleanNames(c.input).length, 0)).toBe(137);
  });
});

describe('the rule where the web\'s usual tools part ways with it', () => {
  it('U+FEFF and U+200B are no white space (never \\s or trim()); U+0085 and U+001C are spaces; no case folding', () => {
    expect(cleanName('﻿FOYER﻿')).toBe('﻿FOYER﻿');
    expect(cleanName('A​B')).toBe('A​B');
    expect(cleanName('WC\u0085\u001cROOM')).toBe('WC ROOM');
    expect(nameKey('Straße')).not.toBe(nameKey('STRASSE'));
    expect(sameNames(['Living Room', 'DINING'], ['dining', 'LIVING  ROOM'])).toBe(true);
    expect(sameNames(['Living'], ['Living', 'Dining'])).toBe(false);
  });

  it('the cut is 200 code points, after the spaces are collapsed, and the end is trimmed again', () => {
    const astral = `${'F'.repeat(199)}\u{20BB7}GGG`;
    expect(codePoints(cleanName(astral))).toBe(200);
    expect(cleanName(astral).endsWith('\u{20BB7}')).toBe(true);
    expect(cleanName(`${'B'.repeat(199)} CCC`)).toBe('B'.repeat(199));
  });

  it('a room name staff type is cleaned by the same rule (blank is no name); a name of before blocks nothing', () => {
    expect(cleanRoomName('  Living \t Room\n')).toBe('Living Room');
    expect(cleanRoomName(' \u0085 ')).toBeNull();
    expect(cleanRoomName(null)).toBeNull();
    // a settings document of before may hold a name with two spaces: the API takes it, so the web refuses nothing
    const s = { options: {}, fixes: { setAside: [], openings: [], outlineEdges: [], rooms: [{ floor: 'L1', at: [0, 0], name: 'Living  Room', slab: 'auto', ceiling: 'auto' }] } } as unknown as BuildSettings;
    expect(roomsIssues(s)).toEqual([]);
  });

  it('a room\'s memory keeps its names by the rule (the overlay space\'s, in reading order)', () => {
    const square = [[0, 0], [4, 0], [4, 5], [0, 5]] as [number, number][];
    const m = memoryOf({ area: 20, names: ['  BED\tROOM 2 ', '', 'x'.repeat(250)], o: square }, 'a'.repeat(40))!;
    expect(m.names).toEqual(['BED ROOM 2', 'x'.repeat(200)]);
  });
});
