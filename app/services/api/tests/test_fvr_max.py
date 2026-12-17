"""Step FVR (the review's fixes, fixer B), the 3ds Max script items R4-3, R4-5, R4-7 and R4-10 (docs/contract-issues/FVR.md;
max_fv.py). The script is never run here (no 3ds Max): what is checked is the text, as test_fv_max.py and
test_fv_max_finishes.py check it.

R4-3   "Add finishes..." pressed a second time kept the materials the team swapped in by name only when 3ds Max still listed them
       in sceneMaterials after the old finish objects (their only users) were deleted: the lookup by name is now made from the old
       finish objects and sceneMaterials BEFORE they are deleted.
R4-5   a finish's material name never equals a material the script itself makes ('BB Glass', 'BB Look Walls', 'BB Furn seat' ...).
R4-7   the .max file names are unique across the library (the same base name, names differing only in case, or only in the
       non-ASCII letters the file name drops): a later clash takes a short prefix of its key.
R4-10  the header said to press "Add finishes..." again after "Update levels and heights", but the walls' and ceilings' heights are
       baked in from the model.
"""
from __future__ import annotations

import re

from test_fv_max import TINY, lib_model
from test_fv_max_finishes import PROFILE, seeded
from walkthrough_api import max_fv

PX = 'TB'


def profile() -> bytes:
    return PROFILE.read_bytes().replace(b'BB', b'TB')


def square(i: int = 0) -> list[list[tuple[float, float]]]:
    return [[(0.0 + i, 0.0), (1.0 + i, 0.0), (1.0 + i, 1.0), (0.0 + i, 1.0)]]


def rows_for(keys: list[str]) -> list[dict]:
    return [{'name': f'L1_Finish_{i + 1:03d}', 'fi': 1, 'z0': 0.0, 'ht': 0.005, 'key': k, 'loops': square(i), 'part': 'floor',
             'room': 'Room'} for i, k in enumerate(keys)]


def finishes_lines(script: bytes, rows: list[dict], keys: list[str], materials: list) -> list[str]:
    out = max_fv.add_finishes(script, PX, rows, keys, materials)
    return out.decode('ascii').split('\r\n')


def function_body(lines: list[str], head: str) -> list[str]:
    at = lines.index(head)
    end = next(i for i in range(at + 1, len(lines)) if lines[i] == ')')
    return lines[at + 1:end]


# ------------------------------------------------------------------------------------------------------------------ R4-3
def test_the_swapped_in_materials_are_found_before_the_old_finish_objects_are_deleted() -> None:
    materials, _ = seeded()
    lines = finishes_lines(profile(), rows_for(['oak']), ['oak'], materials)
    body = function_body(lines, f'fn {PX}_wtFinishes =')
    delete = body.index('    delete old')
    reset = next(i for i, x in enumerate(body) if x == f'    {PX}_wtFinMats = #()')
    # the lookup's list is reset first, then filled from the old objects' materials and the scene's, and only then the
    # objects go (their materials may be listed nowhere else once they are gone)
    from_old = [i for i, x in enumerate(body) if 'in old' in x and '.material' in x and f'{PX}_wtFinMats' in x]
    from_scene = [i for i, x in enumerate(body) if 'in sceneMaterials' in x and f'{PX}_wtFinMats' in x]
    assert from_old and from_scene, body
    assert reset < min(from_old + from_scene) and max(from_old + from_scene) < delete
    assert sum(1 for x in body if x == f'    {PX}_wtFinMats = #()') == 1                # and not again after the delete
    # the material lookup itself still asks the scene, then the list
    mat = function_body(lines, f'fn {PX}_wtFinMat nm r g b =')
    assert any('in sceneMaterials where x.name == nm' in x for x in mat) and any(f'in {PX}_wtFinMats where x.name == nm' in x for x in mat)


# ------------------------------------------------------------------------------------------------------------------ R4-5
GENERATOR = ('Wall', 'Glass', 'Rail', 'Single', 'Slab', 'Frame', 'Step')


def material_names_in(lines: list[str]) -> list[str]:
    return [m.group(1) for x in lines for m in [re.match(rf'    local m\d+ = {PX}_wtFinMat "([^"]+)" ', x)] if m]


def test_a_finish_never_takes_the_name_of_a_material_the_script_makes() -> None:
    names = [*GENERATOR, 'Look Walls', 'Look Glass', 'Furn seat', 'Oak']
    materials = [{'key': f'f{i}', 'name': n, 'colour': '#808080', 'roughness': 0.5} for i, n in enumerate(names)]
    keys = [m['key'] for m in materials]
    script = max_fv.add_looks(profile(), PX, {'walls': '#336699', 'glass': '#99ccee'})   # the colours' materials are in it too
    mine = {x.lower() for x in re.findall(r'name:"([^"]+)"', script.decode('ascii'))}
    assert {f'{PX} {n}'.lower() for n in (*GENERATOR, 'Look Walls', 'Look Glass', 'Furn seat')} <= mine
    made = material_names_in(finishes_lines(script, rows_for(keys), keys, materials))
    assert len(made) == len(keys)
    assert len({x.lower() for x in made}) == len(made)                                   # unique among the finishes
    assert not {x.lower() for x in made} & mine, sorted({x.lower() for x in made} & mine)    # and against the script's own
    assert made[-1] == f'{PX} Oak'                                                       # a name that clashes with nothing stays
    assert made[0] == f'{PX} Wall_2'                                                     # the rule's suffix, as between finishes


def test_the_pure_names_take_the_reserved_ones_and_still_number_among_themselves() -> None:
    materials = [{'key': 'a', 'name': 'Glass', 'colour': '#000000'}, {'key': 'b', 'name': 'glass', 'colour': '#ffffff'}]
    names = max_fv.material_names(PX, ['a', 'b'], materials, reserved={'tb glass', 'TB Glass_2'})
    assert [names['a'][0], names['b'][0]] == ['TB Glass_3', 'TB glass_4']
    assert max_fv.material_names(PX, ['a', 'b'], materials)['a'][0] == 'TB Glass'      # no reserved name: as before


# ------------------------------------------------------------------------------------------------------------------ R4-7
def test_two_models_never_share_a_file_name() -> None:
    a = lib_model(key='m0123456789ab', name='A', original='Chair.glb')
    b = lib_model(key='mabcdef012345', name='B', original='chair.glb')                    # only in case
    c = lib_model(key='m111111111111', name='C', original='Sessel.glb')
    d = lib_model(key='m222222222222', name='D', original='Sessél.glb')                   # only in a letter ascii_name drops
    e = lib_model(key='m333333333333', name='E', original='แมว chair.glb')                # only in Thai letters
    f = lib_model(key='m444444444444', name='F', original='หมา chair.glb')
    files = max_fv.model_files([a, b, c, d, e, f])
    assert set(files) == {'m0123456789ab', 'mabcdef012345', 'm111111111111', 'm222222222222', 'm333333333333', 'm444444444444'}
    assert len({v.casefold() for v in files.values()}) == 6                                # unique, as Windows compares
    assert files['m0123456789ab'] == 'Chair.max' and files['m111111111111'] == 'Sessel.max'   # the first keeps its plain name
    assert files['mabcdef012345'] == 'chair-abcdef.max' and files['m222222222222'] == 'Sessel-222222.max'
    assert files['m333333333333'] == 'chair-333333.max' and files['m444444444444'] == 'chair-444444.max'
    assert all(v.endswith('.max') and v.isascii() and len(v) <= max_fv.FILE_MAX + 4 for v in files.values())
    # a model that clashes with nothing keeps model_file's name, whatever else is in the library
    assert max_fv.model_files([c])['m111111111111'] == max_fv.model_file(c) == 'Sessel.max'
    # the second of the same name never moves when a later model clashes too
    assert max_fv.model_files([a, b])['mabcdef012345'] == files['mabcdef012345']


def test_a_suffixed_name_is_cut_to_the_limit_and_stays_unique() -> None:
    long_a = lib_model(key='m0123456789ab', name='A', original='x' * 300 + '.glb')
    long_b = lib_model(key='mabcdef012345', name='B', original='X' * 300 + '.glb')
    files = max_fv.model_files([long_a, long_b])
    assert len(files['m0123456789ab']) == max_fv.FILE_MAX + 4 and len(files['mabcdef012345']) <= max_fv.FILE_MAX + 4
    assert files['m0123456789ab'].casefold() != files['mabcdef012345'].casefold()
    # a clash with a name another model already has by its own suffix: still unique
    own = lib_model(key='m555555555555', name='C', original='chair-abcdef.glb')
    clash = max_fv.model_files([own, lib_model(key='m666666666666', name='D', original='chair.glb'),
                                lib_model(key='mabcdef012345', name='E', original='CHAIR.glb')])
    assert len({v.casefold() for v in clash.values()}) == 3


def test_the_rows_carry_the_library_wide_names() -> None:
    mollie = lib_model(key='m0123456789ab', name='Mollie chair', families=('Mollie',), original='Chair.glb')
    desk = lib_model(key='mabcdef012345', name='Desk', families=('Desk',), original='chair.glb')    # a clash of case only
    rows = max_fv.model_rows(TINY, {'heights': {}}, None, [mollie, desk], {})
    files = {r['id']: r['file'] for r in rows}
    assert files == {'L1-seat-001': 'Chair.max', 'L1-seat-002': 'Chair.max', 'L1-table-001': 'chair-abcdef.max'}
    # the names do not depend on which models this version shows: a library model no box shows still counts
    only_desk = max_fv.model_rows(TINY, {'heights': {}}, {'families': {'mollie': 'box'}}, [mollie, desk], {})
    assert [(r['id'], r['file']) for r in only_desk] == [('L1-table-001', 'chair-abcdef.max')]


# ------------------------------------------------------------------------------------------------------------------ R4-10
def test_the_header_no_longer_promises_the_finish_heights_follow_a_height_change() -> None:
    materials, _ = seeded()
    text = '\n'.join(finishes_lines(profile(), rows_for(['oak']), ['oak'], materials))
    assert 'and again after "Update levels and heights"' not in text
    assert 'download the script again' in text
    assert text.isascii()
    # the levels are still read again from the window (the handler copies the BUILD handler's two lines)
    assert 'levels' in text.split('Press it after BUILD THE MODEL')[1].split('=====')[0]
