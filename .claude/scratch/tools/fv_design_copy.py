import os
P = r"C:\Users\DWP2\Desktop\Project walkthrough"
src = os.path.join(P, ".claude", "scratch", "fv", "final", "FV-DESIGN.md")
dst = os.path.join(P, "app", "docs", "fv", "FV-DESIGN.md")
b = open(src, "rb").read()
t = b.decode("utf-8").replace("\r\n", "\n")
old = "## FV-14 Decided by the main session\n\n(left empty for the main session)\n"
assert t.count(old) == 1, t.count(old)
new = """## FV-14 Decided by the main session

8 Dec 2026, before the build:

1. **The owner's answers (8 Dec).** Asked, the owner chose: (a) **all of it, one batch**; (b) **add the free library
   pypdf** for the layered PDF, not a reader of our own; (c) merge box editing into `main`. Earlier the same day: "keep
   the plan in order" and "keep those reviewing and testing at the end so we test only once".
2. **FV-13's questions.** 1: the hours are recorded (about 266 h with pypdf, item 3). 2: answered by (b). 3: fittings
   drawn as loose shapes are built. 4: corner shadows later, with Phase 2. 5: both 3ds Max parts are built (finish
   objects and "Swap in models").
3. **pypdf replaces FV-6's own reader.** `pypdf==6.14.2` (BSD licence, no dependencies of its own) is installed in the
   builder's venv and pinned by the main session (`services/builder/requirements.lock.txt`, `pyproject.toml`,
   `tools/check-pins.mjs`, the list in `app/CLAUDE.md`: 20 pins; `npm run check:pins` passes). FV5 builds
   `walkthrough_builder/pdf/` on it: pypdf opens the file (cross-references, object streams, filters) and gives each
   page's content operators (`pypdf.generic.ContentStream`), resources, optional-content properties and fonts. Our code
   keeps everything else of FV-6: the page scan and the scale, the graphics state (`q Q cm w d`), the paths
   (`m l c re h S s f`), `BDC /OC ... EMC` to layer names, form objects (`Do`) with their own resources, the texts for
   room names, the DXF writer, the width classes, and a refusal in a plain sentence for what it cannot read. Checked on
   the test file with the builder's Python: 104 pages opened in 2.1 s, 336 layers; page 9: 226,766 operators in 1.2 s,
   534 marked layer blocks on 30 layers, 84,830 line operators (`.claude/scratch/fv/main/pypdf_probe.py`). The reader's
   hours fall from about 18 to about 8, so FV-12's total is about **266 h**. Only the builder imports pypdf; the API
   never does.
4. **The additive rule's widening** (FV-8: `SourceKind` gains `'pdf'`) is authorised: FV0 makes it as FV-8 says, one
   rule with its two test cases, recorded in `FV0.md`.
5. **Branches.** Box editing was merged into `main` (3e8ff3b, a fast-forward) on 8 Dec. This batch's branch is
   `first-version-rest`, made from it. No step commits, switches branches, stashes or pushes; the main session's
   committer makes the checkpoints.
6. **One workflow runs the build, at most three steps at a time:** FV0; then FV1, FV3 and FV5; then FV2, FV4 and FV6;
   then FV7; FVI (the one full run); FVR (the one review: five readers, then one fixer). **No fresh check of the
   fixes** (the owner's rule): what is left goes to the next batch. Checkpoint commits after FV0, after each group,
   after FV7, FVI and FVR. FVM waits for the 3D team.
7. **Notes and logs** go to `PROJECT\\.claude\\scratch\\fv\\<step>\\` as FV-10 says: each step keeps a `NOTES.md` there as
   it works, so a cut-off loses nothing. `WT_TMP` stays `%TEMP%\\wt-fv<n>`.
8. **The plan and the product doc** are the main session's. FVI writes STATUS's section and `docs/fv/GAPS.md`, and puts
   the figures the plan needs in its note.
9. **BER's rule changes** still to fold into `BE-DESIGN.md` (BER.md section 5) are the main session's, after this batch
   (documentation only).
"""
t = t.replace(old, new)
os.makedirs(os.path.dirname(dst), exist_ok=True)
open(dst, "wb").write(t.encode("utf-8"))
print("written", dst, len(t.splitlines()), "lines")
