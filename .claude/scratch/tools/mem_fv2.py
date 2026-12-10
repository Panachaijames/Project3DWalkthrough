import io
M = r"C:\Users\DWP2\.claude\projects\c--Users-DWP2-Desktop-Project-walkthrough\memory"
p = M + r"\walkthrough-first-version-rest.md"
t = open(p, encoding="utf-8").read()
old = [l for l in t.splitlines() if l.startswith("description:")][0]
new = ('description: "8 Dec 2026: the rest of the first working version (step FV) is designed (~266 h) on branch '
       'first-version-rest; the build workflow was STOPPED by the owner at its first step (nothing changed); now: '
       'Fable plans (app/docs/FOCUS-AND-RISKS.md), Sonnet codes, known faults fixed first (WO-1..4)"')
t = t.replace(old, new)
anchor = "**Why:** the owner moves between sessions"
add = ("- **STOPPED 8 Dec ~13:10 by the owner** (workflow wf_093e6d81-04e, during FV0: it had only read; the tree was clean\n"
       "  at eaa045e). Do NOT resume it without the owner's go. New way: [[walkthrough-fable-plans-sonnet-codes]].\n"
       "  `app/docs/FOCUS-AND-RISKS.md` (dc7b9bc): Part 1 focus order (fix first; 3D team's Max run; then models, wall\n"
       "  colours + views, sun + finishes, PDF, fittings last), Part 2 faults F1-F7 (five from the stopped delta check, kept in\n"
       "  `.claude/scratch/ber-delta/`), Part 3 hot spots, Part 4 work orders. Sonnet agents: WO-1 (max_send.py F1, F4, F5),\n"
       "  WO-2 (viewer card F3), WO-3 (staff page F2) side by side, then WO-4 (real turns F6); records in\n"
       "  `app/docs/contract-issues/FX.md`, notes in `.claude/scratch/fx/`. After them: read the diffs, commit, then go on in\n"
       "  Part 1's order with one work order at a time (ask the owner before any big run).\n\n")
assert anchor in t
t = t.replace(anchor, add + anchor)
open(p, "w", encoding="utf-8").write(t)
p = M + r"\MEMORY.md"
t = open(p, encoding="utf-8").read()
lines = t.splitlines()
out = ["- [Fable plans, Sonnet codes](walkthrough-fable-plans-sonnet-codes.md) — 8 Dec: the session model writes the focus, the risks and the work orders; Sonnet agents write the code; no big automatic workflow without the owner's go; known faults first"]
for l in lines:
    if l.startswith("- [8 Dec: rest of the first working version]"):
        l = "- [8 Dec: rest of the first working version](walkthrough-first-version-rest.md) — step FV designed (~266 h, app/docs/fv/FV-DESIGN.md) on branch first-version-rest; the build workflow was STOPPED by the owner; plan in app/docs/FOCUS-AND-RISKS.md; Sonnet fixes F1-F6 first (WO-1..4), then work orders in the focus order"
    out.append(l)
open(p, "w", encoding="utf-8").write("\n".join(out) + "\n")
print("ok", len(out))
