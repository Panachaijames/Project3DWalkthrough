// The door finder's second round (docs/doors/DESIGN.md DR-3.1.5; O3): after a build failed in door finder 2, the run
// panel's button "Build with the first door finder" saves `openings: 'v1'` (one saved change) and, once the settings are
// saved, starts the build again. The Build and Check steps each give it their own way of starting a build.
import { useEffect, useRef, useState } from 'react';
import { useBuildContext } from './context';
import { setFinder } from './settingsEdit';
import { failedInFinder2 } from './steps';

export interface FirstFinder {
  /** The last run failed in door finder 2: the advice and the button show. */
  finder2: boolean;
  /** The button's action, or null when the settings cannot be changed now. */
  onFirstFinder: (() => void) | null;
  /** A save then a build is on its way. */
  busy: boolean;
}

export function useFirstFinder(start: () => unknown): FirstFinder {
  const { detail, settings, change, saver, saverState, editable } = useBuildContext();
  const [wanted, setWanted] = useState(false);
  const startRef = useRef(start);
  startRef.current = start;
  const status = saverState?.status ?? null;
  useEffect(() => {
    if (!wanted) return;
    if (status === 'error') { setWanted(false); return; }                 // the save failed: its message shows; no build
    if (status === 'saved' || status === null) { setWanted(false); void startRef.current(); }
  }, [wanted, status]);
  const finder2 = failedInFinder2(detail.run, settings);
  const onFirstFinder = () => {
    change(setFinder('v1'));
    saver?.flush();
    setWanted(true);
  };
  return { finder2, onFirstFinder: editable && detail.status === 'open' ? onFirstFinder : null, busy: wanted };
}
