p = r"C:\Users\DWP2\Desktop\Project walkthrough\walkthrough_app_plan.md"
b = open(p, "rb").read()
assert b.count(b"\r\n") == b.count(b"\n"), "mixed line endings"
t = b.decode("utf-8").replace("\r\n", "\n")


def rep(old, new, count=1):
    global t
    n = t.count(old)
    assert n == count, (n, old[:80])
    t = t.replace(old, new)


# The 8 Dec box editing sentence stands twice: in the intro (line 5) and in next action 12
OLD = "Left: the 3D team's run of the button in 3ds Max (step BEM) and merging into `main`."
assert t.count(OLD) == 2, t.count(OLD)
SHORT = "Left: the 3D team's run of the button in 3ds Max (step BEM); merged into `main` on 8 Dec."
LONG = (SHORT + " **8 Dec, next:** the owner "
        "kept the plan's order, and the rest of the first working version is designed "
        "([app/docs/fv/FV-DESIGN.md](app/docs/fv/FV-DESIGN.md)) and being built as one batch: real furniture models and the "
        "company library, finishes per room, light and light fittings, a colour per structure kind, saved views and "
        "presentation mode, the layered PDF as input; about 266 h hands-on (the plan held about 94 h), agent time forecast "
        "about 34 h; tested once and reviewed once, at its end.")
_lines = t.split("\n")
_n = 0
for _i, _ln in enumerate(_lines):
    if OLD in _ln:
        _lines[_i] = _ln.replace(OLD, SHORT if _ln.startswith("12. ") else LONG)
        _n += 1
assert _n == 2
t = "\n".join(_lines)

# Hours table: a row after the door finder's row
lines = t.split("\n")
done = set()
for i, ln in enumerate(lines):
    if ln.startswith("| The door finder's second round (plan next action 16"):
        row = ("| The rest of the first working version (designed 8 Dec): what it needs beyond the rows above (inside Phase 1) "
               "| ~172 h | 136–245 h | The batch's design ([app/docs/fv/FV-DESIGN.md](app/docs/fv/FV-DESIGN.md), one designer "
               "after three maps, no critic panel) comes to ~266 h (200–385 h): furniture models with the company library, "
               "the import in the browser and the model choices ~64 h; finishes per room and light with the light fittings "
               "~82 h; a colour per structure kind ~8 h; saved views and presentation mode ~15 h; the layered PDF ~27 h "
               "(with the free library pypdf, approved by the owner on 8 Dec, in place of a reader of our own); tests, the "
               "scaffold, the one full run and the one review ~70 h. The plan held about 94 h for these (the 3 Nov row's "
               "25 h, the wall looks' 6 h and about 63 h left of Phase 1's undivided share), so about 172 h more. "
               "Agent working time forecast: about 34 h (27–44 h) |")
        lines.insert(i + 1, row)
        done.add("row")
        break
assert done == {"row"}
t = "\n".join(lines)

rep("| First working version (Phases 0–1) | ~1,065 h | 716–1,630 h | ",
    "| First working version (Phases 0–1) | ~1,237 h | 852–1,875 h | ")
rep("and the box editing with the 3ds Max round trip as designed (24 Nov, +90 h) |",
    "and the box editing with the 3ds Max round trip as designed (24 Nov, +90 h), and the rest of the first working "
    "version as designed (8 Dec, +172 h) |")
rep("| Full internal tool (Phases 0–2) | ~1,270 h | 866–1,950 h |",
    "| Full internal tool (Phases 0–2) | ~1,442 h | 1,002–2,195 h |")
rep("| **Everything** | **~1,700 h** | 1,206–2,660 h |",
    "| **Everything** | **~1,872 h** | 1,342–2,905 h |")

# Next actions: a new item 19 after item 18
lines = t.split("\n")
for i, ln in enumerate(lines):
    if ln.startswith("18. **The owner's requests of 12 Nov**"):
        lines.insert(i + 1, "19. **The rest of the first working version (8 Dec):** designed and being built as one batch "
                     "([app/docs/fv/FV-DESIGN.md](app/docs/fv/FV-DESIGN.md)): real furniture models in place of the boxes with "
                     "a company library, finishes per room, light (the sun, day and night, light fittings from the drawing), "
                     "a colour per structure kind, saved views and presentation mode, the layered PDF as input, and the small "
                     "leftovers of box editing. One full test run and one review at its end, which also cover the box editing "
                     "review's fixes. Needed from the 3D team: the 10-20 models (next action 11), their model folder, and a "
                     "run of the new 3ds Max parts. After it, in the plan's order: the internal rollout (Phase 2), then the "
                     "add-ons (a whole .max file as input and picture input are among the last).")
        done.add("19")
        break
assert "19" in done
t = "\n".join(lines)

# Decision log: an 8 Dec row after the 24 Nov row
anchor = "| 24 Nov | **Box editing and the 3ds Max round trip: built at once"
idx = t.find(anchor)
assert idx >= 0
end = t.find("\n", idx)
row = ("\n| 8 Dec | **The plan's order is kept** (the owner asked when picture input and a whole .max file as input come: "
       "they stay late add-ons); **each batch is tested once and reviewed once, at its end** (\"i dont want to waste "
       "another token on keep reviewing and testing\"); **the rest of the first working version is built as one batch**; "
       "**the free library pypdf is approved** for the layered PDF; box editing merged into `main` "
       "| The batch's design ([app/docs/fv/FV-DESIGN.md](app/docs/fv/FV-DESIGN.md), FV-14). No second review of a "
       "review's fixes: what is left goes into the next batch. pypdf 6.14.2 is the builder's 20th pinned package |")
t = t[:end] + row + t[end:]

open(p, "wb").write(t.replace("\n", "\r\n").encode("utf-8"))
print("ok")
