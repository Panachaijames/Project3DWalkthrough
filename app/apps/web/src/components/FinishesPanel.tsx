// Finishes (step FV, work order M3c; docs/fv/FV-DESIGN.md FV-3.1 item 2): the panel at the left of the version page's viewer area
// (420 px, under the app bar and the notes; no overlay, so the viewer stays usable beside it; Esc and × close it), opened by
// "Finishes…" beside Downloads. It edits the record's `finishes` through the viewer and the saver, never on its own:
//   * a version without rooms (no spaces, or no finish surfaces) says "This version has no rooms (built before 11 Nov): a new
//     version from the drawing gets them." and offers nothing else;
//   * the switch "Finishes: Off / By room names": on is `{on: true}` (the entries it holds are kept), off takes the whole
//     member away (the PUT then sends null);
//   * on: the rooms by floor, each row the room's name or "Room 12.4 m²", with three pickers Floor / Walls / Ceiling (Ceiling only
//     when the room has a ceiling). A picker's first option is "As its name says (<finish>)", then every finish of the library
//     with its colour; a choice writes this room's ONE entry (lib/finishesPanel.ts setRoomChoice);
//   * the viewer's `roompick` (a click on a floor or a wall in Orbit, given by the page) selects and scrolls to the room's row; with
//     a face it shows a "Feature wall" picker for that face; the feature walls of a room are listed under it with Remove;
//   * entries that match no room of this version stay in the record and are listed at the end with Remove each.
// Every change goes to the viewer (setSceneEdits: shows it, no event back) and to the saver (changeScene: saves it), the same
// two steps the looks and views take through the viewer's scenechange. The record is read from the viewer at every render, so a
// change made elsewhere (a merge, a takeover) shows after the page's `tick` moves. Room names, floor names and finish names are
// untrusted text: React text only.
import { finishesOf, roomIndexOf, type Finishes, type FinishRoom, type LibraryMaterialView, type Vec2, type Viewer, type ViewerEvents, type ViewerLibrary } from '@walkthrough/viewer';
import { Check, ChevronDown, Palette, X } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { Button } from '@/components/ui/button';
import {
  facesOfRoom, FEATURE_WALL, FINISHES_LABEL, FINISHES_OFF, FINISHES_ON, FINISHES_TITLE, faceText, featureWallOf, groupByFloor,
  materialOf, materialsOf, MEMBER_LABEL, MEMBERS, missingFinish, nameFinish, nameSays, NO_FEATURE, NO_LIBRARY_TEXT, NO_ROOMS_TEXT, ownOf,
  PICK_HINT, removeFaceEntry, removeRoomEntry, REMOVE, setFeatureWall, setRoomChoice, TOO_MANY_TEXT, unmatchedFaceText, unmatchedOf,
  unmatchedRoomText, unmatchedText, withMember, type FinishContext, type Member,
} from '@/lib/finishesPanel';
import type { HeightsSaver } from '@/lib/useHeightsSaver';
import { cn } from '@/lib/utils';

export const FINISHES_PANEL_PX = 420;

/** A pick made in the viewer (roompick) with a number that moves for every pick, so the same room picked twice selects again. */
export type RoomPick = ViewerEvents['roompick'] & { seq: number };

export interface FinishesPanelProps {
  /** Under the app bar and the notes (px). */
  top: number;
  /** The live viewer, or null. */
  viewer: () => Viewer | null;
  /** changeScene saves a change (stable identity). */
  saver: Pick<HeightsSaver, 'changeScene'>;
  /** The rooms of the version (surfacesOf of the API's finish surfaces), in plan order; none: the version has no rooms. */
  rooms: readonly FinishRoom[];
  floors: readonly { key: string; name: string }[];
  /** The model's offset (entries are in the drawing's frame). */
  offset: Vec2;
  /** The company library as the viewer reads it, or null when it could not be read. */
  library: ViewerLibrary | null;
  /** The last roompick of this viewer, or null. */
  pick: RoomPick | null;
  /** Moves when the scene edits changed without this panel (a merge, a takeover, a look or a view): the panel renders again and reads the viewer's record. */
  tick: number;
  onClose: () => void;
}

const COLOUR = /^#[0-9a-f]{6}$/i;
const swatchColour = (m: LibraryMaterialView | null): string | undefined => (m && COLOUR.test(m.colour) ? m.colour : undefined);

function Swatch({ colour, className }: { colour: string | undefined; className?: string }) {
  return (
    <span
      className={cn('inline-block size-4 shrink-0 rounded-sm border border-black/20', !colour && 'bg-[repeating-linear-gradient(45deg,#fff,#fff_3px,#ddd_3px,#ddd_6px)]', className)}
      style={colour ? { backgroundColor: colour } : undefined}
      aria-hidden="true"
    />
  );
}

interface PickerProps {
  /** For the tests and the page: the room's id and the picker's name. */
  room: string;
  member: string;
  label: string;
  /** The chosen finish key, or null: the first option. */
  value: string | null;
  firstText: string;
  /** The swatch of the closed button: the chosen finish, else the one the name says. */
  shown: LibraryMaterialView | null;
  materials: readonly LibraryMaterialView[];
  open: boolean;
  disabled?: boolean;
  onOpen: (open: boolean) => void;
  onChoose: (key: string | null) => void;
}

/** A finish picker: a button that shows the choice with its colour, and a list of "as its name says" and every finish with its colour. */
function Picker({ room, member, label, value, firstText, shown, materials, open, disabled, onOpen, onChoose }: PickerProps) {
  const chosen = value === null ? null : materials.find(m => m.key === value) ?? null;
  const text = value === null ? firstText : chosen?.name ?? missingFinish(value);
  const choose = (key: string | null) => { onOpen(false); onChoose(key); };
  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => { if (e.key === 'Escape' && open) { e.stopPropagation(); onOpen(false); } };
  return (
    <div className="relative grid grid-cols-[4.5rem_minmax(0,1fr)] items-center gap-2" onKeyDown={onKeyDown}>
      <span className="text-xs text-muted-foreground">{label}</span>
      <div className="min-w-0">
        <button
          type="button"
          className="flex w-full min-w-0 items-center gap-2 rounded-md border bg-background px-2 py-1 text-left text-xs hover:bg-accent disabled:opacity-50"
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-label={`${label}: ${text}`}
          disabled={disabled}
          onClick={() => onOpen(!open)}
          data-testid="finishes-pick"
          data-room={room}
          data-member={member}
          data-value={value ?? ''}
        >
          <Swatch colour={swatchColour(value === null ? shown : chosen)} />
          <span className="min-w-0 flex-1 truncate">{text}</span>
          <ChevronDown className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
        </button>
        {open && (
          <ul
            role="listbox"
            aria-label={label}
            className="absolute right-0 z-30 mt-1 max-h-60 w-[calc(100%-4.5rem-0.5rem)] overflow-y-auto rounded-md border bg-background py-1 text-xs shadow-lg"
            data-testid="finishes-options"
          >
            {[{ key: null as string | null, name: firstText, colour: swatchColour(shown) }, ...materials.map(m => ({ key: m.key as string | null, name: m.name, colour: swatchColour(m) })),
              ...(value !== null && !chosen ? [{ key: value as string | null, name: missingFinish(value), colour: undefined }] : [])].map(o => (
              <li key={o.key ?? ''} role="option" aria-selected={o.key === value}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 px-2 py-1 text-left hover:bg-accent"
                  onClick={() => choose(o.key)}
                  data-testid="finishes-option"
                  data-value={o.key ?? ''}
                >
                  <Swatch colour={o.colour} />
                  <span className="min-w-0 flex-1 truncate">{o.name}</span>
                  {o.key === value && <Check className="size-3 shrink-0" aria-hidden="true" />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/** The record's finishes as the viewer holds them (read leniently); null: off. */
const heldBy = (v: Viewer | null): Finishes | null => finishesOf(v?.getSceneEdits?.().finishes);

export function FinishesPanel({ top, viewer, saver, rooms, floors, offset, library, pick, onClose }: FinishesPanelProps) {
  const [, setRev] = useState(0);
  const bump = () => setRev(n => n + 1);
  const [selected, setSelected] = useState<{ index: number; face?: { at: Vec2; n: Vec2 } } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const rows = useRef(new Map<number, HTMLElement>());

  const ctx: FinishContext = { rooms, offset, library };
  const hasRooms = rooms.length > 0;
  const finishes = heldBy(viewer());
  const materials = materialsOf(ctx);
  const floorName = (key: string) => floors.find(f => f.key === key)?.name ?? key;

  // a pick in the viewer selects the room (and the wall, when it was a wall)
  useEffect(() => {
    if (!pick) return;
    const index = roomIndexOf(rooms, offset, pick.floor, pick.at);
    if (index < 0) return;
    setSelected({ index, ...(pick.face ? { face: { at: [pick.face.at[0], pick.face.at[1]], n: [pick.face.n[0], pick.face.n[1]] } } : {}) });
    setOpen(null);
  }, [pick]);                                           // a pick is an event: the rooms and the offset are read as they are then
  useEffect(() => {
    if (selected) rows.current.get(selected.index)?.scrollIntoView?.({ block: 'nearest' });
  }, [selected]);

  /** The record after a change: shown in the viewer, saved by the saver. */
  const commit = (next: Finishes | null) => {
    const v = viewer();
    if (!v?.setSceneEdits) return;
    setProblem(null);
    const edits = withMember(v.getSceneEdits?.(), 'finishes', next);
    v.setSceneEdits(edits);
    saver.changeScene(edits);
    bump();
  };
  const apply = (next: Finishes | null, what: 'rooms' | 'faces') => {
    if (next === null) { setProblem(TOO_MANY_TEXT(what)); return; }
    commit(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => { if (e.key === 'Escape') { e.stopPropagation(); onClose(); } };

  const unmatched = hasRooms && finishes ? unmatchedOf(finishes, ctx) : { rooms: [], faces: [] };
  const unmatchedN = unmatched.rooms.length + unmatched.faces.length;
  const groups = groupByFloor(rooms, floors);

  return (
    <aside
      className="fixed left-0 bottom-0 z-20 flex flex-col border-r bg-background shadow-lg"
      style={{ top, width: FINISHES_PANEL_PX }}
      aria-label={FINISHES_TITLE}
      data-testid="finishes-panel"
      onKeyDown={onKeyDown}
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <Palette className="size-4 text-muted-foreground" aria-hidden="true" />
        <h2 className="text-sm font-semibold">{FINISHES_TITLE}</h2>
        <Button variant="ghost" size="icon" className="ml-auto size-7" aria-label="Close" title="Close (Esc)" onClick={onClose} data-testid="finishes-close">
          <X aria-hidden="true" />
        </Button>
      </header>
      {!hasRooms ? (
        <p className="px-3 py-3 text-sm text-muted-foreground" data-testid="finishes-no-rooms">{NO_ROOMS_TEXT}</p>
      ) : (
        <>
          <div className="flex items-center gap-2 border-b px-3 py-2 text-sm" role="group" aria-label={FINISHES_LABEL}>
            <span className="text-muted-foreground">{FINISHES_LABEL}</span>
            <Button size="xs" variant={finishes ? 'outline' : 'secondary'} aria-pressed={!finishes} onClick={() => { if (finishes) commit(null); }} data-testid="finishes-off">
              {FINISHES_OFF}
            </Button>
            <Button size="xs" variant={finishes ? 'secondary' : 'outline'} aria-pressed={!!finishes} onClick={() => { if (!finishes) commit({ on: true }); }} data-testid="finishes-on">
              {FINISHES_ON}
            </Button>
          </div>
          {problem && <p className="border-b px-3 py-2 text-xs text-destructive" role="alert" data-testid="finishes-problem">{problem}</p>}
          {finishes && (
            <div className="min-h-0 flex-1 overflow-y-auto" data-testid="finishes-list">
              {!library && <p className="px-3 pt-2 text-xs text-amber-800" data-testid="finishes-no-library">{NO_LIBRARY_TEXT}</p>}
              <p className="px-3 pt-2 text-xs text-muted-foreground">{PICK_HINT}</p>
              {groups.map(g => (
                <section key={g.key} className="px-3 py-2" data-testid="finishes-floor" data-floor={g.key}>
                  <h3 className="mb-1 text-xs font-semibold tracking-wide text-muted-foreground uppercase">{g.name}</h3>
                  <ul className="grid gap-2">
                    {g.rooms.map(({ room, index, label }) => {
                      const own = ownOf(finishes, ctx, index);
                      const faces = facesOfRoom(finishes, ctx, index);
                      const isSelected = !!selected && selected.index === index;
                      const picked = selected && isSelected ? selected.face : undefined;
                      const pickedKey = picked ? featureWallOf(finishes, ctx, room.floor, picked.at, picked.n) : null;
                      return (
                        <li
                          key={room.id}
                          ref={el => { if (el) rows.current.set(index, el); else rows.current.delete(index); }}
                          className={cn('grid gap-1 rounded-md border p-2', isSelected && 'border-primary bg-primary/5 ring-1 ring-primary')}
                          data-testid="finishes-room"
                          data-room={room.id}
                          data-selected={isSelected ? '' : undefined}
                        >
                          <button
                            type="button"
                            className="truncate text-left text-sm font-medium"
                            title={label}
                            onClick={() => { setSelected({ index }); setOpen(null); }}
                            data-testid="finishes-room-name"
                          >
                            {label}
                          </button>
                          {MEMBERS.filter(m => m !== 'ceiling' || room.ceilingZ !== null).map(m => {
                            const rule = nameFinish(ctx, room, m);
                            const id = `${room.id}:${m}`;
                            return (
                              <Picker
                                key={m}
                                room={room.id}
                                member={m}
                                label={MEMBER_LABEL[m]}
                                value={own[m] ?? null}
                                firstText={nameSays(rule?.name ?? null)}
                                shown={rule}
                                materials={materials}
                                open={open === id}
                                disabled={!library}
                                onOpen={o => setOpen(o ? id : null)}
                                onChoose={key => apply(setRoomChoice(finishes, ctx, index, m as Member, key), 'rooms')}
                              />
                            );
                          })}
                          {isSelected && picked && (
                            <div className="mt-1 border-t pt-2" data-testid="finishes-feature">
                              <Picker
                                room={room.id}
                                member="feature"
                                label={FEATURE_WALL}
                                value={pickedKey}
                                firstText={NO_FEATURE}
                                shown={null}
                                materials={materials}
                                open={open === `${room.id}:feature`}
                                disabled={!library}
                                onOpen={o => setOpen(o ? `${room.id}:feature` : null)}
                                onChoose={key => apply(setFeatureWall(finishes, ctx, { floor: room.floor, at: picked.at, n: picked.n }, key), 'faces')}
                              />
                            </div>
                          )}
                          {faces.length > 0 && (
                            <ul className="grid gap-1 border-t pt-1" data-testid="finishes-faces">
                              {faces.map(f => (
                                <li key={f.index} className="flex items-center gap-2 text-xs" data-testid="finishes-face" data-face={f.face}>
                                  <Swatch colour={swatchColour(materialOf(ctx, f.entry.finish))} />
                                  <span className="min-w-0 flex-1 truncate" title={`${FEATURE_WALL}: ${faceText(f.face, room.faces)}`}>
                                    {FEATURE_WALL} ({faceText(f.face, room.faces)}): {materialOf(ctx, f.entry.finish)?.name ?? missingFinish(f.entry.finish)}
                                  </span>
                                  <Button size="xs" variant="outline" onClick={() => commit(removeFaceEntry(finishes, f.index))} data-testid="finishes-face-remove">
                                    {REMOVE}
                                  </Button>
                                </li>
                              ))}
                            </ul>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ))}
              {unmatchedN > 0 && (
                <section className="border-t px-3 py-2" data-testid="finishes-unmatched">
                  <p className="text-xs font-medium" data-testid="finishes-unmatched-text">{unmatchedText(unmatchedN)}</p>
                  <ul className="mt-1 grid gap-1">
                    {unmatched.rooms.map(u => (
                      <li key={`r${u.index}`} className="flex items-center gap-2 text-xs" data-testid="finishes-unmatched-item" data-kind="room">
                        <span className="min-w-0 flex-1 truncate">{unmatchedRoomText(ctx, floorName(u.entry.floor), u.entry)}</span>
                        <Button size="xs" variant="outline" onClick={() => commit(removeRoomEntry(finishes, u.index))} data-testid="finishes-unmatched-remove">{REMOVE}</Button>
                      </li>
                    ))}
                    {unmatched.faces.map(u => (
                      <li key={`f${u.index}`} className="flex items-center gap-2 text-xs" data-testid="finishes-unmatched-item" data-kind="face">
                        <span className="min-w-0 flex-1 truncate">{unmatchedFaceText(ctx, floorName(u.entry.floor), u.entry)}</span>
                        <Button size="xs" variant="outline" onClick={() => commit(removeFaceEntry(finishes, u.index))} data-testid="finishes-unmatched-remove">{REMOVE}</Button>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
          )}
        </>
      )}
    </aside>
  );
}
