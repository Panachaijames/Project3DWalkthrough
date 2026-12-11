// The mock API's hosting part (step H2, docs/contract-issues/H1.md sections 1.2 - 1.4): the session routes and the client
// links, as the real server answers them.
//   * Sign-in is OFF by default: GET /api/session -> {signInRequired: false, signedIn: true}, POST and DELETE /api/session 204,
//     and no other route asks for anything, so every existing test runs as before. `hosting.signInOn(password)` turns it on
//     for a test: this "browser" then has no session until POST /api/session gets the password; every route but the session
//     routes and GET /api/health then answers 401 `signin_required` (as the server's guard does) while it has none.
//   * `expireSession()` is the cookie ending (12 hours, or a new staff password): signedIn false again, sign-in still on.
//   * `blockSignIn(seconds)` is the throttle: POST /api/session answers 429 `too_many_tries` (details.retryAfterSeconds)
//     without looking at the password, until `unblockSignIn()`.
//   * Client links per version: GET / PUT / DELETE .../share ({on: false} or {on: true, code}; PUT keeps the code it has, DELETE
//     drops it and a later PUT makes a new one; DELETE answers 200 {on: false}). The version must exist (the core checks).
// One mock = one browser: the cookie is the `signedIn` flag.
import { randomBytes } from 'node:crypto';
import type { ShareState } from '../../src/api/generated/types.gen';
import { error, json, noContent, type MockRequest, type MockResponse } from './http';

export interface HostingMock {
  /** The server asks for the staff password (default false). */
  readonly signInRequired: boolean;
  /** This browser holds a valid session (true while sign-in is off). */
  readonly signedIn: boolean;
  /** Turns the sign-in on; this browser has no session yet, unless `signedIn` (the cookie is there already). */
  signInOn(password?: string, opts?: { signedIn?: boolean }): void;
  /** Turns it off again. */
  signInOff(): void;
  /** The session ends (the cookie expired): the next call is answered 401 signin_required. */
  expireSession(): void;
  /** POST /api/session answers 429 for `seconds` (retryAfterSeconds) until unblockSignIn. */
  blockSignIn(seconds: number): void;
  unblockSignIn(): void;
  /** The wrong passwords posted so far. */
  readonly wrongPasswords: number;
  /** A version's client link as the server holds it (a copy). */
  share(projectId: string, version: number): ShareState;
  /** Sets a link directly (as if made earlier); returns its code. */
  setShare(projectId: string, version: number, on: boolean): string | null;
  /** Called by the core before every route: the session routes, and the guard. Null: the core goes on. */
  gate(req: MockRequest, method: string, parts: string[]): MockResponse | null;
  /** GET / PUT / DELETE of a version's share route (the core has checked the project and the version). */
  shareRoute(method: string, projectId: string, version: number): MockResponse;
}

export const MOCK_PASSWORD = 'staff-password';

export function createHostingMock(): HostingMock {
  let required = false;
  let password = MOCK_PASSWORD;
  let signedIn = true;
  let blockedFor: number | null = null;
  let wrong = 0;
  const codes = new Map<string, string>();
  const keyOf = (id: string, n: number) => `${id}/${n}`;
  const stateOf = (id: string, n: number): ShareState => {
    const code = codes.get(keyOf(id, n));
    return code ? { on: true, code } : { on: false };
  };
  const newCode = () => randomBytes(24).toString('base64url');          // 32 URL-safe characters, as the server's

  function session(method: string, body: string | null | undefined): MockResponse {
    if (method === 'GET') return json(200, { signInRequired: required, signedIn: required ? signedIn : true });
    if (method === 'DELETE') {
      if (required) signedIn = false;
      return noContent();
    }
    if (method !== 'POST') return error(405, 'method_not_allowed', `${method} is not allowed here.`);
    if (!required) return noContent();
    if (blockedFor !== null) return error(429, 'too_many_tries', 'Too many wrong passwords.', { retryAfterSeconds: blockedFor });
    let given: unknown;
    try { given = (JSON.parse(body ?? '') as { password?: unknown }).password; } catch { given = undefined; }
    if (typeof given !== 'string') return json(422, { detail: [{ loc: ['body', 'password'], msg: 'Field required', type: 'missing' }] });
    if (given !== password) {
      wrong += 1;
      return error(401, 'wrong_password', 'The password is not right.');
    }
    signedIn = true;
    return noContent();
  }

  return {
    get signInRequired() { return required; },
    get signedIn() { return required ? signedIn : true; },
    signInOn(next = MOCK_PASSWORD, opts = {}) { required = true; password = next; signedIn = opts.signedIn === true; },
    signInOff() { required = false; signedIn = true; },
    expireSession() { signedIn = false; },
    blockSignIn(seconds) { blockedFor = seconds; },
    unblockSignIn() { blockedFor = null; },
    get wrongPasswords() { return wrong; },
    share: (id, n) => stateOf(id, n),
    setShare(id, n, on) {
      if (on) codes.set(keyOf(id, n), codes.get(keyOf(id, n)) ?? newCode()); else codes.delete(keyOf(id, n));
      return codes.get(keyOf(id, n)) ?? null;
    },
    gate(req, method, parts) {
      if (parts[1] === 'session' && parts.length === 2) return session(method, req.body);
      if (!required || signedIn) return null;
      if (method === 'GET' && parts[1] === 'health' && parts.length === 2) return null;
      if (method === 'GET' && parts[1] === 'share' && parts.length === 3) return null;     // the public page
      return error(401, 'signin_required', 'Sign in first.');
    },
    shareRoute(method, id, n) {
      if (method === 'GET') return json(200, stateOf(id, n));
      if (method === 'PUT') {
        if (!codes.has(keyOf(id, n))) codes.set(keyOf(id, n), newCode());
        return json(200, stateOf(id, n));
      }
      if (method === 'DELETE') {
        codes.delete(keyOf(id, n));
        return json(200, { on: false });
      }
      return error(405, 'method_not_allowed', `${method} is not allowed here.`);
    },
  };
}
