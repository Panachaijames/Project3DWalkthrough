// @walkthrough/viewer public entry (DESIGN.md 11.1, 11.2). Owner: builder A.
export { createViewer } from './viewer';
export { parseAddressOptions } from './address';
export { ModelError, parseBuiltModel, parseReplayData } from './model/parse';
export { parsePresentation } from './model/presentation';
export { VIEWER_VERSION } from './version';
// Step FV2 (14 Dec 2026): the finish matching and the lenient reads, for the staff app's Finishes and Light panels (the same
// rules as the viewer draws by: fixtures/fv/finish-match.cases.json).
export { faceOf, matchFinishes, nameWords, roomIndexOf, ruleOf, type FinishMatch, type MatchRoom, type RoomShows } from './scene/match';
export { finishesOf, MAX_FACE_ENTRIES, MAX_ROOM_ENTRIES, surfacesOf } from './scene/finishes';
export { lightOf, sunAt } from './scene/light';
export { FITTINGS_FORMAT, LIGHT_LABEL_MAX, LIGHT_Z_MAX, lightKindEditOf, lightKindEditsOf, lightLabel } from './scene/fittings';
export type * from './contracts';
