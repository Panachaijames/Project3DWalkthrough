// Furniture boxes: one unit box per piece, its materials, its placement and the colliders sync (DESIGN.md 12, 13;
// furniture_boxes.js "the boxes", place, sync). Owner: builder C; step BE: the viewer step BE1.
//   Boxes   a unit box (1 m each way, base at y = 0) scaled to w x height x d and turned by rot, at (x, modelLevel + z0, -y)
//           in its floor's group (the Build settings move the group, so the box follows); named 'furn:<kind>:<id>'; in its
//           floor's 'late' list (it appears at the end of the build replay, like the floor plates).
//   Faces   MeshStandardMaterial(roughness 0.85, FrontSide, polygonOffset 1 / 1): single-sided, so Walk's rays from inside a
//           box meet none of its faces and a player whose eye is inside one walks out; a little behind their outline, so the
//           thin darker edges (colour x 0.4) are never eaten by them. No bounds tree (12 triangles).
//   Walk    a box is in its floor's colliders only while it stops you (stopsWalk); the arrays are the very ones Walk uses.
//   Deleted a deleted box (docs/boxes/DESIGN.md 2.4, 2.7) keeps its mesh: it is hidden, never a collider, and out of its
//           floor's 'late' list, so the build replay's fade never shows it (setRemoved, syncKind).
//   Step BE (BE-9.1): every box is placed from its derived piece (`e`: its kind, place and floor now); one unit geometry and
//           outline for every box, the module's (boxKit), so a box added in the visit allocates nothing on the GPU; a re-kind
//           gives the mesh its new kind's two materials (setKindOf); a new floor moves it to that floor's group, 'late'
//           list and colliders (setFloorOf); an added box that goes leaves every list (dropBox). A kind's colour change
//           recolours its two materials in place (paintKind).
//   Step FV1 (FV-2.6): a box that shows a model wears the model layer's two unseen materials (its `veil`): one function,
//           dress, gives a box its face and edge, the kind's or the veil's, so a re-kind goes through it too.
import { BoxGeometry, Color, EdgesGeometry, FrontSide, LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial } from 'three';
import type { FloorRecord, ViewerContext } from '../contracts';
import type { ItemState, KindState } from './types';

const D2R = Math.PI / 180;

/** The shared geometries of every box (made once per viewer, disposed with it). */
export interface BoxKit { unit: BoxGeometry; outline: EdgesGeometry }

export function makeBoxKit(ctx: ViewerContext): BoxKit {
  const unit = ctx.disposer.track(new BoxGeometry(1, 1, 1).translate(0, 0.5, 0));
  const outline = ctx.disposer.track(new EdgesGeometry(unit));
  return { unit, outline };
}

/** The kind's two materials (made once per kind: an added kind's when it first appears). */
export function makeKindLook(ctx: ViewerContext, k: KindState): void {
  if (k.face && k.edge) return;
  k.face = ctx.disposer.track(new MeshStandardMaterial({
    color: k.colour, roughness: 0.85, side: FrontSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1,
  }));
  k.edge = ctx.disposer.track(new LineBasicMaterial({ color: new Color(k.colour).multiplyScalar(0.4) }));
}

/** A kind's colour on its two materials (a recolour: the face takes it, the edge 0.4 of it). */
export function paintKind(k: KindState): void {
  k.face?.color.set(k.colour);
  k.edge?.color.set(k.colour).multiplyScalar(0.4);
}

/**
 * The box of one piece (not placed yet): a mesh of the kit's unit box with the kind's materials and its outline, in its
 * floor group and 'late' list; the item is pushed to its kind's `items`.
 */
export function makeBox(kit: BoxKit, item: Omit<ItemState, 'mesh' | 'z0mm'>): ItemState {
  const k = item.kind, e = item.e;
  const m = new Mesh(kit.unit, k.face);
  m.name = `furn:${k.key}:${e.id}`;
  m.rotation.y = e.rot * D2R;
  m.add(new LineSegments(kit.outline, k.edge));
  m.userData = { id: e.id, kind: k.key, family: e.family, floor: e.floor, size: [] };
  const made: ItemState = { ...item, mesh: m, z0mm: 0 };
  k.items.push(made);
  item.fl.group.add(m);
  if (!item.removed) item.fl.late.push(m);
  return made;
}

/** Position, size and matrices of one box from its derived piece; z0mm is its resolved underside (mm). */
export function placeBox(p: ItemState, z0mm: number): void {
  const { e, mesh } = p, h = p.kind.height / 1000;
  p.z0mm = z0mm;
  mesh.rotation.y = e.rot * D2R;
  mesh.position.set(e.x, p.fl.modelLevel + z0mm / 1000, -e.y);    // plan (x, y) -> three.js (x, z = -y)
  mesh.scale.set(e.w, h, e.d);
  mesh.userData.size = [e.w, e.d, h];
  mesh.updateWorldMatrix(true, true);                              // Walk and the hover label may raycast before the next frame
}

/** The box takes another kind: out of the old kind's items into the new one's, the new kind's materials and name. */
export function setKindOf(p: ItemState, k: KindState): void {
  if (p.kind === k) return;
  const old = p.kind.items, i = old.indexOf(p);
  if (i >= 0) old.splice(i, 1);
  k.items.push(p);
  p.kind = k;
  dress(p);
  p.mesh.name = `furn:${k.key}:${p.e.id}`;
  p.mesh.userData.kind = k.key;
}

/** The box's face and its outline (children[0]): its veil's while it shows a model (FV-2.6), else its kind's. */
export function dress(p: ItemState): void {
  p.mesh.material = p.veil?.face ?? p.kind.face!;
  const line = p.mesh.children[0];
  if (line instanceof LineSegments) line.material = p.veil?.edge ?? p.kind.edge!;
}

/** The box moves to another floor: that floor's group, 'late' list (while not deleted) and colliders (syncKind adds it). */
export function setFloorOf(p: ItemState, fl: FloorRecord): void {
  if (p.fl === fl) return;
  const old = p.fl;
  old.group.remove(p.mesh);
  for (const list of [old.late, old.colliders] as unknown[][]) { const i = list.indexOf(p.mesh); if (i >= 0) list.splice(i, 1); }
  fl.group.add(p.mesh);
  if (!p.removed) fl.late.push(p.mesh);
  p.fl = fl;
  p.mesh.userData.floor = fl.key;
}

/** An added box that goes (deleted, or undone): out of its floor's group, 'late' list and colliders, out of its kind. */
export function dropBox(p: ItemState): void {
  const fl = p.fl;
  fl.group.remove(p.mesh);
  for (const list of [fl.late, fl.colliders] as unknown[][]) { const i = list.indexOf(p.mesh); if (i >= 0) list.splice(i, 1); }
  const i = p.kind.items.indexOf(p);
  if (i >= 0) p.kind.items.splice(i, 1);
  p.mesh.removeFromParent();
}

/**
 * The kind's show tick on its boxes (a deleted box is never shown), and each box in or out of its floor's colliders as
 * `stops` says. `replay`: the build replay is running and owns the visibility of the late objects, so only a deleted box
 * is hidden here; the replay's closing apply() shows the rest (docs/boxes/DESIGN.md 2.7).
 */
export function syncKind(k: KindState, stops: (p: ItemState) => boolean, replay = false): void {
  for (const p of k.items) {
    const col = p.fl.colliders, i = col.indexOf(p.mesh), want = stops(p);
    if (p.removed) p.mesh.visible = false;
    else if (!replay) p.mesh.visible = k.visible;
    if (want && i < 0) col.push(p.mesh);
    else if (!want && i >= 0) col.splice(i, 1);
  }
}

/**
 * Marks a piece deleted or back (docs/boxes/DESIGN.md 2.7): a deleted box leaves its floor's 'late' list (the replay fades
 * in whatever is in it), a restored one is pushed back. syncKind then hides or shows it and takes it out of the colliders.
 */
export function setRemoved(p: ItemState, on: boolean): void {
  p.removed = on;
  const late = p.fl.late, i = late.indexOf(p.mesh);
  if (on && i >= 0) late.splice(i, 1);
  else if (!on && i < 0) late.push(p.mesh);
}

/**
 * A kind whose every box is deleted has no mesh left in a 'late' list, so a replay that was fading when the last one went
 * never gives its two materials their own look back: apply() does (they are opaque, as makeKindLook made them).
 */
export function restoreLook(k: KindState): void {
  if (k.items.some(p => !p.removed)) return;
  for (const m of [k.face, k.edge]) {
    if (!m) continue;
    m.opacity = 1;
    if (m.transparent) { m.transparent = false; m.needsUpdate = true; }
  }
}
