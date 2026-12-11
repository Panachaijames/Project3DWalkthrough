// "Sign out" in the app bar (step H2): DELETE /api/session (the server clears the cookie), then the sign-in page. The app bar
// shows it only when the server asks for a sign-in (lib/session.ts), so a local run has no such button. The pages' cached
// answers are dropped by the sign-in page itself when it appears (pages/SignInPage.tsx), so nothing of the session stays in
// memory. When the server cannot be reached the user is NOT shown as signed out (the cookie would still be there): the
// button says so and can be tried again.
import { LogOut } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { signOut } from '@/api/generated/sdk.gen';
import { Button } from '@/components/ui/button';
import { errorReason } from '@/lib/format';
import { setSignInState, SIGN_IN_PATH } from '@/lib/session';

export function SignOutButton() {
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const out = async () => {
    if (busy) return;
    setBusy(true);
    setFailure(null);
    try {
      await signOut({ throwOnError: true });
    } catch (err) {
      setFailure(errorReason(err));
      setBusy(false);
      return;
    }
    setSignInState({ signInRequired: true, signedIn: false });
    await navigate(SIGN_IN_PATH, { replace: true });
  };

  return (
    <Button
      variant={failure === null ? 'ghost' : 'destructive'}
      size="sm"
      disabled={busy}
      title={failure === null ? 'Sign out of the staff app' : `Not signed out: ${failure}`}
      onClick={() => void out()}
      data-testid="sign-out"
    >
      <LogOut aria-hidden="true" />
      {failure === null ? 'Sign out' : 'Try sign out again'}
    </Button>
  );
}
