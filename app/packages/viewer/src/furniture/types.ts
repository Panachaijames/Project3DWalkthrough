// The furniture module's own state (furniture_boxes.js's kinds and pieces), shared by index.ts, boxes.ts, legend.ts and
// hover.ts. Owner: builder C; step BE (docs/boxes/BE-DESIGN.md BE-9): the viewer step BE1. Not exported from the package.
import type { LineBasicMaterial, Material, Mesh, MeshStandardMaterial } from 'three';
import type { AddedBox, EffectivePiece, FloorRecord, FurnitureEdits, FurniturePiece, PieceEdit } from '../contracts';
import type { RemovedGroup } from './logic';

export interface KindState {
  key: string;
  /** The label and colour now (kindEdits applied, or an added kind's row). */
  label: string;
  colour: string;
  /** mm, now (whole). */
  height: number;
  /** mm (whole): the underside above the floor of a piece standing on nothing. */
  base: number;
  /** mm (whole): the model's height (an added kind: its row's); Reset goes back to it, `edited` means "differs from it". */
  defaultHeight: number;
  /** The kind's show tick. */
  visible: boolean;
  /** The kind's stops tick. */
  blocks: boolean;
  items: ItemState[];
  face?: MeshStandardMaterial;
  edge?: LineBasicMaterial;
  // ---- step BE (BE-3.3, 3.4, 9.1)
  /** Its pieces stand on things (computer, phone ...) / hold things (table, cabinet ...). */
  onTop: boolean;
  support: boolean;
  /** The drawing's label and colour (an added kind: its row's at creation); a rename to '' goes back to the label. */
  modelLabel: string;
  modelColour: string;
  /** An addedKinds row (not a kind of the model). */
  added: boolean;
  /** A model piece of this kind existed when the file loaded (BX's legend rule: such a kind keeps its row at 0). */
  used: boolean;
}

export interface ItemState {
  /** The model piece (a drawn box), or the added box as a piece (refreshed with every change). */
  d: FurniturePiece;
  /** Step BE: the derived piece now (BE-3.7): kind, name, place, floor, support, flags. What every reader shows. */
  e: EffectivePiece;
  kind: KindState;
  fl: FloorRecord;
  mesh: Mesh;
  /** The resolved underside above the floor level (mm). */
  z0mm: number;
  /** Ids of the doors and passages it stands in front of (the derived list: [] for a moved, following or added box). */
  approach: string[];
  /**
   * Deleted (docs/boxes/DESIGN.md 2.4): the mesh, the item and its place in the maps stay; the box is hidden, out of its
   * floor's colliders and out of its floor's 'late' list (boxes.ts setRemoved, syncKind).
   */
  removed: boolean;
  /** Step BE: its own entry of the record (pieceEdits for a drawn box, its addedBoxes row), or null. */
  edit: PieceEdit | AddedBox | null;
  /** Step BE: the support it follows (BE-3.7 rule 2a), or null. */
  follows: string | null;
  /** Step BE: added by hand ('app') or in 3ds Max ('max'); null for a drawn box. */
  added: 'app' | 'max' | null;
  /**
   * Step FV1 (FV-2.6): the box shows a model, so it wears these two unseen materials (the model layer's) instead of its
   * kind's: still a collider and pickable (boxes.ts dress). Absent or null: the kind's.
   */
  veil?: { face: Material; edge: Material } | null;
}

/**
 * One step of the visit-long undo stack (docs/boxes/DESIGN.md 2.4; BE-9.1): the record before the action, what kind of
 * action it was, the ids it changed (the clicked or restored top first) and whether it was Restore all.
 */
export interface UndoEntry { before: FurnitureEdits; dir: 'removed' | 'restored' | 'edited'; ids: string[]; all: boolean }

/** What a change of the furniture edits was, for the card, the toast and the legend line (after bus 'pieces'). */
export interface EditEvent {
  source: 'removed' | 'restored' | 'api' | 'edited';
  /** The ids whose state changed: the clicked or restored top first, then the furniture list's order. */
  ids: string[];
  /** The undo step this change pushed (it is the top of the stack), or null (an undo, a change from the host). */
  entry: UndoEntry | null;
  /** Restore all, or the undo of one. */
  all: boolean;
  /** An undo of the viewer's own step. */
  undo: boolean;
  /** The items of `ids` (an added box that went is its last item, out of every list). */
  items: ItemState[];
}

/** What the legend and the hover label need from the module (index.ts). */
export interface FurnitureState {
  /** The kinds with a legend row, in the legend's order (the model's, then the added ones). Live. */
  kinds: KindState[];
  kindOf: Map<string, KindState>;
  /** Every box (drawn and added), in the furniture list's order. Live. */
  items: ItemState[];
  itemOf: Map<string, ItemState>;
  /** The pieces that stand in the approach of a door or a passage now. */
  inApproach(): ItemState[];
  keepDoorways(): boolean;
  /** Whether a piece stops Walk now. */
  stops(p: ItemState): boolean;
  /** options.editBoxes: the staff app's version page (select, delete, restore, step BE's edits). */
  editBoxes: boolean;
  /** The kinds that have a legend row: `kinds` with editBoxes, else the kinds with a live piece when the file loaded. */
  legendKinds(): KindState[];
  /** The kind's pieces that are not deleted. */
  liveCount(k: KindState): number;
  removedIds(): ReadonlySet<string>;
  /** The deleted boxes as the Restore list's lines, in the furniture list's order. */
  groups(): RemovedGroup[];
  /** The top of the undo stack, or null. */
  undoTop(): UndoEntry | null;
  /** How many boxes the last Restore all brought back, while nothing was deleted or restored since; else 0. */
  restoredAll(): number;
  /** Called after every change of the furniture edits (after bus 'pieces'). */
  onEdit(fn: (e: EditEvent) => void): void;
  /** The selection module's hooks (select.ts; null without editBoxes). */
  select: SelectHooks | null;
  /** Step BE: the record now (canonical). */
  edits(): FurnitureEdits;
  /** Step BE: the last kind used (a kind chosen on the card or for a new box): Add box's kind. */
  lastKind(): string;
  /** Step FV1: called after every placing of the boxes (a change, a height, a reset): the models follow their boxes. */
  onPlaced(fn: () => void): void;
  /** Step FV1: the module's writes (the model layer's card row calls the model choices). */
  actions: LegendActions | null;
}

/** What select.ts gives the other modules. */
export interface SelectHooks {
  cardOpen(): boolean;
  selectable(): boolean;
  /** The selected boxes' ids, in the order picked. */
  selected(): string[];
  /** `frame`: the host's select (the 3ds Max panel's row click): a hidden or covered floor is shown, the boxes framed. */
  select(ids: readonly string[], frame?: boolean): string[];
  moveMode(on?: boolean): boolean;
  /** Add mode (add.ts) is on: hover shows no "Click to select" for the floor. */
  adding(): boolean;
  /**
   * Step FV1: the card again when what it shows changed elsewhere (the model layer: a model loaded or failed, the library
   * changed, its own resolution after an edit); nothing when the card would read the same.
   */
  refresh?(): void;
}

/** The legend's actions (index.ts): what typing, the ticks and the buttons do. */
export interface LegendActions {
  setHeight(key: string, mm: number, keepText?: boolean): boolean;
  setVisible(key: string, on: boolean): boolean;
  setBlocks(key: string, on: boolean): boolean;
  setAllVisible(on: boolean): void;
  setKeepDoorways(on: boolean): boolean;
  reset(): void;
  saveCsv(): string;
  removePiece(id: string): string[];
  restorePiece(id: string): string[];
  restoreAll(): void;
  /** Undoes the last step of this visit; false when there is none. */
  undo(): boolean;
  // ---- step BE (BE-2.2 - 2.6; each one undo step)
  /** Deletes the boxes and what follows them (Delete with several selected: one step). */
  removeMany(ids: readonly string[]): string[];
  setKind(ids: readonly string[], key: string): string[];
  /** A new custom kind (label, colour) for these boxes: one step. Its key, or null when refused. */
  newKindFor(ids: readonly string[], label: string, colour: string): string | null;
  addKind(label: string, colour: string, like?: string): string | null;
  editKind(key: string, e: { label?: string; colour?: string }): boolean;
  setName(id: string, name: string): boolean;
  setPlace(ids: readonly string[], place: import('../contracts').PlaceChange | null): string[];
  addBox(box: import('../contracts').NewBox): string | null;
  /** What a change would do to what stands on what (the card says so first): a dry run of the record. */
  dryRun(next: FurnitureEdits): DryRun;
  /** The record after one of the writes above, without applying it (for dryRun). */
  plan: PlanApi;
  // ---- step FV1 (FV-2.1 items 4, 5; FV-2.5)
  /** The model choice of boxes, a family or a kind (a key, 'box', or null: none). One undo step; false when refused or unchanged. */
  chooseModel(target: { pieces: readonly string[] } | { family: string } | { kind: string }, value: string | null): boolean;
  /** These boxes' models mirrored against the automatic rule, or not. One undo step; the ids changed. */
  flipModels(ids: readonly string[], on: boolean): string[];
}

/** The records a write would give (index.ts), for the card's dry runs. */
export interface PlanApi {
  setKind(ids: readonly string[], key: string): FurnitureEdits | null;
  setPlace(ids: readonly string[], place: import('../contracts').PlaceChange | null): FurnitureEdits | null;
}

/** What stands on what after a change, against now: by id, the support it will stand on (null: the floor). */
export interface DryRun {
  /** Live pieces whose support changes: id -> [now, then] (null: the floor). */
  supports: Map<string, [string | null, string | null]>;
  /** Live pieces the change deletes (the ones named among them when it deletes them: "Back to the drawing" of a box whose
   * drawn support is deleted, R7). */
  removed: string[];
  /** For each of `removed`: the deleted support it stands on then (its derived `on`, deleted too), else null. */
  goesWith: Map<string, string | null>;
}
