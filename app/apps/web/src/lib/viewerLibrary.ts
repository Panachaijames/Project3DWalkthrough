// Step FV (docs/fv/FV-DESIGN.md FV-2.1 items 4 and 6, FV-2.2, FV-2.7, FV-2.8): what the version page gives the viewer and
// says about the models. Pure helpers: no React, no storage.
//   * toViewerLibrary     the API's library index as the viewer reads it (ViewerLibrary): the originals, checks and dates
//                         left out, each copy and texture at its blob address (/api/library/blobs/<sha1>, same origin: the
//                         staff session goes with it)
//   * toViewerPlacements  getPlacements' answer as ViewerProject.placements (piece id -> Placement)
//   * budgetOf            the budget line (FV-2.1 item 6): "Furniture 0.71 M · structure 0.06 M of 2 M triangles", amber
//                         from 1.5 M, red above the limit, the heaviest model named
//   * newFamilyChoice     the family choice an edit just made (for "Use <model> for this family in every project?")
//   * drawingFamily       a family as the drawing writes it, from the family form a choice is keyed by
//   * offlineModelsNote   the Downloads line under "Offline viewer (HTML)" (FV-2.9): how many models the file carries and
//                         their size; above 40 MiB of copies the close-up copies are left out (the API's rule,
//                         services/api walkthrough_api/offline_models.py MODELS_MAX_BYTES), and it says so
// Library texts (model names, families) and drawing texts are untrusted: React text only where they are shown.
import type { FurnitureBudget, FurnitureEdits, LibraryModelView, ModelFiles, Placement, ViewerLibrary } from '@walkthrough/viewer';
import { apiUrl } from '../api/client';
import type { LibraryIndex, Placements } from '../api/generated/types.gen';
import { familyForm } from '../build/settingsEdit';

/** A library file's address (a model copy or a texture; originals are never served). */
export const libraryBlobUrl = (sha1: string): string => apiUrl(`/api/library/blobs/${sha1}`);

/** The library as the viewer reads it; null without one (the viewer then shows boxes only). */
export function toViewerLibrary(index: LibraryIndex | null | undefined): ViewerLibrary | null {
  if (!index) return null;
  return {
    models: index.models.map((m): LibraryModelView => ({
      key: m.key, name: m.name, kind: m.kind, families: [...m.families], origin: m.origin, size: [m.size[0], m.size[1], m.size[2]],
      copies: {
        piece: { url: libraryBlobUrl(m.copies.piece.sha1), triangles: m.copies.piece.triangles, bytes: m.copies.piece.bytes },
        close: { url: libraryBlobUrl(m.copies.close.sha1), triangles: m.copies.close.triangles, bytes: m.copies.close.bytes },
      },
      review: m.review, notes: [...m.notes],
    })),
    materials: index.materials.map(x => ({
      key: x.key, name: x.name, colour: x.colour, roughness: x.roughness,
      ...(x.texture ? { texture: { url: libraryBlobUrl(x.texture.sha1), width: x.texture.width, height: x.texture.height } } : {}),
    })),
    nameRules: index.nameRules.map(r => ({
      words: [...r.words], ...(r.floor ? { floor: r.floor } : {}), ...(r.walls ? { walls: r.walls } : {}), ...(r.ceiling ? { ceiling: r.ceiling } : {}),
    })),
  };
}

/** The block placements of a version's furniture (null: none, e.g. a version built before 9 Nov: "placed by its box"). */
export function toViewerPlacements(p: Placements | null | undefined): Record<string, Placement> | null {
  if (!p) return null;
  const out: Record<string, Placement> = {};
  for (const [id, x] of Object.entries(p.pieces)) {
    out[id] = { x: x.x, y: x.y, turn: x.turn, ...(x.flip ? { flip: x.flip } : {}), ...(x.variant ? { variant: x.variant } : {}) };
  }
  return out;
}

/** Amber from this many triangles (FV-2.1 item 6); red above the budget's own limit. */
export const BUDGET_AMBER = 1_500_000;
export type BudgetLevel = 'ok' | 'amber' | 'red';

/** 712,345 -> '0.71 M'; a whole number of millions without decimals ('2 M'). */
export function millions(n: number): string {
  const m = n / 1_000_000;
  return `${Number.isInteger(m) ? String(m) : (Math.round(m * 100) / 100).toFixed(2)} M`;
}

/**
 * The budget line: its text (amber and red name the heaviest model in it too), its level and the heaviest model's sentence
 * (the line's title).
 */
export function budgetOf(b: FurnitureBudget): { text: string; level: BudgetLevel; heaviest: string | null } {
  const total = b.structure + b.furniture;
  const level: BudgetLevel = total > b.limit ? 'red' : total >= BUDGET_AMBER ? 'amber' : 'ok';
  const heaviest = b.heaviest ? `Heaviest model: ${b.heaviest.name} (${b.heaviest.triangles.toLocaleString('en-GB')} triangles on screen)` : null;
  const named = level !== 'ok' && b.heaviest ? ` · heaviest: ${b.heaviest.name}` : '';
  return { text: `Furniture ${millions(b.furniture)} · structure ${millions(b.structure)} of ${millions(b.limit)} triangles${named}`, level, heaviest };
}

/**
 * The family choice an edit made: a family (its form) whose choice became a library model's key (not 'box') between
 * `before` and `after`; the last such one, or null.
 */
export function newFamilyChoice(before: FurnitureEdits | null, after: FurnitureEdits): { form: string; key: string } | null {
  const was = before?.modelChoices?.families ?? {};
  let found: { form: string; key: string } | null = null;
  for (const [form, key] of Object.entries(after.modelChoices?.families ?? {})) {
    if (key !== 'box' && was[form] !== key) found = { form, key };
  }
  return found;
}

/** The family as the drawing writes it: the first piece's family in this form (the form itself when no piece has it). */
export function drawingFamily(pieces: readonly { family?: string | null }[], form: string): string {
  for (const p of pieces) if (p.family && familyForm(p.family) === form) return p.family;
  return form;
}

/** Whether a library model stands for this family already (its families, in the one family form). */
export const holdsFamily = (families: readonly string[], form: string): boolean => families.some(f => familyForm(f) === form);

/** Above this many bytes of model copies the offline file leaves the close-up copies out (FV-2.9; the API's MODELS_MAX_BYTES). */
export const OFFLINE_MODELS_MAX = 40 * 1024 * 1024;

/** Bytes as the file manager says them: '14.2 MB' (MiB, one decimal, at least 0.1). */
export function megabytes(bytes: number): string {
  return `${Math.max(0.1, Math.round(bytes / 104_857.6) / 10).toFixed(1)} MB`;
}

/**
 * The Downloads line of the offline file (FV-2.9): null when its boxes show no library model; else 'With 3 furniture
 * models (14.2 MB)', and above 40 MiB of copies 'With 9 furniture models (31.0 MB): the close-up copies are left out
 * (over 40 MB)' (the size then without them).
 */
export function offlineModelsNote(f: ModelFiles | null | undefined): string | null {
  if (!f || !(f.models > 0)) return null;
  const n = `${f.models} furniture model${f.models === 1 ? '' : 's'}`;
  const all = f.bytes + f.closeBytes;
  return all > OFFLINE_MODELS_MAX
    ? `With ${n} (${megabytes(f.bytes)}): the close-up copies are left out (over 40 MB)`
    : `With ${n} (${megabytes(all)})`;
}
