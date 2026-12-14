// The line "Light fittings: N" on the Build step's result and the Save step's summary (step FV, work order M6b; docs/contract-issues/
// FV5.md part 2 decision 4): N is BuildResultInfo.lights, the number of light fittings the run read from the lighting layers
// (the model's `lights`). It shows whenever the result carries a number (0 included: the option was on and nothing was read) and
// shows nothing when the key is absent or null (a build of before, or a draft that does not read fittings). The ids live here
// (build/testids.ts is frozen).
import { formatNumber } from '@/lib/format';
import type { BuildResultInfo } from '@/upload/contracts';

/** The line on the Build step's result. */
export const RESULT_LIGHTS = 'result-lights';
/** The line on the Save step's summary. */
export const SAVE_LIGHTS = 'save-lights';

/** The line's text, or null when the result has no number of fittings. */
export function lightsText(result: Pick<BuildResultInfo, 'lights'>): string | null {
  const n = result.lights;
  return typeof n === 'number' && Number.isFinite(n) ? `Light fittings: ${formatNumber(n)}` : null;
}

export function LightsLine({ result, testId, className }: { result: Pick<BuildResultInfo, 'lights'>; testId: string; className?: string }) {
  const text = lightsText(result);
  if (text === null) return null;
  return <p className={className} data-testid={testId} data-count={result.lights ?? undefined}>{text}</p>;
}
