// One 3D preview of a model (docs/fv/FV-DESIGN.md FV-2.8): the viewer package's createModelPreview on its own div, so the staff
// app never imports three itself. The preview is made in an effect and disposed in its cleanup, so StrictMode's create ->
// dispose -> create leaves exactly one; a layout-effect cleanup disposes it on unmount while the container is still in the
// document (the same reason as ViewerHost.tsx: orbit controls take their listeners back from the canvas's root node). The
// preview fits itself to its host (its own ResizeObserver). It is made once; a new `source` is shown by the same preview.
// createModelPreview throws when WebGL cannot start: "Preview unavailable" then. `source`: GLB bytes or a URL
// (/api/library/blobs/<sha1>); null shows nothing.
import { createModelPreview } from '@walkthrough/viewer/import';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { errorReason } from '@/lib/format';
import { cn } from '@/lib/utils';

type Preview = ReturnType<typeof createModelPreview>;
type Shown = { status: 'idle' } | { status: 'loading' } | { status: 'ready' } | { status: 'error'; message: string };

export interface ModelPreviewProps {
  source: Uint8Array | string | null;
  /** The front arrow (CAD -Y) on the floor, for judging the Turn buttons (default on, as the preview's own). */
  front?: boolean;
  /** The accessible name of the preview. */
  label: string;
  className?: string;
  testId?: string;
}

export function ModelPreview({ source, front = true, label, className, testId = 'model-preview' }: ModelPreviewProps) {
  const host = useRef<HTMLDivElement>(null);
  /** The preview the effect made and has not disposed yet (written only in effects). */
  const live = useRef<Preview | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [shown, setShown] = useState<Shown>({ status: 'idle' });

  useEffect(() => {
    let made: Preview;
    try {
      made = createModelPreview(host.current!);
    } catch {
      setUnavailable(true);
      return;
    }
    live.current = made;
    setUnavailable(false);
    setPreview(made);
    return () => {
      if (live.current === made) {
        live.current = null;
        made.dispose();
      }
      setPreview(p => (p === made ? null : p));
    };
  }, []);
  // Unmount: dispose while the container is still in the document (see the note above); the effect's cleanup then finds it gone.
  useLayoutEffect(() => () => {
    const made = live.current;
    live.current = null;
    made?.dispose();
  }, []);

  useEffect(() => {
    if (!preview) return;
    let current = true;
    setShown(source === null ? { status: 'idle' } : { status: 'loading' });
    preview.show(source).then(
      info => { if (current && info !== null) setShown(source === null ? { status: 'idle' } : { status: 'ready' }); },
      (err: unknown) => { if (current) setShown({ status: 'error', message: errorReason(err) }); },
    );
    return () => { current = false; };
  }, [preview, source]);

  useEffect(() => { preview?.setFront(front); }, [preview, front]);

  return (
    <div
      className={cn('relative aspect-[4/3] w-full overflow-hidden rounded-md border bg-muted', className)}
      data-testid={testId}
      data-state={unavailable ? 'unavailable' : shown.status}
      role="group"
      aria-label={label}
    >
      <div ref={host} className="absolute inset-0" />
      {unavailable && (
        <p className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-muted-foreground" data-testid={`${testId}-unavailable`}>
          Preview unavailable
        </p>
      )}
      {!unavailable && shown.status === 'loading' && (
        <p className="pointer-events-none absolute inset-x-0 bottom-1 text-center text-xs text-muted-foreground">Loading the model…</p>
      )}
      {!unavailable && shown.status === 'error' && (
        <p className="absolute inset-x-2 bottom-2 rounded bg-background/90 p-2 text-sm text-destructive" data-testid={`${testId}-error`}>
          Can't show this model: {shown.message}
        </p>
      )}
    </div>
  );
}
