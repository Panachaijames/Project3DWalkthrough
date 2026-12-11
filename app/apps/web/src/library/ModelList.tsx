// The Library page's list (left column): one row per model, by name. Every text is the library's: React text only.
import type { LibraryModel } from '@/api/generated/types.gen';
import { cn } from '@/lib/utils';
import { ReviewBadge } from './parts';
import { kindLabel, neededFactor, neededText, sortedByName, trianglePair } from './text';

export interface ModelListProps {
  models: readonly LibraryModel[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
}

export function ModelList({ models, selectedKey, onSelect }: ModelListProps) {
  return (
    <ul className="divide-y overflow-hidden rounded-lg border bg-background" data-testid="library-list">
      {sortedByName(models).map(m => {
        const needed = neededFactor(m);
        const selected = m.key === selectedKey;
        return (
          <li key={m.key}>
            <button
              type="button"
              className={cn('flex w-full flex-col gap-0.5 px-3 py-2 text-left hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none', selected && 'bg-accent')}
              aria-current={selected ? 'true' : undefined}
              data-testid="library-row"
              data-key={m.key}
              onClick={() => onSelect(m.key)}
            >
              <span className="flex items-baseline justify-between gap-2">
                <span className="min-w-0 break-words text-sm font-medium" data-testid="row-name">{m.name}</span>
                <ReviewBadge review={m.review} testId="row-review" />
              </span>
              <span className="text-xs text-muted-foreground">
                <span data-testid="row-kind">{kindLabel(m.kind)}</span>
                {' · '}
                <span data-testid="row-families">{m.families.length ? m.families.join(', ') : 'no families'}</span>
              </span>
              <span className="text-xs text-muted-foreground">
                <span data-testid="row-triangles">{trianglePair(m)}</span>
                {' triangles (every piece / close up)'}
                {needed > 1 && <> · <span className="font-medium text-amber-800" data-testid="row-needed">{neededText(needed)}</span></>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
