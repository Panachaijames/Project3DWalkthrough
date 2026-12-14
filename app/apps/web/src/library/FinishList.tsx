// The Finishes tab's list (left column): one row per finish in the order the API gives (the ten plain ones first, then the
// ones staff added): a swatch (its colour, or its texture's thumbnail), the name and the roughness. Every text is the
// library's: React text only.
import { apiUrl } from '@/api/client';
import type { LibraryMaterial } from '@/api/generated/types.gen';
import { cn } from '@/lib/utils';
import { COLOUR, metresText, roughnessText } from './finishText';

const SHA1 = /^[0-9a-f]{40}$/;

/** The finish's look: a coloured square, or its picture (served by the library's blob route). */
export function Swatch({ finish, className }: { finish: Pick<LibraryMaterial, 'colour' | 'texture'>; className?: string }) {
  const sha1 = finish.texture?.sha1;
  if (sha1 && SHA1.test(sha1)) {
    return (
      <img
        src={apiUrl(`/api/library/blobs/${sha1}`)}
        alt=""
        className={cn('size-8 shrink-0 rounded border object-cover', className)}
        data-testid="finish-swatch"
        data-texture={sha1}
        data-colour={finish.colour}
      />
    );
  }
  return (
    <span
      className={cn('inline-block size-8 shrink-0 rounded border', className)}
      style={{ backgroundColor: COLOUR.test(finish.colour) ? finish.colour : 'transparent' }}
      aria-hidden="true"
      data-testid="finish-swatch"
      data-colour={finish.colour}
    />
  );
}

export interface FinishListProps {
  finishes: readonly LibraryMaterial[];
  selectedKey: string | null;
  onSelect: (key: string) => void;
}

export function FinishList({ finishes, selectedKey, onSelect }: FinishListProps) {
  return (
    <ul className="divide-y overflow-hidden rounded-lg border bg-background" data-testid="finish-list">
      {finishes.map(f => {
        const selected = f.key === selectedKey;
        return (
          <li key={f.key}>
            <button
              type="button"
              className={cn('flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-accent/50 focus-visible:bg-accent/50 focus-visible:outline-none', selected && 'bg-accent')}
              aria-current={selected ? 'true' : undefined}
              data-testid="finish-row"
              data-key={f.key}
              onClick={() => onSelect(f.key)}
            >
              <Swatch finish={f} />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-medium" data-testid="finish-row-name">{f.name}</span>
                <span className="block text-xs text-muted-foreground">
                  <span data-testid="finish-row-roughness">{`roughness ${roughnessText(f.roughness)}`}</span>
                  {f.texture && <>{' · '}<span data-testid="finish-row-texture">{`picture ${metresText(f.texture.width)} × ${metresText(f.texture.height)} m`}</span></>}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
