# WO-1 notes (F1, F4, F5) - started 8 Dec

Env for every test run (Git Bash, from PROJECT/app):
  WT_TMP=C:/Users/DWP2/AppData/Local/Temp/wt-fx1 WALKTHROUGH_DATA_DIR=$WT_TMP/data WALKTHROUGH_CACHE_DIR=$WT_TMP/cache PYTHONIOENCODING=utf-8
  node tools/run-py.mjs -m pytest <file> -q

## Status
- [x] A tests added to test_be_review.py (end section; imports pytest added). BEFORE fix: h1, h2, h4 FAIL, h3 xfail (strict). Output in before-fix.txt (3 failed, 1 xfailed)
- [x] B F1 (max_send.py map_ids: fmap from added_floor_map + one note per moved floor); h2 passes
- [x] C F4 (decide(): refuse only built and not found; note insert(0)); test_r3_1 updated on purpose; mock API under apps/web does not pin the half rule (no request needed)
- [x] D F5 (identify(): gone_keys fallback after the mine fallback); h1 passes
- [x] E BE-GAPS sentence
- [x] F five checks (after-fix.txt)
- [x] FX.md record (appended)
- [x] no __pycache__ found under app/services

Five checks after F1/F4/F5 + test_r3_1 update: review 23 passed 1 xfailed; max_send 54 passed 1 skipped; carry 10; put 12; routes 38.
NEXT: line-length check, one more h1 variant, FX.md record (append, others write it too), remove __pycache__

ALL DONE 8 Dec. Only the final report is left.
