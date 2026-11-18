# The main session's edits during the door finder round

Small on-purpose edits the main session made between steps, each because a step's own note asked for it and the file
was not in that step's list (docs/doors/DESIGN.md DR-5, DR-6.2).

| Date | File | Change | Why | Check |
|---|---|---|---|---|
| 18 Nov | `services/api/tests/test_r5_rules.py` (`test_the_fix_limits_through_the_api`, the last assert) | the expected fixes now carry `of: None` on each room fix | O0's contract change gave `RoomFix` an optional `of`, which the API dumps as null; O2's note (`O2.md`) asked for it | that test alone: 1 passed |
| 18 Nov | `apps/web/test/rooms/screens.test.tsx` (the room panel test, two `toEqual` on `fixes.rooms`) | the expected room fix now has `of: expect.objectContaining({ area: 19.7, names: ['KITCHEN'] })` | DR-3.5.1: a room fix written from the room panel remembers its room; O3's note (`O3.md`) asked for it | the file: 16 passed |
