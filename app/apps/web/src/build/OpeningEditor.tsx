// The Check step's opening editor (docs/upload/DESIGN.md U-12.3, U-10.6): an opening clicked on the plan (or from its
// flag) -> its kind (door, window, passage, not an opening, or the detector's), head and sill -> settings.fixes.openings
// ({ floor, a, b as detected, kind, head, sill }), matched to the detector's record at the next build.
// The door finder's second round (docs/doors/DESIGN.md DR-3.2.6; O3): AddedOpeningEditor, the same editor on a door or
// window staff added by hand (a click on its dashed mark, or on the opening the build made of it, <floor>-A<nn>): its
// kind (door or window only: passages are not cut), head and sill, and Remove; it edits the fix itself.
import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { AddedOpening, OpeningFix, OverlayFloor } from '@/upload/contracts';
import { FieldRow, NativeSelect, NumberField } from './fields';

type Opening = OverlayFloor['openings'][number];
export const OPENING_KINDS: { value: OpeningFix['kind']; text: string }[] = [
  { value: null, text: "Keep the detector's" },
  { value: 'door', text: 'Door' },
  { value: 'window', text: 'Window' },
  { value: 'passage', text: 'Passage' },
  { value: 'none', text: 'Not an opening' },
];

export interface OpeningEditorProps {
  floor: string;
  opening: Opening;
  /** The fix already in the settings for this opening, if any. */
  fix: OpeningFix | null;
  disabled?: boolean;
  onApply: (fix: OpeningFix) => void;
  onClose: () => void;
}

export function OpeningEditor({ floor, opening, fix, disabled, onApply, onClose }: OpeningEditorProps) {
  const [kind, setKind] = useState<OpeningFix['kind']>(fix?.kind ?? null);
  const [head, setHead] = useState<number | null>(fix?.head ?? null);
  const [sill, setSill] = useState<number | null>(fix?.sill ?? null);
  useEffect(() => { setKind(fix?.kind ?? null); setHead(fix?.head ?? null); setSill(fix?.sill ?? null); }, [opening.id, fix]);
  const width = Math.hypot(opening.b[0] - opening.a[0], opening.b[1] - opening.a[1]);
  return (
    <section className="grid gap-3 rounded-lg border bg-background p-3 text-sm" data-testid="opening-editor" data-opening={opening.id}>
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">{`Opening ${opening.id}`}</h4>
        <span className="text-xs text-muted-foreground">{`${opening.kind}, ${width.toFixed(2)} m${opening.flagged ? ', flagged' : ''}${opening.fixed ? ', fixed' : ''}`}</span>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <FieldRow label="Kind">
          <NativeSelect value={kind ?? ''} disabled={disabled} data-testid="opening-kind"
            onChange={e => setKind((e.target.value || null) as OpeningFix['kind'])}>
            {OPENING_KINDS.map(k => <option key={k.text} value={k.value ?? ''}>{k.text}</option>)}
          </NativeSelect>
        </FieldRow>
        <NumberField label="Head" value={head} allowEmpty placeholder="computed" disabled={disabled || kind === 'none'} testId="opening-head" onCommit={setHead} />
        <NumberField label="Sill" value={sill} allowEmpty placeholder="computed" disabled={disabled || kind === 'none'} testId="opening-sill" onCommit={setSill} />
      </div>
      <div className="flex gap-2">
        <Button size="sm" disabled={disabled} data-testid="opening-apply"
          onClick={() => onApply({ floor, a: opening.a, b: opening.b, kind, head: kind === 'none' ? null : head, sill: kind === 'none' ? null : sill })}>
          Apply at the next build
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose} data-testid="opening-close">Close</Button>
      </div>
    </section>
  );
}

/** The added opening editor's Remove button (testids.ts is frozen: the id lives here); the rest of its controls carry the
 *  opening editor's own ids. */
export const OPENING_REMOVE = 'opening-remove';

export interface AddedOpeningEditorProps {
  /** The fix itself (sheet m, as staff drew it). */
  fix: AddedOpening;
  /** What the canvas reported: 'added:<index>' for the mark, else the built opening's id (<floor>-A<nn>). */
  id: string;
  /** The opening the last build made of it, if any. */
  built: Opening | null;
  disabled?: boolean;
  onApply: (fix: AddedOpening) => void;
  onRemove: () => void;
  onClose: () => void;
}

export function AddedOpeningEditor({ fix, id, built, disabled, onApply, onRemove, onClose }: AddedOpeningEditorProps) {
  const [kind, setKind] = useState<AddedOpening['kind']>(fix.kind);
  const [head, setHead] = useState<number | null>(fix.head);
  const [sill, setSill] = useState<number | null>(fix.sill);
  useEffect(() => { setKind(fix.kind); setHead(fix.head); setSill(fix.sill); }, [fix]);
  const width = Math.hypot(fix.b[0] - fix.a[0], fix.b[1] - fix.a[1]);
  return (
    <section className="grid gap-3 rounded-lg border bg-background p-3 text-sm" data-testid="opening-editor" data-opening={id} data-added="">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-semibold">{built ? `Opening ${built.id}, added by hand` : `A ${fix.kind} added by hand`}</h4>
        <span className="text-xs text-muted-foreground">{`${width.toFixed(2)} m${built ? '' : ', not built yet'}`}</span>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <FieldRow label="Kind">
          <NativeSelect value={kind} disabled={disabled} data-testid="opening-kind" onChange={e => setKind(e.target.value === 'window' ? 'window' : 'door')}>
            <option value="door">Door</option>
            <option value="window">Window</option>
          </NativeSelect>
        </FieldRow>
        <NumberField label="Head" value={head} allowEmpty placeholder="the floor's" disabled={disabled} testId="opening-head" onCommit={setHead} />
        <NumberField label="Sill" value={sill} allowEmpty placeholder="the floor's" disabled={disabled} testId="opening-sill" onCommit={setSill} />
      </div>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" disabled={disabled} data-testid="opening-apply" onClick={() => onApply({ ...fix, kind, head, sill })}>
          Apply at the next build
        </Button>
        <Button size="sm" variant="outline" disabled={disabled} data-testid={OPENING_REMOVE} onClick={onRemove}>
          <Trash2 aria-hidden="true" />
          Remove
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose} data-testid="opening-close">Close</Button>
      </div>
    </section>
  );
}
