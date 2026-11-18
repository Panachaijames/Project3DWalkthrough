"""O1's test helpers (docs/doors/DESIGN.md DR-5; the door finder's second round), with no test of their own.

* `door_plan(variant, out)`: tools/doors/make-door-dxf.py <variant> into `out` (run as rooms_kit runs the stair tool: the
  builder Python with -B -P, PYTHONHASHSEED=0, cwd app/), each plan read by the app's own reader -> the tool's manifest
  plus `sources` and `dir` (rooms_kit._plan).
* `door_settings(plan, finder)`: BuildSettings for such a plan (rooms_kit.plan_settings: the new rules) with
  `options.openings` = `finder` (None: the key left out).
* `build_plan(plan, s, tmp)`: build() in this process (the caller holds the machine run lock) and U4's writer with the
  API's own checks -> { res, logs, written, problems, overlay, flags }.
* `set_aside(plan, keys, floor_past)`: SetAside fixes for items of a door plan, as the Check step writes them.
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

import kit
import rooms_kit
from test_u3_helpers import run_build, write_and_check

DOOR_TOOL = kit.APP / 'tools' / 'doors' / 'make-door-dxf.py'


def door_plan(variant: str, out: Path) -> dict:
    """make-door-dxf.py <variant> into `out`, read by the app's reader -> the manifest + sources + dir."""
    r = subprocess.run([sys.executable, '-B', '-P', str(DOOR_TOOL), variant, str(out)], env=kit.child_env(PYTHONHASHSEED='0'),
                       cwd=kit.APP, capture_output=True, text=True, encoding='utf-8', stdin=subprocess.DEVNULL, timeout=600)
    assert r.returncode == 0, f'make-door-dxf.py {variant} failed:\n{r.stdout}\n{r.stderr}'
    return rooms_kit._plan(out / f'{variant}.json', out)


def door_settings(plan: dict, finder: str | None = 'v2') -> dict:
    s = rooms_kit.plan_settings(plan)
    if finder is not None:
        s['options']['openings'] = finder
    return s


def build_plan(plan: dict, s: dict, tmp: Path, project: str = 'o1-doors') -> dict:
    """One build of a door plan (the caller holds the lock), written and checked by the API's record checks."""
    res, logs = run_build(s, plan['sources'], tmp / 'build', project)
    written, problems = write_and_check(res, s, plan['sources'], tmp / 'out', project)
    ov = json.loads(written['overlay.json'].read_bytes())
    return {'res': res, 'logs': logs, 'written': written, 'problems': problems, 'overlay': ov, 'flags': ov['flags'],
            'settings': s, 'plan': plan}


def set_aside(plan: dict, keys: list[str], floor_past: bool, floor: str = 'L1') -> list[dict]:
    """SetAside fixes (ItemRef) for items of the plan's one source, by key, as the Check step writes them."""
    src = plan['sources'][0]
    import pickle
    items = {d.get('k'): d for d in pickle.loads(Path(src['items']).read_bytes())['items']}
    return [{'floor': floor, 'source': src['sha1'], 'key': k, 'layer': items[k]['lay'], 'floorPast': floor_past}
            for k in keys]


def flags_by(flags: list[dict], kind: str, floor: str | None = None) -> list[dict]:
    return [f for f in flags if f['kind'] == kind and (floor is None or f['floor'] == floor)]
