// tools/check-openapi-additive.mjs after the rooms milestone (docs/rooms/DESIGN.md R-12.5; scaffold R0): an existing
// component schema may gain a property that is not required, an interface or object type of the generated client may
// gain optional members, and nothing else may move. The rule on hand-made pairs: a required property added and a
// property's type changed must both fail; then the tool itself on the real document with each of those two faults.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { schemaChange, symbolChange } from '../../../../../tools/openapi-additive-rules.mjs';

const APP = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../../..');
const TOOL = path.join(APP, 'tools', 'check-openapi-additive.mjs');
const base = process.env.WT_TMP ?? os.tmpdir();
mkdirSync(base, { recursive: true });
const tmp = mkdtempSync(path.join(base, 'additive-'));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const OLD = {
  type: 'object', title: 'FloorSetup', additionalProperties: false, required: ['key', 'level'],
  properties: { key: { type: 'string', title: 'Key' }, level: { type: 'number', title: 'Level' } },
};
const grown = (extra: Record<string, unknown>, required = OLD.required) => ({ ...OLD, required, properties: { ...OLD.properties, ...extra } });

describe('the additive rule for component schemas', () => {
  it('passes an unchanged schema and one that gained a property that is not required', () => {
    expect(schemaChange(OLD, structuredClone(OLD))).toBeNull();
    expect(schemaChange(OLD, grown({ ceilingHeight: { anyOf: [{ type: 'number' }, { type: 'null' }], title: 'Ceilingheight' } }))).toBeNull();
  });
  it('fails a required property added', () => {
    expect(schemaChange(OLD, grown({ ceilingHeight: { type: 'number' } }, ['key', 'level', 'ceilingHeight']))).toBe('its required list changed');
  });
  it("fails a property's type changed, a property gone, and any other key of the schema changed", () => {
    expect(schemaChange(OLD, { ...OLD, properties: { ...OLD.properties, level: { type: 'string', title: 'Level' } } })).toBe('property level changed');
    expect(schemaChange(OLD, { ...OLD, required: ['key'], properties: { key: OLD.properties.key } })).toBe('its required list changed');
    expect(schemaChange(OLD, { ...OLD, properties: { key: OLD.properties.key, extra: { type: 'number' } } })).toBe('property level is gone');
    expect(schemaChange(OLD, { ...grown({ extra: { type: 'number' } }), additionalProperties: true })).toBe('its additionalProperties changed');
    expect(schemaChange({ type: 'string', enum: ['a'] }, { type: 'string', enum: ['a', 'b'] })).toBe('changed');
  });
});

describe('the additive rule for the generated client', () => {
  const old = "export type FloorSetup = {\n    /**\n     * Key\n     */\n    key: string;\n    level: number;\n}";
  it('passes identical text and an object type or interface that gained optional members', () => {
    expect(symbolChange(old, old)).toBeNull();
    expect(symbolChange(old, old.replace('    level: number;', '    level: number;\n    /**\n     * Ceilingheight\n     */\n    ceilingHeight?: number | null;'))).toBeNull();
    expect(symbolChange('export interface A { a: string }', 'export interface A { a: string; b?: number }')).toBeNull();
  });
  it("fails a member that is not optional, a member's type changed, a member gone, and anything that is not an object type", () => {
    expect(symbolChange(old, old.replace('    level: number;', '    level: number;\n    ceilingHeight: number | null;'))).toBe('new member ceilingHeight is not optional');
    expect(symbolChange(old, old.replace('level: number', 'level: string'))).toBe('member level changed');
    expect(symbolChange(old, old.replace('    level: number;\n', ''))).toBe('member level is gone');
    expect(symbolChange("export type Units = 'mm' | 'm';", "export type Units = 'mm' | 'm' | 'cm';")).toBe('changed');
    expect(symbolChange('export const x = 1;', 'export const x = 2;')).toBe('changed');
    expect(symbolChange('export interface A { a: string }', 'export interface B { a: string; b?: number }')).toBe('changed');
  });
});

// Step FV's one widening (docs/fv/FV-DESIGN.md FV-8, FV-14 item 4; docs/contract-issues/FV0.md): a layered PDF is a third kind
// of source file, so an enum PROPERTY of a schema may gain values and a string-literal union MEMBER of the generated client may
// gain literals. Nothing else about either may move, and a top-level enum or union alias stays 'changed' (pinned above).
describe("the step FV widening: an enum may gain values, a string-literal union member may gain literals", () => {
  const SRC = {
    type: 'object', title: 'SourceFile', additionalProperties: false, required: ['kind', 'name'],
    properties: { kind: { enum: ['dwg', 'dxf'], title: 'Kind', type: 'string' }, name: { type: 'string', title: 'Name' } },
  };
  const withKind = (kind: Record<string, unknown>) => ({ ...SRC, properties: { ...SRC.properties, kind } });

  it('passes an enum property that gained values and fails one that lost a value or changed anything else', () => {
    expect(schemaChange(SRC, withKind({ enum: ['dwg', 'dxf', 'pdf'], title: 'Kind', type: 'string' }))).toBeNull();
    expect(schemaChange(SRC, withKind({ enum: ['pdf', 'dxf', 'dwg'], title: 'Kind', type: 'string' }))).toBeNull();
    expect(schemaChange(SRC, withKind({ enum: ['dwg'], title: 'Kind', type: 'string' }))).toBe('property kind changed');
    expect(schemaChange(SRC, withKind({ enum: ['dwg', 'dxf', 'pdf'], title: 'Kind', type: 'integer' }))).toBe('property kind changed');
    expect(schemaChange(SRC, withKind({ enum: ['dwg', 'dxf', 'pdf'], title: 'Other', type: 'string' }))).toBe('property kind changed');
    expect(schemaChange(SRC, withKind({ title: 'Kind', type: 'string' }))).toBe('property kind changed');
    expect(schemaChange({ type: 'string', enum: ['a'] }, { type: 'string', enum: ['a', 'b'] })).toBe('changed');
  });

  it('passes a member whose string-literal union gained literals and fails any other change of it', () => {
    const old = "export type SourceFile = {\n    /**\n     * Kind\n     */\n    kind: 'dwg' | 'dxf';\n    name: string;\n}";
    const kind = (type: string, optional = '') => old.replace("kind: 'dwg' | 'dxf';", `kind${optional}: ${type};`);
    expect(symbolChange(old, kind("'dwg' | 'dxf' | 'pdf'"))).toBeNull();
    expect(symbolChange(old, kind("'dwg' | 'pdf' | 'dxf'"))).toBeNull();
    expect(symbolChange(old, kind("'dwg'"))).toBe('member kind changed');
    expect(symbolChange(old, kind("'dwg' | 'dxf' | number"))).toBe('member kind changed');
    expect(symbolChange(old, kind("'dwg' | 'dxf' | null"))).toBe('member kind changed');
    expect(symbolChange(old, kind("'dwg' | 'dxf' | 'pdf'", '?'))).toBe('member kind changed');
    expect(symbolChange(old, kind('string'))).toBe('member kind changed');
    expect(symbolChange('export interface A { a: string | null; b: \'x\' | \'y\' }',
      'export interface A { a: string | number | null; b: \'x\' | \'y\' }')).toBe('member a changed');
    expect(symbolChange("export type Units = 'mm' | 'm';", "export type Units = 'mm' | 'm' | 'cm';")).toBe('changed');
  });
});

describe('the tool itself on the real document', { timeout: 120_000 }, () => {
  const doc = () => JSON.parse(readFileSync(path.join(APP, 'apps/web/openapi.json'), 'utf8'));
  const run = (file: string) => spawnSync(process.execPath, [TOOL, '--openapi', file], { cwd: APP, encoding: 'utf8' });
  const write = (name: string, d: unknown) => { const p = path.join(tmp, name); writeFileSync(p, JSON.stringify(d)); return p; };

  it('passes the document as it is, against the API before the rooms milestone', () => {
    const r = run(write('same.json', doc()));
    expect(r.stdout + r.stderr).toContain('ok (additive against 66b4c06');
    expect(r.status).toBe(0);
  });
  it('fails a required property added to an existing schema', () => {
    const d = doc();
    d.components.schemas.BuildDefaults.properties.extraHeight = { type: 'number', title: 'Extraheight' };
    d.components.schemas.BuildDefaults.required.push('extraHeight');
    const r = run(write('required.json', d));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('component schema BuildDefaults: its required list changed');
  });
  it("fails a property's type changed", () => {
    const d = doc();
    d.components.schemas.BuildDefaults.properties.doorHead = { type: 'string', title: 'Doorhead' };
    const r = run(write('type.json', d));
    expect(r.status).toBe(1);
    expect(r.stderr).toContain('component schema BuildDefaults: property doorHead changed');
  });
});
