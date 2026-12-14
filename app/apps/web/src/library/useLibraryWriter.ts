// The Library page's writes (docs/fv/FV-DESIGN.md FV-2.2, FV-2.8). Every write of the index sends If-Match "<revision>", the
// revision of the library this browser last has (the cached listLibrary answer, kept up to date by each answer of ours); a
// stale one answers 412 revision_conflict: the library is read again (the page shows what it is now) and the outcome says
// `stale`, so the caller can show STALE_TEXT. On success the cached library is updated from the answer (no extra read).
// An outcome never throws: `ok: false` carries the failure to show. Aborted calls (the import panel closed) are passed on
// as `aborted`, to be ignored. The finishes' and name rules' writes (M3d) work the same way: a texture is put as a blob
// first (a new finish retries the entry once after a 412, as the model's add does; a change, a delete and the rules do not:
// the caller shows STALE_TEXT over the library as it is now).
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useMemo } from 'react';
import { isAbortError, ApiError } from '@/api/client';
import { listLibraryOptions, listLibraryQueryKey } from '@/api/generated/@tanstack/react-query.gen';
import {
  createLibraryMaterial, createLibraryModel, deleteLibraryMaterial, deleteLibraryModel, putLibraryBlob, putLibraryMaterial, putLibraryModel, putNameRules,
} from '@/api/generated/sdk.gen';
import type {
  LibraryIndex, LibraryMaterial, LibraryMaterialBody, LibraryModel, LibraryModelCreate, LibraryModelUpdate, NameRule,
} from '@/api/generated/types.gen';
import { withoutFinish } from './finishText';
import { failureOf, staleFailure, type Failure } from './text';

export type Outcome<T> =
  | { ok: true; value: T }
  | { ok: false; aborted: boolean; stale: boolean; failure: Failure; /** The library as read again after a 412. */ library: LibraryIndex | null };

/** A file to put before the entry (blobsToSend's items). */
export interface BlobToSend { sha1: string; bytes: Uint8Array }

export interface AddOptions {
  signal?: AbortSignal;
  /** 'Sending 2 of 3 files', then 'Adding it to the library': called before each step. */
  onStatus?: (text: string) => void;
}

const isStale = (err: unknown): boolean => err instanceof ApiError && err.status === 412 && err.code === 'revision_conflict';

export function makeLibraryWriter(queryClient: QueryClient) {
  const queryKey = listLibraryQueryKey();
  const ifMatch = (): Record<string, string> | undefined => {
    const revision = queryClient.getQueryData<LibraryIndex>(queryKey)?.revision;
    return revision === undefined ? undefined : { 'If-Match': `"${revision}"` };
  };
  const patch = (fn: (library: LibraryIndex) => LibraryIndex): void => {
    queryClient.setQueryData<LibraryIndex>(queryKey, old => (old ? fn(old) : old));
  };
  /** The library read again (the cache gets it); null when that read failed too. */
  const reload = (): Promise<LibraryIndex | null> =>
    queryClient.fetchQuery({ ...listLibraryOptions(), staleTime: 0 }).catch(() => null);

  async function guard<T>(run: () => Promise<T>): Promise<Outcome<T>> {
    try {
      return { ok: true, value: await run() };
    } catch (err) {
      if (isAbortError(err)) return { ok: false, aborted: true, stale: false, failure: failureOf(err), library: null };
      if (isStale(err)) return { ok: false, aborted: false, stale: true, failure: staleFailure(), library: await reload() };
      return { ok: false, aborted: false, stale: false, failure: failureOf(err), library: null };
    }
  }

  return {
    /** putLibraryModel: the members of `body` change (a member left out stays). */
    change: (key: string, body: LibraryModelUpdate): Promise<Outcome<LibraryModel>> => guard(async () => {
      const { data } = await putLibraryModel({ path: { key }, body, headers: ifMatch(), throwOnError: true });
      patch(lib => ({ ...lib, revision: data.revision, models: lib.models.map(m => (m.key === key ? data.model : m)) }));
      return data.model;
    }),

    /** deleteLibraryModel. */
    remove: (key: string): Promise<Outcome<null>> => guard(async () => {
      const { data } = await deleteLibraryModel({ path: { key }, headers: ifMatch(), throwOnError: true });
      patch(lib => ({ ...lib, revision: data.revision, models: lib.models.filter(m => m.key !== key) }));
      return null;
    }),

    /**
     * The import's end: every file put one after another, then the entry. A 412 on the entry reads the library again and
     * sends the entry once more with the new revision (the files are up already); a second 412 is the caller's `stale`.
     */
    add: (body: LibraryModelCreate, blobs: readonly BlobToSend[], { signal, onStatus }: AddOptions = {}): Promise<Outcome<LibraryModel>> => guard(async () => {
      for (const [i, blob] of blobs.entries()) {
        onStatus?.(`Sending ${i + 1} of ${blobs.length} files`);
        await putLibraryBlob({ path: { sha1: blob.sha1 }, body: new Blob([blob.bytes as Uint8Array<ArrayBuffer>]), signal, throwOnError: true });
      }
      onStatus?.('Adding it to the library');
      const post = () => createLibraryModel({ body, headers: ifMatch(), signal, throwOnError: true });
      let answer: Awaited<ReturnType<typeof post>>;
      try {
        answer = await post();
      } catch (err) {
        if (!isStale(err)) throw err;
        await reload();
        answer = await post();
      }
      const { data } = answer;
      patch(lib => ({
        ...lib, revision: data.revision,
        models: lib.models.some(m => m.key === data.model.key) ? lib.models.map(m => (m.key === data.model.key ? data.model : m)) : [...lib.models, data.model],
      }));
      return data.model;
    }),

    /** The library read again (the cache gets it), for a 409 that names a model this browser does not have yet. */
    reload,

    /** createLibraryMaterial: the texture's blob (when there is one) put first, then the finish; a 412 reads the library again and sends the finish once more. */
    addFinish: (body: LibraryMaterialBody, blob: BlobToSend | null, { signal }: { signal?: AbortSignal } = {}): Promise<Outcome<LibraryMaterial>> => guard(async () => {
      if (blob) await putLibraryBlob({ path: { sha1: blob.sha1 }, body: new Blob([blob.bytes as Uint8Array<ArrayBuffer>]), signal, throwOnError: true });
      const post = () => createLibraryMaterial({ body, headers: ifMatch(), signal, throwOnError: true });
      let answer: Awaited<ReturnType<typeof post>>;
      try {
        answer = await post();
      } catch (err) {
        if (!isStale(err)) throw err;
        await reload();
        answer = await post();
      }
      const { data } = answer;
      patch(lib => ({
        ...lib, revision: data.revision,
        materials: lib.materials.some(m => m.key === data.material.key) ? lib.materials.map(m => (m.key === data.material.key ? data.material : m)) : [...lib.materials, data.material],
      }));
      return data.material;
    }),

    /** putLibraryMaterial: the whole finish is replaced (a texture left out is taken away). */
    changeFinish: (key: string, body: LibraryMaterialBody, blob: BlobToSend | null): Promise<Outcome<LibraryMaterial>> => guard(async () => {
      if (blob) await putLibraryBlob({ path: { sha1: blob.sha1 }, body: new Blob([blob.bytes as Uint8Array<ArrayBuffer>]), throwOnError: true });
      const { data } = await putLibraryMaterial({ path: { key }, body, headers: ifMatch(), throwOnError: true });
      patch(lib => ({ ...lib, revision: data.revision, materials: lib.materials.map(m => (m.key === key ? data.material : m)) }));
      return data.material;
    }),

    /** deleteLibraryMaterial: the finish goes out of the cached list and out of every name rule (as the API does). */
    removeFinish: (key: string): Promise<Outcome<null>> => guard(async () => {
      const { data } = await deleteLibraryMaterial({ path: { key }, headers: ifMatch(), throwOnError: true });
      patch(lib => ({ ...lib, revision: data.revision, materials: lib.materials.filter(m => m.key !== key), nameRules: withoutFinish(lib.nameRules, key) }));
      return null;
    }),

    /** putNameRules: the whole list; the cache takes it as sent. */
    saveRules: (rules: NameRule[]): Promise<Outcome<null>> => guard(async () => {
      const { data } = await putNameRules({ body: { rules }, headers: ifMatch(), throwOnError: true });
      patch(lib => ({ ...lib, revision: data.revision, nameRules: rules }));
      return null;
    }),
  };
}

export type LibraryWriter = ReturnType<typeof makeLibraryWriter>;

export function useLibraryWriter(): LibraryWriter {
  const queryClient = useQueryClient();
  return useMemo(() => makeLibraryWriter(queryClient), [queryClient]);
}
