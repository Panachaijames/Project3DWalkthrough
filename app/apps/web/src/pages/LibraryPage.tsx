// /library (docs/fv/FV-DESIGN.md FV-2.8): the company-wide furniture model library. Two columns: the list of models (left)
// and the selected model's panel (right); "Add a model" opens the import panel in its place. The library is one cached query
// (listLibrary): the panels write through useLibraryWriter, which keeps the cache and its revision (If-Match) up to date.
// The route's loader starts the read without waiting for it (library/LibraryShell.tsx), so the page shows the loading and
// error states. Every text of the library is untrusted: React text only.
import { useQuery } from '@tanstack/react-query';
import { CircleAlert, Plus, RotateCw } from 'lucide-react';
import { useState } from 'react';
import { listLibraryOptions } from '@/api/generated/@tanstack/react-query.gen';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { errorReason } from '@/lib/format';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { ImportPanel } from '@/library/ImportPanel';
import { LibraryShell, LibrarySkeleton } from '@/library/LibraryShell';
import { ModelList } from '@/library/ModelList';
import { ModelPanel } from '@/library/ModelPanel';
import { libraryTitle, modelCount } from '@/library/text';

export const EMPTY_TEXT = 'The library has no models yet: add the first one with Add a model.';
export const SELECT_HINT = 'Choose a model in the list to see it, or add a new one.';

export function LibraryPage() {
  useDocumentTitle(libraryTitle());
  const query = useQuery(listLibraryOptions());
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  if (query.isPending) return <LibraryShell><LibrarySkeleton /></LibraryShell>;
  const library = query.data;
  if (!library) {
    return (
      <LibraryShell>
        <Alert variant="destructive" data-testid="library-error">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>The library could not be loaded</AlertTitle>
          <AlertDescription>
            <p data-testid="library-error-reason">{errorReason(query.error)}</p>
            <Button size="sm" variant="outline" className="mt-2" disabled={query.isFetching} onClick={() => void query.refetch()} data-testid="library-retry">
              <RotateCw aria-hidden="true" className={query.isFetching ? 'animate-spin' : undefined} />
              Retry
            </Button>
          </AlertDescription>
        </Alert>
      </LibraryShell>
    );
  }

  const selected = library.models.find(m => m.key === selectedKey) ?? null;
  const empty = library.models.length === 0;
  const emptyText = <p className="rounded-lg border border-dashed bg-background p-8 text-center text-muted-foreground" data-testid="library-empty">{EMPTY_TEXT}</p>;
  return (
    <LibraryShell>
      {query.isError && (
        <Alert variant="destructive" className="mb-4" data-testid="library-refresh-error">
          <CircleAlert aria-hidden="true" />
          <AlertTitle>The library could not be refreshed</AlertTitle>
          <AlertDescription>
            <p>{errorReason(query.error)}</p>
            <Button size="sm" variant="outline" className="mt-2" disabled={query.isFetching} onClick={() => void query.refetch()}>Retry</Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="mb-4 flex items-baseline gap-3">
        <h1 className="text-xl font-semibold tracking-tight">Library</h1>
        {library.models.length > 0 && <span className="text-sm text-muted-foreground" data-testid="library-count">{modelCount(library.models.length)}</span>}
        <Button size="sm" className="ml-auto self-center" disabled={adding} data-testid="library-add" onClick={() => setAdding(true)}>
          <Plus aria-hidden="true" />
          Add a model
        </Button>
      </div>
      {empty && !adding ? emptyText : (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
          <div>
            {empty ? emptyText : <ModelList models={library.models} selectedKey={selectedKey} onSelect={setSelectedKey} />}
          </div>
          <div>
            {adding ? (
              <ImportPanel
                known={library.knownFamilies}
                models={library.models}
                onClose={() => setAdding(false)}
                onAdded={model => { setSelectedKey(model.key); setAdding(false); }}
                onSelect={setSelectedKey}
              />
            ) : selected ? (
              <ModelPanel model={selected} known={library.knownFamilies} onDeleted={() => setSelectedKey(null)} />
            ) : (
              <p className="rounded-lg border border-dashed bg-background p-8 text-center text-muted-foreground" data-testid="library-hint">{SELECT_HINT}</p>
            )}
          </div>
        </div>
      )}
    </LibraryShell>
  );
}
