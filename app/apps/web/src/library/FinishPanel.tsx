// The selected finish's panel (right column of the Finishes tab; docs/fv/FV-DESIGN.md FV-3.1, FV-3.8): its name, colour,
// roughness and optional picture, with Save and Delete; with no finish (`material` null) the same form adds a new one. A
// picture is a JPEG or PNG of at most 2 MiB, drawn again on a canvas at no more than 1,024 px (library/finishImage.ts), put
// as a blob when Save is pressed and saved with its real size in metres. Every write sends If-Match with the revision this
// browser has (useLibraryWriter); a 412 shows the library again, puts the library's own finish back in the form and says to
// try once more. Delete asks first. Every text from the library is untrusted: React text only.
import { Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { LibraryMaterial, NameRule } from '@/api/generated/types.gen';
import { confirmed } from '@/components/DeleteActions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { defaultMetres, prepareTexture, TEXTURE_UNREADABLE_TEXT, TextureRefused } from './finishImage';
import {
  deleteFinishText, draftOf, finishBody, finishChanged, finishProblems, METRES_TEXT, parseMetres, roughnessText, rulesUsing, SELECTION_COLOUR,
  SELECTION_COLOUR_TEXT, sizeOfBytes, type FinishDraft,
} from './finishText';
import { Swatch } from './FinishList';
import { FailureNote } from './parts';
import { NAME_MAX, validName, type Failure } from './text';
import { useLibraryWriter } from './useLibraryWriter';

export interface FinishPanelProps {
  /** The finish to change; null: a new one. */
  material: LibraryMaterial | null;
  /** The library's name rules (what Delete tells about). */
  rules: readonly NameRule[];
  /** A new finish was added (the list has it already). */
  onAdded: (material: LibraryMaterial) => void;
  /** The finish was deleted. */
  onDeleted: (key: string) => void;
  /** The form of a new finish was closed. */
  onClose: () => void;
}

/** A blob URL for the picture just chosen (nothing where the browser has none; revoked when the picture changes). */
function usePreviewUrl(bytes: Uint8Array | null, mediaType: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!bytes || typeof URL.createObjectURL !== 'function') { setUrl(null); return undefined; }
    let made: string | null = null;
    try {
      made = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mediaType ?? undefined }));
    } catch {
      made = null;
    }
    setUrl(made);
    return () => { if (made) URL.revokeObjectURL(made); };
  }, [bytes, mediaType]);
  return url;
}

export function FinishPanel({ material, rules, onAdded, onDeleted, onClose }: FinishPanelProps) {
  const writer = useLibraryWriter();
  const [draft, setDraft] = useState<FinishDraft>(() => draftOf(material));
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [reading, setReading] = useState(false);
  const [pictureError, setPictureError] = useState<string | null>(null);
  /** The file input is made again after each choice, so the same file can be chosen twice. */
  const [fileInput, setFileInput] = useState(0);
  const picks = useRef(0);

  const patch = (change: Partial<FinishDraft>) => setDraft(d => ({ ...d, ...change }));
  const texture = draft.texture;
  const fresh = texture?.kind === 'new' ? texture.picture : null;
  const preview = usePreviewUrl(fresh?.bytes ?? null, fresh?.mediaType ?? null);

  const problems = finishProblems(draft);
  const changed = finishChanged(draft, material);
  const locked = busy || reading;

  const choosePicture = async (file: File | undefined) => {
    setFileInput(n => n + 1);
    if (!file) return;
    const run = ++picks.current;
    setPictureError(null);
    setReading(true);
    try {
      const picture = await prepareTexture(file);
      if (run !== picks.current) return;
      const size = defaultMetres(picture.width, picture.height);
      patch({ texture: { kind: 'new', picture }, width: String(size.width), height: String(size.height) });
    } catch (err) {
      if (run === picks.current) setPictureError(err instanceof TextureRefused ? err.message : TEXTURE_UNREADABLE_TEXT);
    } finally {
      if (run === picks.current) setReading(false);
    }
  };

  const removePicture = () => {
    picks.current += 1;
    setReading(false);
    setPictureError(null);
    patch({ texture: null, width: '', height: '' });
  };

  const save = async () => {
    setBusy(true);
    setFailure(null);
    const body = finishBody(draft);
    const blob = texture?.kind === 'new' ? { sha1: texture.picture.sha1, bytes: texture.picture.bytes } : null;
    const out = material ? await writer.changeFinish(material.key, body, blob) : await writer.addFinish(body, blob);
    setBusy(false);
    if (out.ok) {
      if (material) setDraft(draftOf(out.value));
      else onAdded(out.value);
      return;
    }
    if (out.aborted) return;
    setFailure(out.failure);
    if (material && out.stale) {
      const again = out.library?.materials.find(m => m.key === material.key);
      if (again) setDraft(draftOf(again));
    }
  };

  const remove = async () => {
    if (!material) return;
    if (!confirmed(deleteFinishText(material.name, rulesUsing(rules, material.key)))) return;
    setBusy(true);
    setFailure(null);
    const out = await writer.removeFinish(material.key);
    setBusy(false);
    if (out.ok) { onDeleted(material.key); return; }
    if (!out.aborted) setFailure(out.failure);
  };

  const widthOk = parseMetres(draft.width) !== null;
  const heightOk = parseMetres(draft.height) !== null;

  return (
    <section className="space-y-5 rounded-lg border bg-background p-4" data-testid="finish-panel" data-key={material?.key ?? ''}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 break-words text-lg font-semibold tracking-tight" data-testid="finish-title">{material ? material.name : 'New finish'}</h2>
        {!material && (
          <Button type="button" size="sm" variant="ghost" disabled={busy} aria-label="Close" data-testid="finish-close" onClick={onClose}>
            <X aria-hidden="true" />
          </Button>
        )}
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="finish-name-input">Name</label>
        <Input
          id="finish-name-input"
          value={draft.name}
          maxLength={NAME_MAX}
          aria-invalid={(draft.name !== '' && !validName(draft.name)) || undefined}
          data-testid="finish-name"
          disabled={locked}
          onChange={e => patch({ name: e.target.value })}
        />
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="finish-colour-input">Colour</label>
        <div className="flex items-center gap-3">
          <input
            id="finish-colour-input"
            type="color"
            value={draft.colour}
            className="h-9 w-14 cursor-pointer rounded-md border border-input bg-transparent p-1 disabled:cursor-not-allowed disabled:opacity-50"
            data-testid="finish-colour"
            disabled={locked}
            onChange={e => patch({ colour: e.target.value.toLowerCase() })}
          />
          <code className="text-sm text-muted-foreground" data-testid="finish-colour-hex">{draft.colour}</code>
        </div>
        {draft.colour === SELECTION_COLOUR && <p className="text-sm text-destructive" role="alert" data-testid="finish-colour-note">{SELECTION_COLOUR_TEXT}</p>}
      </div>

      <div className="space-y-1.5">
        <label className="text-sm font-medium" htmlFor="finish-roughness-input">Roughness</label>
        <div className="flex items-center gap-3">
          <input
            id="finish-roughness-input"
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={draft.roughness}
            className="min-w-0 flex-1 accent-primary disabled:opacity-50"
            data-testid="finish-roughness"
            disabled={locked}
            onChange={e => patch({ roughness: Number(e.target.value) })}
          />
          <span className="w-10 text-right text-sm tabular-nums text-muted-foreground" data-testid="finish-roughness-value">{roughnessText(draft.roughness)}</span>
        </div>
        <p className="text-xs text-muted-foreground">0 is glossy, 1 is matt.</p>
      </div>

      <section className="space-y-2" aria-label="Picture" data-testid="finish-texture">
        <h3 className="text-sm font-medium">Picture (optional)</h3>
        {texture && (
          <div className="flex items-start gap-3" data-testid="finish-texture-current" data-kind={texture.kind}>
            {texture.kind === 'saved' ? (
              <Swatch finish={{ colour: draft.colour, texture: texture.ref }} className="size-24" />
            ) : preview ? (
              <img src={preview} alt="" className="size-24 shrink-0 rounded border object-cover" data-testid="finish-texture-preview" />
            ) : (
              <span className="inline-block size-24 shrink-0 rounded border bg-muted" aria-hidden="true" />
            )}
            <p className="text-xs text-muted-foreground" data-testid="finish-texture-facts">
              {texture.kind === 'saved'
                ? `${texture.ref.mediaType === 'image/png' ? 'PNG' : 'JPEG'} · ${sizeOfBytes(texture.ref.bytes)}`
                : `${texture.picture.mediaType === 'image/png' ? 'PNG' : 'JPEG'} · ${texture.picture.width} × ${texture.picture.height} px · ${sizeOfBytes(texture.picture.bytes.length)} · not saved yet`}
            </p>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input
            key={fileInput}
            type="file"
            accept="image/jpeg,image/png"
            aria-label="Choose a JPEG or PNG picture"
            className="min-w-0 max-w-full text-sm file:mr-2 file:rounded-md file:border file:bg-background file:px-2 file:py-1 file:text-sm"
            data-testid="finish-texture-file"
            disabled={locked}
            onChange={e => void choosePicture(e.target.files?.[0])}
          />
          {texture && (
            <Button type="button" size="sm" variant="outline" disabled={locked} data-testid="finish-texture-remove" onClick={removePicture}>Remove texture</Button>
          )}
        </div>
        <p className="text-xs text-muted-foreground">A JPEG or PNG of at most 2 MiB; it is made smaller here, to at most 1,024 px on its long side.</p>
        {reading && <p className="text-sm text-muted-foreground" data-testid="finish-texture-reading">Reading the picture...</p>}
        {pictureError && <p className="text-sm text-destructive" role="alert" data-testid="finish-texture-error">{pictureError}</p>}
        {texture && (
          <div className="space-y-1.5">
            <p className="text-sm">Real size of the picture, in metres</p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-1.5 text-sm">
                Width
                <Input
                  type="number" step="0.01" min={0.01} max={100} inputMode="decimal" value={draft.width} className="h-9 w-24"
                  aria-label="Real width in metres" aria-invalid={!widthOk || undefined} data-testid="finish-texture-width" disabled={locked}
                  onChange={e => patch({ width: e.target.value })}
                />
              </label>
              <label className="flex items-center gap-1.5 text-sm">
                Height
                <Input
                  type="number" step="0.01" min={0.01} max={100} inputMode="decimal" value={draft.height} className="h-9 w-24"
                  aria-label="Real height in metres" aria-invalid={!heightOk || undefined} data-testid="finish-texture-height" disabled={locked}
                  onChange={e => patch({ height: e.target.value })}
                />
              </label>
              <span className="text-sm text-muted-foreground">m</span>
            </div>
            {(!widthOk || !heightOk) && <p className="text-sm text-destructive" role="alert" data-testid="finish-metres-note">{METRES_TEXT}</p>}
          </div>
        )}
      </section>

      {failure && <FailureNote failure={failure} testId="finish-failure" />}

      <div className="flex flex-wrap items-center gap-2 border-t pt-4">
        <Button type="button" disabled={locked || problems.length > 0 || !changed} data-testid="finish-save" onClick={() => void save()}>
          {material ? 'Save' : 'Add finish'}
        </Button>
        {material && (
          <Button type="button" variant="destructive" size="sm" className="ml-auto" disabled={locked} data-testid="finish-delete" onClick={() => void remove()}>
            <Trash2 aria-hidden="true" />
            Delete
          </Button>
        )}
      </div>
    </section>
  );
}
