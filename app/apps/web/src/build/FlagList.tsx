// The Check step's flag list (docs/upload/DESIGN.md U-12.2, U-12.3): every flag of the floor with its severity, title and
// detail (drawing text: shown as text), and what can be done from it: show it on the plan, select the items it is about,
// edit an opening, accept or refuse an outline suggestion (wall / glass / refuse), give a grey furniture family a kind.
// The rooms milestone (docs/rooms/DESIGN.md R-6.1, R-6.4; R6): "Close it here" and "It is outdoors" on a slab-gap flag
// (the first only with a mouth), "Not a doorway: one room" on a doorway flag, the "waiting for Rebuild" mark of a fix a
// card wrote, and the hint under an old-rule plate-dropped flag while the draft is built the earlier way.
// The door finder's second round (docs/doors/DESIGN.md DR-3.2.2 - 3.2.3, DR-3.5.5, DR-3.7.3; O3): the three kinds' words;
// on a door-symbol card (one symbol, with a marker) "Not a door: set it aside", "Set aside the N lines across it" (when
// the builder lists lines across) and "Add a door here" (a swing with a decided span); on a moved room fix's card "Move
// it to <room>" (when the builder found the room it was made for), "Keep it here" and "Remove the fix", which find their
// fix by floor and point and are off when there is none; the loose-furniture card's Select is the existing one. The
// builder's title and sentence (the symbol's size, layer, leaf and reason; the room names) show as text.
import { Crosshair, DoorOpen, EyeOff, Footprints, MapPin, MousePointerClick, PencilLine, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import type { Flag, FlagKind, OutlineEdgeFix } from '@/upload/contracts';
import { cn } from '@/lib/utils';
import { WaitingMark } from './RoomsPanels';
import { isCutXHole, isDoorSymbolCard, type DoorCardState, type MovedCardState } from './roomsFixes';
import { RULES_EARLIER_TEXT, USE_NEW_TEXT } from './settingsEdit';
import { TID } from './testids';

export const FLAG_KIND_TEXT: Record<FlagKind, string> = {
  opening: 'Opening to check',
  'single-line': 'Single line',
  lost: 'Lost in conversion',
  'outline-wall': 'Suggested wall',
  'outline-glass': 'Suggested glass',
  'grey-furniture': 'Furniture of no known kind',
  'rail-left-out': 'Railing left out',
  'room-label': 'Room label',
  'plate-dropped': 'Floor plate dropped',
  alignment: 'Alignment',
  units: 'Units',
  'fix-unmatched': 'A fix that matched nothing',
  'detector-skipped': 'Detector rule skipped',
  slow: 'Slow floor',
  // The rooms milestone's kinds (docs/rooms/DESIGN.md R-6.1; the scaffold's words, kept by R6: the cards show the
  // builder's own title and sentence under them)
  'slab-gap': 'No floor beside the walls',
  'room-open': 'Room not closed',
  'room-names': 'Several names in one room',
  doorway: 'Gap closed as a doorway',
  stair: 'Stair',                                     // RR (S3): the builder's own title already says "Stair kept as lines"
  'stairs-none': 'No stair can be climbed',
  'stair-clash': 'Walls cut under a stair',
  'hole-skipped': 'Void mark not cut',
  // The door finder's second round (docs/doors/DESIGN.md DR-3.2.2, DR-3.5.5, DR-3.7.3; O3; the cards show the builder's
  // own title and sentence under them)
  'door-symbol': 'Door symbol with no opening',
  'room-fix-moved': 'Room fix in a different room',
  'loose-furniture': 'Loose furniture on a wall layer',
};

/** A card's Select button: "Select the item", "Select N items"; on one door symbol's card "Select the door symbol (N
 *  items)", so it is not taken for the lines that close its doorway (OR, R6-2). */
export function selectText(f: Flag): string {
  const n = f.ref.keys?.length ?? 0;
  if (isDoorSymbolCard(f)) return `Select the door symbol (${n === 1 ? '1 item' : `${n} items`})`;
  return `Select ${n === 1 ? 'the item' : `${n} items`}`;
}

/** RR (S2): the stair card's button (testids.ts is frozen: the id lives here). */
export const FLAG_OPEN_STAIR = 'flag-open-stair';
/** RR (CODE-1 + BRK-2): the cut X hole card's button. */
export const FLAG_IT_IS_FLOOR = 'flag-it-is-floor';
/** The door finder's round (DR-3.2.3, DR-3.5.5): the new cards' buttons (testids.ts is frozen: the ids live here). */
export const FLAG_NOT_DOOR = 'flag-not-door';
export const FLAG_LINES_ACROSS = 'flag-lines-across';
export const FLAG_ADD_DOOR = 'flag-add-door';
export const FLAG_KEEP_HERE = 'flag-keep-here';
export const FLAG_MOVE_FIX = 'flag-move-fix';
export const FLAG_REMOVE_FIX = 'flag-remove-fix';

/** The buttons' words (DR-3.2.3, DR-3.5.5). */
export const NOT_DOOR_TEXT = 'Not a door: set it aside';
export const linesAcrossText = (n: number) => (n === 1 ? 'Set aside the line across it' : `Set aside the ${n} lines across it`);
export const ADD_DOOR_TEXT = 'Add a door here';
export const KEEP_HERE_TEXT = 'Keep it here';
export const moveToText = (label: string) => `Move it to ${label}`;
export const REMOVE_FIX_TEXT = 'Remove the fix';

/** The door finder's round: what the door-symbol and moved-fix cards show and do (CheckStep wires them). */
export interface FlagDoorsActions {
  doorOf: (flag: Flag) => DoorCardState;
  onNotDoor: (flag: Flag) => void;
  onLinesAcross: (flag: Flag) => void;
  onAddDoor: (flag: Flag) => void;
  movedOf: (flag: Flag) => MovedCardState;
  onKeepHere: (flag: Flag) => void;
  onMoveTo: (flag: Flag) => void;
  onRemoveFix: (flag: Flag) => void;
}

/** The rooms milestone's buttons and marks on the flag cards (R-6.1, R-6.4). */
export interface FlagRoomsActions {
  /** The fix a card already wrote, and whether it waits for a Rebuild. */
  fixOf: (flag: Flag) => { what: 'line' | 'none' | 'outdoors' | 'floor'; waiting: boolean } | null;
  onCloseHere: (flag: Flag) => void;
  /** RR (CODE-1 + BRK-2): "It is floor" on the flag of an X mark cut as a shaft or a void. */
  onItIsFloor?: (flag: Flag) => void;
  onOutdoors: (flag: Flag) => void;
  onNotDoorway: (flag: Flag) => void;
  /** The draft is built the earlier way: the hint under an old-rule plate-dropped flag, with its button. */
  earlier: boolean;
  onUseNew: () => void;
}

export interface FlagListProps {
  flags: Flag[];
  /** The outline fix already set for a flag's edge, if any. */
  outlineOf?: (flag: Flag) => OutlineEdgeFix['as'] | null;
  disabled?: boolean;
  activeId?: string | null;
  onShow?: (flag: Flag) => void;
  onSelectKeys?: (keys: string[]) => void;
  onOpening?: (openingId: string) => void;
  onOutline?: (flag: Flag, as: OutlineEdgeFix['as']) => void;
  onFamily?: (family: string) => void;
  rooms?: FlagRoomsActions;
  /** RR (S2): a stair card that asks for a check: open that stair's panel (the tool Rooms and stairs). */
  onOpenStair?: (flag: Flag) => void;
  /** The door finder's round: the door-symbol and moved-fix cards' buttons. */
  doors?: FlagDoorsActions;
}

export function FlagList({ flags, outlineOf, disabled, activeId, onShow, onSelectKeys, onOpening, onOutline, onFamily, rooms, onOpenStair, doors }: FlagListProps) {
  if (!flags.length) return <p className="text-sm text-muted-foreground" data-testid="flag-list-empty">No flags on this floor.</p>;
  const ordered = [...flags].sort((a, b) => (a.severity === b.severity ? 0 : a.severity === 'check' ? -1 : 1));
  return (
    <ul className="grid gap-1.5" data-testid="flag-list">
      {ordered.map(f => {
        const outline = (f.kind === 'outline-wall' || f.kind === 'outline-glass') && f.ref.edge ? outlineOf?.(f) ?? null : null;
        const cutX = isCutXHole(f);
        const fix = rooms && (f.kind === 'slab-gap' || f.kind === 'doorway' || cutX) ? rooms.fixOf(f) : null;
        const mouth = !!f.ref.a && !!f.ref.b;
        // the door finder's round: one symbol's card (the floor note has no marker and only Show and Select)
        const door = doors && isDoorSymbolCard(f) ? doors.doorOf(f) : null;
        const across = f.ref.across?.length ?? 0;
        const moved = doors && f.kind === 'room-fix-moved' ? doors.movedOf(f) : null;
        return (
          <li
            key={f.id}
            className={cn('grid gap-1 rounded-md border bg-background p-2 text-sm', activeId === f.id && 'ring-2 ring-primary/40')}
            data-testid="flag"
            data-kind={f.kind}
            data-id={f.id}
            data-severity={f.severity}
          >
            <div className="flex items-start gap-2">
              <Badge variant={f.severity === 'check' ? 'default' : 'secondary'} className="shrink-0">{f.severity === 'check' ? 'check' : 'info'}</Badge>
              <div className="min-w-0 flex-1">
                <p className="text-xs text-muted-foreground">{FLAG_KIND_TEXT[f.kind] ?? f.kind}</p>
                <p className="font-medium" data-testid="flag-title">{f.title}</p>
                {f.detail && <p className="text-xs text-muted-foreground" data-testid="flag-detail">{f.detail}</p>}
              </div>
            </div>
            <div className="flex flex-wrap gap-1">
              {(f.at || f.bbox) && onShow && (
                <Button size="sm" variant="ghost" className="h-7" onClick={() => onShow(f)} data-testid="flag-show"><Crosshair aria-hidden="true" />Show</Button>
              )}
              {f.ref.keys && f.ref.keys.length > 0 && onSelectKeys && (
                <Button size="sm" variant="ghost" className="h-7" onClick={() => onSelectKeys(f.ref.keys!)} data-testid="flag-select">
                  <MousePointerClick aria-hidden="true" />
                  {selectText(f)}
                </Button>
              )}
              {f.ref.openingId && onOpening && (
                <Button size="sm" variant="ghost" className="h-7" onClick={() => onOpening(f.ref.openingId!)} data-testid="flag-opening"><PencilLine aria-hidden="true" />Edit the opening</Button>
              )}
              {(f.kind === 'outline-wall' || f.kind === 'outline-glass') && f.ref.edge && onOutline && (
                <span className="flex flex-wrap items-center gap-1" data-testid="flag-outline" data-as={outline ?? undefined}>
                  {(['wall', 'glass', 'none'] as const).map(as => (
                    <Button key={as} size="sm" className="h-7" variant={outline === as ? 'default' : 'outline'} disabled={disabled}
                      onClick={() => onOutline(f, as)} data-testid={`outline-${as === 'none' ? 'refuse' : as}`}>
                      {as === 'wall' ? 'Wall' : as === 'glass' ? 'Glass' : 'Refuse'}
                    </Button>
                  ))}
                </span>
              )}
              {f.kind === 'grey-furniture' && f.ref.family && onFamily && (
                <Button size="sm" variant="ghost" className="h-7" onClick={() => onFamily(f.ref.family!)} data-testid="flag-family">Give it a kind</Button>
              )}
              {rooms && f.kind === 'slab-gap' && mouth && (
                <Button size="sm" className="h-7" variant={fix?.what === 'line' ? 'default' : 'outline'} disabled={disabled || !!fix}
                  onClick={() => rooms.onCloseHere(f)} data-testid={TID.flagCloseHere}>Close it here</Button>
              )}
              {rooms && f.kind === 'slab-gap' && (
                <Button size="sm" className="h-7" variant={fix?.what === 'outdoors' ? 'default' : 'outline'} disabled={disabled || !!fix}
                  onClick={() => rooms.onOutdoors(f)} data-testid={TID.flagOutdoors}>It is outdoors</Button>
              )}
              {rooms && f.kind === 'doorway' && mouth && (
                <Button size="sm" className="h-7" variant={fix?.what === 'none' ? 'default' : 'outline'} disabled={disabled || !!fix}
                  onClick={() => rooms.onNotDoorway(f)} data-testid={TID.flagNotDoorway}>Not a doorway: one room</Button>
              )}
              {rooms?.onItIsFloor && cutX && (
                <Button size="sm" className="h-7" variant={fix?.what === 'floor' ? 'default' : 'outline'} disabled={disabled || !!fix}
                  onClick={() => rooms.onItIsFloor!(f)} data-testid={FLAG_IT_IS_FLOOR}>It is floor</Button>
              )}
              {f.kind === 'stair' && f.severity === 'check' && f.ref.stair && onOpenStair && (
                <Button size="sm" variant="outline" className="h-7" onClick={() => onOpenStair(f)} data-testid={FLAG_OPEN_STAIR}>
                  <Footprints aria-hidden="true" />
                  Open this stair
                </Button>
              )}
              {doors && door && (
                <>
                  <Button size="sm" className="h-7" variant={door.notDoor ? 'default' : 'outline'} disabled={disabled || door.notDoor}
                    onClick={() => doors.onNotDoor(f)} data-testid={FLAG_NOT_DOOR}>
                    <EyeOff aria-hidden="true" />
                    {NOT_DOOR_TEXT}
                  </Button>
                  {across > 0 && (
                    <Button size="sm" className="h-7" variant={door.across ? 'default' : 'outline'} disabled={disabled || door.across}
                      onClick={() => doors.onLinesAcross(f)} data-testid={FLAG_LINES_ACROSS} data-count={across}>
                      {linesAcrossText(across)}
                    </Button>
                  )}
                  {door.canAdd && (
                    <Button size="sm" className="h-7" variant={door.added ? 'default' : 'outline'} disabled={disabled || door.added}
                      onClick={() => doors.onAddDoor(f)} data-testid={FLAG_ADD_DOOR}>
                      <DoorOpen aria-hidden="true" />
                      {ADD_DOOR_TEXT}
                    </Button>
                  )}
                </>
              )}
              {doors && moved && (
                <>
                  {moved.to && (
                    <Button size="sm" className="h-7" variant={moved.answer === 'moved' ? 'default' : 'outline'} disabled={disabled || !moved.fix}
                      onClick={() => doors.onMoveTo(f)} data-testid={FLAG_MOVE_FIX}>
                      <MapPin aria-hidden="true" />
                      {moveToText(moved.to.label)}
                    </Button>
                  )}
                  <Button size="sm" className="h-7" variant={moved.answer === 'kept' ? 'default' : 'outline'} disabled={disabled || !moved.fix || moved.answer === 'kept'}
                    onClick={() => doors.onKeepHere(f)} data-testid={FLAG_KEEP_HERE}>
                    {KEEP_HERE_TEXT}
                  </Button>
                  <Button size="sm" className="h-7" variant={moved.answer === 'removed' ? 'default' : 'outline'} disabled={disabled || !moved.fix}
                    onClick={() => doors.onRemoveFix(f)} data-testid={FLAG_REMOVE_FIX}>
                    <Trash2 aria-hidden="true" />
                    {REMOVE_FIX_TEXT}
                  </Button>
                </>
              )}
              {(fix?.waiting || door?.waiting || moved?.waiting) && <WaitingMark />}
            </div>
            {rooms?.earlier && f.kind === 'plate-dropped' && (
              <div className="flex flex-wrap items-center gap-2 rounded bg-amber-50 p-2 text-xs" data-testid={TID.flagEarlierHint}>
                <span className="min-w-0 flex-1">{RULES_EARLIER_TEXT}</span>
                <Button size="sm" className="h-7" disabled={disabled} onClick={rooms.onUseNew}>{USE_NEW_TEXT}</Button>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
