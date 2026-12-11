// The Library tests' stand-in for the viewer package's createModelPreview (a WebGL preview happy-dom cannot run). Each test file
// that mounts the Library page says
//   vi.mock('@walkthrough/viewer/import', async orig => (await import('./preview-fake')).withFakes(await orig()));
// The real import module stays real (readModelFile, frameModel, makeCopies ...); createModelPreview is replaced by a fake that
// records every create, show, setFront and dispose, and `hooks` lets one test replace makeCopies (a slow one, for Stop).
import { vi } from 'vitest';

export type Source = Uint8Array | string | null;

export interface FakePreview {
  readonly host: HTMLElement;
  /** Every source given to show(), in order. */
  readonly shown: Source[];
  readonly front: boolean[];
  disposed: boolean;
  disposeCalls: number;
}

/** Every preview made since resetPreviews(), in order of creation. */
export const previews: FakePreview[] = [];
export const hooks: {
  /** createModelPreview throws (WebGL could not start). */
  unavailable: boolean;
  /** show() rejects with this sentence. */
  showError: string | null;
  /** Replaces makeCopies for one test. */
  makeCopies: ((...args: unknown[]) => Promise<unknown>) | null;
} = { unavailable: false, showError: null, makeCopies: null };

export function resetPreviews(): void {
  previews.length = 0;
  hooks.unavailable = false;
  hooks.showError = null;
  hooks.makeCopies = null;
}

/** The previews not disposed yet. */
export const live = (): FakePreview[] => previews.filter(p => !p.disposed);
/** What the live previews last showed, in order of creation. */
export const lastShown = (): Source[] => live().map(p => p.shown.at(-1) ?? null);

function createModelPreview(host: HTMLElement) {
  if (hooks.unavailable) throw new Error('WebGL could not start');
  const preview: FakePreview = { host, shown: [], front: [], disposed: false, disposeCalls: 0 };
  previews.push(preview);
  return {
    show: vi.fn(async (source: Source) => {
      preview.shown.push(source);
      if (hooks.showError) throw new Error(hooks.showError);
      return source === null ? null : { triangles: 12, size: [300, 300, 300] as [number, number, number] };
    }),
    setFront: (on: boolean) => { preview.front.push(on); },
    resize: () => undefined,
    dispose: () => { preview.disposed = true; preview.disposeCalls += 1; },
  };
}

export function withFakes<T extends Record<string, unknown>>(orig: T): T {
  const makeCopies = orig.makeCopies as (...args: unknown[]) => Promise<unknown>;
  return {
    ...orig,
    createModelPreview,
    makeCopies: (...args: unknown[]) => (hooks.makeCopies ? hooks.makeCopies(...args) : makeCopies(...args)),
  };
}
