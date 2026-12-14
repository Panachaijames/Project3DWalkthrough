"""The layered PDF's way in through the API (step FV, docs/fv/FV-DESIGN.md FV-6; the main session, 14 Dec 2026): the first
bytes say PDF (within the first 1,024, as the PDF standard allows), a name and contents that disagree are refused, the
upload is kept as original.pdf with kind 'pdf'; the first reading's page choice is adopted unconfirmed; a save that changes
a PDF's pages or scale reads that file again (and a scale change rescales its sheet); the checks on a PDF's choice. The
pages themselves are read by the builder (services/builder/tests/test_fv_pdf.py); the whole chain is FV7's browser spec."""
from __future__ import annotations

import copy
import hashlib
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from kit import make_client, read_json
from test_u5_builds import bank_for, new_project, save_settings, start
from upkit import FakeJobRunner, upload
from walkthrough_api.drafts import adopt as adoption
from walkthrough_api.drafts.builds import pdf_issues
from walkthrough_api.drafts.sourcefile import sniff
from walkthrough_api.errors import ApiError

PDF = b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n1 0 obj\n<< /Type /Catalog >>\nendobj\n' + b'0' * 300 + b'\n%%EOF\n'
SHA = 'a' * 40


def refused(head: bytes, name: str) -> str:
    with pytest.raises(ApiError) as e:
        sniff(head, name)
    assert e.value.status == 422 and e.value.code == 'bad_kind'
    return e.value.message


def test_the_first_bytes_say_pdf() -> None:
    assert sniff(PDF, 'plan.pdf') == ('pdf', '1.7')
    assert sniff(PDF, 'PLAN.PDF') == ('pdf', '1.7')
    assert sniff(b'\x00junk before the header ' * 10 + PDF, 'plan.pdf') == ('pdf', '1.7')     # within the first 1,024
    assert sniff(b'%PDF-\n' + b'x' * 50, 'odd.pdf') == ('pdf', None)
    assert 'is not a PDF' in refused(b'x' * 1100 + PDF, 'late.pdf')                       # past the first 1,024 bytes
    assert 'is not a PDF' in refused(b'hello, just text\n', 'notes.pdf')
    assert 'holds a PDF file but its name ends in .dwg' in refused(PDF, 'plan.dwg')
    assert 'holds a DWG file but its name ends in .pdf' in refused(b'AC1032' + b'\0' * 20, 'plan.pdf')
    assert 'or a layered PDF' in refused(b'hello', 'plan')


def test_a_pdf_upload_is_kept_as_original_pdf(client: TestClient, data_copy: Path) -> None:
    src = upload(client, 'bank-sampeng', PDF, 'Show house.pdf')
    sha1 = hashlib.sha1(PDF).hexdigest()
    assert (src['sha1'], src['name'], src['bytes'], src['kind'], src['formatVersion']) == \
           (sha1, 'Show house.pdf', len(PDF), 'pdf', '1.7')
    folder = data_copy / 'projects' / 'bank-sampeng' / 'sources' / sha1
    assert (folder / 'original.pdf').read_bytes() == PDF
    assert read_json(folder / 'source.json') == {'format': 'walkthrough-source/1', **src, 'file': 'original.pdf'}
    r = client.post('/api/uploads', json={'projectId': 'bank-sampeng', 'fileName': 'scan.pdf.png', 'bytes': 10})
    assert r.status_code == 422 and r.json()['error']['code'] == 'bad_kind'
    assert '.pdf' in r.json()['error']['message']


# ---------------------------------------------------------------------------------------------------- the page choice
def _pdf_source(**kw) -> dict:
    return {'sha1': SHA, 'name': 'Show house.pdf', 'kind': 'pdf', 'units': 'mm', 'unitsConfirmed': False, **kw}


def test_the_first_reading_s_choice_is_adopted_unconfirmed() -> None:
    current = {'sources': [{**_pdf_source(), 'units': None}], 'layers': {}}
    proposal = {'sources': [_pdf_source(pdf={'pages': [8, 9], 'scale': 100})], 'layers': {'A-WALL · 0.7 pt': 'wall'}}
    s = adoption.adopt(current, proposal, 'latest', None, {SHA: None})            # a recipe build: units_for fills the gaps
    assert s['sources'] == [_pdf_source(pdf={'pages': [8, 9], 'scale': 100})]
    assert s['layers'] == {'A-WALL · 0.7 pt': 'wall'}
    proposal['sources'][0]['pdf']['pages'].append(10)
    assert s['sources'][0]['pdf']['pages'] == [8, 9]                                     # a copy, not the proposal's list
    # a DWG never gains a choice
    dwg = {'sha1': 'b' * 40, 'name': 'a.dwg', 'kind': 'dwg', 'units': None, 'unitsConfirmed': False}
    s = adoption.adopt({'sources': [dwg], 'layers': {}},
                       {'sources': [{**dwg, 'units': 'mm', 'pdf': {'pages': [1], 'scale': 100}}], 'layers': {}},
                       'latest', None, {})
    assert 'pdf' not in s['sources'][0]


def test_a_change_of_pages_or_scale_is_found() -> None:
    old = {'sources': [_pdf_source(pdf={'pages': [8, 9], 'scale': 100}),
                       {'sha1': 'b' * 40, 'name': 'a.dwg', 'kind': 'dwg', 'units': 'mm', 'unitsConfirmed': True}]}
    same = copy.deepcopy(old)
    same['sources'][0]['pdf'] = {'pages': [9, 8], 'scale': 100.0}                       # order and 100 vs 100.0: no change
    assert adoption.pdf_changes(old, same) == []
    more = copy.deepcopy(old)
    more['sources'][0]['pdf']['pages'] = [8, 9, 10]
    assert adoption.pdf_changes(old, more) == [(SHA, {'pages': [8, 9], 'scale': 100}, {'pages': [8, 9, 10], 'scale': 100})]
    scale = copy.deepcopy(old)
    scale['sources'][0]['pdf']['scale'] = 50
    assert [c[0] for c in adoption.pdf_changes(old, scale)] == [SHA]
    first = copy.deepcopy(old)
    del first['sources'][0]['pdf']
    assert adoption.pdf_changes(first, old) == [(SHA, None, {'pages': [8, 9], 'scale': 100})]   # the first choice
    assert adoption.pdf_changes(old, first) == []                                       # taken away: nothing to read


@pytest.mark.parametrize('src, want', [
    (_pdf_source(pdf={'pages': [1], 'scale': 100}), []),
    (_pdf_source(), []),                                                   # nothing chosen, nothing confirmed yet
    (_pdf_source(unitsConfirmed=True), ['/sources/0/pdf']),
    (_pdf_source(units='m', pdf={'pages': [1], 'scale': 100}), ['/sources/0/units']),
    (_pdf_source(pdf={'pages': [], 'scale': 100}), ['/sources/0/pdf/pages']),
    (_pdf_source(pdf={'pages': list(range(1, 52)), 'scale': 100}), ['/sources/0/pdf/pages']),
    (_pdf_source(pdf={'pages': [2, 2], 'scale': 100}), ['/sources/0/pdf/pages']),
    (_pdf_source(pdf={'pages': [0], 'scale': 100}), ['/sources/0/pdf/pages']),
    (_pdf_source(pdf={'pages': [5001], 'scale': 100}), ['/sources/0/pdf/pages']),
    (_pdf_source(pdf={'pages': [1], 'scale': 19}), ['/sources/0/pdf/scale']),
    (_pdf_source(pdf={'pages': [1], 'scale': 1001}), ['/sources/0/pdf/scale']),
    (_pdf_source(pdf={'pages': [1], 'scale': 75.5}), ['/sources/0/pdf/scale']),
    (_pdf_source(pdf={'pages': [1], 'scale': 1000.0}), []),
    ({'sha1': SHA, 'name': 'a.dwg', 'kind': 'dwg', 'units': 'mm', 'unitsConfirmed': True}, []),
    ({'sha1': SHA, 'name': 'a.dwg', 'kind': 'dwg', 'units': 'mm', 'unitsConfirmed': True, 'pdf': {'pages': [1], 'scale': 100}},
     ['/sources/0/pdf']),
])
def test_the_checks_on_a_pdf_choice(src: dict, want: list[str]) -> None:
    got = pdf_issues(0, src, src['name'])
    assert [i['path'] for i in got] == want, got
    assert all(i['message'] for i in got)


# ---------------------------------------------------------------------------------------------------- through a save
@pytest.fixture
def fake() -> FakeJobRunner:
    return FakeJobRunner()


@pytest.fixture
def api(data_copy: Path, template_file: Path, fake: FakeJobRunner) -> Iterator[TestClient]:
    with make_client(data_copy, template_file, jobs=fake) as c:
        yield c


def test_a_drawing_with_pages_is_refused_on_save(api: TestClient, fake: FakeJobRunner) -> None:
    b = start(api, new_project(api))
    b = api.get(b['url']).json()
    s = bank_for(b)
    s['sources'][0]['pdf'] = {'pages': [1], 'scale': 100}
    r = save_settings(api, b, s)
    assert r.status_code == 422 and r.json()['error']['code'] == 'invalid_settings', r.text[:300]
    issues = r.json()['error']['details']['issues']
    assert [i['path'] for i in issues] == ['/sources/0/pdf'] and 'is not a PDF' in issues[0]['message']
    assert len(fake.started) == 1                                                       # nothing read again
