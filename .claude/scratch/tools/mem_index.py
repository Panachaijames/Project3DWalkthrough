p = r"C:\Users\DWP2\.claude\projects\c--Users-DWP2-Desktop-Project-walkthrough\memory\MEMORY.md"
t = open(p, encoding="utf-8").read()
lines = t.splitlines()
new_first = "- [8 Dec: rest of the first working version](walkthrough-first-version-rest.md) — step FV (furniture models + library, finishes, light, wall colours, saved views, layered PDF with pypdf) designed (~266 h) and being built as ONE batch on branch first-version-rest (workflow wf_093e6d81-04e); test + review once at the end"
out = [new_first]
for l in lines:
    if l.startswith("- [24 Nov: held-out Pres-3 + box editing build]"):
        l = "- [24 Nov - 8 Dec: held-out Pres-3 + box editing](walkthrough-box-editing-round.md) — Pres-3 held-out test done (13/13 new layout); box editing + Max round trip BUILT, reviewed, merged into main 3e8ff3b on 8 Dec (~16 h agent time); waiting for the 3D team's Max run (BEM)"
    out.append(l)
open(p, "w", encoding="utf-8").write("\n".join(out) + "\n")
print(len(out), "lines")
