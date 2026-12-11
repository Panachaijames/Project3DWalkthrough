// The staff app's entry (DESIGN.md 15): StrictMode on (the viewer wrapper is built for its double mount, 15.4),
// TanStack Query and the data-mode router.
// Hosting (step H2): the app first asks GET /api/session once (lib/session.ts). When the server wants a staff password and
// this browser has no session, the address bar is moved to /sign-in?next=<the page asked for> BEFORE the router starts, so no
// page loader runs behind the sign-in page; any later 401 `signin_required` does the same from where the user is
// (connectSignInRedirect). With sign-in off (a local run) the only difference from before is that one request.
import { QueryClientProvider } from '@tanstack/react-query';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router/dom';
import './api/client';
import './index.css';
import { createQueryClient } from './lib/queryClient';
import { bootstrapSession, connectSignInRedirect, startAddress } from './lib/session';
import { startUnsentSender } from './lib/useHeightsSaver';
import { createAppRouter } from './router';

const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('index.html has no #root element');

async function start(root: HTMLElement) {
  await bootstrapSession();
  const here = `${window.location.pathname}${window.location.search}${window.location.hash}`;
  const first = startAddress(here);
  if (first !== here) window.history.replaceState(null, '', first);

  const queryClient = createQueryClient();
  const router = createAppRouter(queryClient);
  connectSignInRedirect(router);
  // heights typed earlier and not saved yet (the API did not answer): sent once it does (lib/heightsOutbox.ts)
  startUnsentSender(queryClient);

  createRoot(root).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </StrictMode>,
  );
}

void start(rootElement);
