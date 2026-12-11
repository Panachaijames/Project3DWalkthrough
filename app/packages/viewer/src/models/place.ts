// Where a model stands (step FV, docs/fv/FV-DESIGN.md FV-2.4), held to fixtures/fv/choices.cases.json rules R5 and R6, the
// same arithmetic as the API's `fv_models.frame` (the 3ds Max swap places its models with it). Written by the main session on
// 11 Dec 2026. Plan metres in the DRAWING frame (the model frame plus `offset`), degrees counter-clockwise.
//
//   R5  the model's frame I = T(at) . R(turn) . diag(mx, my) (the model's own axes mapped by diag first). With a placement
//       p (the INSERT, from the API's getPlacements): at0 = p's point when the library model's origin is 'insertion', the
//       box's DRAWN centre when 'centre'; turn0 = p.turn, + 180 for the variant 'turned180'; mx = -1 for a flip 'x' or the
//       variant 'mirrorX', my = -1 for a flip 'y' or the variant 'mirrorY' (two reflections on one axis cancel); mx is
//       negated once more when staff flipped the piece (left-right: the front, CAD -Y, stays the front; FV1 11 Dec: it was
//       my, which turned a chair round too). No placement (a seeded version, a loose-line piece, an added box): at0 = the
//       drawn centre, turn0 = the drawn turn, mx = my = 1 (mx -1 when flipped); `by` 'box', else 'insert'.
//       An INSERT point more than 0.5 m from the box's drawn footprint (the block's base point lies away from its drawing:
//       13 of the fixtures' 212 INSERTs, 1.16 - 6.39 m off, the rest within 0.39 m; the import's own 0.5 m) is not used:
//       at0 = the drawn centre, whatever the origin; turn and mirrors still come from the INSERT.
//   R6  a moved or turned box carries its model: with D, Td the drawn centre and turn, N, Tn the centre and turn now,
//       delta = Tn - Td: at = N + R(delta) . (at0 - D), turn = turn0 + delta, taken into [0, 360).
import type { Placement } from '../contracts';

/** A box's centre and turn (x, y in the MODEL frame, as the furniture's pieces have them; rot in degrees). */
export interface BoxPose { x: number; y: number; rot: number }
/** The box as drawn: its pose and its footprint (w along its own x, d along its own y; metres). */
export interface DrawnBox extends BoxPose { w: number; d: number }
export interface FrameInput {
  /** The box as drawn (the model's piece). */
  drawn: DrawnBox;
  /** The box now (moved, turned by an edit; the drawn pose when unedited). */
  now: BoxPose;
  /** The model's offset: drawing frame = model frame + offset. */
  offset: readonly [number, number];
  /** The piece's INSERT (getPlacements), or none. */
  placement?: Placement | null;
  /** The library model's origin. */
  origin: 'insertion' | 'centre';
  /** Staff flipped this piece's model (choices.flips[id]). */
  flipped?: boolean;
}
export interface ModelFrame { at: [number, number]; turn: number; mx: 1 | -1; my: 1 | -1; by: 'insert' | 'box' }

const D2R = Math.PI / 180;
/** How far (m) an INSERT point may lie from its box's drawn footprint and still be the model's point (R5). */
export const OFF_DRAWING = 0.5;

/** How far (m) the INSERT point lies outside the box's drawn footprint (0 inside), drawing frame. */
export function insertDistance(drawn: DrawnBox, offset: readonly [number, number], p: Placement): number {
  const dx = p.x - (drawn.x + offset[0]), dy = p.y - (drawn.y + offset[1]);
  const c = Math.cos(drawn.rot * D2R), s = Math.sin(drawn.rot * D2R);
  const lx = dx * c + dy * s, ly = -dx * s + dy * c;                 // box-local
  return Math.hypot(Math.max(0, Math.abs(lx) - drawn.w / 2), Math.max(0, Math.abs(ly) - drawn.d / 2));
}

/** A turn in degrees taken into [0, 360) (a negative turn gains 360; 360 is 0). */
export function wrapTurn(t: number): number {
  const r = ((t % 360) + 360) % 360;
  return r >= 360 ? 0 : r + 0;
}

/** R5 and R6: the frame the piece's model stands in. */
export function modelFrame(i: FrameInput): ModelFrame {
  const [ox, oy] = i.offset;
  const dx = i.drawn.x + ox, dy = i.drawn.y + oy;                      // D, drawing frame
  const p = i.placement ?? null;
  let ax: number, ay: number, turn0: number, mx: 1 | -1 = 1, my: 1 | -1 = 1;
  if (p) {
    const onDrawing = insertDistance(i.drawn, i.offset, p) <= OFF_DRAWING + 1e-9;
    [ax, ay] = i.origin === 'insertion' && onDrawing ? [p.x, p.y] : [dx, dy];
    turn0 = p.turn + (p.variant === 'turned180' ? 180 : 0);
    if (p.flip === 'x') mx = -mx as 1 | -1;
    if (p.variant === 'mirrorX') mx = -mx as 1 | -1;
    if (p.flip === 'y') my = -my as 1 | -1;
    if (p.variant === 'mirrorY') my = -my as 1 | -1;
  } else {
    [ax, ay] = [dx, dy];
    turn0 = i.drawn.rot;
  }
  if (i.flipped) mx = -mx as 1 | -1;                             // the staff flip: left-right, the front kept
  const delta = i.now.rot - i.drawn.rot;                              // R6
  const nx = i.now.x + ox, ny = i.now.y + oy;
  const c = Math.cos(delta * D2R), s = Math.sin(delta * D2R);
  const rx = ax - dx, ry = ay - dy;
  return {
    at: [nx + c * rx - s * ry, ny + s * rx + c * ry],
    turn: wrapTurn(turn0 + delta),
    mx, my,
    by: p ? 'insert' : 'box',
  };
}
