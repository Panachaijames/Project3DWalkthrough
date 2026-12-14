# M5w: the layered PDF in the staff app (step FV, FV-6 point 3), 14 Dec 2026

Written by Sonnet from the main session's work order M5w and its added floors-note order. Nothing committed, nothing run on
5710 / 8710; `WT_TMP=C:/Users/DWP2/AppData/Local/Temp/wt-fv4`.

## What changed

| File | Change |
|---|---|
| `apps/web/src/pages/UploadPage.tsx` | takes `.pdf` (a local `UPLOAD_FILE` regex: `DRAWING_FILE` in `src/upload/upload.ts` is not mine and still says dwg or dxf); `accept=".dwg,.dxf,.pdf"`; the three texts name a PDF printed from CAD with its layers |
| `apps/web/src/build/settingsEdit.ts` | `setPdf(sha1, pdf)`: that source's `pdf` = sorted unique pages + scale, `units: 'mm'`, `unitsConfirmed: true`; a new object, the others untouched |
| `apps/web/src/build/PdfPages.tsx` (new) | the panel: page list from `conversion.pdf.pages`, local ticks and scale, one button, confirmed / re-reading / proposal / floors notes (test ids as the order) |
| `apps/web/src/build/FilesStep.tsx` | a PDF card shows `PdfPages` instead of the units block, and not the LibreDWG "cannot see" line; DWG and DXF cards are byte for byte as before |
| `apps/web/test/mock-api/builds.ts` | `.pdf` names and the `%PDF-` magic (first 1,024 bytes, version from the header); PDF source kind everywhere it is made; the report of a PDF (`pdf.pages`, three pages `PDF_PAGES`, verdict ok); adopted settings `units mm`, `unitsConfirmed false`, `pdf {pages [1,2], scale 100}` and two floors L1, L2 with the two box areas of the coordinator's order; simple PDF settings checks (422 `invalid_settings`); a save that changes pages (as a set) or scale starts a prepare with `only: [sha1]` (steps `convert:i`, `read:i`; a scale change also rescales that sheet by the ratio); the 409 while a run goes was already there |
| `apps/web/test/build/pdf-files.test.tsx` (new) | 13 tests: upload page (.pdf taken, .png refused, a .pdf with no header refused), the mock magic, `setPdf`, the card (pages, ticks, proposal note, no units select, DWG beside it keeps its select), tick page 3 then save + re-read, confirm the proposal, scale alone, bad scales, none / more than 50 ticked, the floors note, the mock's two floors, a hostile title as text, before the proposal |
| `docs/contract-issues/M5w.md` | this note |

`core.ts` was not touched (the magic check lives in `builds.ts`).

## Test lines changed on purpose

None. No existing test pins ".dwg and .dxf" text (`UploadPage.test.tsx` only looks for the refused file's name).

## Checked

* `cd APP && npx vitest run --project web test/build/pdf-files.test.tsx test/build/UploadPage.test.tsx test/build/steps-prepare.test.tsx test/build/steps-build.test.tsx test/upload`: 9 files, 80 tests, all passed.
* `cd APP && npm run typecheck`: passed (all five projects, which include the web test tsconfig and so the mock).
* `test/build/dom-safety.test.ts` (no HTML-from-string in `src`) passed alone after the new file.

## Open, and defects outside my files

1. **Stale raw files after a PDF re-read** (`src/build/context.tsx`, not mine): `sourceToken` is the units used plus the verdict, and a PDF is always `mm` / ok, so the cached plan, drawing and report of that source keep their key after a pages or scale change. Workaround in `PdfPages.tsx`: when the card's `reread` goes from true to false it invalidates the three raw queries of that source (the mock test checks the drawing is fetched again). It only works while the Files step is mounted; a better fix is to put the PDF choice (or the run id) into `sourceToken`.
2. **`DRAWING_FILE`** in `src/upload/upload.ts` still reads `dwg|dxf`; nothing uses it any more. The generated client's doc strings and the route decorators say "DWG or DXF" (frozen, FV-9.3).
3. **The pre-build checklist** (`steps.ts`, not mine) says "Confirm the units of plan.pdf" for an unconfirmed PDF; the Files step panel is where it is confirmed, so the link works, the words are off.
4. **Mock, "Start again with other files"**: a PDF added to a draft started from another draft gets the proposed pages but no floors (the floors come from the source draft's settings, as for any new file).
5. The mock's PDF floors are the order's fixed two boxes for pages [1, 2]; a changed page choice adds or removes none (as the builder does).
6. While a file is read again the ticks and the scale stay editable (they are local); the button is disabled until the run ends.
