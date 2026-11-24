"""The Send to walkthrough additions to the 3ds Max script (docs/boxes/BE-DESIGN.md BE-5.2 B, BE-10.3, BEA-11, BEA-12;
the scaffold BE0, 24 Nov 2026): walkthrough_api/max_send_block.py.

* The four anchors occur exactly once (and the heights' read line twice) in every furnished script the app hands out: the
  seeded BB v2, PS and HL, the three profiles of today's generator (fixtures/boxes/max-scripts/<profile>.ms) and, read
  only and only when they are there, the stored scripts of app/data and of the upload acceptance store's copy
  (%TEMP%/wt-r0/acc-9nov).
* With the additions every stored line is kept in order and the only other lines are the known additions; the result is
  ASCII with CRLF, its parentheses balance and every string closes on its line; each function of the block is defined
  once; the identity is the version's, without a revision, so the additions are constant for the version.
* Every JSON template the button writes parses as JSON and holds exactly the keys of fixtures/boxes/max-send/keys.json;
  every `format` call has as many arguments as its template has %; the button sets exactly the properties keys.json
  lists.
* Scripts that do not fit are refused (ScriptMismatch), and so are identity values without their pattern.
* Every drawn box deleted (BX's filter) leaves `<PX>_wtMarkAll()` alone in the function's body, in either order.
"""
from __future__ import annotations

import json
import os
import re
from pathlib import Path

import pytest

from kit import APP, read_json
from walkthrough_api import max_send_block as msb
from walkthrough_api import piece_edits

KEYS = APP / 'fixtures' / 'boxes' / 'max-send' / 'keys.json'
PROFILES = APP / 'fixtures' / 'boxes' / 'max-scripts'
ACC = Path(os.environ.get('TEMP') or os.environ.get('TMP') or '.') / 'wt-r0' / 'acc-9nov'
SHA = 'c3a9408304a240b83c36f5c5c53db56b50a72c64'          # the bank v2 model's sha1 (fixtures/models/bank-v2.model.json)
READ_LINE = '(fh1.value / 1000.0)'


# ---------------------------------------------------------------------------------------------------- helpers
def vdir(data: Path, project_id: str, n: int) -> Path:
    return data / 'projects' / project_id / 'versions' / str(n)


def stored(d: Path) -> tuple[bytes, dict, dict]:
    """(the stored script, version.json, model.json) of a version folder."""
    meta = read_json(d / 'version.json')
    return (d / 'downloads' / meta['downloads']['maxScript']).read_bytes(), meta, read_json(d / 'model.json')


def furnished(data: Path) -> list[tuple[str, Path]]:
    """Every version folder of a store whose model has furniture and whose version has a script."""
    out = []
    for vj in sorted(data.glob('projects/*/versions/*/version.json')):
        meta = read_json(vj)
        if meta.get('downloads', {}).get('maxScript') and (vj.parent / 'model.json').is_file():
            if read_json(vj.parent / 'model.json').get('furniture'):
                out.append((f"{meta['projectId']}-v{meta['version']}", vj.parent))
    return out


def lex(text: str) -> None:
    """MAXScript's parentheses balance and every string closes on its own line (strings with \\ escapes; -- comments)."""
    depth, i, n, line = 0, 0, len(text), 1
    while i < n:
        c = text[i]
        if c == '-' and text.startswith('--', i):
            j = text.find('\n', i)
            i = n if j < 0 else j
            continue
        if c == '"':
            i += 1
            while i < n and text[i] != '"':
                assert text[i] not in '\r\n', f'line {line}: a string runs past its line'
                i += 2 if text[i] == '\\' else 1
            assert i < n, f'line {line}: a string never closes'
            i += 1
            continue
        if c == '(':
            depth += 1
        elif c == ')':
            depth -= 1
            assert depth >= 0, f'line {line}: a ) with no ('
        elif c == '\n':
            line += 1
        i += 1
    assert depth == 0, f'{depth} parentheses never close'


def unescape(lit: str) -> str:
    """The value of a MAXScript string literal's body (\\" \\\\ \\n \\t \\r)."""
    return re.sub(r'\\(.)', lambda m: {'n': '\n', 't': '\t', 'r': '\r'}.get(m.group(1), m.group(1)), lit)


def literal_at(text: str, i: int) -> tuple[str, int]:
    """The string literal starting at text[i] == '"': (its body, the index after it)."""
    j = i + 1
    while text[j] != '"':
        j += 2 if text[j] == '\\' else 1
    return text[i + 1:j], j + 1


def args_after(line: str, i: int) -> list[str]:
    """The arguments of a call from line[i]: space-separated at depth 0, a (...) or "..." each one token, up to `to:`,
    `then`, `else`, `do`, the end of the line or a ) that closes an outer parenthesis."""
    out: list[str] = []
    n = len(line)
    while i < n:
        while i < n and line[i] == ' ':
            i += 1
        if i >= n or line[i] == ')':
            break
        if line.startswith('to:', i) or re.match(r'(then|else|do)\b', line[i:]):
            break
        start = i
        if line[i] == '"':
            _, i = literal_at(line, i)
        elif line[i] == '(':
            depth = 0
            while True:
                if line[i] == '"':
                    _, i = literal_at(line, i)
                    continue
                depth += {'(': 1, ')': -1}.get(line[i], 0)
                i += 1
                if depth == 0:
                    break
        else:
            while i < n and line[i] not in ' )':
                i += 1
        out.append(line[start:i])
    return out


def format_calls(block: str) -> list[tuple[list[str], list[str]]]:
    """Every `format` call of the block: (the templates it may use: one literal, or the literals of an (if ...) argument;
    its other arguments)."""
    calls = []
    for line in block.split('\n'):
        if line.lstrip().startswith('--'):
            continue
        for m in re.finditer(r'\bformat (?=["(])', line):
            i = m.end()
            if line[i] == '"':
                lit, i = literal_at(line, i)
                templates = [unescape(lit)]
            else:
                head = args_after(line, i)[0]
                templates = [unescape(x) for x in re.findall(r'"((?:[^"\\]|\\.)*)"', head)]
                i += len(head)
            calls.append((templates, args_after(line, i)))
    return calls


def json_templates(block: str) -> dict[str, str]:
    """The block's JSON object templates by their first key ('format', 'project' x2 -> 'script' / 'point', 'floor',
    'name', 'id')."""
    out: dict[str, str] = {}
    for templates, _args in format_calls(block):
        for t in templates:
            if not t.startswith('{"'):
                continue
            first = t[2:t.index('"', 2)]
            if first == 'project':
                first = 'point' if '"sceneKey"' in t else 'script'
            assert first not in out, f'two templates start with {first}'
            out[first] = t
    return out


def sample(template: str) -> str:
    return template.replace('%', '0')


def keys_doc() -> dict:
    return json.loads(KEYS.read_text(encoding='utf-8'))


def check_added(script: bytes, prefix: str, project: str, version: int, sha1: str, stamp: str, name: str) -> bytes:
    """add_send on one stored script, with every check of BEA-11; the result."""
    text = script.decode('ascii')
    lines = text.split('\r\n')
    for anchor in (f'fn {prefix}_furnAll =', msb.FAP_LINE, f'createDialog {prefix}_UI'):
        assert lines.count(anchor) == 1, (name, anchor)
    assert sum(READ_LINE in x for x in lines) == 2, name
    assert lines[lines.index(f'createDialog {prefix}_UI') - 1] == ')', name
    out = msb.add_send(script, prefix, project, version, sha1, stamp)
    assert out == msb.add_send(script, prefix, project, version, sha1, stamp), name        # constant for the version
    assert out.endswith(b'\r\n') and b'\n' not in out.replace(b'\r\n', b'') and b'\r' not in out.replace(b'\r\n', b'')
    assert all(b < 128 for b in out), name
    new = out.decode('ascii').split('\r\n')
    # every stored line kept, in order; the lines left over are exactly the known additions, in order
    p, extra = 0, []
    for x in new:
        if p < len(lines) and x == lines[p]:
            p += 1
        else:
            extra.append(x)
    assert p == len(lines), (name, 'a stored line is missing or moved', lines[p] if p < len(lines) else None)
    assert extra == msb.added_lines(prefix, project, version, sha1, stamp), name
    # the mark is the last line of the furniture function's body; the button and its handler where the design puts them
    fn_at = new.index(f'fn {prefix}_furnAll =')
    close_at = next(i for i in range(fn_at + 2, len(new)) if new[i] == ')')
    assert new[close_at - 1] == f'    {prefix}_wtMarkAll()', name
    assert new[new.index(msb.FAP_LINE) + 1] == msb.BUTTON_LINE, name
    dialog = new.index(f'createDialog {prefix}_UI')
    assert new[dialog - 2:dialog] == [f'    on wtSend pressed do {prefix}_wtSend()', ')'], name
    assert new[fn_at - 1] == msb.block_lines(prefix, project, version, sha1, stamp)[-1], name   # the block ends there
    whole = out.decode('ascii').replace('\r\n', '\n')
    lex(whole)
    for f in msb.FUNCTIONS:
        assert len(re.findall(rf'^fn {prefix}_{f}( |$)', whole, re.M)) == 1, (name, f)
    info = [x for x in new if x.startswith(f'global {prefix}_wtInfo = ')]
    assert info == [f'global {prefix}_wtInfo = #("{project}", {version}, "{sha1}", "{stamp}")'], name
    return out


# ---------------------------------------------------------------------------------------------------- the anchors
def test_the_seeded_scripts_take_the_additions(seeded: Path) -> None:
    """BB v2, PS and HL as the seed stores them (the bank's v1 has no furniture: nothing to add, no anchor)."""
    seen = set()
    for project, n in (('bank-sampeng', 2), ('presidential-suite', 1), ('hotel-lobby', 1)):
        script, meta, model = stored(vdir(seeded, project, n))
        px = model['maxPrefix']
        assert msb.prefix_of(script) == px
        check_added(script, px, project, n, meta['modelSha1'], meta['stamp'], f'{project}-v{n}')
        seen.add(px)
    assert seen == {'BB', 'PS', 'HL'}
    v1, _, model1 = stored(vdir(seeded, 'bank-sampeng', 1))
    assert not model1.get('furniture') and msb.prefix_of(v1) is None
    with pytest.raises(msb.ScriptMismatch):
        msb.add_send(v1, 'BB', 'bank-sampeng', 1, '0' * 40, '0' * 12)


@pytest.mark.parametrize('profile', ['bank-27oct', 'hotel-2nov', 'upload'])
def test_the_generators_profiles_take_the_additions(profile: str) -> None:
    """Today's template, without app/data: the bank's v2 model through the generator with each profile
    (tools/boxes/make-max-oracle.py writes them)."""
    path = PROFILES / f'{profile}.ms'
    assert path.is_file(), f'{path} is missing: node tools/run-builder-py.mjs tools/boxes/make-max-oracle.py'
    script = path.read_bytes()
    assert msb.prefix_of(script) == 'BB'
    check_added(script, 'BB', 'bank-sampeng', 2, SHA, SHA[:12], profile)


def test_the_oracles_model_script_takes_the_additions() -> None:
    """fixtures/boxes/max-oracle/tiny.ms, the script the rewriter's cases start from (another prefix, the upload
    profile, no parts)."""
    script = (APP / 'fixtures' / 'boxes' / 'max-oracle' / 'tiny.ms').read_bytes()
    assert msb.prefix_of(script) == 'TO'
    check_added(script, 'TO', 'tiny-office', 1, '1' * 40, 'a44831d5f42c', 'tiny')


def test_the_send_fixtures_hold_only_the_keys_of_keys_json() -> None:
    """Every Send file of fixtures/boxes/max-send (tools/boxes/make-send-files.py fills the block's own templates) is
    JSON with exactly the keys of keys.json at each level."""
    doc = keys_doc()
    files = sorted(p for p in (KEYS.parent).glob('*.json') if p.name not in ('keys.json', 'cases.json'))
    assert len(files) >= 30
    cases = json.loads((KEYS.parent / 'cases.json').read_text(encoding='utf-8'))
    named = {f for c in cases['cases'] for f in c['files']}
    assert named == {p.name for p in files}                                        # every file is a case's, and back
    for p in files:
        d = json.loads(p.read_text(encoding='utf-8'))
        assert list(d) == list(doc['file']), p.name
        assert list(d['script']) == list(doc['script']) and list(d['point']) == list(doc['point']), p.name
        assert all(list(x) == list(doc['level']) for x in d['levels']), p.name
        assert all(list(x) == list(doc['skipped']) for x in d['skipped']), p.name
        assert d['rows'] and all(list(r) == list(doc['row']) for r in d['rows']), p.name


@pytest.mark.parametrize('where', ['app-data', 'acc-9nov'])
def test_every_stored_script_takes_the_additions_read_only(where: str) -> None:
    """Read only: every furnished stored script of app/data (the owner's store) and of the upload acceptance store's copy,
    when they are there."""
    data = APP / 'data' if where == 'app-data' else ACC
    found = furnished(data) if (data / 'projects').is_dir() else []
    if not found:
        pytest.skip(f'{data} has no furnished version here')
    for name, d in found:
        script, meta, model = stored(d)
        check_added(script, model['maxPrefix'], meta['projectId'], meta['version'], meta['modelSha1'], meta['stamp'],
                    f'{where}:{name}')


# ---------------------------------------------------------------------------------------------------- the file the button writes
def test_the_json_templates_parse_and_hold_the_keys_of_keys_json() -> None:
    doc = keys_doc()
    block = '\n'.join(msb.block_lines('BB', 'bank-sampeng', 2, SHA, SHA[:12]))
    t = json_templates(block)
    assert set(t) == {'format', 'script', 'point', 'floor', 'name', 'id'}
    row = sample(t['id'])
    whole = json.loads(sample(t['format']) + row + ',\n' + row + '\n]}\n')
    assert list(whole) == list(doc['file'])
    assert [list(r) for r in whole['rows']] == [list(doc['row'])] * 2
    assert list(json.loads(sample(t['script']))) == list(doc['script'])
    assert list(json.loads(sample(t['point']))) == list(doc['point'])
    assert list(json.loads(sample(t['floor']))) == list(doc['level'])
    assert list(json.loads(sample(t['name']))) == list(doc['skipped'])
    assert json.loads(sample(t['id']))['tm'] == [0, 0, 0, 0]                         # four rows, each a wtP3 [x, y, z]
    # the format's value and the closing of the rows, as the block writes them
    assert '(__PX___wtStr "walkthrough-max-send/1")'.replace('__PX__', 'BB') in block and msb.FORMAT == doc['file']['format'].split()[-1]
    assert 'format "\\n]}\\n" to:q' in block


def test_every_format_call_has_as_many_arguments_as_its_template_has_percent_signs() -> None:
    block = '\n'.join(msb.block_lines('BB', 'bank-sampeng', 2, SHA, SHA[:12]))
    calls = format_calls(block)
    code = '\n'.join(x for x in block.split('\n') if not x.lstrip().startswith('--'))
    assert len(calls) == len(re.findall(r'\bformat [("]', code)) >= 15                     # every call was read
    for templates, args in calls:
        counts = {x.count('%') for x in templates}
        assert len(counts) == 1, templates                                           # (if ...) gives one count either way
        assert counts.pop() == len(args), (templates, args)


def test_the_button_sets_exactly_the_properties_of_keys_json() -> None:
    doc = keys_doc()
    block = '\n'.join(msb.block_lines('BB', 'bank-sampeng', 2, SHA, SHA[:12])).replace('BB_', '__PX___')
    set_static = set(re.findall(r'setUserProp \w+ "(__PX___\w+)"', block))
    set_dynamic = set(re.findall(r'setUserProp \w+ \("(__PX___\w+_)" \+', block))
    assert set_static == (set(doc['objectProperties']) | set(doc['pointProperties'])) - {'__PX___wtBuilt_<k>'}
    assert {x + '<k>' for x in set_dynamic} == {'__PX___wtBuilt_<k>'}
    # what it reads from the objects Build made is the template's (furniture_max.py) or its own
    read = set(re.findall(r'getUserProp \w+ "(__PX___\w+)"', block)) | set(re.findall(r'__PX___wtProp \w+(?:\[\w+\])? "(__PX___\w+)"', block))
    template = {'__PX___furnId', '__PX___family', '__PX___furnKind', '__PX___floor'}
    assert read <= template | set(doc['objectProperties']) | set(doc['pointProperties']), read
    assert template <= read


def test_the_block_is_plain_ascii_and_names_no_other_function() -> None:
    lines = msb.block_lines('BB', 'bank-sampeng', 2, SHA, SHA[:12])
    text = '\n'.join(lines)
    assert all(ord(c) < 128 for c in text) and '\r' not in text and '\t' not in text
    defined = re.findall(r'^fn BB_(\w+)', text, re.M)
    assert sorted(defined) == sorted(msb.FUNCTIONS)
    lex(text)
    assert '__PX__' not in text and '__WTINFO__' not in text
    assert not re.search(r'\breturn\b', text)                                          # no return: see the module's notes
    for word in ('convertTo', 'collapseStack', 'addModifier', 'Editable_Poly', 'convertToPoly', 'convertToMesh'):
        assert word not in text, word                                                # the live-mesh rule


# ---------------------------------------------------------------------------------------------------- refusals
def test_identity_values_without_their_pattern_are_refused() -> None:
    script = (PROFILES / 'bank-27oct.ms').read_bytes()
    good = ('BB', 'bank-sampeng', 2, SHA, SHA[:12])
    for i, bad in ((0, 'B"B'), (0, '1B'), (1, 'Bank'), (1, 'a"b'), (2, 0), (2, True), (2, '2'), (3, SHA[:39]),
                   (3, SHA.upper()), (4, 'c3a94083"4a2'), (4, SHA[:11])):
        args = list(good)
        args[i] = bad
        with pytest.raises(ValueError):
            msb.add_send(script, *args)


def test_scripts_that_do_not_fit_are_refused() -> None:
    script = (PROFILES / 'bank-27oct.ms').read_bytes()
    args = ('BB', 'bank-sampeng', 2, SHA, SHA[:12])
    fap = msb.FAP_LINE.encode()
    for bad in (script.replace(b'fn BB_furnAll =\r\n', b''),                               # no furniture function
                script.replace(b'fn BB_furnAll =\r\n', b'fn BB_furnAll =\r\n(\r\n)\r\nfn BB_furnAll =\r\n', 1),
                script.replace(fap + b'\r\n', b''),                                      # no button line
                script.replace(fap + b'\r\n', fap + b'\r\n' + fap + b'\r\n'),            # two
                script.replace(b'createDialog BB_UI', b'createDialog BB_UI2'),
                script.replace(b')\r\ncreateDialog BB_UI', b'    \r\ncreateDialog BB_UI'),
                script.replace(b'\r\n', b'\n'),                                          # LF line ends
                script[:-2],                                                             # no final CRLF
                script.replace(b'-- ', '-- é '.encode('utf-8'), 1),                 # not ASCII
                msb.add_send(script, *args)):                                            # the additions twice
        with pytest.raises(msb.ScriptMismatch):
            msb.add_send(bad, *args)


def test_every_drawn_box_deleted_leaves_the_mark_alone_in_the_body(seeded: Path) -> None:
    """BX's filter with every piece of the hotel deleted, before and after the additions (the download applies B, then
    A): the function's body holds only `HL_wtMarkAll()`, so A can put its added boxes' lines in front of it."""
    script, meta, model = stored(vdir(seeded, 'hotel-lobby', 1))
    ids = {p['id'] for p in model['furniture']}
    args = ('HL', 'hotel-lobby', 1, meta['modelSha1'], meta['stamp'])
    body = b'fn HL_furnAll =\r\n(\r\n    HL_wtMarkAll()\r\n)\r\n'
    b_then_a = piece_edits.filter_max_script(msb.add_send(script, *args), 'HL', ids)
    a_then_b = msb.add_send(piece_edits.filter_max_script(script, 'HL', ids), *args)
    assert body in b_then_a and b_then_a == a_then_b                    # the filter's comment goes in as line 3 either way
    assert b_then_a.split(b'\r\n')[2].startswith(b'-- 159 furniture boxes deleted')
    lex(b_then_a.decode('ascii').replace('\r\n', '\n'))
