# Run record: held-out run on Pres-3.dwg, first mapping, each door finder run once (24 Nov 2026)

These are steps 1 and 2 of "Running a new drawing held out" (`../README.md`): convert, cache and map the drawing, then run
it once and keep the output unseen. Times are local (+0700) on the owner's PC.

**outputs not looked at**

Nothing in `output_first_mapping/` was opened, printed, listed or summarized: not the detections, not the logs. The only
checks were the exit codes, that the six files below exist, and that each `pres3.json` is not empty. The answer key does
not exist yet. The outputs were not hashed either, because hashing would mean reading them.

## The drawing and its cache (scratch folder, not in the project)

| | |
|---|---|
| DWG | `Pres-3.dwg`, copied from the app's store (`app/data/projects/test2/sources/6a99866a724527b8c6c065fe99b0faa1e9f20172/original.dwg`; `source.json` names it `Pres-3.dwg`, uploaded 2026-11-24 03:20 UTC), 1,049,710 bytes, AC1027, sha1 `6a99866a724527b8c6c065fe99b0faa1e9f20172` |
| DXF | `dwg2dxf -y -o Pres-3.dxf Pres-3.dwg` (LibreDWG 0.14, `app/vendor/libredwg-0.14-win64/`), 10:33, exit 0, 1.1 s; 6,395,176 bytes, sha1 `291b13a9ab264edff81fbc0958ed8866fb6ca452` |
| Conversion check | `dwgread -O JSON` (exit 0, 1.7 s) against the DXF, with `mapping_helpers/check_conversion.py` (3.4 s). Nothing lost: all 15,915 entities, every type, layer and handle the same (`mappings_first_run/conversion_check.txt`) |
| Cache | `python -B tools/prims.py pres3` from `detector/`, with `OPENINGS_DATA` set to the scratch data folder and the DXF copied there as `pres3/plan.dxf`. 10:35, exit 0, 8.7 s, 26,054 items, all tagged `pres3` (one plan per file). sha1 `340a8559f5acf89afc8b40b6e2cde7b50411a85b` |
| Mapping | `mappings_first_run/pres3.json`, sha1 `303b9651887b09d7660c17e1a33b626dc88eb4c1`, written 10:35-11:02 from the layer census and a picture of every layer (`mappings_first_run/notes.md`). Units mm. Floor `pres3` |

## Frozen code

`frozen_code/` was copied at 10:32:38, before the DWG was copied or converted (`frozen_code_hashes.txt`). The files in
`detector/` were hashed just before and just after the runs, and every one equalled its copy in `frozen_code/`:

| File | sha1 | Before | After |
|---|---|---|---|
| `openings.py` (door finder 1) | `14a570251f6d0af4e92037db2db69322b31cc065` | same | same |
| `openings_v2.py` (door finder 2) | `0b9b7f77f77add1ec66ec8ab43f0345ce94f191d` | same | same |
| `geomkit.py` | `6d4f8178794ea90821632b945c36d2b4cc25625e` | same | same |
| `render_openings.py` | `8269f9dddba29163ecffc10b836cbe52be51ce1e` | same | same |
| `tools/prims.py` | `0e5566a0cf5bf0767cf7c76845aae47316fcbc7a` | same | same |

## The two runs

Both ran from `detector/` in script mode, without `--png`, in Git Bash with
`PYTHONIOENCODING=utf-8` and `OPENINGS_DATA=C:/Users/DWP2/AppData/Local/Temp/wt-h6/data` (the scratch folder holding
`pres3/prims.pkl`). The system Python is 3.14.3, with ezdxf 1.4.4, shapely 2.1.2, numpy 2.4.4 and matplotlib 3.11.2.

    python -B openings.py blind_run_pres3/mappings_first_run/pres3.json blind_run_pres3/output_first_mapping/v1/pres3.json > blind_run_pres3/output_first_mapping/v1/run_stdout.txt 2> blind_run_pres3/output_first_mapping/v1/run_stderr.txt
    python -B openings_v2.py blind_run_pres3/mappings_first_run/pres3.json blind_run_pres3/output_first_mapping/v2/pres3.json > blind_run_pres3/output_first_mapping/v2/run_stdout.txt 2> blind_run_pres3/output_first_mapping/v2/run_stderr.txt

| Run | Started | Wall time | Exit status | Files (existence checked only) |
|---|---|---|---|---|
| Door finder 1 (`openings.py`) | 2026-11-24 11:03:22 | 1.77 s | 0 | `output_first_mapping/v1/pres3.json` (not empty), `run_stdout.txt`, `run_stderr.txt` |
| Door finder 2 (`openings_v2.py`) | 2026-11-24 11:03:24 | 1.48 s | 0 | `output_first_mapping/v2/pres3.json` (not empty), `run_stdout.txt`, `run_stderr.txt` |

Wall time is the whole process, from start to exit: Python start-up, loading the cache, detection and writing the output.
Each door finder ran once, and neither was run on this drawing before or after. Afterwards `git status` shows nothing new
in the project apart from `detector/blind_run_pres3/`, and no `__pycache__` was written. The other untracked files were
there before this work began: the owner's `app/data/projects/test2/` and three `.claude/handoff/` notes.

## For the next steps (the answer key)

- **The owner's store holds the app's own build of this drawing**, made before this run:
  `app/data/projects/test2/versions/1/`, with `source/openings.json`, `source/flags.json` and `assets/topview.png`. That is
  door-finder output. It was not opened here, and the labellers and the adjudicator must not open it either.
- **Floor name.** The answer key's floor must be `pres3`, the floor name every record carries.
- **The same suite's shell as the fifth drawing?** The walls' extent (23.509 x 13.076 m), the six curtain-wall bays, the
  six columns, the corridor with its risers and the two unit doors cut by the crop match the fifth drawing, which door
  finder 2 was developed on since 17 Nov. The interior layout ("Option 3") was not compared. See
  `mappings_first_run/notes.md`.

## A slip after the runs (24 Nov, 13:36)

The session that ran this test ended at about 11:05, before the prep step had returned. While checking what was left on
disk, the main session (which writes no part of the answer key) printed the first 600 bytes of
`output_first_mapping/v2/run_stdout.txt`, door finder 2's log. Nothing from it was passed to the describer, the
labellers, the adjudicator or the auditors, and no prompt was changed because of it. The outputs themselves
(`pres3.json`) were not opened.
