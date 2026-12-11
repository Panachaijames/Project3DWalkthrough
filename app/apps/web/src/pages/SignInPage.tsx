// /sign-in (step H2, docs/hosting/HOSTING-PLAN.md): the one shared staff password. Shown instead of the app when the server
// asks for a sign-in and this browser has no session (main.tsx starts the router here, keeping the page asked for as
// `?next=`), and when any later call is answered 401 `signin_required` (lib/session.ts). A right password gives the cookie
// (the server sets it; the page never sees it) and the page goes on to `next`. A wrong one says so plainly; too many wrong
// ones (429) says how long to wait. While sign-in is off (a local run) there is no such page: the address is Not found, as
// it was before hosting. The password lives in this component's state only: never stored, never put in an address.
// The page also empties the query cache when it appears (after Sign out, or when the session ended or the password was
// changed): nothing read under the old session stays in memory, and the page signed back in to loads its data again.
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, type FormEvent } from 'react';
import { Navigate, useLocation } from 'react-router';
import { ApiError } from '@/api/client';
import { signIn } from '@/api/generated/sdk.gen';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { APP_NAME, errorReason, SIGN_IN_EMPTY, SIGN_IN_WRONG, signInTitle, signInTooManyText } from '@/lib/format';
import { nextOf, setSignInState, useSignInState } from '@/lib/session';
import { useDocumentTitle } from '@/lib/useDocumentTitle';
import { NotFound } from './NotFound';

/** The words for a failed sign-in. */
export function signInFailureText(err: unknown): string {
  if (err instanceof ApiError && err.status === 401 && err.code === 'wrong_password') return SIGN_IN_WRONG;
  if (err instanceof ApiError && err.status === 429) return signInTooManyText(err.details?.retryAfterSeconds);
  return `Could not sign in: ${errorReason(err)}`;
}

export function SignInPage() {
  const state = useSignInState();
  const location = useLocation();
  if (!state.signInRequired) return <NotFound />;                    // sign-in is off: no such page
  if (state.signedIn) return <Navigate to={nextOf(location.search)} replace />;
  return <SignInForm />;
}

function SignInForm() {
  useDocumentTitle(signInTitle());
  const queryClient = useQueryClient();
  useEffect(() => { queryClient.clear(); }, [queryClient]);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (busy) return;
    if (!password) { setMessage(SIGN_IN_EMPTY); return; }
    setBusy(true);
    setMessage(null);
    try {
      await signIn({ body: { password }, throwOnError: true });
      // the cookie is set; the state change makes SignInPage go on to `next`
      setSignInState({ signInRequired: true, signedIn: true });
    } catch (err) {
      setMessage(signInFailureText(err));
      setPassword('');
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-svh items-center justify-center bg-muted/30 p-6">
      <main className="w-full max-w-sm rounded-lg border bg-background p-6 shadow-xs" data-testid="sign-in-page">
        <p className="text-sm font-semibold tracking-tight text-muted-foreground">{APP_NAME}</p>
        <h1 className="mt-1 text-xl font-semibold">Sign in</h1>
        <form className="mt-5 grid gap-4" onSubmit={e => void submit(e)} data-testid="sign-in-form">
          <div className="grid gap-2">
            <Label htmlFor="sign-in-password">Password</Label>
            <Input
              id="sign-in-password"
              name="password"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={e => setPassword(e.target.value)}
              aria-invalid={message !== null}
              aria-describedby={message !== null ? 'sign-in-message' : undefined}
              data-testid="sign-in-password"
            />
          </div>
          {message !== null && (
            <p id="sign-in-message" role="alert" className="text-sm text-destructive" data-testid="sign-in-message">{message}</p>
          )}
          <Button type="submit" disabled={busy} data-testid="sign-in-submit">Sign in</Button>
        </form>
      </main>
    </div>
  );
}
