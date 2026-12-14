// "Client link" on the version page (step H2, docs/hosting/HOSTING-PLAN.md; the server's routes are H1's: GET / PUT / DELETE
// /api/projects/{id}/versions/{n}/share). A button in the app bar opens a small panel for this version:
//   * off:  "Create client link" (PUT: the server makes a long random code);
//   * on:   the full address `<this site>/s/<code>` in a read-only field, Copy (the clipboard; where the browser refuses,
//           the text is selected and the panel says to press Ctrl+C), Open (a new tab) and Switch off (DELETE, after the
//           browser's confirm: the link stops working at once and a later one has a new address).
// The panel asks the server only when it is opened, so the page makes no extra call while it is closed. Everything shown
// is React text (the address included; no HTML is ever made from a string). The page's own site forwards /s/<code> to the server
// (vercel.json); a local run has no such forwarding, so the address only opens on the hosted site.
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Copy, ExternalLink, Link2, Link2Off } from 'lucide-react';
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { confirmed } from '@/components/DeleteActions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { getShareOptions, getShareQueryKey } from '@/api/generated/@tanstack/react-query.gen';
import { deleteShare, putShare } from '@/api/generated/sdk.gen';
import type { ShareState } from '@/api/generated/types.gen';
import { CLIENT_LINK_LABEL, CLIENT_LINK_NOTE, CLIENT_LINK_OFF_TEXT, clientLinkUrl, errorReason } from '@/lib/format';

/** Puts `text` on the clipboard; true when it got there. Where the clipboard is refused, `input` is selected (and the old copy command tried). */
export async function copyToClipboard(text: string, input: HTMLInputElement | null): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // refused (no permission, an insecure page): select the text instead
  }
  if (!input) return false;
  input.focus();
  input.select();
  try {
    return typeof document.execCommand === 'function' && document.execCommand('copy');
  } catch {
    return false;
  }
}

export interface ClientLinkProps {
  projectId: string;
  version: number;
}

export function ClientLink({ projectId, version }: ClientLinkProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant={open ? 'secondary' : 'outline'}
        size="sm"
        aria-label={CLIENT_LINK_LABEL}
        title={CLIENT_LINK_LABEL}
        aria-expanded={open}
        aria-controls="client-link-panel"
        onClick={() => setOpen(o => !o)}
        data-testid="client-link-toggle"
      >
        <Link2 aria-hidden="true" />
        {/* words on a wide screen only, as the version page's other app-bar buttons (FV7 fault 2) */}
        <span className="hidden 2xl:inline">{CLIENT_LINK_LABEL}</span>
      </Button>
      {open && <ClientLinkPanel key={`${projectId}/${version}`} projectId={projectId} version={version} onClose={() => setOpen(false)} />}
    </>
  );
}

type Busy = 'create' | 'off' | null;
type CopyNote = 'copied' | 'select' | null;

function ClientLinkPanel({ projectId, version, onClose }: ClientLinkProps & { onClose: () => void }) {
  const path = { projectId, version };
  const queryClient = useQueryClient();
  const share = useQuery({ ...getShareOptions({ path }), staleTime: 0, retry: false });
  const [busy, setBusy] = useState<Busy>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [copyNote, setCopyNote] = useState<CopyNote>(null);
  const field = useRef<HTMLInputElement>(null);

  // "Copied" fades after a moment
  useEffect(() => {
    if (copyNote !== 'copied') return;
    const t = setTimeout(() => setCopyNote(null), 2_500);
    return () => clearTimeout(t);
  }, [copyNote]);

  const state: ShareState | undefined = share.data;
  const code = state?.on && state.code ? state.code : null;
  const url = code ? clientLinkUrl(window.location.origin, code) : null;
  const keep = (next: ShareState) => queryClient.setQueryData(getShareQueryKey({ path }), next);

  const create = async () => {
    if (busy) return;
    setBusy('create');
    setProblem(null);
    try {
      const { data } = await putShare({ path, throwOnError: true });
      keep(data);
    } catch (err) {
      setProblem(`The client link was not made: ${errorReason(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const switchOff = async () => {
    if (busy || !confirmed(CLIENT_LINK_OFF_TEXT)) return;
    setBusy('off');
    setProblem(null);
    setCopyNote(null);
    try {
      const { data } = await deleteShare({ path, throwOnError: true });
      keep(data && typeof data.on === 'boolean' ? data : { on: false });
    } catch (err) {
      setProblem(`The client link was not switched off: ${errorReason(err)}`);
    } finally {
      setBusy(null);
    }
  };

  const copy = async () => {
    if (!url) return;
    setCopyNote((await copyToClipboard(url, field.current)) ? 'copied' : 'select');
    if (field.current) field.current.select();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') { e.stopPropagation(); onClose(); }
  };

  return (
    <section
      id="client-link-panel"
      aria-label={CLIENT_LINK_LABEL}
      className="fixed top-14 right-3 z-30 grid w-[26rem] max-w-[calc(100vw-1.5rem)] gap-3 rounded-lg border bg-background p-3 text-sm shadow-md"
      onKeyDown={onKeyDown}
      data-testid="client-link-panel"
    >
      <h2 className="font-medium">{CLIENT_LINK_LABEL}</h2>

      {share.isPending && <p className="text-muted-foreground" data-testid="client-link-loading">Looking for the link...</p>}

      {share.isError && (
        <div className="grid gap-2" data-testid="client-link-load-error">
          <p role="alert" className="text-destructive" data-testid="client-link-load-error-reason">{`The client link could not be read: ${errorReason(share.error)}`}</p>
          <div>
            <Button size="sm" variant="outline" onClick={() => void share.refetch()} data-testid="client-link-retry">Try again</Button>
          </div>
        </div>
      )}

      {state && !code && (
        <div>
          <Button size="sm" disabled={busy !== null} onClick={() => void create()} data-testid="client-link-create">
            <Link2 aria-hidden="true" />
            Create client link
          </Button>
        </div>
      )}

      {state && code && url && (
        <div className="grid gap-2">
          <Input
            ref={field}
            readOnly
            value={url}
            aria-label="Client link address"
            onFocus={e => e.currentTarget.select()}
            className="font-mono text-xs"
            data-testid="client-link-address"
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button size="sm" variant="outline" onClick={() => void copy()} data-testid="client-link-copy">
              <Copy aria-hidden="true" />
              Copy
            </Button>
            <Button asChild size="sm" variant="outline">
              <a href={url} target="_blank" rel="noopener noreferrer" data-testid="client-link-open">
                <ExternalLink aria-hidden="true" />
                Open
              </a>
            </Button>
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto text-muted-foreground hover:text-destructive"
              disabled={busy !== null}
              onClick={() => void switchOff()}
              data-testid="client-link-off"
            >
              <Link2Off aria-hidden="true" />
              Switch off
            </Button>
          </div>
          {copyNote !== null && (
            <p role="status" className="text-xs text-muted-foreground" data-testid="client-link-copy-note">
              {copyNote === 'copied' ? 'Copied' : 'Press Ctrl+C to copy the selected address'}
            </p>
          )}
        </div>
      )}

      {problem !== null && <p role="alert" className="text-destructive" data-testid="client-link-error">{problem}</p>}

      <p className="text-xs text-muted-foreground" data-testid="client-link-note">{CLIENT_LINK_NOTE}</p>
    </section>
  );
}
