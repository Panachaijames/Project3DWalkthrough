"""Step FVR (the review's fixes, fixer B), the layered PDF's items R4-4, R4-6, R4-8 and R5-4 (docs/contract-issues/FVR.md;
walkthrough_builder/pdf/). The hand-made files are the readers' own probes (.claude/scratch/fv/fvr/R4/probes/make_pdfs.py),
made here with the standard library.

R4-4   a text whose font decodes to a lone UTF-16 surrogate crashed the step with a UnicodeEncodeError (conversion.json cannot
       hold it): the glyph is dropped.
R4-6   nested forms made the work grow exponentially (1.9 KB of PDF: 262,144 entities in 23 s, a little more and the child's
       300 s / 4 GB limit): a page has a work budget (operators, entities, forms run) and is refused with a sentence naming it.
R4-8   a zero-page PDF was refused with 'Pages  of zero.pdf hold no lines ...'.
R5-4   the note 'A PDF gives lines and texts only: no furniture boxes and no door blocks' was wrong: furniture and doors are read
       from loose lines, as in a DWG without blocks (the show house DH3 gave 425 pieces and 82 openings).
"""
from __future__ import annotations

import json
import time
from pathlib import Path

import pytest

import kit
import test_u1_support as S
from test_fv_pdf_fixture import facts, made  # noqa: F401 (the module's fixtures, used by name)
from walkthrough_builder import jsonfile
from walkthrough_builder.pdf import read as R
from walkthrough_builder.pdf.convert import NO_LAYERS, PdfStepError, convert_pdf

DH3 = kit.PROJECT / 'DH3 TYPE L_Show house.pdf'
PRES3 = kit.PROJECT / '.claude' / 'scratch' / 'pi' / 'owner2' / 'Pres-3 Model (2).pdf'      # a Revit / Photoshop PDF of the owner's


# ---------------------------------------------------------------------------------------------------- hand-made files
def pdf_of(objs: list[bytes], root: int = 1) -> bytes:
    out = bytearray(b'%PDF-1.7\n%\xe2\xe3\xcf\xd3\n')
    offs = []
    for i, body in enumerate(objs, start=1):
        offs.append(len(out))
        out += f'{i} 0 obj\n'.encode() + body + b'\nendobj\n'
    x = len(out)
    out += f'xref\n0 {len(objs) + 1}\n0000000000 65535 f \n'.encode()
    for o in offs:
        out += f'{o:010d} 00000 n \n'.encode()
    out += f'trailer\n<< /Size {len(objs) + 1} /Root {root} 0 R >>\nstartxref\n{x}\n%%EOF\n'.encode()
    return bytes(out)


def stream(data: bytes, extra: str = '') -> bytes:
    return f'<< /Length {len(data)} {extra}>>\nstream\n'.encode() + data + b'\nendstream'


def surrogate_pdf() -> bytes:
    """A Type0 Identity-H font with no ToUnicode: the glyph code D800 and then A, B, C, as one big room-layer text."""
    content = (b'/OC /L1 BDC BT /F1 40 Tf 100 500 Td <D800004100420043> Tj ET EMC\n'
               b'/OC /L1 BDC 2 w 100 100 m 500 100 l 500 400 l 100 400 l h S EMC\n')
    return pdf_of([
        b'<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [6 0 R] /D << /Order [6 0 R] >> >> >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> '
        b'/Properties << /L1 6 0 R >> >> >>',
        stream(content),
        b'<< /Type /Font /Subtype /Type0 /BaseFont /AAAAAA+Big /Encoding /Identity-H /DescendantFonts [7 0 R] >>',
        b'<< /Type /OCG /Name (Plan.dwg$0$A-AREA-IDEN) >>',
        b'<< /Type /Font /Subtype /CIDFontType2 /BaseFont /AAAAAA+Big /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) '
        b'/Supplement 0 >> /DW 1000 >>',
    ])


def bomb_pdf(per_level: int, depth: int) -> bytes:
    """`depth` forms, each drawing the next one `per_level` times; the last draws one line: per_level^(depth - 1) lines."""
    objs = [b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R /Resources << /XObject << /X 5 0 R >> >> >>',
            stream(b'/X Do\n')]
    for d in range(depth):
        me = 5 + d
        if d < depth - 1:
            objs.append(stream(b'/X Do\n' * per_level, f'/Type /XObject /Subtype /Form /BBox [0 0 842 595] '
                                                       f'/Resources << /XObject << /X {me + 1} 0 R >> >> '))
        else:
            objs.append(stream(b'1 w 10 10 m 20 20 l S\n', '/Type /XObject /Subtype /Form /BBox [0 0 842 595] '))
    return pdf_of(objs)


def zero_pdf() -> bytes:
    return pdf_of([b'<< /Type /Catalog /Pages 2 0 R >>', b'<< /Type /Pages /Kids [] /Count 0 >>'])


def convert(pdf: Path, out: Path, **more: object) -> dict:
    kwargs: dict = {'pages': None, 'scale': None, 'source': {'name': pdf.name, 'sha1': '0' * 40, 'bytes': pdf.stat().st_size},
                    'scan_cache': None, 'log': lambda _: None}
    kwargs.update(more)
    return convert_pdf(pdf, out, **kwargs)


# ---------------------------------------------------------------------------------------------------- R4-4
def test_a_lone_surrogate_is_dropped_from_a_text() -> None:
    assert R._clean('A\ud800B') == 'AB' and R._clean('\udc00x\udfff y') == 'x y'
    assert R._clean('Room \U0001f600 one') == 'Room \U0001f600 one'              # a real astral character is no surrogate
    assert R._clean('A\x00B�C') == 'A B C'                                    # what was cleaned before still is


def test_a_pdf_whose_font_gives_a_lone_surrogate_converts_with_the_glyph_dropped(tmp_path: Path) -> None:
    pdf = tmp_path / 'surrogate.pdf'
    pdf.write_bytes(surrogate_pdf())
    page = R.read_page(R.open_pdf(pdf), 1)
    assert [t.text for t in page.texts] == ['ABC']
    got = convert(pdf, tmp_path / 'out', scan_cache=tmp_path / 'scan.json')       # the scan cache is written too
    assert got['entities'] >= 2
    report = (tmp_path / 'out' / 'conversion.json').read_bytes().decode('utf-8')   # valid UTF-8
    assert '\\ud800' not in report.lower() and json.loads(report)['verdict'] == 'ok'
    assert 'ABC' in (tmp_path / 'out' / 'plan.dxf').read_text(encoding='utf-8', errors='strict')
    assert jsonfile.read(tmp_path / 'scan.json')['pages'][0]['n'] == 1


# ---------------------------------------------------------------------------------------------------- R4-6
def test_a_form_bomb_is_refused_with_a_sentence_in_seconds(tmp_path: Path) -> None:
    pdf = tmp_path / 'bomb.pdf'
    pdf.write_bytes(bomb_pdf(8, 8))                                                  # 8^7 = 2 million lines, a few KB
    assert pdf.stat().st_size < 5000
    t0 = time.time()
    with pytest.raises(R.PdfError, match=r'page 1 .*too much') as e:
        R.read_page(R.open_pdf(pdf), 1)
    assert 'page 1' in str(e.value) and time.time() - t0 < 20
    # through the step: a plain refusal naming the page, not a timeout
    t0 = time.time()
    with pytest.raises(PdfStepError, match=r'cannot be read: page 1 ') as e:
        convert(pdf, tmp_path / 'out')
    assert e.value.code == 'convert_failed' and time.time() - t0 < 20


def test_the_probes_own_bomb_of_262144_lines_is_refused_in_seconds(tmp_path: Path) -> None:
    """R4's probe (bomb-8-7: 1,870 bytes, 262,144 entities in 23 s): the forms run per page are bounded too."""
    pdf = tmp_path / 'bomb-8-7.pdf'
    pdf.write_bytes(bomb_pdf(8, 7))
    t0 = time.time()
    with pytest.raises(R.PdfError, match='too much'):
        R.read_page(R.open_pdf(pdf), 1)
    assert time.time() - t0 < 10


def test_a_small_nest_still_reads_in_full(tmp_path: Path) -> None:
    pdf = tmp_path / 'nest.pdf'
    pdf.write_bytes(bomb_pdf(4, 6))                                                  # 4^5 = 1,024 lines: nothing like a bomb
    page = R.read_page(R.open_pdf(pdf), 1)
    assert page.painted == 1024 and len(page.paths) == 1024


@pytest.mark.parametrize('limit', ['MAX_OPS', 'MAX_ENTITIES', 'MAX_FORMS'])
def test_each_budget_refuses_a_page_with_its_own_sentence(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, limit: str) -> None:
    pdf = tmp_path / 'nest.pdf'
    pdf.write_bytes(bomb_pdf(4, 6))
    monkeypatch.setattr(R, limit, 100)
    with pytest.raises(R.PdfError, match=r'^page 1 of the PDF draws too much to read') as e:
        R.read_page(R.open_pdf(pdf), 1)
    assert 'fewer layers' in str(e.value)
    monkeypatch.setattr(R, limit, 10_000_000)
    assert R.read_page(R.open_pdf(pdf), 1).painted == 1024


def test_the_budget_is_per_page_and_a_page_of_the_scan_names_itself(tmp_path: Path, made: Path, monkeypatch: pytest.MonkeyPatch) -> None:  # noqa: F811
    pdf = made / 'fv-plan.pdf'
    reader = R.open_pdf(pdf)
    one = R.read_page(reader, 1)
    monkeypatch.setattr(R, 'MAX_ENTITIES', one.painted + len(one.texts))            # page 1 just fits, page 2 has fewer
    R.scan(reader)
    monkeypatch.setattr(R, 'MAX_ENTITIES', one.painted + len(one.texts) - 1)
    with pytest.raises(R.PdfError, match='page 1 '):
        R.scan(reader)


@pytest.mark.acceptance
def test_the_budget_is_ten_times_what_the_show_house_pages_need() -> None:
    if not DH3.is_file():
        kit.missing_reference(f'the show house PDF ({DH3.name})')
    reader = R.open_pdf(DH3)
    ops = entities = forms = 0
    for n in (9, 10):
        p = R.read_page(reader, n)                                                   # within the budget
        ops += p.ops
        entities += p.painted + len(p.texts)
        forms += p.forms
    assert ops > 100_000 and entities > 50_000                                       # the measurement is real
    assert R.MAX_OPS >= 10 * ops and R.MAX_ENTITIES >= 10 * entities and R.MAX_FORMS >= 10 * forms


# ---------------------------------------------------------------------------------------------------- R4-8
def test_a_pdf_with_no_pages_is_refused_with_a_sentence_that_reads_right(tmp_path: Path) -> None:
    pdf = tmp_path / 'zero.pdf'
    pdf.write_bytes(zero_pdf())
    with pytest.raises(PdfStepError) as e:
        convert(pdf, tmp_path / 'out')
    assert e.value.code == 'convert_failed'
    assert str(e.value) == 'zero.pdf has no pages to read: upload a PDF printed from CAD.'
    assert '  ' not in str(e.value)
    # pages ticked on such a file: the same refusal, not "no page 1"
    with pytest.raises(PdfStepError) as e:
        convert(pdf, tmp_path / 'out2', pages=[1], scale=100)
    assert str(e.value) == 'zero.pdf has no pages to read: upload a PDF printed from CAD.'


# ---------------------------------------------------------------------------------------------------- R5-4
def test_the_note_says_what_a_pdf_build_really_does(made: Path, tmp_path: Path) -> None:  # noqa: F811
    pdf = made / 'fv-plan.pdf'
    convert(pdf, tmp_path / 'out')
    notes = jsonfile.read(tmp_path / 'out' / 'conversion.json')['notes']
    assert 'no furniture boxes' not in ' '.join(notes) and 'no door blocks' not in ' '.join(notes)
    assert notes[1] == ('A PDF has lines and texts only, no blocks: furniture and doors are read from their lines, as in a DWG '
                        'without blocks.')


# ---------------------------------------------------------------------------------------------------- the picture PDF (17 Dec)
def two_pages_pdf() -> bytes:
    """Page 1 holds nothing (a blank page); page 2 draws one line."""
    return pdf_of([
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 5 0 R >>',
        stream(b'2 w 100 100 m 500 100 l S\n'),
    ])


def test_a_one_page_blank_pdf_is_told_to_upload_the_dwg_or_dxf_or_a_picture(tmp_path: Path) -> None:
    """A blank one-page PDF (no lines, no text, no picture): no other page to tick, so no "tick other pages". Step PI (18
    Dec): a picture page is read now (test_pi_pdf.py), so the sentence says the page is blank and that a picture of the
    plan is welcome."""
    from pypdf import PdfWriter
    w = PdfWriter()
    w.add_blank_page(842, 595)
    pdf = tmp_path / 'photo.pdf'
    with open(pdf, 'wb') as f:
        w.write(f)
    with pytest.raises(PdfStepError) as e:
        convert(pdf, tmp_path / 'out')
    assert e.value.code == 'convert_failed'
    assert str(e.value) == ('Page 1 of photo.pdf holds no lines or texts to read and no picture: it is blank. Upload the DWG '
                            'or DXF, a PDF plotted from AutoCAD or Revit, or a picture of the plan.')
    assert 'tick other pages' not in str(e.value).lower()


def test_a_blank_page_beside_a_page_with_lines_still_says_to_tick_other_pages(tmp_path: Path) -> None:
    pdf = tmp_path / 'two.pdf'
    pdf.write_bytes(two_pages_pdf())
    scan = R.scan(R.open_pdf(pdf))[0]
    assert [i['paths'] > 0 for i in scan] == [False, True]                           # the file as built
    with pytest.raises(PdfStepError) as e:
        convert(pdf, tmp_path / 'out', pages=[1], scale=100)
    assert e.value.code == 'bad_settings'
    assert str(e.value) == 'Page 1 of two.pdf holds no lines or texts to read and no picture: it is blank. Tick other pages.'


# ---------------------------------------------------------------------------------------------------- no layers (18 Dec)
NO_LAYERS_SENTENCE = ('This PDF has no layers (it was printed to PDF, not exported with its layers): its lines are grouped by pen '
                      'width only, so the app cannot tell walls from furniture. Upload the DWG or DXF when there is one; '
                      'otherwise give the pen widths that draw the walls the role Walls on the Layers step.')
NO_BLOCKS_SENTENCE = ('A PDF has lines and texts only, no blocks: furniture and doors are read from their lines, as in a DWG '
                      'without blocks.')
BOX = b'2 w 100 100 m 500 100 l 500 400 l 100 400 l h S'


def unlayered_pdf() -> bytes:
    """One page that draws a box, with no optional-content layers at all: what a printer driver makes."""
    return pdf_of([
        b'<< /Type /Catalog /Pages 2 0 R >>',
        b'<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 4 0 R >>',
        stream(BOX + b'\n'),
    ])


def one_layered_one_not_pdf() -> bytes:
    """Page 1 draws its box in a layer (Plan.dwg$0$A-WALL); page 2 draws the same box with no layer."""
    return pdf_of([
        b'<< /Type /Catalog /Pages 2 0 R /OCProperties << /OCGs [7 0 R] /D << /Order [7 0 R] >> >> >>',
        b'<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 5 0 R /Resources << /Properties << /L1 7 0 R >> >> >>',
        b'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Contents 6 0 R >>',
        stream(b'/OC /L1 BDC ' + BOX + b' EMC\n'),
        stream(BOX + b'\n'),
        b'<< /Type /OCG /Name (Plan.dwg$0$A-WALL) >>',
    ])


def notes_and_log(out: Path) -> tuple[list[str], str]:
    return jsonfile.read(out / 'conversion.json')['notes'], (out / 'convert.log').read_text(encoding='utf-8')


def test_a_pdf_with_no_layers_says_so_after_the_no_blocks_note(tmp_path: Path) -> None:
    pdf = tmp_path / 'printed.pdf'
    pdf.write_bytes(unlayered_pdf())
    assert [i['layers'] for i in R.scan(R.open_pdf(pdf))[0]] == [0]                  # the file as built: no layers, one box
    assert NO_LAYERS == NO_LAYERS_SENTENCE
    convert(pdf, tmp_path / 'out', pages=[1], scale=100)
    notes, log = notes_and_log(tmp_path / 'out')
    assert notes == ['Read page 1 of 1 at 1:100.', NO_BLOCKS_SENTENCE, NO_LAYERS_SENTENCE]
    assert 'No page read has layers.' in log.splitlines()
    code, out = S.check_file('conversion', tmp_path / 'out' / 'conversion.json')
    assert code == 0, out
    # the first reading (the proposal) carries it too, and the source token's note (notes[0]) is the same kind of sentence
    convert(pdf, tmp_path / 'first')
    notes, _ = notes_and_log(tmp_path / 'first')
    assert notes[0].startswith('Read page 1 of 1 at 1:') and notes[1:] == [NO_BLOCKS_SENTENCE, NO_LAYERS_SENTENCE]


def test_a_layered_pdf_gets_no_such_note(made: Path, tmp_path: Path) -> None:  # noqa: F811
    pdf = made / 'fv-plan.pdf'
    assert all(i['layers'] > 0 for i in R.scan(R.open_pdf(pdf))[0])
    convert(pdf, tmp_path / 'out')
    notes, log = notes_and_log(tmp_path / 'out')
    assert notes[1] == NO_BLOCKS_SENTENCE and not any('has no layers' in n for n in notes), notes
    assert 'No page read has layers.' not in log


def test_the_note_needs_every_chosen_vector_page_to_have_no_layers(tmp_path: Path) -> None:
    pdf = tmp_path / 'mixed.pdf'
    pdf.write_bytes(one_layered_one_not_pdf())
    assert [i['layers'] for i in R.scan(R.open_pdf(pdf))[0]] == [1, 0]
    for pages, said in (([1, 2], False), ([1], False), ([2], True)):                   # a layered page among them: no note
        out = tmp_path / f'out-{"-".join(map(str, pages))}'
        convert(pdf, out, pages=pages, scale=100)
        notes, log = notes_and_log(out)
        assert (NO_LAYERS_SENTENCE in notes) is said, (pages, notes)
        assert ('No page read has layers.' in log) is said, (pages, log)


@pytest.mark.acceptance
@pytest.mark.heavy
def test_the_owners_pres_3_pdf_printed_without_layers_says_so_on_its_first_reading(tmp_path: Path) -> None:
    """The owner's Pres-3 model, printed to PDF: one page, 15,979 lines on 6 pen-width groups, no layers (18 Dec). Moved
    on purpose by step PV (18 Dec): its walls are solid fills, so it is read by its drawing (test_pv_printed.py) and the
    notes say so in place of NO_LAYERS; the log still says no page has layers."""
    if not PRES3.is_file():
        pytest.skip(f'the owner\'s Pres-3 PDF is not there ({PRES3})')
    convert(PRES3, tmp_path / 'out')
    notes, log = notes_and_log(tmp_path / 'out')
    assert notes[0].startswith('Read page 1 of 1 at 1:') and notes[1] == NO_BLOCKS_SENTENCE, notes
    assert notes[2].startswith('This PDF has no layers (it was printed to PDF), so it was read by its drawing: ')
    assert NO_LAYERS_SENTENCE not in notes and 'No page read has layers.' in log.splitlines()

