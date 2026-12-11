// Texts of the staff app's cards, version picker and statuses (DESIGN.md 15.2, 15.3, 15.5). Pure functions: no DOM, no
// React, no `@/` imports, so the Playwright specs import them too and compare the page with the API's own JSON.

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** 1234 -> '1,234' (fixed, whatever the browser's locale). */
export function formatNumber(n: number): string {
  const s = String(Math.trunc(Math.abs(n)));
  const grouped = s.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return n < 0 ? `-${grouped}` : grouped;
}

/** '29 Oct 2026' for an ISO 8601 time, as the day it was in `timeZone` (default: this computer's). '' when unreadable. */
export function formatDate(iso: string | null | undefined, timeZone?: string): string {
  if (!iso) return '';
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return '';
  const parts = new Intl.DateTimeFormat('en-US', { timeZone, year: 'numeric', month: 'numeric', day: 'numeric' })
    .formatToParts(new Date(t));
  const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
  const month = MONTHS[get('month') - 1];
  return month ? `${get('day')} ${month} ${get('year')}` : '';
}

/** '185 furniture pieces', '1 furniture piece'; `none` when zero (default: '0 <plural>'). */
export function plural(n: number, one: string, many: string, none?: string): string {
  if (n === 0 && none !== undefined) return none;
  return `${formatNumber(n)} ${n === 1 ? one : many}`;
}

/** '2 floors: Level 1, Level 2', '1 floor: Suite (FL-01)', 'No floors'. */
export function formatFloors(floors: readonly { name: string }[]): string {
  if (!floors.length) return 'No floors';
  return `${plural(floors.length, 'floor', 'floors')}: ${floors.map(f => f.name).join(', ')}`;
}

export const formatFurniture = (n: number) => plural(n, 'furniture piece', 'furniture pieces', 'No furniture');
export const formatOpenings = (n: number) => plural(n, 'opening', 'openings', 'No openings');
export const formatVersions = (n: number) => plural(n, 'version', 'versions');

/** The badge of a project's source: 'CAD' or 'Pictures'. */
export function sourceKindLabel(kind: 'cad' | 'pictures'): string {
  return kind === 'pictures' ? 'Pictures' : 'CAD';
}

/** The version picker's text: 'v2 · 29 Oct 2026 · c3a9408304a2'. */
export function versionLabel(v: { version: number; createdAt: string; stamp: string }, timeZone?: string): string {
  return [`v${v.version}`, formatDate(v.createdAt, timeZone), v.stamp].filter(Boolean).join(' · ');
}

/** Document titles (DESIGN.md 15.1). */
export const APP_NAME = 'Walkthrough';
export const projectsTitle = () => `Projects · ${APP_NAME}`;
export const versionTitle = (name: string, version: number) => `${name} · v${version} · ${APP_NAME}`;
export const notFoundTitle = () => `Not found · ${APP_NAME}`;
export const errorTitle = () => `Error · ${APP_NAME}`;

/**
 * The furniture status line (DESIGN.md 15.3). Step BX (docs/boxes/DESIGN.md 6.2): 'Heights saved' became
 * 'Furniture saved', the status covering the deleted boxes too (the constant keeps its name).
 */
export const HEIGHTS_SAVED = 'Furniture saved';
export const HEIGHTS_SAVING = 'Saving…';
export const heightsNotSaved = (reason: string) => `Not saved: ${reason}`;

/** The app bar's count of the deleted furniture boxes (step BX), beside the status: '· 3 boxes deleted'. */
export const boxesDeletedText = (n: number) => `· ${plural(n, 'box deleted', 'boxes deleted')}`;
/** Its tooltip. */
export const boxesDeletedTitle = (n: number) =>
  `${plural(n, 'furniture box is', 'furniture boxes are')} deleted in this version: the furniture legend's Restore… brings them back`;

/**
 * Step BE (docs/boxes/BE-DESIGN.md BE-2.7): the app bar's count of the edited furniture boxes beside the deleted ones,
 * '· 5 changed · 2 added' ("changed" = drawn boxes with a kind, name or place edit); '' when both are 0 (hidden).
 */
export function boxesEditedText(changed: number, added: number): string {
  const parts = [changed > 0 ? `${formatNumber(changed)} changed` : '', added > 0 ? `${formatNumber(added)} added` : ''].filter(Boolean);
  return parts.length ? `· ${parts.join(' · ')}` : '';
}
/** Its tooltip. */
export function boxesEditedTitle(changed: number, added: number): string {
  const parts = [
    changed > 0 ? `${plural(changed, 'furniture box of the drawing has', 'furniture boxes of the drawing have')} a new kind, name or place` : '',
    added > 0 ? `${plural(added, 'box was', 'boxes were')} added (in the app or in 3ds Max)` : '',
  ].filter(Boolean);
  return `In this version ${parts.join(', and ')}: Ctrl+Z in the viewer undoes the edits of this visit`;
}

/**
 * The new version's note when deleted boxes of the version it was carried from did not carry over (step BX, the main
 * session's decision 2; VersionDetail.carriedEdits): its head, '2 deleted boxes of v2 are back'.
 */
export const carriedEditsText = (notCarried: number, from: number) =>
  `${plural(notCarried, 'deleted box', 'deleted boxes')} of v${from} ${notCarried === 1 ? 'is' : 'are'} back`;

/** The note names at most this many boxes, then 'and N more'. */
export const MAX_NOTE_BOXES = 5;

/** One box that did not carry over (CarriedEdits.boxes; drawing text): 'Chair / stool (Fritz-Hansen_SH200) on Level 2: its floor changed'. */
export const notCarriedBoxText = (b: { kind: string; family: string; floor: string; reason: string }) =>
  `${b.kind}${b.family ? ` (${b.family})` : ''} on ${b.floor}: ${b.reason}`;

/**
 * The note's lines (fix of 17 Nov 2026: which boxes, and why). One box: one line, '1 deleted box of v2 is back: Other
 * furniture (Fritz-Hansen_SH200) on Level 2: not found in the new drawing'. Several: the head ('3 deleted boxes of v2 are
 * back:'), then one short line per box, at most MAX_NOTE_BOXES, then 'and N more'. No list (an older answer): the head.
 */
export function carriedEditsLines(c: { from: number; notCarried: number; boxes?: readonly { kind: string; family: string; floor: string; reason: string }[] }): string[] {
  const head = carriedEditsText(c.notCarried, c.from);
  const boxes = c.boxes ?? [];
  if (!boxes.length) return [head];
  if (c.notCarried === 1 && boxes.length === 1) return [`${head}: ${notCarriedBoxText(boxes[0]!)}`];
  const shown = boxes.slice(0, MAX_NOTE_BOXES).map(notCarriedBoxText);
  const more = Math.max(0, c.notCarried - shown.length);
  return [`${head}:`, ...shown, ...(more ? [`and ${more} more`] : [])];
}

/**
 * The draft's 3D preview, when the version its save carries from has deleted boxes (the preview shows every box of the
 * draft): "v2's 3 deleted boxes are applied when you save, where the same box is in the same place."
 */
export const previewDeletedBoxesText = (n: number, from: number) =>
  `v${from}'s ${plural(n, 'deleted box is', 'deleted boxes are')} applied when you save, where the same box is in the same place.`;

// ------------------------------------------------------------------------------------------- step BE: box editing
/** One box of the earlier version whose edits did not carry over (CarriedEdits.boxes; step BE adds what, edit, candidate). */
export interface NotCarriedLike {
  kind: string; family: string; floor: string; reason: string;
  what?: readonly string[] | null; edit?: Record<string, unknown> | null; candidate?: string | null; newId?: string | null;
}

/**
 * A row of a box added by hand that the new version kept, with a note (BE-4: its floor's level changed, the drawing moved
 * there, a drawn box stands in its place): `what` names 'added' and the row has its id in the new version (`newId`); the
 * API's reason starts with 'kept; ' (BE2.md section 3 item 4). An added box that was not kept has no `newId`.
 */
export const isKeptRow = (b: NotCarriedLike): boolean => !!b.what?.includes('added') && typeof b.newId === 'string' && b.newId.length > 0;

/** The edits of a row in words: 'its move', 'its kind and name', 'the box added here'; a row without `what`: 'its deletion'. */
export function notCarriedWhat(what: readonly string[] | null | undefined): string {
  if (!what || !what.length) return 'its deletion';
  if (what.includes('added')) return 'the box added here';
  const words = (['place', 'kind', 'name'] as const).filter(w => what.includes(w)).map(w => (w === 'place' ? 'move' : w));
  if (!words.length) return 'its edit';
  return `its ${words.length === 1 ? words[0] : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`}`;
}

/**
 * One box of a step BE note (BE-4): 'Chair / stool · Mollie chair · Level 1: its move did not carry (not found in the new
 * drawing)'; the name is staff's (the old edit's), else the family. Drawing text and staff's names: text only.
 */
export function notCarriedEditText(b: NotCarriedLike): string {
  const name = typeof b.edit?.name === 'string' && b.edit.name ? b.edit.name : b.family;
  const head = [b.kind, name, b.floor].filter(Boolean).join(' · ');
  // a box added by hand that the new version kept: 'Other furniture · Level 2: the box added here is kept as L2-other-901
  // (its floor's level changed from 3.70 to 3.90 m: check it)'
  if (isKeptRow(b)) return `${head}: the box added here is kept as ${b.newId} (${b.reason.replace(/^kept;\s*/, '')})`;
  return `${head}: ${notCarriedWhat(b.what)} did not carry (${b.reason})`;
}

/** A note is step BE's when one of its rows names an edit other than a deletion (`what`). */
export const isEditsNote = (boxes: readonly NotCarriedLike[] | undefined | null) => !!boxes?.some(b => !!b.what?.length);

/**
 * The head of a step BE note: 'The edits of 3 boxes of v2 did not carry over'; with `kept` of them boxes added by hand
 * that were kept with a note (isKeptRow), those are said apart: 'The edits of 1 box of v2 did not carry over; 2 boxes
 * added by hand are kept with a note', or '2 boxes added by hand in v2 are kept with a note' when every row is one.
 */
export function carriedEditsHead(notCarried: number, from: number, kept = 0): string {
  const k = Math.min(Math.max(0, kept), notCarried), lost = notCarried - k;
  const keptText = `${plural(k, 'box', 'boxes')} added by hand${lost ? '' : ` in v${from}`} ${k === 1 ? 'is' : 'are'} kept with a note`;
  if (!k) return `The edits of ${plural(notCarried, 'box', 'boxes')} of v${from} did not carry over`;
  if (!lost) return keptText;
  return `The edits of ${plural(lost, 'box', 'boxes')} of v${from} did not carry over; ${keptText}`;
}

/** The choice on a step BE note's row with a candidate (BE-4: "flagged for a choice"), and what it reads once used. */
export const APPLY_MY_EDIT = 'Apply my edit to it';
export const MY_EDIT_APPLIED = 'applied';
export const applyMyEditTitle = (candidate: string) =>
  `Apply the earlier version's edit to ${candidate}, the box of the same family that now stands near its old place (Ctrl+Z undoes it)`;

/**
 * The draft's 3D preview when the version its save carries from has edits beyond deleted boxes (BE-8.2): 'v2 has 3
 * deleted boxes, 5 changed, 2 added; they are carried where the same box stands in the same place.' With deleted boxes
 * only it is BX's sentence (previewDeletedBoxesText).
 */
export function previewEditsText(c: { deleted: number; changed: number; added: number }, from: number): string {
  if (!c.changed && !c.added) return previewDeletedBoxesText(c.deleted, from);
  const parts = [
    c.deleted ? plural(c.deleted, 'deleted box', 'deleted boxes') : '', c.changed ? `${formatNumber(c.changed)} changed` : '',
    c.added ? `${formatNumber(c.added)} added` : '',
  ].filter(Boolean);
  return `v${from} has ${parts.join(', ')}; they are carried where the same box stands in the same place${c.added ? ', and boxes added by hand are kept' : ''}.`;
}

/** The Save step's carry tick (BE-4). */
export const carryTickLabel = (n: number) =>
  `Carry the furniture heights and edits of v${n} (deleted, moved, renamed and added boxes) where the new drawing has the same box in the same place; boxes added by hand are kept`;

// ---- From 3ds Max (BE-2.9, BE-8.3) ----
export const MAX_SEND_OPEN = 'From 3ds Max…';
export const MAX_SEND_OPEN_TITLE = 'Read a "Send to walkthrough" file written by the 3ds Max script, see what changed and apply it to this version';
export const NOT_A_SEND_FILE = 'This is not a Send to walkthrough file';
export const MAX_SEND_TOO_BIG = 'This is not a Send to walkthrough file (it is larger than 8 MiB)';
export const MAX_SEND_WAITING = 'Waiting for the furniture changes on screen to be saved…';
export const MAX_SEND_READING = 'Reading the file…';
export const MAX_SEND_REREAD = 'The furniture changed while this was open: read again';
export const MAX_SEND_NOTHING = 'Nothing in this file changes the furniture of this version';
export const maxSendNotSaved = (reason: string) => `The furniture changes on screen are not saved (${reason}): the file is read once they are`;

/** '25 Nov 14:03' from the file's sentAt as 3ds Max wrote it (its own clock, no zone); the text itself when unreadable. */
export function maxSendTime(at: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/.exec(at);
  const month = m ? MONTHS[Number(m[2]) - 1] : undefined;
  return m && month ? `${Number(m[3])} ${month} ${m[4]}:${m[5]}` : at;
}

/** The counts of a readMaxSend answer (MaxSendCounts), as the summary says them. */
export interface MaxSendCountsLike {
  moved: number; turned: number; resized: number; deleted: number; added: number; copies: number; otherFloor: number;
  conflicts: number; notApplied: number; heights: number;
}
/** '12 moved · 3 turned · 2 resized · 4 deleted · 5 added (2 copies) · 1 to another floor · 1 conflict · 3 not applied'. */
export function maxSendCountsText(c: MaxSendCountsLike): string {
  const parts = [
    c.moved ? `${formatNumber(c.moved)} moved` : '',
    c.turned ? `${formatNumber(c.turned)} turned` : '',
    c.resized ? `${formatNumber(c.resized)} resized` : '',
    c.deleted ? `${formatNumber(c.deleted)} deleted` : '',
    c.added ? `${formatNumber(c.added)} added${c.copies ? ` (${plural(c.copies, 'copy', 'copies')})` : ''}` : '',
    c.otherFloor ? `${formatNumber(c.otherFloor)} to another floor` : '',
    c.conflicts ? plural(c.conflicts, 'conflict', 'conflicts') : '',
    c.notApplied ? `${formatNumber(c.notApplied)} not applied` : '',
    c.heights ? plural(c.heights, 'height differs', 'heights differ') : '',
  ].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'no changes';
}
/** 'From 3ds Max, sent 25 Nov 14:03, scene bank_furn.max, read as v2: 12 moved · ...' (the scene's name is the file's text). */
export const maxSendSummaryText = (sent: { at: string; scene: string }, version: number, c: MaxSendCountsLike) =>
  `From 3ds Max, sent ${maxSendTime(sent.at)}, ${sent.scene ? `scene ${sent.scene}` : 'a scene not saved yet'}, read as v${version}: ${maxSendCountsText(c)}`;
/** 'Read as v2: <why>' (the reader's reason, for a scene built before the Send button too). */
export const maxSendReadAsText = (version: number, why: string) => `Read as v${version}${why ? `: ${why}` : ''}`;
/** A height row: 'Chair / stool: 800 mm in 3ds Max, 820 mm in the app'. */
export const maxSendHeightText = (h: { label: string; maxMm: number; appMm: number }) =>
  `${h.label}: ${formatNumber(h.maxMm)} mm in 3ds Max, ${formatNumber(h.appMm)} mm in the app`;
/** The line under the app bar after Apply: 'Applied the 3ds Max file of 25 Nov 14:03: 26 changes'. */
export const maxSendAppliedText = (at: string, changes: number) =>
  `Applied the 3ds Max file of ${maxSendTime(at)}: ${plural(changes, 'change', 'changes')}`;
/** ... after its Undo: 'The 3ds Max file of 25 Nov 14:03 is undone', and '3 boxes changed since: kept'. */
export const maxSendUndoneText = (at: string) => `The 3ds Max file of ${maxSendTime(at)} is undone`;
export const maxSendKeptText = (n: number) => `${plural(n, 'box', 'boxes')} changed since: kept`;

/**
 * The tooltip of the CSV and offline downloads while a save is going (they carry the saved heights and deleted boxes).
 * Step BX: the furniture changes, heights and deleted boxes alike (the constants keep their names).
 */
export const HEIGHTS_PENDING_TITLE = 'Waiting for the furniture changes (heights, deleted boxes) to be saved';
/** ... and while the changes on screen are not saved: the file would carry other furniture than the viewer shows. */
export const heightsNotSavedTitle = (reason: string) =>
  `The furniture changes on screen are not saved (${reason}): the file would not carry them`;
/**
 * The 3ds Max script's tooltip while deleted boxes are being saved (step BX's text, pinned; step BE: used while any
 * furniture edit is unsaved, and the script waits for a heights save too, with the heights' tooltip).
 */
export const EDITS_PENDING_TITLE = 'Waiting for the deleted boxes to be saved';
/** ... and while the deleted boxes on screen are not saved: the script would still build them. */
export const editsNotSavedTitle = (reason: string) =>
  `The deleted boxes on screen are not saved (${reason}): the script would still build them`;
/** The tooltip of every download while the API does not answer. */
export const API_DOWN_TITLE = 'The API is not answering (is it running?): nothing can be downloaded now';

/** The Downloads menu's items (DESIGN.md 15.3), in order. */
export const DOWNLOAD_ITEMS = [
  { key: 'maxScript', text: '3ds Max script (.ms)' },
  { key: 'furnitureCsv', text: 'Furniture list (CSV)' },
  { key: 'offlineHtml', text: 'Offline viewer (HTML)' },
] as const;

/** The empty project list (DESIGN.md 15.2; docs/upload/DESIGN.md U-14.1 changed it: projects are made in the app now). */
export const NO_PROJECTS = 'No projects yet: make one with New project';

/** A short reason for an error, for 'Not saved: <reason>' and the error alerts. */
export function errorReason(err: unknown): string {
  if (err instanceof Error && err.message) return err.message;
  if (typeof err === 'string' && err) return err;
  if (err && typeof err === 'object') {
    const e = err as { error?: { message?: unknown }; message?: unknown };
    if (e.error && typeof e.error.message === 'string' && e.error.message) return e.error.message;
    if (typeof e.message === 'string' && e.message) return e.message;
  }
  return 'unknown error';
}

/** A project with no version yet (its card, its page). */
export const NO_VERSIONS = 'No versions yet';

/** A draft's run status in the drafts lists (docs/upload/DESIGN.md U-14.1). */
export function draftStatusText(status: string | null): string {
  switch (status) {
    case null: return 'not started';
    case 'queued': return 'waiting to run';
    case 'running': return 'running';
    case 'done': return 'ready';
    case 'failed': return 'failed';
    case 'cancelled': return 'cancelled';
    case 'interrupted': return 'interrupted';
    default: return status;
  }
}

// Hosting (step H2, docs/hosting/HOSTING-PLAN.md): the sign-in page and the client link. Plain text, rendered as React text.

export const signInTitle = () => `Sign in · ${APP_NAME}`;
export const SIGN_IN_WRONG = 'That password is not right';
export const SIGN_IN_EMPTY = 'Type the password first';
/** The 429 `too_many_tries` message: `retryAfterSeconds` from its details, shown in whole minutes (at least 1). */
export function signInTooManyText(retryAfterSeconds: unknown): string {
  if (typeof retryAfterSeconds !== 'number' || !Number.isFinite(retryAfterSeconds) || retryAfterSeconds < 0) {
    return 'Too many wrong passwords. Try again in a few minutes';
  }
  const minutes = Math.max(1, Math.ceil(retryAfterSeconds / 60));
  return `Too many wrong passwords. Try again in about ${plural(minutes, 'minute', 'minutes')}`;
}

export const CLIENT_LINK_LABEL = 'Client link';
export const CLIENT_LINK_NOTE = "Anyone with this link can open this version's walkthrough, without a password.";
export const CLIENT_LINK_OFF_TEXT = 'The link stops working at once. Switching it on again gives a new address.';
/** The address clients open: this site's own `/s/<code>` (the hosting site forwards it to the server's /api/share/<code>). */
export const clientLinkUrl = (origin: string, code: string) => `${origin}/s/${encodeURIComponent(code)}`;
