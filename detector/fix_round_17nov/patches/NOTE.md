# Why there is no `rule_<a..f>.diff` here

DR-7.8 asks for one patch per rule "where the code allows it". The code of this round does not allow it, for three
reasons. `../merged_openings_v2.diff` is the whole change, and the table below says where each rule's code is in it.

1. **There were never copies with one rule each.** The 28 Oct round made each of its six fixes in a private copy of
   the detector first; `../../fix_round_28oct/patches/cluster_*.diff` are those copies' diffs, and they were merged
   after. This round's implementer wrote the six rules into one file, `openings_v2.py`, together. A per-rule patch would
   have to be cut out of the merged file now. That would be new code that no gate run has tested.
2. **The rules share code that belongs to none of them alone.** The shared parts are:
   - the `RULES` switch and `RULE_CONSTANTS`;
   - the input checks that raise `ValueError`;
   - `Floor`'s item index and log;
   - the new order at the start of `detect_floor`: the line index and the swings now come before the wall solid,
     because rule (a) needs them and `extras()` uses them;
   - the `why` and `leaves` bookkeeping that `extras()` reads;
   - `extras()` itself, and the script's `floors` block.

   8 of the merged diff's 38 hunks also hold code of two rules or more. They are the docstring and the constants
   block (all six rules), `Gap`'s new fields (c, d), the start of `detect_floor` (a, e), the evidence line (a, b),
   `gap_contents` with rule (c)'s hook and helpers, and `extras()` (a, b, c, e).
3. **The patches would not compose.** Each would carry its own copy of the shared parts, so any two of them applied to
   `openings.py` would conflict.

## What stands in for them

- **Each rule is one switch, `'x' in RULES`.** Setting `RULES` to `{'x'}` runs that rule alone. With `RULES` empty the
  records are door finder 1's: the implementer checked this on all ten runs, in every field, evidence included.
- **Each rule was measured alone in that way:**
  - the gate's per-rule stress, 13 variants by 6 rules, where no rule alone moves anything that door finder 1 does not
    move (`../reviews/stress.txt`, GATE.md section 6.1);
  - the implementer's switching check, where each rule alone changes only its own records
    (`../reviews/implementer_NOTES.md`, "RULES switching");
  - the sweep of every rule constant (`../reviews/sweep.txt`).
- **Where each rule's code is** (`openings_v2.py`, sha1 `71f71477fed1`; line numbers of that file):

| Rule | The switch | Its code | Where it is called, and its evidence | Its constants |
|---|---|---|---|---|
| (a) wall lines carried across a door opening | 344 (`build_walls`) | `build_walls` 319-356 (the carried strips left out), `wall_solid` 357-370 (v1's steps, moved into a function), `carried_solid` 372-399, `wall_union` 400-410, `is_door_work` 411-415, `leaf_rect` 416-427, `DoorSymbols` 428-454, `owned_by_swings` 455-479, `owned_by_leaf` 480-522, `framed_stretch` 523-534, `carried_across` 535-591, `carried_gap` 592-602 | `detect_floor` 1153-1158 (line index and swings first, then `build_walls(fl, SI, swings)`); evidence 1237 | 186-225 (23) |
| (b) a swing cut by the drawing's edge | 1024 (`door_swings`), 2803 (`why` 'cut') | `Swing.cut`, `Swing.tip` (960-976), `door_swings` 1013-1033, `floor_edge` 1034-1044, `on_edge` 1045-1050, `cut_leaf` 1051-1067 | evidence 1238 (a gap's door), 2622 (a symbol door) | 226-229 (1) |
| (c) a bi-fold drawn folded | 1946 (`gap_contents`), 2916 (`chain_rows`) | `Gap.fold`, `fold_sides` 1952-1975, `fold_chains` 1976-2014, `folded_leaves` 2015-2033; `wall_end_chains` 2880-2912 and `chain_rows` 2913-2931 (the search outside gaps, for `extras()`) | `detect_floor` 1258-1265 (the door, after the sliding branch) | 230-245 (14) |
| (d) a head drawn dashed across a doorless opening | 2210 (`head_drawn`) | `Gap.head`, `head_drawn` 2205-2234 | `passage_ok` 2381 (counts as the drawn frame); evidence 1308 | 246-251 (3) |
| (e) loose furniture on a declared layer | 1110 (`loose_furniture`) | `loose_furniture` 1096-1144, `Floor.roles_of` 300 | `detect_floor` 1152 (first, before anything reads the roles); `run()` 3002-3005 (`wallsWithFurniture`); `extras()`' `furnitureItems` | 252-256 (2) |
| (f) the mouth of a recess | 2455 (`recess_mouths`) | `recess_mouths` 2449-2479 | `detect_floor` 1393 (after `fuse`) | 257-263 (4) |
| shared | | the docstring's rules text 113-147, `RULES` 175, `RULE_CONSTANTS` 264-276, the evidence sentences 277-281, `role_matcher` 284-294, `Floor` 295-309, `extras()` and its helpers 2684-2960, `area_tagger` 2961-2981, `script_extras` 2982-2991, `run()` 2992-3034 | `detect_floor` 1145-1160 and 1401 (the log printed); the `why` / `leaves` bookkeeping at 1314, 1340 and in `pocket_doors`, `line_leaves`, `screen_leaves`, `screen_doors`, `gap_contents` | |

The 47 constants are listed by rule in `RULE_CONSTANTS`. Each has its measured range in its comment.
