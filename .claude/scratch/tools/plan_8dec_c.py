p = r"C:\Users\DWP2\Desktop\Project walkthrough\walkthrough_app_plan.md"
b = open(p, "rb").read()
assert b.count(b"\r\n") == b.count(b"\n"), "mixed line endings"
t = b.decode("utf-8").replace("\r\n", "\n")
old = "about 34 h; tested once and reviewed once, at its end."
assert t.count(old) == 1, t.count(old)
t = t.replace(old, old + " The same afternoon the owner stopped the automatic build before it had changed anything and set "
              "a new way of working: the planner model writes what to focus on, where the code can go wrong and each work "
              "order; Sonnet writes the code; nothing large starts without the owner's go "
              "([app/docs/FOCUS-AND-RISKS.md](app/docs/FOCUS-AND-RISKS.md)). The six known faults were fixed first that way "
              "(five found by the stopped check of the review's fixes, and the wrong-way turn the review had left).")
anchor = "| 8 Dec | **The plan's order is kept**"
i = t.find(anchor)
assert i >= 0
end = t.find("\n", i)
row = ("\n| 8 Dec | **The planner plans, Sonnet codes** (the owner: \"use fable model to plan and written what should we "
       "focus on and what code in which part could go wrong or has bugs and let the sonnet model to code implement this "
       "first be4 continue\"): no large automatic run without the owner's go; known faults before new features "
       "| [app/docs/FOCUS-AND-RISKS.md](app/docs/FOCUS-AND-RISKS.md): the focus order, the faults with causes and fixes, "
       "the places most likely to go wrong, the work orders. The first block (six faults) was coded by Sonnet in four "
       "work orders the same day, each read by the planner before the commit |")
t = t[:end] + row + t[end:]
open(p, "wb").write(t.replace("\n", "\r\n").encode("utf-8"))
print("ok")
