// The selected model's panel (right column; docs/fv/FV-DESIGN.md FV-2.1 item 2, FV-2.8): one preview (every piece / close up),
// the numbers the import made, the notes, the review ("Looks right" / "Flag for the 3D team" with a sentence), the families,
// the name and kind, and Delete. Every write sends If-Match with the revision this browser has (useLibraryWriter); a 412
// shows the library again and says to try once more. The preview is one component that stays while another model is chosen
// (only its source changes); the details underneath are made again per model. Every text from the library is untrusted:
// React text only.
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { apiUrl } from '@/api/client';
import type { KnownFamily, LibraryModel, LibraryModelUpdate } from '@/api/generated/types.gen';
import { Button } from '@/components/ui/button';
import { confirmed } from '@/components/DeleteActions';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { FURNITURE_KINDS } from '@/build/settingsEdit';
import { FamiliesEditor } from './FamiliesEditor';
import { ModelPreview } from './ModelPreview';
import { FailureNote, ReviewBadge, SelectBox } from './parts';
import {
  deleteText, KIND_CHANGED_TEXT, NAME_MAX, num, ORIGIN_TEXT, REVIEW_NOTE_MAX, sizeText, validName, type Failure,
} from './text';
import { useLibraryWriter } from './useLibraryWriter';

type Which = 'piece' | 'close';
const VIEWS: readonly { which: Which; label: string }[] = [{ which: 'piece', label: 'Every piece' }, { which: 'close', label: 'Close up' }];

export interface ModelPanelProps {
  model: LibraryModel;
  known: readonly KnownFamily[];
  /** The model was deleted. */
  onDeleted: (key: string) => void;
}

export function ModelPanel({ model, known, onDeleted }: ModelPanelProps) {
  const [viewed, setViewed] = useState<{ key: string; which: Which }>({ key: model.key, which: 'piece' });
  const which: Which = viewed.key === model.key ? viewed.which : 'piece';
  return (
    <section className="space-y-4 rounded-lg border bg-background p-4" data-testid="model-panel" data-key={model.key}>
      <div className="flex items-start justify-between gap-2">
        <h2 className="min-w-0 break-words text-lg font-semibold tracking-tight" data-testid="model-title">{model.name}</h2>
        <ReviewBadge review={model.review} testId="model-review" />
      </div>
      <ModelPreview
        source={apiUrl(`/api/library/blobs/${model.copies[which].sha1}`)}
        label={`Preview of ${which === 'piece' ? 'the every-piece' : 'the close-up'} copy`}
      />
      <div className="flex gap-1" role="group" aria-label="Which copy">
        {VIEWS.map(v => (
          <Button
            key={v.which}
            type="button"
            size="sm"
            variant={which === v.which ? 'default' : 'outline'}
            aria-pressed={which === v.which}
            data-testid={`view-${v.which}`}
            onClick={() => setViewed({ key: model.key, which: v.which })}
          >
            {v.label}
          </Button>
        ))}
      </div>
      <ModelDetails key={model.key} model={model} known={known} onDeleted={onDeleted} />
    </section>
  );
}

function Facts({ model }: { model: LibraryModel }) {
  const o = model.original;
  return (
    <div className="space-y-3 text-sm">
      <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1">
        <dt className="text-muted-foreground">Size</dt>
        <dd data-testid="model-size">{sizeText(model.size)}</dd>
        <dt className="text-muted-foreground">Origin</dt>
        <dd data-testid="model-origin">{ORIGIN_TEXT[model.origin]}</dd>
        <dt className="text-muted-foreground">Original</dt>
        <dd data-testid="model-original">{`${o.name} · ${o.format.toUpperCase()} · ${num(o.triangles)} triangles`}</dd>
      </dl>
      <table className="w-full text-left text-xs" data-testid="copies-table">
        <thead>
          <tr className="text-muted-foreground">
            <th className="py-1 pr-2 font-medium">Copy</th>
            <th className="py-1 pr-2 font-medium">Triangles</th>
            <th className="py-1 pr-2 font-medium">Budget</th>
            <th className="py-1 pr-2 font-medium">Gap (mm)</th>
            <th className="py-1 pr-2 font-medium">Sides (%)</th>
            <th className="py-1 pr-2 font-medium">Area (%)</th>
            <th className="py-1 font-medium">Factor</th>
          </tr>
        </thead>
        <tbody>
          {VIEWS.map(v => {
            const copy = model.copies[v.which];
            const check = model.check[v.which];
            return (
              <tr key={v.which} className="border-t" data-testid={`copy-${v.which}`}>
                <th scope="row" className="py-1 pr-2 font-medium">{v.label}</th>
                <td className="py-1 pr-2" data-cell="triangles">{num(copy.triangles)}</td>
                <td className="py-1 pr-2" data-cell="budget">{num(copy.budget)}</td>
                <td className="py-1 pr-2" data-cell="gap">{num(check.gapMm)}</td>
                <td className="py-1 pr-2" data-cell="sides">{num(check.sizePct)}</td>
                <td className="py-1 pr-2" data-cell="area">{num(check.areaPct)}</td>
                <td className="py-1" data-cell="factor">{`${check.factor}x`}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {model.notes.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-muted-foreground" data-testid="model-notes">
          {model.notes.map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
      {model.review === 'flagged' && (
        <p className="rounded-md border border-amber-600/40 bg-amber-50 p-2 text-amber-900" data-testid="model-review-note">
          Flagged for the 3D team{model.reviewNote ? `: ${model.reviewNote}` : ''}
        </p>
      )}
    </div>
  );
}

function ModelDetails({ model, known, onDeleted }: ModelPanelProps) {
  const writer = useLibraryWriter();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [name, setName] = useState(model.name);
  const [kind, setKind] = useState(model.kind);
  const [kindChanged, setKindChanged] = useState(false);
  const [flagging, setFlagging] = useState(false);
  const [flagNote, setFlagNote] = useState('');

  /** One write; true when it went through. A 412 puts the library's own name and kind back in the fields. */
  const save = async (body: LibraryModelUpdate): Promise<boolean> => {
    setBusy(true);
    setFailure(null);
    const out = await writer.change(model.key, body);
    setBusy(false);
    if (out.ok) return true;
    if (out.aborted) return false;
    setFailure(out.failure);
    const fresh = out.library?.models.find(m => m.key === model.key);
    if (fresh) { setName(fresh.name); setKind(fresh.kind); }
    return false;
  };

  const trimmed = name.trim();
  const nameChanged = trimmed !== model.name;
  const kindDiffers = kind !== model.kind;
  const note = flagNote.trim();

  const saveNameAndKind = async () => {
    const body: LibraryModelUpdate = { ...(nameChanged ? { name: trimmed } : {}), ...(kindDiffers ? { kind } : {}) };
    if (await save(body)) {
      setName(trimmed);
      setKindChanged(kindDiffers);
    } else {
      setKindChanged(false);
    }
  };
  const remove = async () => {
    if (!confirmed(deleteText(model.name))) return;
    setBusy(true);
    setFailure(null);
    const out = await writer.remove(model.key);
    setBusy(false);
    if (out.ok) { onDeleted(model.key); return; }
    if (!out.aborted) setFailure(out.failure);
  };

  return (
    <div className="space-y-5">
      <Facts model={model} />
      {failure && <FailureNote failure={failure} testId="model-failure" />}

      <section className="space-y-2" aria-label="Review">
        <h3 className="text-sm font-medium">Review</h3>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="outline" size="sm" disabled={busy} data-testid="review-ok" onClick={() => { setFlagging(false); void save({ review: 'ok', reviewNote: '' }); }}>
            Looks right
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            aria-expanded={flagging}
            data-testid="review-flag"
            onClick={() => { setFlagging(f => !f); setFlagNote(model.review === 'flagged' ? (model.reviewNote ?? '') : ''); }}
          >
            Flag for the 3D team
          </Button>
        </div>
        {flagging && (
          <div className="space-y-2" data-testid="flag-form">
            <Textarea
              value={flagNote}
              rows={3}
              aria-label="What is wrong with this model (a sentence for the 3D team)"
              placeholder="What is wrong with it? A sentence for the 3D team."
              data-testid="flag-note"
              disabled={busy}
              onChange={e => setFlagNote(e.target.value)}
            />
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                disabled={busy || note.length < 1 || note.length > REVIEW_NOTE_MAX}
                data-testid="flag-submit"
                onClick={() => void save({ review: 'flagged', reviewNote: note }).then(ok => { if (ok) setFlagging(false); })}
              >
                Flag
              </Button>
              <Button type="button" size="sm" variant="ghost" disabled={busy} data-testid="flag-cancel" onClick={() => setFlagging(false)}>Cancel</Button>
              <span className={`ml-auto text-xs ${note.length > REVIEW_NOTE_MAX ? 'text-destructive' : 'text-muted-foreground'}`}>{note.length} / {REVIEW_NOTE_MAX}</span>
            </div>
          </div>
        )}
      </section>

      <section className="space-y-2" aria-label="Families">
        <h3 className="text-sm font-medium">Families</h3>
        <FamiliesEditor families={model.families} known={known} disabled={busy} onChange={next => save({ families: next })} />
      </section>

      <section className="space-y-2" aria-label="Name and kind">
        <h3 className="text-sm font-medium">Name and kind</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Input
            value={name}
            maxLength={NAME_MAX}
            aria-label="Name"
            aria-invalid={!validName(name) || undefined}
            className="h-9 min-w-48 flex-1"
            data-testid="model-name"
            disabled={busy}
            onChange={e => setName(e.target.value)}
          />
          <SelectBox value={kind} aria-label="Kind" data-testid="model-kind" disabled={busy} onChange={e => setKind(e.target.value)}>
            {FURNITURE_KINDS.map(k => <option key={k.kind} value={k.kind}>{k.label}</option>)}
          </SelectBox>
          <Button type="button" disabled={busy || !validName(name) || !(nameChanged || kindDiffers)} data-testid="model-save" onClick={() => void saveNameAndKind()}>Save</Button>
        </div>
        {kindChanged && !kindDiffers && <p className="text-sm text-muted-foreground" data-testid="kind-note">{KIND_CHANGED_TEXT}</p>}
      </section>

      <div className="border-t pt-4">
        <Button type="button" variant="destructive" size="sm" disabled={busy} data-testid="model-delete" onClick={() => void remove()}>
          <Trash2 aria-hidden="true" />
          Delete
        </Button>
      </div>
    </div>
  );
}
