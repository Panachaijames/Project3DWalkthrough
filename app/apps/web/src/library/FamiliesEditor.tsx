// The families of a model as chips (each with a remove button), an input with a datalist of the families the projects' latest
// versions have (the option's label: 'Visitor Chair 02 (Chair / stool, 40 boxes)', its value: the family) and Add. A family
// already there (in the one family form: 'TF2092P' and 'tf2092 p' are one) is ignored. `onChange` gets the new list; its
// answer false (a refused save) keeps what was typed. Family names are drawing text: React text only.
import { X } from 'lucide-react';
import { useId, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import type { KnownFamily } from '@/api/generated/types.gen';
import { addFamily, familyOptionLabel } from './text';

export interface FamiliesEditorProps {
  families: readonly string[];
  known: readonly KnownFamily[];
  onChange: (next: string[]) => boolean | void | Promise<boolean | void>;
  disabled?: boolean;
  testId?: string;
}

export function FamiliesEditor({ families, known, onChange, disabled = false, testId = 'families' }: FamiliesEditorProps) {
  const listId = useId();
  const [text, setText] = useState('');
  const add = async () => {
    const next = addFamily(families, text);
    if (next === families) { setText(''); return; }         // empty, or a family it has already
    if ((await onChange([...next])) !== false) setText('');
  };
  return (
    <div data-testid={testId} className="space-y-2">
      {families.length === 0
        ? <p className="text-sm text-muted-foreground" data-testid={`${testId}-none`}>No families yet: boxes of a family listed here show this model.</p>
        : (
          <ul className="flex flex-wrap gap-1.5">
            {families.map(family => (
              <li key={family} className="inline-flex max-w-full items-center gap-1 rounded-full border bg-background py-0.5 pr-1 pl-2.5 text-sm" data-testid="family-chip">
                <span className="min-w-0 break-words">{family}</span>
                <button
                  type="button"
                  className="grid size-5 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-accent hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
                  aria-label={`Remove ${family}`}
                  data-testid="family-remove"
                  disabled={disabled}
                  onClick={() => void onChange(families.filter(f => f !== family))}
                >
                  <X aria-hidden="true" className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      <div className="flex gap-2">
        <Input
          list={listId}
          value={text}
          maxLength={200}
          placeholder="Family"
          aria-label="Family"
          className="h-9"
          data-testid="family-input"
          disabled={disabled}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void add(); } }}
        />
        <datalist id={listId} data-testid="known-families">
          {known.map(k => <option key={`${k.family}|${k.kind}`} value={k.family} label={familyOptionLabel(k)} />)}
        </datalist>
        <Button type="button" variant="outline" disabled={disabled || text.trim() === ''} data-testid="family-add" onClick={() => void add()}>Add</Button>
      </div>
    </div>
  );
}
