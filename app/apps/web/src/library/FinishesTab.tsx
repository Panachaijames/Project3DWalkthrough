// The Library page's Finishes tab (docs/fv/FV-DESIGN.md FV-3.1, FV-3.8; work order M3d): the list of finishes (left), the selected
// finish's panel or the form of a new one (right), and the room-name rules underneath. It reads the cached library the page
// holds (listLibrary) and writes through useLibraryWriter, which keeps that cache and its revision (If-Match) up to date.
// Every text of the library is untrusted: React text only.
import { Plus } from 'lucide-react';
import { useState } from 'react';
import type { LibraryIndex } from '@/api/generated/types.gen';
import { Button } from '@/components/ui/button';
import { EMPTY_FINISHES_TEXT, finishCount, SELECT_FINISH_HINT } from './finishText';
import { FinishList } from './FinishList';
import { FinishPanel } from './FinishPanel';
import { NameRulesEditor } from './NameRulesEditor';

export function FinishesTab({ library }: { library: LibraryIndex }) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const selected = library.materials.find(m => m.key === selectedKey) ?? null;
  const empty = library.materials.length === 0;
  const hint = (id: string, text: string) => (
    <p className="rounded-lg border border-dashed bg-background p-8 text-center text-muted-foreground" data-testid={id}>{text}</p>
  );

  return (
    <div className="space-y-6" data-testid="finishes-tab">
      <div className="flex items-baseline gap-3">
        <span className="text-sm text-muted-foreground" data-testid="finish-count">{finishCount(library.materials.length)}</span>
        <Button size="sm" className="ml-auto self-center" disabled={adding} data-testid="finish-add" onClick={() => { setAdding(true); setSelectedKey(null); }}>
          <Plus aria-hidden="true" />
          Add a finish
        </Button>
      </div>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div>
          {empty ? hint('finish-empty', EMPTY_FINISHES_TEXT) : (
            <FinishList finishes={library.materials} selectedKey={adding ? null : selectedKey} onSelect={key => { setAdding(false); setSelectedKey(key); }} />
          )}
        </div>
        <div>
          {adding ? (
            <FinishPanel
              key="new"
              material={null}
              rules={library.nameRules}
              onAdded={m => { setSelectedKey(m.key); setAdding(false); }}
              onDeleted={() => undefined}
              onClose={() => setAdding(false)}
            />
          ) : selected ? (
            <FinishPanel key={selected.key} material={selected} rules={library.nameRules} onAdded={() => undefined} onDeleted={() => setSelectedKey(null)} onClose={() => undefined} />
          ) : hint('finish-hint', SELECT_FINISH_HINT)}
        </div>
      </div>
      <NameRulesEditor rules={library.nameRules} finishes={library.materials} />
    </div>
  );
}
