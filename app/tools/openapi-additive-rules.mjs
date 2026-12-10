// The rules of tools/check-openapi-additive.mjs as pure functions, so they can be tested on hand-made pairs
// (docs/rooms/DESIGN.md R-12.5; rooms scaffold R0). No I/O here.
//
//   schemaChange(old, now)      why a component schema's change is NOT additive, or null. Additive = deep-equal, or: an
//                               object schema gained properties that are not required, with every old property, the
//                               `required` list and every other key of the schema deep-equal.
//   symbolChange(old, now)      the same for one exported symbol of the generated client (its source text): identical,
//                               or an interface / object type alias that gained OPTIONAL members while every old
//                               member's text stayed identical.
//
// The one widening of step FV (docs/fv/FV-DESIGN.md FV-8, FV-14 item 4; recorded in docs/contract-issues/FV0.md): a layered
// PDF is a third kind of source file, so `SourceFile.kind` and its likes go from ["dwg", "dxf"] to ["dwg", "dxf", "pdf"].
//   - schemaChange: a PROPERTY of an object schema may gain values in an `enum` (every old value stays; every other key of
//     that property, nested ones included, deep-equal). A top-level enum schema is still 'changed'.
//   - symbolChange: a MEMBER of an interface or object type whose type is a union of string literals may gain literals
//     (every old literal stays; the member's name, optionality and every other union member identical). A union type alias of
//     its own is still 'changed'.
import { isDeepStrictEqual } from 'node:util';
import ts from 'typescript';

const isObject = v => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * Deep-equal, except that an `enum` array may have gained values: every old value is still in the new one. Used on one
 * PROPERTY's schema (step FV's one widening); everything else about the property must be deep-equal.
 */
function sameOrEnumGrown(a, b) {
  if (isDeepStrictEqual(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => sameOrEnumGrown(x, b[i]));
  if (!isObject(a) || !isObject(b)) return false;
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of keys) {
    if (!(k in a) || !(k in b)) return false;
    if (k === 'enum' && Array.isArray(a[k]) && Array.isArray(b[k])) {
      if (!a[k].every(v => b[k].some(w => isDeepStrictEqual(v, w)))) return false;
    } else if (!sameOrEnumGrown(a[k], b[k])) return false;
  }
  return true;
}

/** @returns {string | null} */
export function schemaChange(old, now) {
  if (isDeepStrictEqual(old, now)) return null;
  const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
  if (!isObj(old) || !isObj(now) || !isObj(old.properties) || !isObj(now.properties)) return 'changed';
  for (const key of new Set([...Object.keys(old), ...Object.keys(now)])) {
    if (key === 'properties') continue;
    if (!isDeepStrictEqual(old[key], now[key])) return key === 'required' ? 'its required list changed' : `its ${key} changed`;
  }
  for (const [name, prop] of Object.entries(old.properties)) {
    if (!(name in now.properties)) return `property ${name} is gone`;
    if (!isDeepStrictEqual(prop, now.properties[name]) && !sameOrEnumGrown(prop, now.properties[name])) return `property ${name} changed`;
  }
  const required = new Set(Array.isArray(now.required) ? now.required : []);
  for (const name of Object.keys(now.properties)) {
    if (!(name in old.properties) && required.has(name)) return `new property ${name} is required`;   // unreachable while `required` is compared; kept as the rule's own words
  }
  return null;
}

/** The members of `export interface X { ... }` or `export type X = { ... }` by name -> { text, optional }, else null. */
function membersOf(text) {
  const sf = ts.createSourceFile('symbol.ts', text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  if (sf.statements.length !== 1) return null;
  const st = sf.statements[0];
  let list = null, head = '';
  if (ts.isInterfaceDeclaration(st)) {
    list = st.members;
    head = text.slice(0, st.members.pos);
  } else if (ts.isTypeAliasDeclaration(st) && ts.isTypeLiteralNode(st.type)) {
    list = st.type.members;
    head = text.slice(0, st.type.members.pos);
  }
  if (!list) return null;
  const members = new Map();
  for (const m of list) {
    const name = m.name ? m.name.getText(sf) : `(${ts.SyntaxKind[m.kind]} ${m.pos})`;
    if (members.has(name)) return null;
    members.set(name, { text: m.getText(sf).replace(/[;,]\s*$/, ''), optional: !!m.questionToken, union: literalUnion(m, sf) });   // the last member may end without ';'
  }
  return { head: head.replace(/\s+/g, ' ').trim(), members };
}

/**
 * A property signature whose type is a union holding string literals: { head: the member's text with the type taken out,
 * literals: the string literals, others: the text of every other union member }, else null. (Step FV's one widening.)
 */
function literalUnion(m, sf) {
  if (!ts.isPropertySignature(m) || !m.type || !ts.isUnionTypeNode(m.type)) return null;
  const literals = [], others = [];
  for (const t of m.type.types) {
    if (ts.isLiteralTypeNode(t) && ts.isStringLiteral(t.literal)) literals.push(t.literal.text);
    else others.push(t.getText(sf));
  }
  if (!literals.length) return null;
  const full = m.getText(sf);
  const at = m.type.getStart(sf) - m.getStart(sf);
  return { head: full.slice(0, at), tail: full.slice(at + m.type.getWidth(sf)), literals, others: others.sort() };
}

/** A member whose union of string literals only gained literals: same name, optionality, head and tail, same other members. */
function literalsGrown(a, b) {
  const x = a.union, y = b.union;
  if (!x || !y || a.optional !== b.optional || x.head !== y.head || x.tail !== y.tail) return false;
  if (x.others.length !== y.others.length || x.others.some((t, i) => t !== y.others[i])) return false;
  return x.literals.every(l => y.literals.includes(l));
}

/** @returns {string | null} */
export function symbolChange(old, now) {
  if (old === now) return null;
  const a = membersOf(old), b = membersOf(now);
  if (!a || !b || a.head !== b.head) return 'changed';
  for (const [name, m] of a.members) {
    const n = b.members.get(name);
    if (!n) return `member ${name} is gone`;
    if (n.text !== m.text && !literalsGrown(m, n)) return `member ${name} changed`;
  }
  for (const [name, n] of b.members) {
    if (!a.members.has(name) && !n.optional) return `new member ${name} is not optional`;
  }
  return null;
}
