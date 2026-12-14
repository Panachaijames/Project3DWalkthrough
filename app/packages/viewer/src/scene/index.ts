// installScene: the scene module of step FV (docs/fv/FV-DESIGN.md FV-3.5, FV-4, FV-5). Owner: FV2 (the main session, from
// 14 Dec 2026; the tracer of the scaffold FV0 answered null). Installed by viewer.ts after the models, before the replay.
//   Written so far: the wall looks (looks.ts, FV-4), saved views (views.ts, FV-5) and presentation mode (present.ts, FV-5).
//   Not yet: finishes, light, light fittings (FV-3): the record's finishes, light and lightKindEdits are carried through
//   as the host gave them (getSceneEdits gives them back), so nothing of theirs is lost before they are written.
//   Staff edit (options.editBoxes, the staff switch for every edit); clients see. Scene edits are not on the furniture's
//   undo stack. Each staff edit is one `scenechange` with every scene edit; setEdits (the host's) sends none, so a host
//   that saves on the event and sets what was saved cannot loop. The scene module is the one emitter of `scenechange` and
//   `presentchange` (on ctx.events directly: no bus event of its own).
import type { InstallScene, SceneApi, SceneEdits, ViewPose } from '../contracts';
import { looksOf } from '../model/looks';
import { SCENE_CSS } from './css';
import { createLooks } from './looks';
import { createPresent } from './present';
import { createViews, viewsOf, type ViewsPart } from './views';

const plain = <T>(v: T): T => JSON.parse(JSON.stringify(v)) as T;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** The members not written yet (FV-3), carried as given: a plain copy when it is an object, else absent. */
function carried(e: Partial<Record<'finishes' | 'light' | 'lightKindEdits', unknown>> | null | undefined): Pick<SceneEdits, 'finishes' | 'light' | 'lightKindEdits'> {
  const out: Pick<SceneEdits, 'finishes' | 'light' | 'lightKindEdits'> = {};
  if (!e) return out;
  if (isObj(e.finishes)) out.finishes = plain(e.finishes) as unknown as SceneEdits['finishes'];
  if (isObj(e.light)) out.light = plain(e.light) as unknown as SceneEdits['light'];
  if (isObj(e.lightKindEdits) && Object.keys(e.lightKindEdits).length) out.lightKindEdits = plain(e.lightKindEdits) as SceneEdits['lightKindEdits'];
  return out;
}

export const installScene: InstallScene = ctx => {
  ctx.ui.addStyle(SCENE_CSS);
  const staff = ctx.options.editBoxes === true;
  const floors = new Set(ctx.floors.map(f => f.key));
  let rest = carried(ctx.project);

  function edits(): SceneEdits {
    const out: SceneEdits = {};
    const l = looks.get();
    if (Object.keys(l).length) out.looks = l;
    Object.assign(out, plain(rest));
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
  looks.set(looksOf(ctx.project.looks));
  views.set(viewsOf(ctx.project.views, floors));

  const api: SceneApi = {
    edits,
    setEdits(e: SceneEdits) {
      const s = isObj(e) ? e : {};
      looks.set(looksOf(s.looks));
      views.set(viewsOf(s.views, floors));
      rest = carried(s);
    },
    view: () => (ctx.modes.view ? ctx.modes.view() : null),
    goToView: (v: ViewPose) => (ctx.modes.goToView ? ctx.modes.goToView(v) !== null : false),
    present: (on: boolean) => present.set(on),
    get presenting() { return present.on; },
  };
  return api;
};
