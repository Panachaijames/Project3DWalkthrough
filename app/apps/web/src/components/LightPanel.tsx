// Light (step FV, work order M3c; docs/fv/FV-DESIGN.md FV-3.1 item 3, FV-3.6): the panel at the left of the version page's viewer area
// (380 px, over the viewer's own left panel; Esc and × close it), opened by "Light…" beside "Finishes…". It edits the record's `light`
// through the viewer and the saver:
//   * As built / Daylight / Night: As built takes the member away (the PUT then sends null); Daylight and Night start from north 0
//     and 12:00 and keep what was set;
//   * North: a compass card with a needle (a small SVG; the needle is the drawing's up as a bearing from north, so 90 puts the
//     drawing's up to the east), turned by dragging it or by the arrow keys (1 degree, Shift 15 degrees), and a number 0 - 359.99;
//   * Hour (Daylight only): a slider from 6:00 to 18:00 by quarters of an hour, shown as "9:15";
//   * Sun shadows (Daylight only): a tick.
// The viewer follows at once, also while the dial or the slider is dragged (setSceneEdits: no event back); the save is told to the
// saver after about 400 ms of quiet, or at once on release (pointer up, key up, blur, a button or a tick) and when the panel goes.
// The record is read from the viewer at every render, so the panel shows a change made elsewhere after the page's `tick` moves.
import { lightOf, type LightSetting, type SceneEdits, type Viewer } from '@walkthrough/viewer';
import { Moon, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  choiceOf, hourText, LIGHT_TITLE, lightWith, MAX_HOUR, MAX_NORTH, MIN_HOUR, northAt, parseNorth, turnNorth, withMember, type LightChoice,
} from '@/lib/finishesPanel';
import type { HeightsSaver } from '@/lib/useHeightsSaver';
import { cn } from '@/lib/utils';

/** FVR R5-3: as wide as the viewer's own left panel reaches (12 px + its 360 px = 372 px: ui/css.ts .wtv-panel), else a sliver of it shows beside this one. */
export const LIGHT_PANEL_PX = 380;
/** The save is told to the saver after this many ms of quiet while the dial or the slider moves. */
export const LIGHT_SAVE_MS = 400;

export interface LightPanelProps {
  top: number;
  viewer: () => Viewer | null;
  saver: Pick<HeightsSaver, 'changeScene'>;
  /** Moves when the scene edits changed without this panel (a merge, a takeover): the panel renders again and reads the viewer's record. */
  tick: number;
  onClose: () => void;
}

const CHOICES: { choice: LightChoice; label: string }[] = [
  { choice: 'asbuilt', label: 'As built' },
  { choice: 'day', label: 'Daylight' },
  { choice: 'night', label: 'Night' },
];

/** The compass card: a circle with N, E, S, W and a needle at the bearing; a drag turns it, the arrow keys step it. */
function Dial({ north, onTurn, onRelease }: { north: number; onTurn: (n: number) => void; onRelease: () => void }) {
  const dragging = useRef(false);
  const at = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    onTurn(northAt(e.clientX - (r.left + r.width / 2), e.clientY - (r.top + r.height / 2)));
  };
  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const n = turnNorth(north, e.key, e.shiftKey);
    if (n === null) return;
    e.preventDefault();
    onTurn(n);
  };
  return (
    <svg
      viewBox="-56 -56 112 112"
      className="size-28 shrink-0 touch-none rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
      role="slider"
      tabIndex={0}
      aria-label="North: the drawing's up as a compass bearing"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={MAX_NORTH}
      aria-valuenow={north}
      aria-valuetext={`${north} degrees`}
      data-testid="light-dial"
      data-north={north}
      onKeyDown={onKeyDown}
      onKeyUp={e => { if (turnNorth(north, e.key, e.shiftKey) !== null) onRelease(); }}
      onBlur={onRelease}
      onPointerDown={e => { dragging.current = true; e.currentTarget.setPointerCapture?.(e.pointerId); at(e); }}
      onPointerMove={e => { if (dragging.current) at(e); }}
      onPointerUp={() => { if (dragging.current) { dragging.current = false; onRelease(); } }}
      onPointerCancel={() => { dragging.current = false; onRelease(); }}
    >
      <circle r="50" className="fill-background stroke-border" strokeWidth="2" />
      {[0, 90, 180, 270].map(a => <line key={a} x1="0" y1="-50" x2="0" y2="-43" transform={`rotate(${a})`} className="stroke-muted-foreground" strokeWidth="2" />)}
      <text x="0" y="-33" textAnchor="middle" className="fill-muted-foreground text-[11px] font-semibold">N</text>
      <text x="35" y="4" textAnchor="middle" className="fill-muted-foreground text-[10px]">E</text>
      <text x="0" y="41" textAnchor="middle" className="fill-muted-foreground text-[10px]">S</text>
      <text x="-35" y="4" textAnchor="middle" className="fill-muted-foreground text-[10px]">W</text>
      <g transform={`rotate(${north})`} data-testid="light-needle">
        <path d="M0,-28 L6,0 L0,6 L-6,0 Z" className="fill-primary" />
        <circle r="3" className="fill-background stroke-primary" strokeWidth="1.5" />
      </g>
    </svg>
  );
}

export function LightPanel({ top, viewer, saver, onClose }: LightPanelProps) {
  const [, setRev] = useState(0);
  const bump = () => setRev(n => n + 1);
  const [typed, setTyped] = useState<string | null>(null);
  const pending = useRef<SceneEdits | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const light = lightOf(viewer()?.getSceneEdits?.().light);
  const choice = choiceOf(light);

  /** Tells the saver what the viewer shows now (a pending change goes at once). */
  const save = () => {
    if (timer.current !== null) { clearTimeout(timer.current); timer.current = null; }
    const edits = pending.current;
    pending.current = null;
    if (edits) saver.changeScene(edits);
  };
  useEffect(() => () => save(), []);                       // the panel going sends what is pending

  /** The viewer takes the light at once; the saver after a quiet moment (`now`: at once). */
  const change = (next: LightSetting | null, now = false) => {
    const v = viewer();
    if (!v?.setSceneEdits) return;
    const edits = withMember(v.getSceneEdits?.(), 'light', next);
    v.setSceneEdits(edits);
    pending.current = edits;
    if (now) save();
    else {
      if (timer.current !== null) clearTimeout(timer.current);
      timer.current = setTimeout(save, LIGHT_SAVE_MS);
    }
    bump();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };
  const setMode = (c: LightChoice) => {
    if (c === choice) return;
    setTyped(null);
    change(c === 'asbuilt' ? null : lightWith(light, { mode: c }), true);
  };

  return (
    <aside
      className="fixed left-0 bottom-0 z-20 flex flex-col border-r bg-background shadow-lg"
      style={{ top, width: LIGHT_PANEL_PX }}
      aria-label={LIGHT_TITLE}
      data-testid="light-panel"
      data-choice={choice}
      onKeyDown={onKeyDown}
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <Sun className="size-4 text-muted-foreground" aria-hidden="true" />
        <h2 className="text-sm font-semibold">{LIGHT_TITLE}</h2>
        <Button variant="ghost" size="icon" className="ml-auto size-7" aria-label="Close" title="Close (Esc)" onClick={onClose} data-testid="light-close">
          <X aria-hidden="true" />
        </Button>
      </header>
      <div className="grid gap-3 px-3 py-3 text-sm">
        <div className="flex gap-1" role="group" aria-label="Light">
          {CHOICES.map(c => (
            <Button
              key={c.choice}
              size="sm"
              variant={choice === c.choice ? 'secondary' : 'outline'}
              aria-pressed={choice === c.choice}
              className={cn('flex-1', choice === c.choice && 'ring-1 ring-primary')}
              onClick={() => setMode(c.choice)}
              data-testid="light-mode"
              data-mode={c.choice}
            >
              {c.choice === 'day' && <Sun aria-hidden="true" />}
              {c.choice === 'night' && <Moon aria-hidden="true" />}
              {c.label}
            </Button>
          ))}
        </div>
        {!light && <p className="text-xs text-muted-foreground" data-testid="light-asbuilt-note">As built: the drawing's own lighting, as every version shows it.</p>}
        {light && (
          <>
            <div className="flex items-center gap-3">
              <Dial
                north={light.north}
                onTurn={n => { setTyped(null); change(lightWith(light, { north: n })); }}
                onRelease={save}
              />
              <label className="grid gap-1 text-xs text-muted-foreground">
                North (degrees)
                <input
                  type="number"
                  min={0}
                  max={MAX_NORTH}
                  step={0.01}
                  className="w-24 rounded-md border bg-background px-2 py-1 text-sm text-foreground"
                  value={typed ?? String(light.north)}
                  aria-invalid={typed !== null && parseNorth(typed) === null ? true : undefined}
                  onChange={e => {
                    const text = e.target.value;
                    setTyped(text);
                    const n = parseNorth(text);
                    if (n !== null) change(lightWith(light, { north: n }));
                  }}
                  onBlur={() => { setTyped(null); save(); }}
                  data-testid="light-north"
                />
                <span className="text-[11px]">The needle: the drawing's up, as a bearing from north.</span>
              </label>
            </div>
            {light.mode === 'day' && (
              <>
                <label className="grid gap-1 text-xs text-muted-foreground">
                  <span className="flex items-center justify-between">
                    <span>Hour</span>
                    <span className="text-sm font-medium text-foreground" data-testid="light-hour-text">{hourText(light.hour)}</span>
                  </span>
                  <input
                    type="range"
                    min={MIN_HOUR}
                    max={MAX_HOUR}
                    step={0.25}
                    value={light.hour}
                    aria-valuetext={hourText(light.hour)}
                    onChange={e => change(lightWith(light, { hour: Number(e.target.value) }))}
                    onPointerUp={save}
                    onKeyUp={save}
                    onBlur={save}
                    data-testid="light-hour"
                  />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={light.shadows === true}
                    onChange={e => change(lightWith(light, { shadows: e.target.checked }), true)}
                    data-testid="light-shadows"
                  />
                  Sun shadows
                </label>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
