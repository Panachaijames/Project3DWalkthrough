p = r"C:\Users\DWP2\.claude\projects\c--Users-DWP2-Desktop-Project-walkthrough\memory\walkthrough-box-editing-round.md"
t = open(p, encoding="utf-8").read()
old = [l for l in t.splitlines() if l.startswith("description:")][0]
new = 'description: "24 Nov - 8 Dec 2026: held-out test of door finder 2 on the sixth drawing Pres-3.dwg (done, 13/13 on the new layout), and box editing + the 3ds Max round trip (step BE): BUILT, tested once, reviewed, merged into main 3e8ff3b on 8 Dec; the 3D team\'s Max run (BEM) still awaited"'
t = t.replace(old, new)
anchor = "**Why:** the owner moves between chats"
add = ("- **Merged 8 Dec** with the owner's OK: main = 3e8ff3b (fast-forward, not pushed). Next batch: "
       "[[walkthrough-first-version-rest]].\n\n")
assert anchor in t
t = t.replace(anchor, add + anchor)
open(p, "w", encoding="utf-8").write(t)
print("ok")
