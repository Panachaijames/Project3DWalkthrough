// The line on the Floors, Build and Check steps that says which way the draft is built (docs/rooms/DESIGN.md R-1.3,
// R-12.6), read from the draft's options only (no date, no word "recipe"), with its one button when the draft is built
// the earlier way: "Use the new floor plates, ceilings and stairs" sets the three options in one saved change.
// The door finder's second round (docs/doors/DESIGN.md DR-3.1.4; O3): that button now sets the door finder too (setRules
// writes both pairs), and a second sentence says which door finder the last build used, from BuildResultInfo.doorFinder
// (before any build: the settings'), "The next build uses ..." when the settings ask for the other, and "Use door finder
// 2" only on a draft built the new way with the first finder (one saved change; Rebuild to see it). The second sentence
// is an element of its own beside the rules line (`rules-finder`), so the rules line's own text is as it was.
import { DoorOpen, Layers } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { BuildSettings } from '@/upload/contracts';
import { useBuildContext } from './context';
import {
  finderOf, finderSentence, nextFinderSentence, RULES_EARLIER_TEXT, RULES_NEW_TEXT, rulesOf, setFinder, setRules, USE_NEW_TEXT, USE_V2_TEXT,
  type Finder,
} from './settingsEdit';
import { TID } from './testids';

/** The second sentence (testids.ts is frozen: the ids live here). `data-finder`: the last build's finder (before any
 *  build, the settings'); `data-next`: the settings' finder when it differs from the last build's. */
export const RULES_FINDER = 'rules-finder';
/** Its button "Use door finder 2". */
export const RULES_USE_V2 = 'rules-use-v2';

/** What the second sentence says: the finder shown and the next one when it differs (DR-3.1.4). */
export function finderLine(settings: Pick<BuildSettings, 'options'>, built: Finder | null | undefined): { shown: Finder; next: Finder | null; text: string } {
  const want = finderOf(settings);
  const shown = built ?? want;
  const next = built && built !== want ? want : null;
  return { shown, next, text: next ? `${finderSentence(shown)} ${nextFinderSentence(next)}` : finderSentence(shown) };
}

export function RulesLine({ settings, editable, className }: { settings: BuildSettings | null; editable: boolean; className?: string }) {
  const { change, detail } = useBuildContext();
  if (!settings) return null;
  const rules = rulesOf(settings);
  // the last build's finder: the run's spec ('v1' when it named none); a result of an API before the round has no key
  const result = detail.result;
  const built: Finder | null = result && (result.doorFinder === 'v1' || result.doorFinder === 'v2') ? result.doorFinder : null;
  const line = finderLine(settings, built);
  const useV2 = rules === 'new' && finderOf(settings) === 'v1';
  return (
    <div className={cn('grid gap-1 rounded-md border px-3 py-2 text-sm', rules === 'earlier' ? 'border-amber-300 bg-amber-50' : 'bg-background', className)}
      data-testid="rules-box">
      <p className="flex flex-wrap items-center gap-2" data-testid={TID.rulesLine} data-rules={rules}>
        <Layers aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
        <span className="min-w-0 flex-1">{rules === 'new' ? RULES_NEW_TEXT : RULES_EARLIER_TEXT}</span>
        {rules === 'earlier' && (
          <Button size="sm" className="h-7" disabled={!editable} onClick={() => change(setRules('new'))} data-testid={TID.rulesUseNew}>
            {USE_NEW_TEXT}
          </Button>
        )}
      </p>
      <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground" data-testid={RULES_FINDER} data-finder={line.shown}
        data-next={line.next ?? undefined}>
        <DoorOpen aria-hidden="true" className="size-4 shrink-0" />
        <span className="min-w-0 flex-1">{line.text}</span>
        {useV2 && (
          <Button size="sm" variant="outline" className="h-7" disabled={!editable} onClick={() => change(setFinder('v2'))} data-testid={RULES_USE_V2}>
            {USE_V2_TEXT}
          </Button>
        )}
      </p>
    </div>
  );
}
