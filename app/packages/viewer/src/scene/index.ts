// installScene: the scene module of step FV (docs/fv/FV-DESIGN.md FV-3.5, FV-3.6, FV-4, FV-5). Owner: FV2 (the main session,
// from 14 Dec 2026; the tracer of the scaffold FV0 answered null). Installed by viewer.ts after the models, before the replay.
//   Written: the wall looks (looks.ts, FV-4), saved views (views.ts, FV-5), presentation mode (present.ts, FV-5), the
//   finishes per room (finishes.ts with match.ts, FV-3.5), the light (light.ts, FV-3.6) and the light fittings
//   (fittings.ts, FV-3.7: drawn, the legend, the kinds' edits; the night lamps' spots).
//   Staff edit (options.editBoxes, the staff switch for every edit); clients see. Scene edits are not on the furniture's
//   undo stack. Each staff edit in the viewer (looks, views, light kinds) is one `scenechange` with every scene edit; setEdits (the
//   host's) sends none, so a host that saves on the event and sets what was saved cannot loop. Finishes and light are
//   chosen in the staff app's panels and come in through setEdits only; the viewer's part of them is the room pick
//   (`roompick`). The scene module is the one emitter of `scenechange`, `presentchange` and `roompick` (on ctx.events
//   directly: no bus event of its own).
//   Beyond SceneApi (SceneModule, viewer.ts's): setLibrary (the library's finishes and name rules changed) and tick (the
//   loop's 'sync' hook: the night lamps, the shadows' late meshes).
import type { SceneApi, SceneEdits, ViewerContext, ViewerLibrary, ViewPose } from '../contracts';
import { looksOf } from '../model/looks';
import { SCENE_CSS } from './css';
import { createFinishes, finishesOf } from './finishes';
import { createFittings } from './fittings';
import { createLight, lightOf } from './light';
import { createLooks } from './looks';
import { createPresent } from './present';
import { createViews, viewsOf, type ViewsPart } from './views';

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The scene module as viewer.ts holds it: SceneApi and two seams of its own. */
export interface SceneModule extends SceneApi {
  /** The library changed while the page is open (Viewer.setLibrary): the finishes and the name rules are read again. */
  setLibrary(lib: ViewerLibrary | null): void;
  /** The loop's 'sync' hook (viewer.ts adds it). */
  tick(now: number): void;
}

export const installScene = (ctx: ViewerContext): SceneModule => {
  ctx.ui.addStyle(SCENE_CSS);
  const staff = ctx.options.editBoxes === true;
  const floors = new Set(ctx.floors.map(f => f.key));

  function edits(): SceneEdits {
    const out: SceneEdits = {};
    const l = looks.get();
    if (Object.keys(l).length) out.looks = l;
    const f = finishes.get(), li = light.get();
    if (f) out.finishes = plain(f);
    if (li) out.light = plain(li);
    const k = fittings.get();
    if (Object.keys(k).length) out.lightKindEdits = k;
    const v = views.list();
    if (v.length) out.views = v;
    return out;
  }
  const edited = () => ctx.events.emit('scenechange', { edits: edits() });

  let viewsPart: ViewsPart | null = null;
  const present = createPresent(ctx, () => viewsPart);
  const looks = createLooks(ctx, staff, edited);
  const views = (viewsPart = createViews(ctx, staff, edited, on => present.set(on)));
  views.onChange(() => present.refresh());
  const finishes = createFinishes(ctx, staff);
  const fittings = createFittings(ctx, staff, edited);
  const light = createLight(ctx, () => finishes.rooms, () => fittings.spots());
  fittings.onChange(() => light.refresh());
  fittings.set(ctx.project.lightKindEdits);
  looks.set(looksOf(ctx.project.looks));
  views.set(viewsOf(ctx.project.views, floors));
  finishes.set(finishesOf(ctx.project.finishes));
  light.set(lightOf(ctx.project.light));

  const api: SceneModule = {
    edits,
    setEdits(e: SceneEdits) {
      const s = isObj(e) ? e : {};
      looks.set(looksOf(s.looks));
      views.set(viewsOf(s.views, floors));
      finishes.set(finishesOf(s.finishes));
      light.set(lightOf(s.light));
      fittings.set(s.lightKindEdits);
    },
    view: () => (ctx.modes.view ? ctx.modes.view() : null),
    goToView: (v: ViewPose) => (ctx.modes.goToView ? ctx.modes.goToView(v) !== null : false),
    present: (on: boolean) => present.set(on),
    get presenting() { return present.on; },
    setLibrary(lib: ViewerLibrary | null) { finishes.setLibrary(lib); },
    tick() { light.tick(); },
  };
  return api;
};
