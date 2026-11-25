// The outlines the From 3ds Max panel shows (docs/boxes/BE-DESIGN.md BE-2.9, BE-9.2): FurnitureApi.preview(places) draws
// a dashed magenta outline at each given place (drawing frame), on its floor, so staff see where 3ds Max has each changed or
// new box while the panel is open; null clears them. Owner: the viewer step BE1.
//   One group 'furniture-preview' per floor that has an outline, a child of that floor's group (the Build settings move it
//   with the floor; a hidden floor hides it) and in no 'late' list (the replay's fade never touches it). The outline is the
//   unit box's edges, scaled to w x OUTLINE_H x d and turned by rot, drawn over everything (depthTest off). The geometry
//   and material are made on the first call and disposed with the viewer; no ray meets an outline.
import { BoxGeometry, EdgesGeometry, Group, LineDashedMaterial, LineSegments } from 'three';
import type { BoxOutline, ViewerContext } from '../contracts';

/** The outline's height above its floor (m): the 3ds Max file gives no height for a place. */
export const OUTLINE_H = 0.9;
/** At most this many outlines are drawn (the 2 MiB Send file holds about 7,000 boxes). */
export const MAX_OUTLINES = 2000;

export interface PreviewApi {
  show(places: readonly BoxOutline[] | null): void;
  /** How many outlines are drawn now. */
  count(): number;
}

const D2R = Math.PI / 180;

export function installPreview(ctx: ViewerContext): PreviewApi {
  let geo: EdgesGeometry | null = null, mat: LineDashedMaterial | null = null;
  const groups = new Map<string, Group>();
  const [ox, oy] = ctx.model.offset ?? [0, 0];
  let n = 0;
  function clear(): void {
    for (const g of groups.values()) { g.removeFromParent(); g.clear(); }
    groups.clear();
    n = 0;
  }
  ctx.disposer.add(clear);
  return {
    show(places) {
      clear();
      if (!Array.isArray(places) || !places.length) return;
      if (!geo || !mat) {
        const unit = new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
        geo = ctx.disposer.track(new EdgesGeometry(unit));
        unit.dispose();
        mat = ctx.disposer.track(new LineDashedMaterial({ color: '#ff2bd6', dashSize: 0.08, gapSize: 0.06, depthTest: false, transparent: true }));
        new LineSegments(geo, mat).computeLineDistances();             // once: the dashes are in the unit box's own units
      }
      for (const p of places.slice(0, MAX_OUTLINES)) {
        if (!p || typeof p !== 'object') continue;
        const fl = ctx.floorByKey.get(p.floor);
        const nums = [p.x, p.y, p.rot, p.w, p.d];
        if (!fl || !nums.every(v => typeof v === 'number' && Number.isFinite(v)) || !(p.w > 0 && p.d > 0)) continue;
        let g = groups.get(fl.key);
        if (!g) {
          g = new Group();
          g.name = 'furniture-preview';
          fl.group.add(g);
          groups.set(fl.key, g);
        }
        const line = new LineSegments(geo, mat);
        line.position.set(p.x - ox, fl.modelLevel + 0.005, -(p.y - oy));
        line.rotation.y = p.rot * D2R;
        line.scale.set(p.w, OUTLINE_H, p.d);
        line.renderOrder = 9;
        line.raycast = () => {};                                     // the pick never meets an outline
        line.userData = { preview: true };
        g.add(line);
        n++;
      }
    },
    count: () => n,
  };
}
