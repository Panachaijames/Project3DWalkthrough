// The import panel (docs/fv/FV-DESIGN.md FV-2.1 item 1, FV-2.3, FV-2.8): staff pick a .glb or .fbx, the viewer package's import
// (`@walkthrough/viewer/import`) reads it, puts it in the library's frame and makes the two copies in this browser, staff
// check original / every piece / close up side by side, name it, pick its kind and families, and add it. All state is in
// this component and goes with it when the panel closes (the typed arrays are big); closing stops a running import and a
// running upload.
//   1 file       one input; over 64 MiB it is refused without being read; ImportRefused's sentence says why a file is not taken
//   2 defaults   name = the file's name, families and kind proposed from the families of the projects' latest versions
//   3 frame      Scale, Turn 90 degrees left / right, "Plain colour": each change frames again and throws the copies away
//   4 details    name, kind (with its triangle number), families
//   5 copies     "Make the copies" with a progress line and Stop; three previews; any change of 3 or of the kind throws them away
//   6 add        every file put one after another, then the entry (useLibraryWriter.add: a stale revision is read again and the
//                entry sent once more); 409 already_in_library names the model, 409 family_taken its sentence, 422 its problems
// Everything from the file or the library (names, notes, messages) is untrusted: React text only.
import {
  blobsToSend, CLOSE_MULTIPLE, frameModel, IMPORT_MAX_BYTES, ImportRefused, KIND_BUDGETS, libraryEntry, makeCopies, previewGlb,
  proposeFamilies, readModelFile, type FrameChoice, type Framed, type ImportSource, type MadeCopies,
} from '@walkthrough/viewer/import';
import { Loader2, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { KnownFamily, LibraryModel } from '@/api/generated/types.gen';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { FURNITURE_KINDS } from '@/build/settingsEdit';
import { errorReason } from '@/lib/format';
import { FamiliesEditor } from './FamiliesEditor';
import { ModelPreview } from './ModelPreview';
import { FailureNote, SelectBox } from './parts';
import { checkText, NAME_MAX, nameFromFile, num, scaleLabel, sizeText, validName, type Failure } from './text';
import { useLibraryWriter } from './useLibraryWriter';

export const TOO_LARGE_TEXT = 'The file is larger than 64 MiB.';
export const PLAIN_TEXT = "Shows the model in its kind's colour (used when the file's materials came through black).";
export const ALREADY_TEXT = 'This file is already in the library';

interface Made { copies: MadeCopies; originalGlb: Uint8Array }

export interface ImportPanelProps {
  known: readonly KnownFamily[];
  /** The library's models as this browser has them (to name the one a 409 points at). */
  models: readonly LibraryModel[];
  onClose: () => void;
  /** The model was added (the list has it already). */
  onAdded: (model: LibraryModel) => void;
  /** Highlights a model in the list. */
  onSelect: (key: string) => void;
}

function Notes({ notes, testId }: { notes: readonly string[]; testId: string }) {
  if (!notes.length) return null;
  return <ul className="list-disc space-y-0.5 pl-5 text-sm text-muted-foreground" data-testid={testId}>{notes.map((n, i) => <li key={i}>{n}</li>)}</ul>;
}

function Step({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-sm font-medium">{title}</h3>
      {children}
    </section>
  );
}

function PreviewCard({ id, title, source, triangles, check }: {
  id: string; title: string; source: Uint8Array; triangles: number; check?: MadeCopies['piece']['check'];
}) {
  return (
    <figure className="min-w-0 space-y-1" data-testid={`import-preview-${id}`}>
      <ModelPreview source={source} label={`${title} preview`} testId={`preview-${id}`} />
      <figcaption className="space-y-0.5 text-xs">
        <span className="block text-sm font-medium">{title}</span>
        <span className="block text-muted-foreground" data-testid="preview-triangles">{`${num(triangles)} triangles`}</span>
        {check && <span className="block text-muted-foreground" data-testid="preview-check">{checkText(check)}</span>}
      </figcaption>
    </figure>
  );
}

export function ImportPanel({ known, models, onClose, onAdded, onSelect }: ImportPanelProps) {
  const writer = useLibraryWriter();
  const [reading, setReading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [src, setSrc] = useState<ImportSource | null>(null);
  const [framed, setFramed] = useState<Framed | null>(null);
  const [plain, setPlain] = useState(false);
  const [name, setName] = useState('');
  const [kind, setKind] = useState('other');
  const [families, setFamilies] = useState<string[]>([]);
  const [made, setMade] = useState<Made | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [makeError, setMakeError] = useState<string | null>(null);
  const [sending, setSending] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [existing, setExisting] = useState<string | null>(null);
  /** The running import's or upload's controller (closing the panel stops it). */
  const running = useRef<AbortController | null>(null);
  /** Which file read is the latest (an older one that ends later is dropped). */
  const reads = useRef(0);
  useEffect(() => () => { running.current?.abort(); }, []);

  const locked = reading || progress !== null || sending !== null;

  const clearFile = () => {
    setFileError(null); setSrc(null); setFramed(null); setMade(null); setMakeError(null); setFailure(null); setExisting(null);
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    const read = ++reads.current;
    clearFile();
    if (file.size > IMPORT_MAX_BYTES) { setFileError(TOO_LARGE_TEXT); return; }       // without reading it
    setReading(true);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const source = await readModelFile(file.name, bytes);
      if (read !== reads.current) return;
      const first = frameModel(source);
      const proposal = proposeFamilies(file.name, known);
      setSrc(source);
      setFramed(first);
      setPlain(first.plainProposed);
      setName(nameFromFile(file.name));
      setKind(proposal.kind ?? 'other');
      setFamilies(proposal.families);
    } catch (err) {
      if (read !== reads.current) return;
      setFileError(err instanceof ImportRefused ? `Can't import this file: ${err.message}` : `Can't read this file: ${errorReason(err)}`);
    } finally {
      if (read === reads.current) setReading(false);
    }
  };

  /** A new scale or turn: framed again, the copies thrown away. */
  const reframe = (choice: FrameChoice) => {
    if (!src) return;
    try {
      setFramed(frameModel(src, choice));
      setMakeError(null);
    } catch (err) {
      setMakeError(err instanceof ImportRefused ? `Can't frame this model: ${err.message}` : `Can't frame this model: ${errorReason(err)}`);
    }
    setMade(null);
    setFailure(null);
    setExisting(null);
  };
  const changeKind = (next: string) => { setKind(next); setMade(null); setFailure(null); setExisting(null); };
  const changePlain = (next: boolean) => { setPlain(next); setMade(null); setFailure(null); setExisting(null); };

  const make = async () => {
    if (!framed) return;
    const control = new AbortController();
    running.current = control;
    setProgress('Starting');
    setMakeError(null);
    setFailure(null);
    setExisting(null);
    setMade(null);
    try {
      const copies = await makeCopies(framed, { kind, plain, onStep: setProgress, signal: control.signal });
      if (control.signal.aborted) return;
      setMade({ copies, originalGlb: previewGlb(copies.originalParts) });
    } catch (err) {
      if (control.signal.aborted) return;                       // Stop: back to the frame controls, quietly
      setMakeError(`Can't make the copies: ${err instanceof ImportRefused ? err.message : errorReason(err)}`);
    } finally {
      if (running.current === control) running.current = null;
      setProgress(null);
    }
  };

  const add = async () => {
    if (!src || !framed || !made) return;
    const control = new AbortController();
    running.current = control;
    setFailure(null);
    setExisting(null);
    const sends = blobsToSend(src, made.copies);
    setSending(`Sending 1 of ${sends.length} files`);
    const out = await writer.add(libraryEntry(src, framed, made.copies, { name, kind, families }), sends, { signal: control.signal, onStatus: setSending });
    if (running.current === control) running.current = null;
    setSending(null);
    if (out.ok) { onAdded(out.value); return; }
    if (out.aborted) return;
    const key = out.failure.details?.key;
    if (out.failure.code === 'already_in_library' && typeof key === 'string') {
      setExisting(key);
      onSelect(key);
      if (!models.some(m => m.key === key)) void writer.reload();         // a model another browser added: read the list again
      return;
    }
    setFailure(out.failure);
  };

  const existingName = existing === null ? undefined : models.find(m => m.key === existing)?.name;
  const budget = KIND_BUDGETS[kind];

  return (
    <section className="space-y-5 rounded-lg border bg-background p-4" data-testid="import-panel">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">Add a model</h2>
        <Button type="button" variant="ghost" size="sm" data-testid="import-close" onClick={onClose}>
          <X aria-hidden="true" />
          Close
        </Button>
      </div>

      <Step title="1. The file">
        <Input
          type="file"
          accept=".glb,.fbx"
          aria-label="Model file (.glb or .fbx, at most 64 MiB)"
          data-testid="import-file"
          disabled={locked}
          onChange={e => void choose(e.target.files?.[0])}
        />
        <p className="text-xs text-muted-foreground">A .glb or an .fbx file, at most 64 MiB. It is read in this browser.</p>
        {reading && <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="import-reading"><Loader2 aria-hidden="true" className="size-4 animate-spin" />Reading the file…</p>}
        {fileError && <Alert variant="destructive" data-testid="import-error"><AlertDescription><p>{fileError}</p></AlertDescription></Alert>}
      </Step>

      {src && framed && (
        <>
          <Step title="2. Size and direction">
            <div className="flex flex-wrap items-center gap-2">
              <label className="flex items-center gap-2 text-sm">
                Scale
                <SelectBox
                  value={String(framed.scale)}
                  aria-label="Scale"
                  data-testid="import-scale"
                  disabled={locked}
                  onChange={e => reframe({ scale: Number(e.target.value), quarterTurns: framed.quarterTurns })}
                >
                  {framed.scales.map(s => <option key={s} value={String(s)}>{scaleLabel(s)}</option>)}
                </SelectBox>
              </label>
              <Button type="button" variant="outline" size="sm" disabled={locked} data-testid="import-turn-left" onClick={() => reframe({ scale: framed.scale, quarterTurns: framed.quarterTurns + 1 })}>
                Turn 90° left
              </Button>
              <Button type="button" variant="outline" size="sm" disabled={locked} data-testid="import-turn-right" onClick={() => reframe({ scale: framed.scale, quarterTurns: framed.quarterTurns - 1 })}>
                Turn 90° right
              </Button>
            </div>
            <p className="text-sm" data-testid="import-size"><span className="text-muted-foreground">Size </span>{sizeText(framed.size)}</p>
            <Notes notes={framed.notes} testId="import-frame-notes" />
            <label className="flex items-start gap-2 text-sm">
              <input
                type="checkbox"
                className="mt-0.5 size-4"
                checked={plain}
                disabled={locked}
                data-testid="import-plain"
                onChange={e => changePlain(e.target.checked)}
              />
              <span>
                Plain colour
                <span className="block text-xs text-muted-foreground">{PLAIN_TEXT}</span>
              </span>
            </label>
          </Step>

          <Step title="3. Name, kind and families">
            <div className="flex flex-wrap items-center gap-2">
              <Input
                value={name}
                maxLength={NAME_MAX}
                aria-label="Name"
                aria-invalid={!validName(name) || undefined}
                className="h-9 min-w-48 flex-1"
                data-testid="import-name"
                disabled={locked}
                onChange={e => setName(e.target.value)}
              />
              <SelectBox value={kind} aria-label="Kind" data-testid="import-kind" disabled={locked} onChange={e => changeKind(e.target.value)}>
                {FURNITURE_KINDS.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}
              </SelectBox>
            </div>
            {budget !== undefined && (
              <p className="text-xs text-muted-foreground" data-testid="import-budget">
                {`Every piece / close up: ${num(budget)} / ${num(budget * CLOSE_MULTIPLE)} triangles`}
              </p>
            )}
            <FamiliesEditor testId="import-families" families={families} known={known} disabled={locked} onChange={next => { setFamilies(next); setFailure(null); }} />
          </Step>

          <Step title="4. The copies">
            {made === null && progress === null && (
              <Button type="button" disabled={locked} data-testid="import-make" onClick={() => void make()}>Make the copies</Button>
            )}
            {progress !== null && (
              <div className="flex flex-wrap items-center gap-3" data-testid="import-making">
                <p className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="import-progress"><Loader2 aria-hidden="true" className="size-4 animate-spin" />{progress}…</p>
                <Button type="button" variant="outline" size="sm" data-testid="import-stop" onClick={() => running.current?.abort()}>Stop</Button>
              </div>
            )}
            {makeError && <Alert variant="destructive" data-testid="import-make-error"><AlertDescription><p>{makeError}</p></AlertDescription></Alert>}
            {made && (
              <div className="space-y-2" data-testid="import-previews">
                <div className="grid gap-3 sm:grid-cols-3">
                  <PreviewCard id="original" title="Original" source={made.originalGlb} triangles={src.original.triangles} />
                  <PreviewCard id="piece" title="Every piece" source={made.copies.piece.bytes} triangles={made.copies.piece.triangles} check={made.copies.piece.check} />
                  <PreviewCard id="close" title="Close up" source={made.copies.close.bytes} triangles={made.copies.close.triangles} check={made.copies.close.check} />
                </div>
                <Notes notes={made.copies.notes} testId="import-copy-notes" />
              </div>
            )}
          </Step>

          <Step title="5. Add it">
            <div className="flex flex-wrap items-center gap-3">
              <Button type="button" disabled={locked || made === null || !validName(name)} data-testid="import-add" onClick={() => void add()}>Add to the library</Button>
              {made === null && <span className="text-sm text-muted-foreground">Make the copies first.</span>}
              {made !== null && !validName(name) && <span className="text-sm text-muted-foreground">Give it a name of 1 to {NAME_MAX} characters.</span>}
              {sending !== null && <span className="flex items-center gap-2 text-sm text-muted-foreground" data-testid="import-sending"><Loader2 aria-hidden="true" className="size-4 animate-spin" />{sending}…</span>}
            </div>
            {existing !== null && (
              <Alert variant="destructive" data-testid="import-existing">
                <AlertDescription>
                  <p>{existingName ? `${ALREADY_TEXT}: ${existingName}` : ALREADY_TEXT}</p>
                  <Button type="button" variant="outline" size="sm" data-testid="show-existing" onClick={() => { onSelect(existing); onClose(); }}>Show it</Button>
                </AlertDescription>
              </Alert>
            )}
            {failure && <FailureNote failure={failure} testId="import-failure" />}
          </Step>
        </>
      )}
    </section>
  );
}
