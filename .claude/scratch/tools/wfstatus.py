import json, os, datetime, glob, time, subprocess, sys

W = r"C:\Users\DWP2\.claude\projects\c--Users-DWP2-Desktop-Project-walkthrough\293ea9a8-f098-4c6f-81d0-b81d1a89633e\subagents\workflows"
P = r"C:\Users\DWP2\Desktop\Project walkthrough"
N = os.path.join(P, ".claude", "scratch", "fv")
print(datetime.datetime.now().strftime("%H:%M"))
w = sys.argv[1] if len(sys.argv) > 1 else "wf_093e6d81-04e"
rows = []
for line in open(os.path.join(W, w, "journal.jsonl"), encoding="utf-8"):
    try:
        rows.append(json.loads(line))
    except Exception:
        pass
results = {r["key"] for r in rows if r.get("type") == "result"}


def active(r):
    f = os.path.join(W, w, "agent-%s.jsonl" % r.get("agentId"))
    return os.path.exists(f) and time.time() - os.path.getmtime(f) < 900


done = [r.get("label") for r in rows if r.get("type") == "started" and r["key"] in results]
running = [r.get("label") for r in rows if r.get("type") == "started" and r["key"] not in results and active(r)]
print("done:", ", ".join(done))
print("running now:", ", ".join(running) or "(none active in the last 15 min)")
# the newest notes of the steps touched in the last 30 minutes
notes = []
for f in glob.glob(os.path.join(N, "*", "*.md")) + glob.glob(os.path.join(N, "fvr", "*", "*.md")):
    if os.path.basename(os.path.dirname(f)) in ("maps", "final", "d", "main"):
        continue
    notes.append((os.path.getmtime(f), f))
for m, f in sorted(notes)[-4:]:
    if time.time() - m > 1800:
        continue
    tail = [l for l in open(f, encoding="utf-8", errors="replace").read().strip().splitlines() if l.strip()][-2:]
    print("==", os.path.relpath(f, N), datetime.datetime.fromtimestamp(m).strftime("%H:%M"))
    for t in tail:
        print("   ", t[:200])
try:
    out = subprocess.run(["git", "-C", P, "status", "--short"], capture_output=True, text=True).stdout.splitlines()
    out = [l for l in out if "app/data" not in l and "handoff" not in l and ".claude/" not in l]
    print("uncommitted files in the project:", len(out))
    print(subprocess.run(["git", "-C", P, "log", "--oneline", "-1"], capture_output=True, text=True).stdout.strip())
except Exception as e:
    print("git failed:", e)
