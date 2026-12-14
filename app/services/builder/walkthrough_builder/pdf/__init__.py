"""A layered PDF printed from CAD as a drawing (step FV, docs/fv/FV-DESIGN.md FV-6, FV-14 item 3; the main session, 14 Dec 2026).

pypdf 6.14.2 (pinned in the builder's venv, BSD) opens the file and gives each page's content operators, resources,
optional-content properties and fonts; everything else is ours:

* `read.py`: the page interpreter (the graphics state `q Q cm w`, the paths `m l c v y re h` and their painting
  `S s f F f* B B* b b* n`, `BDC /OC ... EMC` to layer names, form objects `Do` with their own resources and matrix, the
  texts `BT ... ET` through each font's encoding and ToUnicode map) into page-space paths and texts; and `scan()`, the
  page list of the Files step (`PdfPage`).
* `dxf.py`: the chosen pages side by side into one DXF in real millimetres at the confirmed scale, each path on a layer
  `<layer> · <width> pt`, texts as TEXT.
* `propose.py`: which pages look like plans and the scale their text says (the first reading's proposal).

What it cannot read it refuses with a plain sentence (`PdfError`), never guesses. Only the builder imports pypdf; the API
never does. One test file exists (`PROJECT/DH3 TYPE L_Show house.pdf`): the reader is not called general before a second
layered PDF from another office has been read.
"""
