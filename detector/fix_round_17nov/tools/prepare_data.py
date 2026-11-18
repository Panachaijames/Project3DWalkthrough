"""Make the door finder gate's data folder (DR-7.1: the inputs, fixed for before and after).

The folder gets, each with its sha1 and source in gate_inputs.json:
  <name>/prims.pkl          the detector caches of the seven drawings (eight floors): the six older ones copied from the
                            shared reference (sukhumvit, presidential, bank1, bank2, l29, l30), and the Revit suite's
                            (suite_revit) copied from a cache made earlier or rebuilt from the app reader's plan.dxf
  mappings/<name>.json      the six older mappings, byte copies of detector/mappings/
  mappings/suite_revit_first_run.json   the suite's first-run mapping (layer 0 = wall), a byte copy
  mappings/suite_revit_declared.json    the same with "wallsWithFurniture": ["0"] (the declared copy, DR-2.5; dropped into
                            the project as detector/mappings/suite_revit.json), or a copy of --declared
  mappings/suite_revit_owner.json       the owner's draft roles (layer 0 = other): the layer roles of the owner's build
                            settings turned into detector roles by the app's own roles.py (detector_layers), with the
                            first-run mapping's cache, units and floors
  keys/...                  the three answer keys, byte copies (older 143, tower 54, suite 16 scored + 26 optional)
  score.py                  the scorer, a byte copy of detector/tools/score.py (unchanged)
  gate_inputs.json          the runs and groups the gate tools read, and every file's sha1

Usage:
  python -B prepare_data.py --out DATA --detector DETECTOR_DIR --ref REF_DIR
         (--suite-cache PRIMS_PKL | --suite-dxf PLAN_DXF) --owner-settings SETTINGS_JSON --roles-py ROLES_PY
         [--ref-manifest MANIFEST_JSON] [--suite-dxf-sha1 SHA1] [--declared MAPPING_JSON] [--force]
Reads only from its sources; writes only under --out. The rebuild runs the detector's own tools/prims.py with
OPENINGS_DATA = --out (about 10 s).
"""
import argparse, json, os, shutil, subprocess, sys, tempfile, time
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import gatelib as GL                                                      # noqa: E402

OLDER = ('sukhumvit', 'presidential', 'bank1', 'bank2')
TOWER = ('l29', 'l30')
SUITE = 'suite_revit'
FIRST_RUN = 'blind_run_suite_revit/mappings_first_run/suite_revit.json'
KEYS = {'older': 'keys/final/all.json', 'tower': 'keys/tower/tower_audited.json', 'suite': 'keys/suite_revit/suite_revit_audited.json'}


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0], epilog=__doc__.split('\n', 2)[2],
                                 formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--out', required=True, help='the data folder to make')
    ap.add_argument('--detector', required=True, help="the project's detector folder (mappings/, keys/, tools/score.py, tools/prims.py)")
    ap.add_argument('--ref', required=True, help='folder holding <name>/prims.pkl of the six older drawings (the shared reference)')
    ap.add_argument('--ref-manifest', help="the reference's manifest.json: each copied cache is checked against its sha1")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument('--suite-cache', help="the Revit suite's prims.pkl, made earlier with tools/prims.py")
    g.add_argument('--suite-dxf', help="the app reader's plan.dxf of the suite: the cache is rebuilt from it")
    ap.add_argument('--suite-dxf-sha1', help='expected sha1 of --suite-dxf (refused when it differs)')
    ap.add_argument('--owner-settings', required=True, help="the owner's suite build settings.json (read only)")
    ap.add_argument('--roles-py', required=True, help="the app's roles.py (its detector_layers derives the owner's detector roles)")
    ap.add_argument('--declared', help='an existing declared suite mapping to copy instead of making one')
    ap.add_argument('--force', action='store_true', help='overwrite files already in --out')
    a = ap.parse_args()
    GL.utf8_stdout()
    t0 = time.time()
    out, det, ref = Path(a.out).resolve(), Path(a.detector).resolve(), Path(a.ref).resolve()
    if (out / 'gate_inputs.json').exists() and not a.force:
        sys.exit(f'{out} already holds gate_inputs.json; add --force to make it again')
    out.mkdir(parents=True, exist_ok=True)
    files = {}

    def put(src, rel, note=None):
        dst = out / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, dst)
        files[rel] = {'sha1': GL.sha1_file(dst), 'bytes': dst.stat().st_size, 'from': str(Path(src).resolve())}
        if note: files[rel]['note'] = note
        if files[rel]['sha1'] != GL.sha1_file(src): sys.exit(f'copy of {src} differs from its source')
        return dst

    def put_json(obj, rel, note):
        dst = out / rel
        GL.write_json(dst, obj, indent=2)
        files[rel] = {'sha1': GL.sha1_file(dst), 'bytes': dst.stat().st_size, 'from': None, 'note': note}
        return dst

    # ---- caches
    refman = GL.read_json(a.ref_manifest) if a.ref_manifest else None
    for name in OLDER + TOWER:
        src = ref / name / 'prims.pkl'
        if not src.exists(): sys.exit(f'no cache {src}')
        put(src, f'{name}/prims.pkl')
        if refman:
            want = (refman.get('outputs', {}).get(f'proj/detector/{name}/prims.pkl') or {}).get('sha1')
            if want and want != files[f'{name}/prims.pkl']['sha1']:
                sys.exit(f'{name}/prims.pkl: sha1 {files[f"{name}/prims.pkl"]["sha1"]} differs from the manifest ({want})')
            files[f'{name}/prims.pkl']['manifestSha1'] = want
        print(f'cache {name:13s} {files[f"{name}/prims.pkl"]["bytes"]:>9,d} B  sha1 {files[f"{name}/prims.pkl"]["sha1"][:12]}')
    if a.suite_cache:
        put(a.suite_cache, f'{SUITE}/prims.pkl', 'copied from a cache made earlier with tools/prims.py from the app reader DXF')
    else:
        dxf = Path(a.suite_dxf).resolve()
        sha = GL.sha1_file(dxf)
        if a.suite_dxf_sha1 and not sha.startswith(a.suite_dxf_sha1.lower()):
            sys.exit(f'{dxf}: sha1 {sha} is not the expected {a.suite_dxf_sha1}')
        put(dxf, f'{SUITE}/plan.dxf', 'the app reader DXF the cache is made from')
        prims_py = det / 'tools' / 'prims.py'
        with tempfile.TemporaryDirectory() as tmp:                     # an empty working folder: nothing to import from
            env = dict(os.environ, OPENINGS_DATA=str(out), PYTHONIOENCODING='utf-8')
            r = subprocess.run([sys.executable, '-B', str(prims_py), SUITE], cwd=tmp, env=env, capture_output=True, text=True)
        print(r.stdout.strip())
        if r.returncode: sys.exit(f'tools/prims.py failed:\n{r.stderr}')
        p = out / SUITE / 'prims.pkl'
        files[f'{SUITE}/prims.pkl'] = {'sha1': GL.sha1_file(p), 'bytes': p.stat().st_size, 'from': f'{prims_py} {SUITE} (OPENINGS_DATA={out})',
                                       'note': f'rebuilt from plan.dxf sha1 {sha}', 'primsPySha1': GL.sha1_file(prims_py)}
    print(f'cache {SUITE:13s} {files[f"{SUITE}/prims.pkl"]["bytes"]:>9,d} B  sha1 {files[f"{SUITE}/prims.pkl"]["sha1"][:12]}')

    # ---- mappings
    for name in OLDER + TOWER:
        put(det / 'mappings' / f'{name}.json', f'mappings/{name}.json')
    first = put(det / FIRST_RUN, 'mappings/suite_revit_first_run.json', "the suite's first-run mapping (10 Nov), kept as it is")
    fr = GL.read_json(first)
    if a.declared:
        put(a.declared, 'mappings/suite_revit_declared.json', 'the declared copy, as given')
        if GL.read_json(out / 'mappings/suite_revit_declared.json').get('wallsWithFurniture') != ['0']:
            print('NOTE: the declared mapping given does not say "wallsWithFurniture": ["0"]')
    else:
        decl = dict(fr)
        decl['wallsWithFurniture'] = ['0']
        put_json(decl, 'mappings/suite_revit_declared.json',
                 'the first-run mapping plus "wallsWithFurniture": ["0"] (DR-2.5, DR-7.1); OD drops this content as detector/mappings/suite_revit.json')
    settings = GL.read_json(a.owner_settings)
    lay = settings['settings']['layers'] if 'settings' in settings else settings['layers']
    roles = GL.load_module(a.roles_py, 'app_roles')
    det_layers = roles.detector_layers(lay)
    owner = {'cache': fr['cache'], 'units': fr.get('units', 'mm'), 'floors': fr['floors'], 'layers': det_layers}
    put_json(owner, 'mappings/suite_revit_owner.json',
             "the owner's draft roles: settings.json layers -> roles.detector_layers (other / room-outline: no role, read as context)")
    src_units = sorted({s.get('units') for s in settings.get('settings', settings).get('sources', [])})
    owner_note = {'settings': str(Path(a.owner_settings).resolve()), 'settingsSha1': GL.sha1_file(a.owner_settings),
                  'rolesPy': str(Path(a.roles_py).resolve()), 'rolesPySha1': GL.sha1_file(a.roles_py),
                  'layer0': lay.get('0'), 'sourceUnits': src_units, 'mappingUnits': owner['units'],
                  'layersBy': {r: len(v) for r, v in det_layers.items()}}
    if src_units and src_units != [owner['units']]:
        print(f'NOTE: the settings give source units {src_units}, the first-run mapping {owner["units"]!r}; the mapping\'s are used')
    print(f"owner roles: layer 0 = {lay.get('0')!r}; detector roles {owner_note['layersBy']}")

    # ---- keys and the scorer
    for g, rel in KEYS.items():
        put(det / rel, rel)
    put(det / 'tools' / 'score.py', 'score.py', 'detector/tools/score.py, unchanged')

    runs = [{'run': n, 'mapping': f'mappings/{n}.json', 'group': 'older'} for n in OLDER]
    runs += [{'run': n, 'mapping': f'mappings/{n}.json', 'group': 'tower'} for n in TOWER]
    runs += [{'run': 'suite_first_run', 'mapping': 'mappings/suite_revit_first_run.json', 'group': 'suite_first_run'},
             {'run': 'suite_declared', 'mapping': 'mappings/suite_revit_declared.json', 'group': 'suite_declared'},
             {'run': 'suite_owner', 'mapping': 'mappings/suite_revit_owner.json', 'group': 'suite_owner'}]
    groups = {'older': {'key': KEYS['older'], 'label': 'older four drawings (Sukhumvit ground, upper, presidential, bank L1, L2)'},
              'tower': {'key': KEYS['tower'], 'label': 'tower L29, L30'},
              'suite_first_run': {'key': KEYS['suite'], 'label': 'Revit suite, first-run mapping (layer 0 = wall)'},
              'suite_declared': {'key': KEYS['suite'], 'label': 'Revit suite, declared (layer 0 = wall with furniture)'},
              'suite_owner': {'key': KEYS['suite'], 'label': "Revit suite, the owner's roles (layer 0 = other)"}}
    for g in groups: groups[g]['runs'] = [r['run'] for r in runs if r['group'] == g]
    man = {'format': 'gate-inputs/1', 'made': GL.now_utc(), 'by': 'prepare_data.py', 'detectorFolder': str(det),
           'about': 'DR-7.1: the inputs of the door finder gate, fixed for before and after. Paths below are relative to this folder.',
           'runs': runs, 'groups': groups, 'scorer': 'score.py', 'ownerRoles': owner_note, 'files': files}
    GL.write_json(out / 'gate_inputs.json', man, indent=1)
    print(f'{len(files)} files, {sum(f["bytes"] for f in files.values()) / 1e6:.1f} MB -> {out} ({time.time() - t0:.0f} s)')


if __name__ == '__main__':
    main()
