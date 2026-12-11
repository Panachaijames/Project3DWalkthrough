// Hosting (step H2, docs/hosting/HOSTING-PLAN.md): the sign-in state of this tab, and the one redirect to the sign-in page.
//
// The server has one shared staff password when it runs hosted (H1: GET /api/session -> {signInRequired, signedIn}); a local
// `npm run dev` has none, and then nothing here shows or changes anything. The state is a tiny store of its own (not the
// query cache, no provider needed: the app bar reads it too), filled once at start-up by bootstrapSession() and moved by
// the sign-in page, Sign out and the central 401 handler. The default is "sign-in off", so every screen mounted without a
// start-up (the unit tests, an API that does not know /api/session) behaves exactly as it did before hosting.
//
// Where a signed-out visitor lands: main.tsx asks the API first, and when a sign-in is needed it puts
// /sign-in?next=<the address asked for> into the address bar BEFORE the router starts, so no page loader runs (and no 401s
// fly) behind the sign-in page. Later, any API call answered 401 `signin_required` (api/client.ts onSignInRequired) sends
// the user there from the page they were on or were going to; after signing in the page goes back to `next`.
import { useSyncExternalStore } from 'react';
import type { DataRouter } from 'react-router';
import { onSignInRequired } from '@/api/client';
import { getSession } from '@/api/generated/sdk.gen';

export const SIGN_IN_PATH = '/sign-in';
/** Where a sign-in goes when no (usable) page was asked for. */
export const AFTER_SIGN_IN = '/projects';
/** How long start-up waits for GET /api/session before it goes on without a sign-in page (the pages show their own errors). */
export const SESSION_CHECK_MS = 5_000;

export interface SignInState {
  /** The server asks for the staff password. */
  signInRequired: boolean;
  /** This browser holds a valid session (always true while sign-in is off). */
  signedIn: boolean;
}

const OFF: SignInState = { signInRequired: false, signedIn: true };
let state: SignInState = OFF;
const subscribers = new Set<() => void>();

export const getSignInState = (): SignInState => state;

export function setSignInState(next: SignInState): void {
  if (next.signInRequired === state.signInRequired && next.signedIn === state.signedIn) return;
  state = { signInRequired: next.signInRequired, signedIn: next.signedIn };
  for (const notify of [...subscribers]) notify();
}

/** Back to "sign-in off" (the tests' start). */
export const resetSignInState = (): void => setSignInState(OFF);

export function subscribeSignInState(notify: () => void): () => void {
  subscribers.add(notify);
  return () => { subscribers.delete(notify); };
}

/** The state as a React value: the app bar shows Sign out only when `signInRequired`. */
export function useSignInState(): SignInState {
  return useSyncExternalStore(subscribeSignInState, getSignInState, getSignInState);
}

/**
 * Asks the API once whether it wants a sign-in (and whether this browser has a session). Any failure (the API does not
 * answer, an older API without the route, an answer that is not the expected shape) leaves "sign-in off": the pages then
 * show their own errors as they always did, and a later 401 `signin_required` still sends the user to the sign-in page.
 */
export async function bootstrapSession(timeoutMs = SESSION_CHECK_MS): Promise<SignInState> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const { data } = await getSession({ signal: controller.signal, throwOnError: true });
    if (data && typeof data === 'object' && typeof data.signInRequired === 'boolean') {
      setSignInState({ signInRequired: data.signInRequired, signedIn: data.signInRequired ? data.signedIn === true : true });
    }
  } catch {
    // no gate; see above
  } finally {
    clearTimeout(timer);
  }
  return state;
}

/** /sign-in?next=<the page asked for>. */
export function signInAddress(from: string): string {
  return `${SIGN_IN_PATH}?next=${encodeURIComponent(from)}`;
}

const isSignInPath = (address: string): boolean => /^\/sign-in(?:[/?#]|$)/.test(address);

/**
 * A `next` from the address bar made safe: only a path of this app (one leading slash, no backslash or control character,
 * not the sign-in page itself); anything else is the project list.
 */
export function safeNext(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//')) return AFTER_SIGN_IN;
  if (/[\u0000-\u001f\u007f\\]/.test(raw) || isSignInPath(raw)) return AFTER_SIGN_IN;
  return raw;
}

/** The page to go back to after signing in, from the sign-in page's query string. */
export const nextOf = (search: string): string => safeNext(new URLSearchParams(search).get('next'));

/** The address the router should start on: `here` itself, or the sign-in page (keeping `here`) when a sign-in is needed. */
export function startAddress(here: string): string {
  if (!state.signInRequired || state.signedIn || isSignInPath(here)) return here;
  return signInAddress(here);
}

/**
 * Sends the user to the sign-in page whenever an API call is answered 401 `signin_required`, from the page they are on (or
 * the one a navigation in progress is loading), keeping it as `next`. One handler for the whole app: no call site knows
 * about it. Returns the function that disconnects it.
 */
export function connectSignInRedirect(router: Pick<DataRouter, 'navigate' | 'state'>): () => void {
  let going: Promise<void> | null = null;
  return onSignInRequired(() => {
    setSignInState({ signInRequired: true, signedIn: false });
    if (going) return;                                // several calls failed together: one trip to the sign-in page
    const at = router.state.navigation.location ?? router.state.location;
    if (at.pathname === SIGN_IN_PATH) return;         // already there
    going = Promise.resolve(router.navigate(signInAddress(`${at.pathname}${at.search}${at.hash}`), { replace: true }))
      .catch(() => undefined)
      .finally(() => { going = null; });
  });
}
