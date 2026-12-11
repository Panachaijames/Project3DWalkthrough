// Hosting (step H2, docs/hosting/HOSTING-PLAN.md; the server's side is H1, docs/contract-issues/H1.md): the sign-in gate, the one
// 401 handler, Sign out, the client link panel and vercel.json, over the mock API (test/mock-api/hosting.ts) in a memory
// router started the way main.tsx starts the app: bootstrapSession(), then startAddress(), then connectSignInRedirect().
// Sign-in is OFF in the mock unless a test turns it on, so the first group also pins "nothing changes when it is off".
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '@/api/client';
import { ApiError, isSignInRequired, onSignInRequired, toApiError } from '@/api/client';
import { CLIENT_LINK_NOTE, CLIENT_LINK_OFF_TEXT, clientLinkUrl, signInTooManyText } from '@/lib/format';
import {
  bootstrapSession, connectSignInRedirect, getSignInState, nextOf, resetSignInState, safeNext, setSignInState, signInAddress, startAddress,
} from '@/lib/session';
import { createRoutes } from '@/router';
import { resetFakeViewer } from './fake-viewer';
import { all, click, render, settle, stubWebGL, text, typeInto, waitFor } from './helpers';
import { createMockApi, type MockApi } from './mock-api/core';
import { mockFetch, type MockFetchOptions } from './mock-api/fetch';
import { MOCK_PASSWORD } from './mock-api/hosting';

vi.mock('@walkthrough/viewer', async () => vi.importActual('./fake-viewer'));

let restoreWebGL: () => void = () => undefined;
beforeEach(() => {
  resetFakeViewer();
  restoreWebGL = stubWebGL();
  resetSignInState();
  document.title = '';
});
afterEach(async () => {
  restoreWebGL();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  resetSignInState();
  document.body.replaceChildren();
});

const opened: { unmount(): Promise<void> }[] = [];
const disconnects: (() => void)[] = [];
afterEach(async () => {
  while (disconnects.length) disconnects.pop()!();
  while (opened.length) await opened.pop()!.unmount();
});

/** The app as main.tsx starts it: the session asked once, the address moved to /sign-in when needed, the one 401 handler. */
async function openApp(path: string, opts: { mock?: MockApi; fetch?: MockFetchOptions; configure?: (mock: MockApi) => void } = {}) {
  const mock = opts.mock ?? createMockApi();
  opts.configure?.(mock);
  vi.stubGlobal('fetch', mockFetch(mock, opts.fetch));
  await bootstrapSession();
  const queryClient = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false } } });
  const router = createMemoryRouter(createRoutes(queryClient), { initialEntries: [startAddress(path)] });
  disconnects.push(connectSignInRedirect(router));
  const v = await render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  opened.push(v);
  return { v, router, mock, queryClient, body: document.body };
}

const here = (app: { router: { state: { location: { pathname: string; search: string } } } }) => `${app.router.state.location.pathname}${app.router.state.location.search}`;
const sessionCalls = (mock: MockApi) => mock.requests.filter(r => r.path === '/api/session').map(r => r.method);
const q = (testid: string) => document.body.querySelector(`[data-testid=${testid}]`);
const cards = () => all(document.body, '[data-testid=project-card]');
const BANK = '/projects/bank-sampeng/v/2';

async function signInWith(password: string) {
  await typeInto(q('sign-in-password'), password);
  await click(q('sign-in-submit'));
}

describe('sign-in off (a local run): nothing changes', () => {
  it('asks GET /api/session once at start and never again; no sign-in page, no Sign out', async () => {
    const app = await openApp('/projects');
    await waitFor(() => cards().length === 4);
    expect(getSignInState()).toEqual({ signInRequired: false, signedIn: true });
    expect(q('sign-in-page')).toBeNull();
    expect(q('sign-out')).toBeNull();
    expect(here(app)).toBe('/projects');
    // go on to a project page and back: still the one session request, no Sign out on any page
    await click(document.body.querySelector('[data-project-id=bank-sampeng] a[data-testid=card-link]'));
    await waitFor(() => q('project-page'));
    expect(q('sign-out')).toBeNull();
    expect(q('app-bar')).not.toBeNull();
    expect(sessionCalls(app.mock)).toEqual(['GET']);
  });

  it('/sign-in is Not found while the server asks for no sign-in', async () => {
    await openApp('/sign-in');
    await waitFor(() => q('not-found'));
    expect(q('sign-in-page')).toBeNull();
    expect(q('sign-out')).toBeNull();
  });

  it('an API without /api/session leaves sign-in off: the pages work as they did', async () => {
    await openApp('/projects', { fetch: { intercept: (_m, p) => (p === '/api/session' ? new Response(JSON.stringify({ error: { code: 'not_found', message: 'No route.', details: null } }), { status: 404, headers: { 'content-type': 'application/json' } }) : undefined) } });
    await waitFor(() => cards().length === 4);
    expect(getSignInState().signInRequired).toBe(false);
    expect(q('sign-in-page')).toBeNull();
    expect(q('sign-out')).toBeNull();
  });

  it('an API that does not answer /api/session at start leaves sign-in off too', async () => {
    await openApp('/projects', { fetch: { intercept: (_m, p) => { if (p === '/api/session') throw new TypeError('Failed to fetch'); return undefined; } } });
    await waitFor(() => cards().length === 4);
    expect(getSignInState().signInRequired).toBe(false);
    expect(q('sign-out')).toBeNull();
  });
});

describe('sign-in on, not signed in', () => {
  it('shows the sign-in page instead of the app, before any page asks the API for data', async () => {
    const app = await openApp(BANK, { configure: m => m.hosting.signInOn() });
    await waitFor(() => q('sign-in-page'));
    expect(app.router.state.location.pathname).toBe('/sign-in');
    expect(app.router.state.location.search).toBe(`?next=${encodeURIComponent(BANK)}`);
    expect(q('project-page')).toBeNull();
    expect(q('app-bar')).toBeNull();
    expect(q('sign-out')).toBeNull();
    expect(app.mock.requests.map(r => `${r.method} ${r.path}`)).toEqual(['GET /api/session']);
    expect(document.title).toBe('Sign in · Walkthrough');
    const input = q('sign-in-password') as HTMLInputElement;
    expect(input.type).toBe('password');
    expect(input.getAttribute('autocomplete')).toBe('current-password');
    expect(text(document.body.querySelector('label[for=sign-in-password]'))).toBe('Password');
    expect(text(q('sign-in-submit'))).toBe('Sign in');
    expect(all(document.body, 'input')).toHaveLength(1);
    expect(q('sign-in-message')).toBeNull();
  });

  it('a wrong password: "That password is not right", the field emptied, still on the sign-in page', async () => {
    const app = await openApp(BANK, { configure: m => m.hosting.signInOn() });
    await waitFor(() => q('sign-in-page'));
    await signInWith('not-it');
    await waitFor(() => q('sign-in-message'));
    expect(text(q('sign-in-message'))).toBe('That password is not right');
    expect(q('sign-in-message')?.getAttribute('role')).toBe('alert');
    expect((q('sign-in-password') as HTMLInputElement).value).toBe('');
    expect(app.router.state.location.pathname).toBe('/sign-in');
    expect(app.mock.hosting.wrongPasswords).toBe(1);
    // the message goes with the next try
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => q('project-page'));
    expect(q('sign-in-message')).toBeNull();
  });

  it('too many tries (429): says how long to wait, in minutes', async () => {
    const app = await openApp(BANK, { configure: m => { m.hosting.signInOn(); m.hosting.blockSignIn(600); } });
    await waitFor(() => q('sign-in-page'));
    await signInWith(MOCK_PASSWORD);                                  // even the right one waits
    await waitFor(() => q('sign-in-message'));
    expect(text(q('sign-in-message'))).toBe('Too many wrong passwords. Try again in about 10 minutes');
    expect(app.router.state.location.pathname).toBe('/sign-in');
    expect(app.mock.hosting.signedIn).toBe(false);
    app.mock.hosting.blockSignIn(61);
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => text(q('sign-in-message')) === 'Too many wrong passwords. Try again in about 2 minutes');
    app.mock.hosting.blockSignIn(5);
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => text(q('sign-in-message')) === 'Too many wrong passwords. Try again in about 1 minute');
    app.mock.hosting.unblockSignIn();
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => q('project-page'));
  });

  it('the minutes text: whole minutes up, at least one, a few minutes when the server gave no number', () => {
    expect(signInTooManyText(600)).toBe('Too many wrong passwords. Try again in about 10 minutes');
    expect(signInTooManyText(1)).toBe('Too many wrong passwords. Try again in about 1 minute');
    expect(signInTooManyText(0)).toBe('Too many wrong passwords. Try again in about 1 minute');
    expect(signInTooManyText(60)).toBe('Too many wrong passwords. Try again in about 1 minute');
    expect(signInTooManyText(121)).toBe('Too many wrong passwords. Try again in about 3 minutes');
    for (const bad of [undefined, null, 'soon', Number.NaN, -5]) expect(signInTooManyText(bad)).toBe('Too many wrong passwords. Try again in a few minutes');
  });

  it('an empty field sends nothing; a dead API says so', async () => {
    const app = await openApp(BANK, { configure: m => m.hosting.signInOn() });
    await waitFor(() => q('sign-in-page'));
    await click(q('sign-in-submit'));
    expect(text(q('sign-in-message'))).toBe('Type the password first');
    expect(sessionCalls(app.mock)).toEqual(['GET']);
    // the API stops answering: a plain reason, and the button works again
    vi.stubGlobal('fetch', mockFetch(app.mock, { intercept: () => { throw new TypeError('Failed to fetch'); } }));
    await signInWith('x');
    await waitFor(() => text(q('sign-in-message')).startsWith('Could not sign in'));
    expect(text(q('sign-in-message'))).toBe('Could not sign in: the API did not answer (is it running?)');
    expect((q('sign-in-submit') as HTMLButtonElement).disabled).toBe(false);
  });

  it('the right password goes back to the page that was asked for (query kept), and the app bar then has Sign out', async () => {
    const app = await openApp(`${BANK}?floor=L2`, { configure: m => m.hosting.signInOn() });
    await waitFor(() => q('sign-in-page'));
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => q('project-page'));
    expect(here(app)).toBe(`${BANK}?floor=L2`);
    expect(q('sign-in-page')).toBeNull();
    expect(text(q('sign-out'))).toBe('Sign out');
    expect(app.mock.hosting.signedIn).toBe(true);
    expect(getSignInState()).toEqual({ signInRequired: true, signedIn: true });
    expect(app.mock.requests.filter(r => r.method === 'POST' && r.path === '/api/session')).toHaveLength(1);
    expect(JSON.parse(app.mock.requests.find(r => r.method === 'POST')!.body ?? '{}')).toEqual({ password: MOCK_PASSWORD });
  });

  it('opened at / it goes to the project list; the list has Sign out too', async () => {
    const app = await openApp('/', { configure: m => m.hosting.signInOn() });
    await waitFor(() => q('sign-in-page'));
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => cards().length === 4);
    expect(here(app)).toBe('/projects');
    expect(q('sign-out')).not.toBeNull();
  });

  it('a sign-in page opened by hand with sign-in on and a session goes on at once; `next` is only ever a path of this app', async () => {
    const app = await openApp('/sign-in?next=%2Fprojects', { configure: m => m.hosting.signInOn(MOCK_PASSWORD, { signedIn: true }) });
    await waitFor(() => cards().length === 4);
    expect(here(app)).toBe('/projects');
    expect(safeNext('/projects/x/v/1?a=b#c')).toBe('/projects/x/v/1?a=b#c');
    for (const bad of [null, undefined, '', 'https://evil.example/', '//evil.example/x', '/\\evil.example', '/\t/evil.example', 'projects', '/sign-in', '/sign-in?next=/x', '/sign-in/x']) {
      expect(safeNext(bad)).toBe('/projects');
    }
    expect(nextOf('?next=%2Fprojects%2Fa%3Fx%3D1')).toBe('/projects/a?x=1');
    expect(nextOf('')).toBe('/projects');
    expect(signInAddress('/projects/a?x=1')).toBe('/sign-in?next=%2Fprojects%2Fa%3Fx%3D1');
    expect(startAddress('/sign-in?next=%2Fx')).toBe('/sign-in?next=%2Fx');
  });

  it('the password is never put into an address or kept: only the one POST body carries it', async () => {
    const app = await openApp(BANK, { configure: m => m.hosting.signInOn() });
    await waitFor(() => q('sign-in-page'));
    await signInWith('not-it');
    await waitFor(() => q('sign-in-message'));
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => q('project-page'));
    expect(JSON.stringify(app.router.state.location)).not.toContain(MOCK_PASSWORD);
    expect(app.mock.requests.filter(r => r.path.includes(MOCK_PASSWORD) || (r.query ?? '').includes(MOCK_PASSWORD))).toHaveLength(0);
    const stored = Array.from({ length: localStorage.length }, (_, i) => `${localStorage.key(i)}=${localStorage.getItem(localStorage.key(i)!)}`).join('\n');
    expect(stored).not.toContain(MOCK_PASSWORD);
  });
});

describe('a 401 signin_required on any later call', () => {
  it('a page load: to the sign-in page keeping where it was going, and back after signing in', async () => {
    const app = await openApp('/projects', { configure: m => m.hosting.signInOn(MOCK_PASSWORD, { signedIn: true }) });
    await waitFor(() => cards().length === 4);
    app.mock.hosting.expireSession();                                    // the cookie ended (12 hours, or a new password)
    await click(document.body.querySelector('[data-project-id=bank-sampeng] a[data-testid=card-link]'));
    await waitFor(() => q('sign-in-page'));
    expect(app.router.state.location.pathname).toBe('/sign-in');
    expect(nextOf(app.router.state.location.search)).toBe('/projects/bank-sampeng');
    expect(getSignInState()).toEqual({ signInRequired: true, signedIn: false });
    expect(q('sign-out')).toBeNull();
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => q('project-page'));
    expect(app.router.state.location.pathname).toBe(BANK);           // /projects/bank-sampeng goes on to its latest version
    expect(q('sign-in-page')).toBeNull();
  });

  it('a call made by a page already on screen (not a loader) does the same, from that page', async () => {
    const app = await openApp(BANK, { configure: m => m.hosting.signInOn(MOCK_PASSWORD, { signedIn: true }) });
    await waitFor(() => q('project-page'));
    app.mock.hosting.expireSession();
    await click(q('client-link-toggle'));                                // GET .../share -> 401
    await waitFor(() => q('sign-in-page'));
    expect(nextOf(app.router.state.location.search)).toBe(BANK);
    expect(q('client-link-panel')).toBeNull();
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => q('project-page'));
    expect(here(app)).toBe(BANK);
  });

  it('several calls failing together send the user there once', async () => {
    const app = await openApp('/projects', { configure: m => m.hosting.signInOn(MOCK_PASSWORD, { signedIn: true }) });
    await waitFor(() => cards().length === 4);
    app.mock.hosting.expireSession();
    const spy = vi.spyOn(app.router, 'navigate');
    await app.router.navigate('/projects/hotel-lobby/v/1');
    await waitFor(() => q('sign-in-page'));
    await settle(20);
    expect(spy.mock.calls.map(c => String(c[0]))).toEqual(['/projects/hotel-lobby/v/1', signInAddress('/projects/hotel-lobby/v/1')]);
  });

  it('the one place is toApiError: the generated client, the raw fetches and any listener; only 401 signin_required', async () => {
    const seen: string[] = [];
    const stop = onSignInRequired(() => seen.push('told'));
    const body = (status: number, code: string) => ({ error: { code, message: 'm', details: null }, status });
    const e1 = toApiError(body(401, 'signin_required'), new Response(null, { status: 401 }));
    expect(isSignInRequired(e1)).toBe(true);
    expect(seen).toEqual(['told']);
    toApiError(e1, new Response(null, { status: 401 }));                // an ApiError passed on again: not told twice
    toApiError(body(401, 'wrong_password'), new Response(null, { status: 401 }));
    toApiError(body(403, 'signin_required'), new Response(null, { status: 403 }));
    toApiError(body(404, 'project_not_found'), new Response(null, { status: 404 }));
    toApiError(undefined, undefined);
    toApiError('Unauthorized', new Response(null, { status: 401 }));
    expect(seen).toEqual(['told']);
    expect(new ApiError(401, 'signin_required', 'x')).toBeInstanceOf(Error);
    stop();
    toApiError(body(401, 'signin_required'), new Response(null, { status: 401 }));
    expect(seen).toEqual(['told']);
  });
});

describe('Sign out', () => {
  it('DELETE /api/session, then the sign-in page; the cache is emptied; signing in again goes to the project list', async () => {
    const app = await openApp(BANK, { configure: m => m.hosting.signInOn(MOCK_PASSWORD, { signedIn: true }) });
    await waitFor(() => q('project-page'));
    expect(app.queryClient.getQueryCache().getAll().length).toBeGreaterThan(0);
    await click(q('sign-out'));
    await waitFor(() => q('sign-in-page'));
    expect(app.mock.requests.some(r => r.method === 'DELETE' && r.path === '/api/session')).toBe(true);
    expect(app.mock.hosting.signedIn).toBe(false);
    expect(app.router.state.location.pathname).toBe('/sign-in');
    expect(app.router.state.location.search).toBe('');
    expect(q('sign-out')).toBeNull();
    expect(q('project-page')).toBeNull();
    expect(app.queryClient.getQueryCache().getAll()).toHaveLength(0);                // emptied as the sign-in page appears
    await signInWith(MOCK_PASSWORD);
    await waitFor(() => cards().length === 4);
    expect(here(app)).toBe('/projects');
  });

  it('when the server cannot be reached the user is not shown as signed out: the button says so and can be tried again', async () => {
    let down = true;
    const app = await openApp('/projects', {
      configure: m => m.hosting.signInOn(MOCK_PASSWORD, { signedIn: true }),
      fetch: { intercept: (m, p) => { if (down && m === 'DELETE' && p === '/api/session') throw new TypeError('Failed to fetch'); return undefined; } },
    });
    await waitFor(() => cards().length === 4);
    await click(q('sign-out'));
    await waitFor(() => text(q('sign-out')) === 'Try sign out again');
    expect(here(app)).toBe('/projects');
    expect(q('sign-out')?.getAttribute('title')).toBe('Not signed out: the API did not answer (is it running?)');
    expect(app.mock.hosting.signedIn).toBe(true);
    down = false;
    await click(q('sign-out'));
    await waitFor(() => q('sign-in-page'));
  });
});

describe('the Client link panel (version page)', () => {
  const origin = () => window.location.origin;
  let clipboard: ReturnType<typeof vi.fn>;
  const setClipboard = (writeText: (t: string) => Promise<void>) => {
    clipboard = vi.fn(writeText);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: clipboard } });
  };
  const originalExec = (document as unknown as { execCommand?: unknown }).execCommand;
  afterEach(() => {
    delete (navigator as unknown as { clipboard?: unknown }).clipboard;
    (document as unknown as { execCommand?: unknown }).execCommand = originalExec;
  });
  const originalConfirm = window.confirm;
  afterEach(() => { window.confirm = originalConfirm; });
  const confirmWith = (answer: boolean) => {
    const ask = vi.fn((_message?: string) => answer);
    window.confirm = ask as unknown as typeof window.confirm;
    return ask;
  };
  const shareCalls = (mock: MockApi) => mock.requests.filter(r => r.path.endsWith('/share')).map(r => r.method);

  it('a button in the app bar; the panel stays shut (no request) until it is opened', async () => {
    const app = await openApp(BANK);
    await waitFor(() => q('project-page'));
    expect(text(q('client-link-toggle'))).toBe('Client link');
    expect(q('app-bar')?.contains(q('client-link-toggle'))).toBe(true);
    expect(q('client-link-panel')).toBeNull();
    expect(shareCalls(app.mock)).toEqual([]);
    await click(q('client-link-toggle'));
    await waitFor(() => q('client-link-create'));
    expect(q('client-link-toggle')?.getAttribute('aria-expanded')).toBe('true');
    expect(text(q('client-link-note'))).toBe("Anyone with this link can open this version's walkthrough, without a password.");
    expect(CLIENT_LINK_NOTE).toBe("Anyone with this link can open this version's walkthrough, without a password.");
    expect(q('client-link-address')).toBeNull();
    expect(shareCalls(app.mock)).toEqual(['GET']);
    await click(q('client-link-toggle'));                                  // closes again
    expect(q('client-link-panel')).toBeNull();
  });

  it('Create client link: PUT, then the full address /s/<code> in a read-only field, Copy, Open and Switch off', async () => {
    const app = await openApp(BANK);
    await waitFor(() => q('project-page'));
    await click(q('client-link-toggle'));
    await click(await waitFor(() => q('client-link-create')));
    const field = await waitFor(() => q('client-link-address')) as HTMLInputElement;
    expect(shareCalls(app.mock)).toEqual(['GET', 'PUT']);
    const { code } = app.mock.hosting.share('bank-sampeng', 2);
    expect(code).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(field.value).toBe(`${origin()}/s/${code}`);
    expect(field.value).toBe(clientLinkUrl(origin(), code!));
    expect(field.readOnly).toBe(true);
    expect(q('client-link-create')).toBeNull();
    expect(text(q('client-link-copy'))).toBe('Copy');
    expect(text(q('client-link-off'))).toBe('Switch off');
    const open = q('client-link-open') as HTMLAnchorElement;
    expect(text(open)).toBe('Open');
    expect(open.getAttribute('href')).toBe(`${origin()}/s/${code}`);
    expect(open.target).toBe('_blank');
    expect(open.rel).toContain('noopener');
    expect(text(q('client-link-note'))).toBe(CLIENT_LINK_NOTE);
    // the panel shows what the server holds: reopened on a version whose link is on already
    await click(q('client-link-toggle'));
    await click(q('client-link-toggle'));
    await waitFor(() => (q('client-link-address') as HTMLInputElement | null)?.value === `${origin()}/s/${code}`);
  });

  it('a link that is on already shows at once; an odd code is escaped in the address and shown as text only', async () => {
    const app = await openApp(BANK, { configure: m => { m.hosting.setShare('bank-sampeng', 2, true); } });
    await waitFor(() => q('project-page'));
    await click(q('client-link-toggle'));
    const field = await waitFor(() => q('client-link-address')) as HTMLInputElement;
    expect(field.value).toBe(`${origin()}/s/${app.mock.hosting.share('bank-sampeng', 2).code}`);
    expect(q('client-link-create')).toBeNull();
    expect(clientLinkUrl('https://x.example', '<img src=x onerror=alert(1)>')).toBe('https://x.example/s/%3Cimg%20src%3Dx%20onerror%3Dalert(1)%3E');
    expect(document.body.querySelector('[data-testid=client-link-panel] img')).toBeNull();
  });

  it('Copy puts the address on the clipboard and says "Copied"', async () => {
    const app = await openApp(BANK, { configure: m => { m.hosting.setShare('bank-sampeng', 2, true); } });
    setClipboard(async () => undefined);
    await waitFor(() => q('project-page'));
    await click(q('client-link-toggle'));
    await waitFor(() => q('client-link-address'));
    await click(q('client-link-copy'));
    expect(clipboard).toHaveBeenCalledTimes(1);
    expect(clipboard).toHaveBeenCalledWith(`${origin()}/s/${app.mock.hosting.share('bank-sampeng', 2).code}`);
    await waitFor(() => text(q('client-link-copy-note')) === 'Copied');
  });

  it('when the clipboard is refused the text is selected and the panel says to press Ctrl+C', async () => {
    const app = await openApp(BANK, { configure: m => { m.hosting.setShare('bank-sampeng', 2, true); } });
    setClipboard(async () => { throw new DOMException('denied', 'NotAllowedError'); });
    await waitFor(() => q('project-page'));
    await click(q('client-link-toggle'));
    const field = await waitFor(() => q('client-link-address')) as HTMLInputElement;
    const exec = vi.fn(() => false);
    (document as unknown as { execCommand: unknown }).execCommand = exec;
    await click(q('client-link-copy'));
    await waitFor(() => text(q('client-link-copy-note')) === 'Press Ctrl+C to copy the selected address');
    expect(clipboard).toHaveBeenCalledTimes(1);
    expect(exec).toHaveBeenCalledWith('copy');
    expect(field.selectionStart).toBe(0);
    expect(field.selectionEnd).toBe(field.value.length);
    expect(field.value).toBe(`${origin()}/s/${app.mock.hosting.share('bank-sampeng', 2).code}`);
  });

  it('with no clipboard at all the same: selected, and the note', async () => {
    await openApp(BANK, { configure: m => { m.hosting.setShare('bank-sampeng', 2, true); } });
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    (document as unknown as { execCommand: unknown }).execCommand = () => false;
    await waitFor(() => q('project-page'));
    await click(q('client-link-toggle'));
    const field = await waitFor(() => q('client-link-address')) as HTMLInputElement;
    await click(q('client-link-copy'));
    await waitFor(() => text(q('client-link-copy-note')) === 'Press Ctrl+C to copy the selected address');
    expect((field.selectionEnd ?? 0) - (field.selectionStart ?? 0)).toBe(field.value.length);
  });

  it('Switch off asks first (Cancel sends nothing); OK sends DELETE, the panel offers Create again, and a new link has a new address', async () => {
    const app = await openApp(BANK, { configure: m => { m.hosting.setShare('bank-sampeng', 2, true); } });
    const first = app.mock.hosting.share('bank-sampeng', 2).code;
    await waitFor(() => q('project-page'));
    await click(q('client-link-toggle'));
    await waitFor(() => q('client-link-address'));
    const ask = confirmWith(false);
    await click(q('client-link-off'));
    expect(ask).toHaveBeenCalledTimes(1);
    expect(ask).toHaveBeenCalledWith('The link stops working at once. Switching it on again gives a new address.');
    expect(CLIENT_LINK_OFF_TEXT).toBe('The link stops working at once. Switching it on again gives a new address.');
    expect(shareCalls(app.mock)).toEqual(['GET']);
    expect(app.mock.hosting.share('bank-sampeng', 2).on).toBe(true);
    expect(q('client-link-address')).not.toBeNull();
    ask.mockReturnValue(true);
    await click(q('client-link-off'));
    await waitFor(() => q('client-link-create'));
    expect(shareCalls(app.mock)).toEqual(['GET', 'DELETE']);
    expect(app.mock.hosting.share('bank-sampeng', 2)).toEqual({ on: false });
    expect(q('client-link-address')).toBeNull();
    expect(q('client-link-copy')).toBeNull();
    await click(q('client-link-create'));
    const field = await waitFor(() => q('client-link-address')) as HTMLInputElement;
    const second = app.mock.hosting.share('bank-sampeng', 2).code;
    expect(second).not.toBe(first);
    expect(field.value).toBe(`${origin()}/s/${second}`);
  });

  it('a failed create, a failed switch-off and an unreadable link each say why; Try again reads it again', async () => {
    let failShare = true;
    const app = await openApp(BANK, {
      fetch: {
        intercept: (m, p) => (failShare && p.endsWith('/share') && m !== 'DELETE'
          ? new Response(JSON.stringify({ error: { code: 'store_down', message: 'the store is not readable', details: null } }), { status: 500, headers: { 'content-type': 'application/json' } })
          : undefined),
      },
    });
    await waitFor(() => q('project-page'));
    await click(q('client-link-toggle'));
    await waitFor(() => q('client-link-load-error'));
    expect(text(q('client-link-load-error-reason'))).toBe('The client link could not be read: the store is not readable');
    expect(q('client-link-create')).toBeNull();
    failShare = false;
    await click(q('client-link-retry'));
    await click(await waitFor(() => q('client-link-create')));
    await waitFor(() => q('client-link-address'));
    // now the switch-off fails
    vi.stubGlobal('fetch', mockFetch(app.mock, { intercept: (m, p) => (m === 'DELETE' && p.endsWith('/share') ? new Response(JSON.stringify({ error: { code: 'busy', message: 'try later', details: null } }), { status: 409, headers: { 'content-type': 'application/json' } }) : undefined) }));
    confirmWith(true);
    await click(q('client-link-off'));
    await waitFor(() => q('client-link-error'));
    expect(text(q('client-link-error'))).toBe('The client link was not switched off: try later');
    expect(q('client-link-address')).not.toBeNull();
    expect(app.mock.hosting.share('bank-sampeng', 2).on).toBe(true);
  });

  it('Escape closes the panel', async () => {
    await openApp(BANK);
    await waitFor(() => q('project-page'));
    await click(q('client-link-toggle'));
    const panel = await waitFor(() => q('client-link-panel'));
    const { act } = await import('react');
    await act(async () => { panel.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); });
    expect(q('client-link-panel')).toBeNull();
  });
});

describe('vercel.json (the staff app on Vercel, root directory app)', () => {
  const file = path.resolve(__dirname, '..', '..', '..', 'vercel.json');
  const config = JSON.parse(readFileSync(file, 'utf8')) as {
    framework: unknown; installCommand: string; buildCommand: string; outputDirectory: string;
    rewrites: { source: string; destination: string }[];
    headers: { source: string; headers: { key: string; value: string }[] }[];
  };

  it('installs, builds and publishes the web app only (no Python, no local data)', () => {
    expect(config.framework).toBeNull();
    expect(config.installCommand).toBe('npm ci');
    expect(config.buildCommand).toBe('npm run build:web');
    const rootPackage = JSON.parse(readFileSync(path.resolve(__dirname, '..', '..', '..', 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(rootPackage.scripts['build:web']).toBe('npm run build -w @walkthrough/web');
    expect(JSON.parse(readFileSync(path.resolve(__dirname, '..', 'package.json'), 'utf8')).scripts.build).toBe('tsc --noEmit && vite build');
  });

  it('the output folder is the one vite.config.ts writes (<app root>/dist/web)', () => {
    const vite = readFileSync(path.resolve(__dirname, '..', 'vite.config.ts'), 'utf8');
    expect(vite).toMatch(/outDir: `\$\{appRoot\}\/dist\/web`/);
    expect(vite).toContain("const appRoot = slash(path.resolve(here, '../..'))");
    expect(config.outputDirectory).toBe('dist/web');
  });

  it('three rewrites in this order: the API, the client links, then the app\'s own router; the placeholder host exactly', () => {
    const host = 'https://YOUR-PC.YOUR-TAILNET.ts.net';
    expect(config.rewrites).toEqual([
      { source: '/api/:path*', destination: `${host}/api/:path*` },
      { source: '/s/:code', destination: `${host}/api/share/:code` },
      { source: '/(.*)', destination: '/index.html' },
    ]);
  });

  it('the HTML carries X-Frame-Options and Referrer-Policy; /s/ and /api/ (answered by the server) are left out', () => {
    expect(config.headers).toHaveLength(1);
    const rule = config.headers[0]!;
    expect(Object.fromEntries(rule.headers.map(h => [h.key, h.value]))).toEqual({ 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
    // Vercel's source is a path-to-regexp pattern: here a slash and one group holding a regex
    const re = new RegExp(`^${rule.source}$`);
    for (const page of ['/', '/projects', '/projects/bank-sampeng/v/2', '/sign-in', '/index.html', '/signed']) expect(re.test(page)).toBe(true);
    for (const other of ['/s/abc', '/s/', '/api/projects', '/api/share/abc', '/assets/index-abc.js']) expect(re.test(other)).toBe(false);
  });
});
