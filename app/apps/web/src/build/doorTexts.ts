// The door finder's second round (docs/doors/DESIGN.md DR-3.2.2; O3): the door-symbol card's words, in a module that
// imports nothing, so the mock API (test/mock-api, which the browser specs load without the app's '@/' paths) and the
// app share them. The builder writes the card's title and sentence; these are the design's words for them.

/** The symbol's kind, as the builder titles its card ("Title by kind"; the flag carries no other word of it). */
export type DoorSymbolKind = 'swing' | 'sliding leaf' | 'folded leaves';
export const DOOR_SYMBOL_TITLE: Record<DoorSymbolKind, string> = {
  swing: 'A door symbol got no opening',
  'sliding leaf': 'A sliding door got no opening',
  'folded leaves': 'A folded door got no opening',
};

/** Why the finder dropped the symbol, in plain words (DR-2.8 `why`; the builder's sentence says it). */
export const DOOR_REASON_TEXT: Record<string, string> = {
  undecided: 'which way it closes cannot be told',
  'no-leaf': 'no leaf is drawn with the arc',
  size: 'too small or too large for a door',
  'leaves-short': 'its arcs cover less than half the gap',
  unbounded: 'no wall or frame stands near it',
  'glass-screen': 'a glass door in a glass screen',
  'pair-alone': 'two arcs with nothing round them',
  'one-line-screen': 'it closes against a single wall line',
  cut: 'cut by the drawing\'s edge',
  'no-gap': 'the wall is drawn on across it; lines at its ends may close the doorway',
};
