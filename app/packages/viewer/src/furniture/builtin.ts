// The 22 built-in furniture kinds (docs/boxes/BE-DESIGN.md BE-8.4; step BE, 24 Nov 2026). Owner: the viewer step BE1.
//   furniture_kit.KINDS of the vendored kit, in legend order, height and base in whole mm (the office defaults): a copy of
//   app/fixtures/boxes/builtin-kinds.json (test/unit/furniture/builtin.test.ts checks it against that file, and the
//   builder's test_be_builtin_kinds.py checks the file against the kit). The box card offers the ones a version does not
//   use as "Other kinds"; choosing one makes an addedKinds row from it (BE-3.4), so the offline file never needs this table.
import type { AddedKind } from '../contracts';

/** A built-in kind: the shape of an addedKinds row. */
export type BuiltinKind = AddedKind;

export const BUILTIN_KINDS: readonly BuiltinKind[] = Object.freeze([
  { key: 'atm', label: 'ATM / kiosk', colour: '#c0392b', height: 1500, base: 0, onTop: false, support: false, blocks: true },
  { key: 'computer', label: 'Computer / monitor', colour: '#7b3fb5', height: 450, base: 0, onTop: true, support: false, blocks: true },
  { key: 'printer', label: 'Printer / copier', colour: '#8e8e8e', height: 300, base: 0, onTop: true, support: false, blocks: true },
  { key: 'phone', label: 'Telephone', colour: '#d1306a', height: 150, base: 0, onTop: true, support: false, blocks: true },
  { key: 'tv', label: 'TV / wall screen', colour: '#34408f', height: 600, base: 900, onTop: false, support: false, blocks: true },
  { key: 'partition', label: 'Privacy screen / panel', colour: '#4fb99f', height: 1200, base: 0, onTop: false, support: false, blocks: true },
  { key: 'curtain', label: 'Curtain', colour: '#c9a0dc', height: 2400, base: 0, onTop: false, support: false, blocks: false },
  { key: 'lamp', label: 'Lamp', colour: '#ffd23f', height: 500, base: 0, onTop: true, support: false, blocks: true },
  { key: 'plant', label: 'Plant', colour: '#2e9e4f', height: 600, base: 0, onTop: true, support: false, blocks: true },
  { key: 'sanitary', label: 'Sanitary fitting', colour: '#17a2a2', height: 850, base: 0, onTop: false, support: false, blocks: true },
  { key: 'appliance', label: 'Appliance', colour: '#b8860b', height: 900, base: 0, onTop: false, support: false, blocks: true },
  { key: 'bed', label: 'Bed', colour: '#e377c2', height: 500, base: 0, onTop: false, support: false, blocks: true },
  { key: 'seat', label: 'Chair / stool', colour: '#e07b00', height: 450, base: 0, onTop: false, support: false, blocks: true },
  { key: 'sofa', label: 'Sofa / armchair', colour: '#ffb347', height: 800, base: 0, onTop: false, support: false, blocks: true },
  { key: 'seat-back', label: 'Seat back', colour: '#fa8072', height: 800, base: 0, onTop: false, support: false, blocks: true },
  { key: 'table', label: 'Table / desk', colour: '#8a5a2b', height: 750, base: 0, onTop: false, support: true, blocks: true },
  { key: 'coffee-table', label: 'Coffee / side table', colour: '#c9a37a', height: 450, base: 0, onTop: false, support: true, blocks: true },
  { key: 'bar-table', label: 'Bar table', colour: '#5a3a1a', height: 1000, base: 0, onTop: false, support: true, blocks: true },
  { key: 'counter', label: 'Counter top', colour: '#a0522d', height: 850, base: 0, onTop: false, support: true, blocks: true },
  { key: 'cabinet', label: 'Cabinet / casework', colour: '#2f7fc1', height: 900, base: 0, onTop: false, support: true, blocks: true },
  { key: 'tall-cabinet', label: 'Tall cabinet / wardrobe', colour: '#1b4f8a', height: 2100, base: 0, onTop: false, support: false, blocks: true },
  { key: 'other', label: 'Other furniture', colour: '#6b6b6b', height: 750, base: 0, onTop: false, support: false, blocks: true },
].map(k => Object.freeze(k)));

const BY_KEY = new Map(BUILTIN_KINDS.map(k => [k.key, k]));

/** The built-in kind of this key, or undefined. */
export const builtinKind = (key: string): BuiltinKind | undefined => BY_KEY.get(key);

/** The kind a new box takes when no kind was used yet (BE-2.5): "Other furniture". */
export const DEFAULT_ADD_KIND = 'other';
