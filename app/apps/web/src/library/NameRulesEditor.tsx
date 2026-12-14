// The room-name rules (docs/fv/FV-DESIGN.md FV-3.1, FV-3.8; work order M3d), a section of the Finishes tab: rows of words
// (comma or space apart, lower case) that give a room its floor, walls and ceiling finishes by its name; the first row whose
// word starts a piece of the room's name wins. Three pickers per row (a finish by name, or "As built"), a row can be added,
// removed and moved up or down; the last row is the default (no words, always there, not moved or removed). Save sends the
// whole list (putNameRules) with If-Match; Undo changes drops the edits. The rows are a draft until Save: the list a 412
// shows again replaces it. Every text from the library (finish names, words) is untrusted: React text only.
import { ArrowDown, ArrowUp, Plus, X } from 'lucide-react';
import { useMemo, useRef, useState } from 'react';
import type { LibraryMaterial, NameRule } from '@/api/generated/types.gen';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  AS_BUILT, draftOfRules, finishLabel, moved, RULES_COUNT_NOTE, RULES_MAX, rulesOfDraft, rulesProblems, sameRules, SURFACE_LABEL, SURFACES,
  type Pickers, type RuleRow, type RulesDraft, type Surface,
} from './finishText';
import { FailureNote, SelectBox } from './parts';
import type { Failure } from './text';
import { useLibraryWriter } from './useLibraryWriter';

export const RULES_INTRO = 'A room takes the finishes of the first row that has a word at the start of a word of its name (bath matches "Bathroom 2"). Any other room takes the last row.';

export interface NameRulesEditorProps {
  rules: readonly NameRule[];
  finishes: readonly LibraryMaterial[];
}

function PickerBox({ surface, value, finishes, label, disabled, onChange }: {
  surface: Surface; value: string; finishes: readonly LibraryMaterial[]; label: string; disabled: boolean; onChange: (key: string) => void;
}) {
  return (
    <SelectBox value={value} aria-label={label} data-testid={`rule-${surface}`} disabled={disabled} className="w-full min-w-0" onChange={e => onChange(e.target.value)}>
      <option value="">{AS_BUILT}</option>
      {finishes.map(f => <option key={f.key} value={f.key}>{finishLabel(f, finishes)}</option>)}
    </SelectBox>
  );
}

const GRID = 'grid grid-cols-[2rem_minmax(11rem,2fr)_repeat(3,minmax(8rem,1fr))_7rem] items-center gap-2';

export function NameRulesEditor({ rules, finishes }: NameRulesEditorProps) {
  const writer = useLibraryWriter();
  const ids = useRef(0);
  const keys = useMemo(() => new Set(finishes.map(f => f.key)), [finishes]);
  /** The saved rules as rows (a key that is no finish any more reads as "As built"). */
  const base = useMemo(() => draftOfRules(rules, keys, () => ++ids.current), [rules, keys]);
  /** The edited rows; null: nothing edited, the saved ones are shown. */
  const [draft, setDraft] = useState<RulesDraft | null>(null);
  const [focusId, setFocusId] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [saved, setSaved] = useState(false);

  const view = draft ?? base;
  const body = rulesOfDraft(view, keys);
  const changed = !sameRules(body, rulesOfDraft(base, keys));
  const problems = rulesProblems(view);
  const valueOf = (key: string): string => (keys.has(key) ? key : '');

  const edit = (change: (d: RulesDraft) => RulesDraft) => { setDraft(change(view)); setSaved(false); };
  const setRow = (id: number, patch: Partial<RuleRow>) => edit(d => ({ ...d, rows: d.rows.map(r => (r.id === id ? { ...r, ...patch } : r)) }));
  const setFallback = (surface: Surface, key: string) => edit(d => ({ ...d, fallback: { ...d.fallback, [surface]: key } as Pickers }));
  const add = () => {
    const id = ++ids.current;
    setFocusId(id);
    edit(d => ({ ...d, rows: [...d.rows, { id, words: '', floor: '', walls: '', ceiling: '' }] }));
  };
  const remove = (id: number) => edit(d => ({ ...d, rows: d.rows.filter(r => r.id !== id) }));
  const move = (from: number, to: number) => edit(d => ({ ...d, rows: [...moved(d.rows, from, to)] }));

  const save = async () => {
    setBusy(true);
    setFailure(null);
    const out = await writer.saveRules(body);
    setBusy(false);
    if (out.ok) { setDraft(null); setSaved(true); return; }
    if (out.aborted) return;
    setFailure(out.failure);
    if (out.stale) setDraft(null);                                  // the library as it is now replaces the rows
  };
  const undo = () => { setDraft(null); setFailure(null); setSaved(false); };

  return (
    <section className="space-y-3 rounded-lg border bg-background p-4" aria-label="Name rules" data-testid="rules-editor">
      <div className="space-y-1">
        <h2 className="text-lg font-semibold tracking-tight">Name rules</h2>
        <p className="text-sm text-muted-foreground" data-testid="rules-intro">{RULES_INTRO}</p>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[56rem] space-y-2">
          <div className={`${GRID} text-xs font-medium text-muted-foreground`} aria-hidden="true">
            <span>#</span>
            <span>Words (comma or space apart)</span>
            {SURFACES.map(s => <span key={s}>{SURFACE_LABEL[s]}</span>)}
            <span />
          </div>
          {view.rows.map((row, i) => (
            <div key={row.id} className={GRID} data-testid="rules-row" data-index={i}>
              <span className="text-sm text-muted-foreground" data-testid="rule-number">{i + 1}</span>
              <Input
                value={row.words}
                aria-label={`Words of row ${i + 1}`}
                placeholder="bath, toilet, wc"
                className="h-9"
                autoFocus={row.id === focusId}
                data-testid="rule-words"
                disabled={busy}
                onChange={e => setRow(row.id, { words: e.target.value })}
              />
              {SURFACES.map(s => (
                <PickerBox
                  key={s} surface={s} value={valueOf(row[s])} finishes={finishes} label={`${SURFACE_LABEL[s]} of row ${i + 1}`} disabled={busy}
                  onChange={key => setRow(row.id, { [s]: key })}
                />
              ))}
              <div className="flex justify-end gap-0.5">
                <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Move row ${i + 1} up`} disabled={busy || i === 0} data-testid="rule-up" onClick={() => move(i, i - 1)}>
                  <ArrowUp aria-hidden="true" />
                </Button>
                <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Move row ${i + 1} down`} disabled={busy || i === view.rows.length - 1} data-testid="rule-down" onClick={() => move(i, i + 1)}>
                  <ArrowDown aria-hidden="true" />
                </Button>
                <Button type="button" size="icon" variant="ghost" className="size-8" aria-label={`Remove row ${i + 1}`} disabled={busy} data-testid="rule-remove" onClick={() => remove(row.id)}>
                  <X aria-hidden="true" />
                </Button>
              </div>
            </div>
          ))}
          <div className={`${GRID} border-t pt-2`} data-testid="rules-default">
            <span className="text-sm text-muted-foreground" aria-hidden="true">{view.rows.length + 1}</span>
            <span className="text-sm">Any other room (the default row)</span>
            {SURFACES.map(s => (
              <PickerBox
                key={s} surface={s} value={valueOf(view.fallback[s])} finishes={finishes} label={`${SURFACE_LABEL[s]} of the default row`} disabled={busy}
                onChange={key => setFallback(s, key)}
              />
            ))}
            <span />
          </div>
        </div>
      </div>

      {problems.length > 0 && (
        <Alert variant="destructive" data-testid="rules-problems">
          <AlertDescription>
            <ul className="list-disc pl-5">{problems.map((p, i) => <li key={i}>{p}</li>)}</ul>
          </AlertDescription>
        </Alert>
      )}
      {failure && (
        <FailureNote failure={failure} testId="rules-failure">
          {failure.problems.length > 0 && <p className="mt-1 text-xs" data-testid="rules-count-note">{RULES_COUNT_NOTE}</p>}
        </FailureNote>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="sm" variant="outline" disabled={busy || view.rows.length + 1 >= RULES_MAX} data-testid="rules-add" onClick={add}>
          <Plus aria-hidden="true" />
          Add a row
        </Button>
        <Button type="button" disabled={busy || problems.length > 0 || !changed} data-testid="rules-save" onClick={() => void save()}>Save the rules</Button>
        <Button type="button" variant="ghost" disabled={busy || draft === null} data-testid="rules-undo" onClick={undo}>Undo changes</Button>
        {saved && !changed && <span className="text-sm text-muted-foreground" role="status" data-testid="rules-saved">Saved</span>}
      </div>
    </section>
  );
}
