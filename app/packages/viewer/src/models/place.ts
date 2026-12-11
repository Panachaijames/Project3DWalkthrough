// Where a model stands (step FV, docs/fv/FV-DESIGN.md FV-2.4), held to fixtures/fv/choices.cases.json rules R5 and R6, the
// same arithmetic as the API's `fv_models.frame` (the 3ds Max swap places its models with it). Written by the main session on
// 11 Dec 2026. Plan metres in the DRAWING frame (the model frame plus `offset`), degrees counter-clockwise.
//
//   R5  the model's frame I = T(at) . R(turn) . diag(mx, my) (the model's own axes mapped by diag first). With a placement
//       p (the INSERT, from the API's getPlacements): at0 = p's point when the library model's origin is 'insertion', the
//       box's DRAWN centre when 'centre'; turn0 = p.turn, + 180 for the variant 'turned180'; mx = -1 for a flip 'x' or the
//       variant 'mirrorX', my = -1 for a flip 'y' or the variant 'mirrorY' (two reflections on one axis cancel); my is
//       negated once more when staff flipped the piece. No placement (a seeded version, a loose-line piece, an added box):
//       at0 = the drawn centre, turn0 = the drawn turn, mx = my = 1 (my -1 when flipped); `by` 'box', else 'insert'.
//   R6  a moved or turned box carries its model: with D, Td the drawn centre and turn, N, Tn the centre and turn now,
//       delta = Tn - Td: at = N + R(delta) . (at0 - D), turn = turn0 + delta, taken into [0, 360).
import type { Placement } from '../contracts';

/** A box's centre and turn (x, y in the MODEL frame, as the furniture's pieces have them; rot in degrees). */
export interface BoxPose { x: number; y: number; rot: number }
export interface FrameInput {
  /** The box as drawn (the model's piece). */
  drawn: BoxPose;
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
    [ax, ay] = i.origin === 'insertion' ? [p.x, p.y] : [dx, dy];
    turn0 = p.turn + (p.variant === 'turned180' ? 180 : 0);
    if (p.flip === 'x') mx = -mx as 1 | -1;
    if (p.variant === 'mirrorX') mx = -mx as 1 | -1;
    if (p.flip === 'y') my = -my as 1 | -1;
    if (p.variant === 'mirrorY') my = -my as 1 | -1;
  } else {
    [ax, ay] = [dx, dy];
    turn0 = i.drawn.rot;
  }
  if (i.flipped) my = -my as 1 | -1;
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
