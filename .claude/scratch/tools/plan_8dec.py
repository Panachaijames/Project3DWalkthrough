p = r"C:\Users\DWP2\Desktop\Project walkthrough\walkthrough_app_plan.md"
b = open(p, "rb").read()
assert b.count(b"\r\n") == b.count(b"\n"), "mixed line endings"
t = b.decode("utf-8").replace("\r\n", "\n")


def rep(old, new, count=1):
    global t
    n = t.count(old)
    assert n == count, (n, old[:80])
    t = t.replace(old, new)


DONE = ("**8 Dec: built** (branch `box-edit`): tested once in full on 25 Nov (all green but the check that waits for the 3D "
        "team's file) and reviewed once by four reviewers (34 findings: 31 fixed, 1 rejected, 2 left; "
        "[app/docs/contract-issues/BER.md](app/docs/contract-issues/BER.md)); the fresh check of the fixes was stopped at "
        "the owner's request (test and review once per batch, at its end). Measured agent working time about 16 h against "
        "~122 h. Left: the 3D team's run of the button in 3ds Max (step BEM) and merging into `main`.")

rep("with the design's recommended answers.",
    "with the design's recommended answers. " + DONE.replace("**8 Dec: built**", "**8 Dec: built**", 1))

lines = t.split("\n")
done = set()
for i, ln in enumerate(lines):
    if ln.startswith("12. **Box editing (3 Nov):**"):
        lines[i] = ln + " " + DONE
        done.add(12)
    if ln.startswith("14. **Furniture layout round trip with 3ds Max (9 Nov):**"):
        lines[i] = ln + (" **8 Dec: built with the box editing**; the 3D team has the early script and its test list "
                         "(`app/docs/boxes/for-3d-team/`, `FOR_3D_TEAM.md`); their Send files become the last tests "
                         "(step BEM).")
        done.add(14)
assert done == {12, 14}, done
t = "\n".join(lines)
open(p, "wb").write(t.replace("\n", "\r\n").encode("utf-8"))
print("ok")
