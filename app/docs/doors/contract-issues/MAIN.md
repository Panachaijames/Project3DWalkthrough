# The main session's edits during the door finder round

Small on-purpose edits the main session made between steps, each because a step's own note asked for it and the file
was not in that step's list (docs/doors/DESIGN.md DR-5, DR-6.2).

| Date | File | Change | Why | Check |
|---|---|---|---|---|
| 18 Nov | `services/api/tests/test_r5_rules.py` (`test_the_fix_limits_through_the_api`, the last assert) | the expected fixes now carry `of: None` on each room fix | O0's contract change gave `RoomFix` an optional `of`, which the API dumps as null; O2's note (`O2.md`) asked for it | that test alone: 1 passed |
| 18 Nov | `apps/web/test/rooms/screens.test.tsx` (the room panel test, two `toEqual` on `fixes.rooms`) | the expected room fix now has `of: expect.objectContaining({ area: 19.7, names: ['KITCHEN'] })` | DR-3.5.1: a room fix written from the room panel remembers its room; O3's note (`O3.md`) asked for it | the file: 16 passed |

**Checks the main session ran after the review's fixes and the delta fixes (19 Nov)**, with OI's scripts and stores
(`%TEMP%\wt-oi\e2e.sh`, ports 5775 / 8775): `doorsmock` (doors.spec's mock arm) 5 passed; `mock` rr-web.spec 3 passed;
`run` doors.spec (the real arm), plan-canvas.spec, rooms.spec, web.spec and upload.spec 44 passed, 5 skipped (the mock
arm's), 0 failed (12.9 min). The fixers' own checks are in `OR.md` sections 6 and 8.

**Docs brought up to date for door finder 2's new sha1 (`0b9b7f77f77a`, after OR)**: `app/CLAUDE.md`, `DESIGN.md` (a
main-session block), `detector/README.md` (Files row and an "After the app's review" paragraph),
`detector/fix_round_17nov/README.md` (a note) and `detector/fix_round_17nov/merged_openings_v2_after_review.diff`. The
steps' notes, the audit and the gate record keep drop 1's sha1, as they were made with it.
