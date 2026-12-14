// The wall looks' groups (step FV, docs/fv/FV-DESIGN.md FV-4): a colour per kind of structure. Pure (no three.js), read by
// core/build.ts (which vertices of a merged mesh are which group) and the scene module (scene/looks.ts). Owner: FV2.
//   walls = wall, sill, parapet, low, builtin; glass = glass, pane; columns = column, post, mullion; lintels = lintel;
//   slabs = slab, deck; railings = railing, balustrade; stairs = step, tread, landing. `single` (a check cue) and `ceiling`
//   (a finish) are in no group.
// The API checks the same seven groups and colours (services/api/walkthrough_api/fv_scene.py).
import type { LookGroup, Looks, PartKind } from '../contracts';

/** The seven groups, in the legend's order (and the record's). */
export const LOOK_GROUPS: readonly LookGroup[] = ['walls', 'glass', 'columns', 'lintels', 'slabs', 'railings', 'stairs'];

/** The legend's words for each group. */
export const LOOK_LABELS: Readonly<Record<LookGroup, string>> = {
  walls: 'Walls', glass: 'Glass', columns: 'Columns', lintels: 'Lintels', slabs: 'Floors', railings: 'Railings', stairs: 'Stairs',
};

const GROUP_OF: Readonly<Partial<Record<PartKind, LookGroup>>> = {
  wall: 'walls', sill: 'walls', parapet: 'walls', low: 'walls', builtin: 'walls',
  glass: 'glass', pane: 'glass',
  column: 'columns', post: 'columns', mullion: 'columns',
  lintel: 'lintels',
  slab: 'slabs', deck: 'slabs',
  railing: 'railings', balustrade: 'railings',
  step: 'stairs', tread: 'stairs', landing: 'stairs',
};

/** The group of a part kind, or null (single, ceiling, a kind this table does not know). */
export const lookGroupOf = (kind: string): LookGroup | null =>
  Object.prototype.hasOwnProperty.call(GROUP_OF, kind) ? GROUP_OF[kind as PartKind]! : null;

/** A group's index in LOOK_GROUPS (core/build.ts writes these into a mesh's look runs), or -1. */
export const lookIndexOf = (kind: string): number => {
  const g = lookGroupOf(kind);
  return g === null ? -1 : LOOK_GROUPS.indexOf(g);
};

/** The selection colour: no look may take it (as no furniture kind may). */
export const LOOK_MAGENTA = '#ff2bd6';

/** '#rrggbb' in lower case, not the selection colour. */
export const isLookColour = (v: unknown): v is string =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/.test(v) && v !== LOOK_MAGENTA;

/** Looks read leniently (the record, the host, the offline file): the seven groups in order, odd entries dropped. */
export function looksOf(v: unknown): Looks {
  const out: Looks = {};
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return out;
  const o = v as Record<string, unknown>;
  for (const g of LOOK_GROUPS) {
    if (Object.prototype.hasOwnProperty.call(o, g) && isLookColour(o[g])) out[g] = o[g];
  }
  return out;
}

/**
 * The key of a mesh's look runs (mesh.userData[LOOK_RUNS]): an Int32Array of triples (group index, first vertex, vertex
 * count), one per run of consecutive parts of one group, in the merged vertex order; a group index -1 for parts in no group.
 * Written by core/build.ts for every merged mesh of parts (not the slabs' plates: one mesh per slab part, group 'slabs').
 */
export const LOOK_RUNS = 'wtvLookRuns';

/** Coalesces per-part (group index, vertex count) into runs: consecutive parts of one group make one run. */
export function lookRuns(groups: readonly number[], counts: readonly number[]): Int32Array {
  const out: number[] = [];
  let start = 0;
  for (let k = 0; k < groups.length; k++) {
    const g = groups[k]!, n = counts[k]!;
    const last = out.length - 3;
    if (last >= 0 && out[last] === g && out[last + 1]! + out[last + 2]! === start) out[last + 2] = out[last + 2]! + n;
    else out.push(g, start, n);
    start += n;
  }
  return Int32Array.from(out);
}
