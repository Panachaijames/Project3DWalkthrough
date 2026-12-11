// The Library route's frame: the app bar (back to the projects, "Library") over the page's body. The router's HydrateFallback
// (LibraryPageFallback) is this frame with skeleton rows; the page itself uses it for every state. The route's loader starts
// the library's read without waiting for it, as the projects loader does, so the page shows the loading and error states.
import type { QueryClient } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { listLibraryOptions } from '@/api/generated/@tanstack/react-query.gen';
import { AppBar } from '@/components/AppBar';
import { Skeleton } from '@/components/ui/skeleton';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { libraryTitle } from './text';

export function libraryLoader(queryClient: QueryClient) {
  return () => {
    void queryClient.ensureQueryData(listLibraryOptions()).catch(() => undefined);   // the page shows the error
    return null;
  };
}

export function LibraryShell({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-svh bg-muted/30">
      <AppBar back title="Library" className="sticky top-0" />
      <main className="mx-auto w-full max-w-7xl px-6 py-6" data-testid="library-page">{children}</main>
    </div>
  );
}

export function LibrarySkeleton() {
  return (
    <div className="space-y-2" data-testid="library-skeleton">
      {[0, 1, 2, 3].map(i => <Skeleton key={i} className="h-16 w-full" />)}
    </div>
  );
}

/** The page while the router starts (HydrateFallback). */
export function LibraryPageFallback() {
  useDocumentTitle(libraryTitle());
  return <LibraryShell><LibrarySkeleton /></LibraryShell>;
}
