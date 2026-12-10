"""Sum each workflow agent's working time (first to last timestamp in its transcript; gaps over 20 minutes inside
one transcript, such as a cut-off, are not counted), per workflow run id given on the command line."""
import json, os, glob, sys, datetime

W = r"C:\Users\DWP2\.claude\projects\c--Users-DWP2-Desktop-Project-walkthrough\293ea9a8-f098-4c6f-81d0-b81d1a89633e\subagents\workflows"


def parse(ts):
    return datetime.datetime.fromisoformat(ts.replace("Z", "+00:00"))


def agent_seconds(path):
    stamps = []
    for line in open(path, encoding="utf-8", errors="replace"):
        try:
            ts = json.loads(line).get("timestamp")
        except Exception:
            continue
        if ts:
            stamps.append(parse(ts))
    stamps.sort()
    return sum(d for d in ((b - a).total_seconds() for a, b in zip(stamps, stamps[1:])) if d < 1200)


grand = 0.0
for wf in sys.argv[1:]:
    files = glob.glob(os.path.join(W, wf, "agent-*.jsonl"))
    tot = sum(agent_seconds(f) for f in files)
    grand += tot
    print(f"{wf}: {len(files)} agents, {tot/3600:.1f} h")
print(f"total {grand/3600:.1f} h")
