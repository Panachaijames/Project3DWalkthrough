// The light (step FV2, docs/fv/FV-DESIGN.md FV-3.6): As built, Daylight, Night. Owner: FV2 (the main session, 14 Dec 2026).
//   As built  (no `light`) core/context.ts's hemisphere light and sun at (-20, 40, 15), exactly: everything this module
//             changed is put back (colours, intensities, the sun's place and target, the background, no image light, no
//             shadows, the night lamps out of the scene), so a version without the member draws as before.
//   Daylight  RoomEnvironment image light (three's addon) at a low strength, the hemisphere dimmed, the sun from the drawing's
//             north and the hour: azimuth 90 degrees at 6:00 through 180 (south) at noon to 270 at 18:00, height
//             75 x sin(pi (h - 6) / 12) degrees (a fixed path: no latitude or date), warmer and weaker when low. Shadows
//             (the tick): the sun's 2,048 map fitted to the shown floors; opaque meshes cast and receive, the finish
//             overlays receive; turning them on or off recompiles the materials once.
//   Night     a dark sky, the hemisphere low and blue, no sun or image light; a fixed pool of 4 point lights (made at the
//             first night, so As built and Daylight never carry them) moved every 10 frames to the lamp spots nearest the eye
//             (Walk, Ghost) or the orbit target. The spots: the rooms' key points 0.3 m under their ceiling (or the wall
//             height) from the finish surfaces; with none, one lamp goes with the camera. When the model has light fittings
//             (FV-3.7, fittings.ts) the fittings of the shown kinds are the spots instead; they glow in every mode and never
//             cast shadows (userData.fittings). The spots are worked out again when fittings.ts says they moved (refresh)
//             and on Build settings.
//   The values are set by eye (FV-3.6): the owner looks once on the laptop.
import {
  Box3, Color, PCFShadowMap, PMREMGenerator, PointLight, Vector3,
  type DirectionalLight, type HemisphereLight, type Material, type Mesh, type Object3D, type Texture, type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import type { FinishRoom, LightSetting, ViewerContext } from '../contracts';
import type { FittingSpot } from './fittings';

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

export const DAY = {
  hemi: 0.85, env: 0.35, sunHigh: 2.4, sunLow: 0.9,
  sunWarm: new Color(0xffc48a), sunWhite: new Color(0xfff6ea),
  shadowSize: 2048, shadowBias: -0.0004, shadowNormalBias: 0.02, shadowRadius: 3,
} as const;
export const NIGHT = {
  sky: new Color(0x141a26), hemi: 0.3, hemiSky: new Color(0x8796b8), hemiGround: new Color(0x26262c),
  lamps: 4, lampColour: 0xffd6a0, lampIntensity: 8, lampReach: 9, lampBelowCeiling: 0.3, everyFrames: 10,
} as const;

/**
 * The record's `light`, read leniently: null unless the mode is 'day' or 'night'; `north` into [0, 360), `hour` into
 * 6 - 18 by quarters (12 when odd), `shadows` only when true. Members in the contract's order.
 */
export function lightOf(raw: unknown): LightSetting | null {
  if (!isObj(raw) || (raw.mode !== 'day' && raw.mode !== 'night')) return null;
  const n = num(raw.north) ? ((raw.north % 360) + 360) % 360 : 0;
  const north = n >= 360 ? 0 : n;
  const hour = num(raw.hour) ? Math.min(18, Math.max(6, Math.round(raw.hour * 4) / 4)) : 12;
  const out: LightSetting = { mode: raw.mode, north, hour };
  if (raw.shadows === true) out.shadows = true;
  return out;
}

/** The sun's azimuth (degrees from north, clockwise) and height (degrees above the horizon) at an hour (FV-3.6). */
export function sunAt(hour: number): { azimuth: number; height: number } {
  const h = Math.min(18, Math.max(6, hour));
  return { azimuth: 90 + 15 * (h - 6), height: 75 * Math.sin(Math.PI * (h - 6) / 12) };
}

/**
 * The direction towards the sun in three's frame (x = the model's x, y up, z = -the model's y), unit length. `north`: the
 * compass bearing of the drawing's up, so a bearing B lies (B - north) clockwise from the drawing's up.
 */
export function sunDirection(north: number, hour: number): Vector3 {
  const { azimuth, height } = sunAt(hour);
  const t = (azimuth - north) * Math.PI / 180, e = height * Math.PI / 180;
  const mx = Math.sin(t) * Math.cos(e), my = Math.cos(t) * Math.cos(e);
  return new Vector3(mx, Math.sin(e), -my).normalize();
}

export interface LightPart {
  set(l: LightSetting | null): void;
  get(): LightSetting | null;
  /** The loop's 'sync' hook: the night lamps follow the eye (every 10 frames), new meshes join the shadows. */
  tick(): void;
  /** The lamp spots moved (the fittings' ticks or heights): worked out again, and the lamps placed at once at night. */
  refresh(): void;
}

interface Saved {
  background: unknown; environment: Texture | null; environmentIntensity: number;
  hemi: { color: Color; ground: Color; intensity: number } | null;
  sun: { color: Color; intensity: number; position: Vector3; target: Vector3 } | null;
}

/** A spot for a night lamp: model frame x, y and the height above its floor's level. */
type Spot = FittingSpot;

/** `fittings` the light fittings' spots (null: the model has none, so the rooms' spots). */
export function createLight(ctx: ViewerContext, rooms: () => readonly FinishRoom[], fittings: () => Spot[] | null = () => null): LightPart {
  const scene = ctx.scene;
  const hemi = (scene.children.find(o => (o as HemisphereLight).isHemisphereLight) as HemisphereLight | undefined) ?? null;
  const sun = (scene.children.find(o => (o as DirectionalLight).isDirectionalLight) as DirectionalLight | undefined) ?? null;
  const saved: Saved = {
    background: scene.background instanceof Color ? scene.background.clone() : scene.background,
    environment: scene.environment, environmentIntensity: scene.environmentIntensity,
    hemi: hemi ? { color: hemi.color.clone(), ground: hemi.groundColor.clone(), intensity: hemi.intensity } : null,
    sun: sun ? { color: sun.color.clone(), intensity: sun.intensity, position: sun.position.clone(), target: sun.target.position.clone() } : null,
  };
  let setting: LightSetting | null = null;
  // the image light's render target is kept whole: disposing only its texture leaves it on the GPU (FV7 fault 1)
  let envTarget: WebGLRenderTarget | null = null, envTried = false;
  let lamps: PointLight[] | null = null;
  let frames = 0;
  const flagged = new Set<Mesh>();

  function restore(): void {
    scene.background = saved.background instanceof Color ? saved.background.clone() : (saved.background as typeof scene.background);
    scene.environment = saved.environment;
    scene.environmentIntensity = saved.environmentIntensity;
    if (hemi && saved.hemi) { hemi.color.copy(saved.hemi.color); hemi.groundColor.copy(saved.hemi.ground); hemi.intensity = saved.hemi.intensity; }
    if (sun && saved.sun) {
      sun.color.copy(saved.sun.color);
      sun.intensity = saved.sun.intensity;
      sun.position.copy(saved.sun.position);
      sun.target.position.copy(saved.sun.target);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
    }
    shadows(false);
    if (lamps) for (const l of lamps) l.visible = false;
  }

  function environment(): Texture | null {
    if (envTried) return envTarget?.texture ?? null;
    envTried = true;
    try {
      const pmrem = new PMREMGenerator(ctx.renderer);
      const room = new RoomEnvironment();
      envTarget = pmrem.fromScene(room, 0.04);
      room.dispose();
      pmrem.dispose();
    } catch { envTarget = null; }                             // a stub renderer (tests): no image light
    return envTarget?.texture ?? null;
  }

  /** The shown floors' bounds (world), or null. */
  function shownBounds(): Box3 | null {
    const box = new Box3(), part = new Box3();
    for (const f of ctx.floors) {
      if (!f.group.visible) continue;
      part.setFromObject(f.group);
      if (!part.isEmpty()) box.union(part);
    }
    return box.isEmpty() ? null : box;
  }

  function placeSun(l: LightSetting): void {
    if (!sun) return;
    const dir = sunDirection(l.north, l.hour);
    const box = shownBounds();
    const centre = box ? box.getCenter(new Vector3()) : new Vector3();
    const radius = box ? Math.max(1, box.getSize(new Vector3()).length() / 2) : 50;
    const lift = Math.max(0, Math.sin(sunAt(l.hour).height * Math.PI / 180));
    sun.color.copy(DAY.sunWarm).lerp(DAY.sunWhite, Math.min(1, lift * 1.6));
    sun.intensity = DAY.sunLow + (DAY.sunHigh - DAY.sunLow) * lift;
    sun.position.copy(centre).addScaledVector(dir, radius + 20);
    sun.target.position.copy(centre);
    sun.updateMatrixWorld();
    sun.target.updateMatrixWorld();
    const cam = sun.shadow.camera;
    cam.left = -radius; cam.right = radius; cam.top = radius; cam.bottom = -radius;
    cam.near = 0.5; cam.far = 2 * radius + 40;
    cam.updateProjectionMatrix();
  }

  const opaque = (m: Material | Material[]): boolean =>
    (Array.isArray(m) ? m : [m]).every(x => x.visible !== false && !x.transparent && (x.opacity ?? 1) >= 1);
  function flag(on: boolean): void {
    if (!on) {
      for (const m of flagged) { m.castShadow = false; m.receiveShadow = false; }
      flagged.clear();
      return;
    }
    scene.traverse((o: Object3D) => {
      const m = o as Mesh;
      if (!m.isMesh || flagged.has(m) || m.userData.fittings) return;
      const overlay = typeof m.userData.finishes === 'string';
      const solid = opaque(m.material);
      if (!solid) return;
      m.castShadow = !overlay;
      m.receiveShadow = true;
      flagged.add(m);
    });
  }
  function recompile(): void {
    scene.traverse((o: Object3D) => {
      const m = o as Mesh;
      if (!m.isMesh || !m.material) return;
      for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat.needsUpdate = true;
    });
  }
  let shadowsOn = false;
  function shadows(on: boolean): void {
    if (on === shadowsOn) { if (on) flag(true); return; }
    shadowsOn = on;
    const map = (ctx.renderer as Partial<WebGLRenderer>).shadowMap;
    if (map) { map.enabled = on; map.type = PCFShadowMap; }
    if (sun) {
      sun.castShadow = on;
      if (on) {
        sun.shadow.mapSize.set(DAY.shadowSize, DAY.shadowSize);
        sun.shadow.bias = DAY.shadowBias;
        sun.shadow.normalBias = DAY.shadowNormalBias;
        sun.shadow.radius = DAY.shadowRadius;
      } else if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    }
    flag(on);
    recompile();
  }

  // ---- night
  function spots(): Spot[] {
    const fit = fittings();
    if (fit) return fit;
    const out: Spot[] = [];
    const off = ctx.model.offset;
    for (const r of rooms()) {
      const f = ctx.floorByKey.get(r.floor);
      if (!f) continue;
      const top = r.ceilingZ ?? f.wallHeight;
      out.push({ floor: r.floor, x: r.at[0] - off[0], y: r.at[1] - off[1], z: Math.max(0.5, top - NIGHT.lampBelowCeiling) });
    }
    return out;
  }
  let spotList: Spot[] | null = null;
  function placeLamps(): void {
    if (!lamps) return;
    const eye = new Vector3();
    if ((ctx.modes?.mode ?? 'orbit') === 'orbit') eye.copy(ctx.controls.target); else ctx.camera.getWorldPosition(eye);
    spotList ??= spots();
    const near: { d: number; p: Vector3 }[] = [];
    for (const s of spotList) {
      const f = ctx.floorByKey.get(s.floor);
      if (!f || !f.group.visible) continue;
      const p = new Vector3(s.x, f.modelLevel + s.z + f.group.position.y, -s.y);
      near.push({ d: p.distanceToSquared(eye), p });
    }
    near.sort((a, b) => a.d - b.d);
    lamps.forEach((l, i) => {
      const s = near[i];
      if (s) { l.position.copy(s.p); l.intensity = NIGHT.lampIntensity; }
      else if (i === 0 && !near.length) { ctx.camera.getWorldPosition(l.position); l.intensity = NIGHT.lampIntensity; }
      else l.intensity = 0;
      l.updateMatrixWorld();
    });
  }

  function apply(): void {
    if (!setting) { restore(); return; }
    if (setting.mode === 'day') {
      scene.background = saved.background instanceof Color ? saved.background.clone() : (saved.background as typeof scene.background);
      scene.environment = environment();
      scene.environmentIntensity = DAY.env;
      if (hemi && saved.hemi) { hemi.color.copy(saved.hemi.color); hemi.groundColor.copy(saved.hemi.ground); hemi.intensity = DAY.hemi; }
      placeSun(setting);
      shadows(setting.shadows === true);
      if (lamps) for (const l of lamps) l.visible = false;
      return;
    }
    scene.background = NIGHT.sky.clone();
    scene.environment = null;
    scene.environmentIntensity = saved.environmentIntensity;
    if (hemi) { hemi.color.copy(NIGHT.hemiSky); hemi.groundColor.copy(NIGHT.hemiGround); hemi.intensity = NIGHT.hemi; }
    if (sun && saved.sun) {                                    // out, but kept in the lights (no recompile)
      sun.intensity = 0;
      sun.position.copy(saved.sun.position);
      sun.target.position.copy(saved.sun.target);
      sun.updateMatrixWorld();
      sun.target.updateMatrixWorld();
    }
    shadows(false);
    if (!lamps) {
      lamps = [];
      for (let i = 0; i < NIGHT.lamps; i++) {
        const l = new PointLight(NIGHT.lampColour, 0, NIGHT.lampReach, 2);
        l.name = `night lamp ${i + 1}`;
        lamps.push(l);
        scene.add(l);
      }
    }
    for (const l of lamps) l.visible = true;
    frames = 0;
    placeLamps();
  }

  ctx.disposer.add(ctx.bus.on('floorMode', () => {
    if (setting?.mode === 'day') placeSun(setting);
    else if (setting?.mode === 'night') placeLamps();
  }));
  ctx.disposer.add(ctx.bus.on('settings', () => {
    spotList = null;
    if (setting?.mode === 'day') placeSun(setting);
    else if (setting?.mode === 'night') placeLamps();
  }));
  ctx.disposer.add(() => {
    if (sun?.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
    if (lamps) for (const l of lamps) { scene.remove(l); l.dispose(); }
    lamps = null;
    envTarget?.dispose();
    envTarget = null;
  });

  return {
    set(next) { setting = next; apply(); },
    get: () => setting,
    refresh() {
      spotList = null;
      if (setting?.mode === 'night') placeLamps();
    },
    tick() {
      if (!setting) return;
      frames++;
      if (setting.mode === 'night' && frames % NIGHT.everyFrames === 0) placeLamps();
      else if (setting.mode === 'day' && setting.shadows && frames % 60 === 0) flag(true);   // models and boxes that came later
    },
  };
}
