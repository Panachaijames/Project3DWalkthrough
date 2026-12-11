"""GLB files in plain Python, and the cheap checks the library makes when a model is added (docs/fv/FV-DESIGN.md FV-2.7;
work order M1a). No third-party code: a GLB is a 12-byte header and a JSON chunk and a BIN chunk.

What is checked, and what is not:

* `read_glb`: the header (`glTF`, version 2, the length the file has), the first chunk JSON, a BIN chunk after it.
* `unsafe_problems`: no `uri` on a buffer or an image (nothing outside the file may be read, and no data: uri either), no
  `extensionsRequired` (a Draco or KTX2 file nothing here can decode). Every GLB the library keeps, an original too.
* `copy_problems` (a served copy only): identity node transforms, the triangles counted from the index accessors (an
  instance counted every time it is placed, the way the browser's loader counts them) equal to the entry's claim and not
  above the copy's limit, vertex indices inside their accessor, bounds within 2 % of the entry's `size`, textures only as
  embedded JPEG or PNG by their magic bytes. It does not repeat the browser's geometric check against the original.

Every problem is a plain sentence. A file that does not parse at all raises `GlbError`.
"""
from __future__ import annotations

import math
import struct
from dataclasses import dataclass
from typing import Any

from ..jsonio import JsonError, loads_strict

MAGIC = b'glTF'
JSON_CHUNK = 0x4E4F534A
BIN_CHUNK = 0x004E4942
PNG_MAGIC = b'\x89PNG\r\n\x1a\n'
JPEG_MAGIC = b'\xff\xd8\xff'

#: the size claim and the file's bounds may differ by 2 % of a side, and by 0.5 mm (float32 and rounding on a tiny side)
BOUNDS_PCT = 2.0
BOUNDS_SLACK_MM = 0.5
IDENTITY_EPS = 1e-6
#: guards: a copy within its budget has far fewer vertices than this, and a node tree is not expanded without end
MAX_VERTICES = 1_000_000
MAX_INSTANCES = 200_000

_INDEX_TYPES = {5121: 1, 5123: 2, 5125: 4}                     # unsigned byte, short, int
_INDEX_FORMAT = {5121: 'B', 5123: 'H', 5125: 'I'}
_FLOAT = 5126
_IDENTITY_MATRIX = (1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 0.0, 1.0)


class GlbError(ValueError):
    """The file is not a GLB the library can read: the message is a plain sentence ending without a full stop."""


@dataclass(frozen=True)
class Glb:
    doc: dict[str, Any]
    bin: memoryview


@dataclass(frozen=True)
class CopyFacts:
    """What `copy_problems` measured (also when it found problems): triangles counted, bounds in mm (x, y, z extents)."""

    triangles: int | None = None
    extent_mm: tuple[float, float, float] | None = None


def read_glb(data: bytes) -> Glb:
    """The JSON chunk (parsed strictly) and the BIN chunk of a GLB. GlbError when it is not one."""
    if len(data) < 12:
        raise GlbError('it is shorter than a GLB header (12 bytes)')
    if data[:4] != MAGIC:
        raise GlbError("it does not start with 'glTF': not a GLB file")
    version, length = struct.unpack_from('<II', data, 4)
    if version != 2:
        raise GlbError(f'it is glTF version {version}: only version 2 is read')
    if length != len(data):
        raise GlbError(f'its header says {length} bytes but the file has {len(data)}')
    view = memoryview(data)
    pos = 12
    doc: dict[str, Any] | None = None
    binary: memoryview | None = None
    first = True
    while pos < length:
        if pos + 8 > length:
            raise GlbError('a chunk header runs past the end of the file')
        chunk_len, chunk_type = struct.unpack_from('<II', data, pos)
        pos += 8
        if pos + chunk_len > length:
            raise GlbError('a chunk runs past the end of the file')
        chunk = view[pos:pos + chunk_len]
        pos += chunk_len
        if first:
            if chunk_type != JSON_CHUNK:
                raise GlbError('its first chunk is not the JSON chunk')
            try:
                parsed = loads_strict(bytes(chunk).rstrip(b'\x00 \t\r\n'))
            except JsonError as exc:
                raise GlbError(f'its JSON chunk is not valid JSON ({exc})') from exc
            if not isinstance(parsed, dict):
                raise GlbError('its JSON chunk is not an object')
            doc = parsed
            first = False
        elif chunk_type == BIN_CHUNK and binary is None:
            binary = chunk
    if doc is None:
        raise GlbError('it has no JSON chunk')
    if binary is None:
        raise GlbError('it has no BIN chunk (the geometry has to be inside the file)')
    asset = doc.get('asset')
    if not isinstance(asset, dict) or not str(asset.get('version', '')).startswith('2'):
        raise GlbError('its JSON chunk does not say asset.version 2.0')
    return Glb(doc, binary)


# ------------------------------------------------------------------------------------------------ what a file may not do
def unsafe_problems(g: Glb) -> list[str]:
    """No uri on a buffer or an image, no required extension: for every GLB the library keeps (an original too)."""
    out: list[str] = []
    required = g.doc.get('extensionsRequired')
    if isinstance(required, list) and required:
        names = ', '.join(str(x)[:40] for x in required[:4])
        out.append(f'it requires the extension {names}: nothing here can read it (export without it)')
    for field, what in (('buffers', 'buffer'), ('images', 'image')):
        items = g.doc.get(field)
        if not isinstance(items, list):
            continue
        for i, item in enumerate(items):
            if isinstance(item, dict) and 'uri' in item:
                out.append(f'{what} {i} names a uri: nothing outside the file may be read (embed it in the file)')
    return out


def sniff_image(data: bytes | memoryview) -> str | None:
    """'image/png' or 'image/jpeg' by the first bytes, else None (a webp, ktx2 or svg is neither)."""
    head = bytes(data[:8])
    if head == PNG_MAGIC:
        return 'image/png'
    if head[:3] == JPEG_MAGIC:
        return 'image/jpeg'
    return None


def fbx_problem(data: bytes) -> str | None:
    """None for an FBX by its header ('Kaydara FBX Binary', or an ASCII file with an FBXHeaderExtension near its top)."""
    if data.startswith(b'Kaydara FBX Binary'):
        return None
    if b'FBXHeaderExtension' in data[:262144]:
        return None
    return "it is not an FBX file: it neither starts with 'Kaydara FBX Binary' nor holds an FBXHeaderExtension"


# ------------------------------------------------------------------------------------------------ nodes and triangles
def _close(values: Any, want: tuple[float, ...]) -> bool:
    try:
        return len(values) == len(want) and all(abs(float(v) - w) <= IDENTITY_EPS for v, w in zip(values, want, strict=True))
    except (TypeError, ValueError):
        return False


def non_identity_nodes(doc: dict[str, Any]) -> list[str]:
    """One sentence for each node that has a transform (a matrix, a translation, a rotation or a scale that is not the
    identity): a served copy has none, the import bakes every transform into the vertices."""
    nodes = doc.get('nodes')
    if not isinstance(nodes, list):
        return []
    out: list[str] = []
    for i, node in enumerate(nodes):
        if not isinstance(node, dict):
            continue
        bad = (('matrix' in node and not _close(node['matrix'], _IDENTITY_MATRIX))
               or ('translation' in node and not _close(node['translation'], (0.0, 0.0, 0.0)))
               or ('rotation' in node and not _close(node['rotation'], (0.0, 0.0, 0.0, 1.0)))
               or ('scale' in node and not _close(node['scale'], (1.0, 1.0, 1.0))))
        if bad:
            name = node.get('name')
            label = f' ({name[:40]})' if isinstance(name, str) and name else ''
            out.append(f'node {i}{label} has a transform: a served copy has none (the import bakes it into the vertices)')
    return out


def _list(doc: dict[str, Any], key: str) -> list[Any]:
    v = doc.get(key)
    return v if isinstance(v, list) else []


def _accessor(doc: dict[str, Any], index: Any) -> dict[str, Any]:
    accessors = _list(doc, 'accessors')
    if not isinstance(index, int) or isinstance(index, bool) or not 0 <= index < len(accessors) \
            or not isinstance(accessors[index], dict):
        raise GlbError(f'an accessor index ({index!r}) points at no accessor')
    acc = accessors[index]
    count = acc.get('count')
    if not isinstance(count, int) or isinstance(count, bool) or count < 0:
        raise GlbError(f'accessor {index} has no valid count')
    return acc


def _primitive_triangles(doc: dict[str, Any], prim: Any) -> int:
    if not isinstance(prim, dict):
        raise GlbError('a mesh primitive is not an object')
    attributes = prim.get('attributes')
    if not isinstance(attributes, dict) or 'POSITION' not in attributes:
        raise GlbError('a mesh primitive has no POSITION')
    vertices = _accessor(doc, attributes['POSITION'])['count']
    n = _accessor(doc, prim['indices'])['count'] if 'indices' in prim else vertices
    mode = prim.get('mode', 4)
    if mode == 4:
        if n % 3:
            raise GlbError(f'a primitive lists {n} indices, which is not a whole number of triangles')
        return n // 3
    if mode in (5, 6):                                          # strip, fan
        return max(n - 2, 0)
    return 0                                                    # points, lines


def _scene_roots(doc: dict[str, Any]) -> list[int]:
    nodes = _list(doc, 'nodes')
    scenes = _list(doc, 'scenes')
    if scenes:
        index = doc.get('scene', 0)
        if not isinstance(index, int) or isinstance(index, bool) or not 0 <= index < len(scenes) or not isinstance(scenes[index], dict):
            raise GlbError('its default scene does not exist')
        roots = scenes[index].get('nodes', [])
        return [r for r in roots if isinstance(r, int)] if isinstance(roots, list) else []
    children = {c for n in nodes if isinstance(n, dict) for c in _list(n, 'children') if isinstance(c, int)}
    return [i for i in range(len(nodes)) if i not in children]


def scene_meshes(doc: dict[str, Any]) -> tuple[int, list[int]]:
    """(the triangles of the default scene, every instance counted; the distinct mesh indices it uses)."""
    nodes = _list(doc, 'nodes')
    meshes = _list(doc, 'meshes')
    per_mesh: dict[int, int] = {}

    def of_mesh(index: int) -> int:
        if index not in per_mesh:
            if not 0 <= index < len(meshes) or not isinstance(meshes[index], dict):
                raise GlbError(f'a node uses mesh {index}, which does not exist')
            per_mesh[index] = sum(_primitive_triangles(doc, p) for p in _list(meshes[index], 'primitives'))
        return per_mesh[index]

    total = 0
    used: list[int] = []
    stack = list(reversed(_scene_roots(doc)))
    visits = 0
    while stack:
        i = stack.pop()
        visits += 1
        if visits > MAX_INSTANCES:
            raise GlbError('its node tree has too many nodes to count (a loop?)')
        if not 0 <= i < len(nodes) or not isinstance(nodes[i], dict):
            raise GlbError(f'a scene lists node {i}, which does not exist')
        node = nodes[i]
        mesh = node.get('mesh')
        if isinstance(mesh, int) and not isinstance(mesh, bool):
            total += of_mesh(mesh)
            if mesh not in used:
                used.append(mesh)
        stack.extend(reversed([c for c in _list(node, 'children') if isinstance(c, int)]))
    return total, used


# ------------------------------------------------------------------------------------------------ reading accessor data
def _region(g: Glb, acc: dict[str, Any], index: int, item_size: int) -> tuple[int, int]:
    """(the offset in the BIN chunk of the accessor's first element, the stride) of an accessor with plain data."""
    if 'sparse' in acc:
        raise GlbError(f'accessor {index} is sparse: a served copy has none')
    view_index = acc.get('bufferView')
    views = _list(g.doc, 'bufferViews')
    if not isinstance(view_index, int) or isinstance(view_index, bool) or not 0 <= view_index < len(views) \
            or not isinstance(views[view_index], dict):
        raise GlbError(f'accessor {index} has no buffer view')
    view = views[view_index]
    if view.get('buffer', 0) != 0:
        raise GlbError(f'accessor {index} reads a buffer other than the one in the file')
    start, length = view.get('byteOffset', 0), view.get('byteLength')
    stride = view.get('byteStride') or item_size
    offset = acc.get('byteOffset', 0)
    count = acc['count']
    if not all(isinstance(x, int) and not isinstance(x, bool) and x >= 0 for x in (start, length, stride, offset)):
        raise GlbError(f'accessor {index} has a buffer view with odd offsets')
    if stride < item_size or start + length > len(g.bin):
        raise GlbError(f'accessor {index} reads past the end of the file')
    if count and offset + stride * (count - 1) + item_size > length:
        raise GlbError(f'accessor {index} runs past its buffer view')
    return start + offset, stride


def _read_positions(g: Glb, index: int) -> tuple[list[float], list[float], int]:
    """(the minimum and maximum of x, y, z over the accessor's vertices, their number) of a float VEC3 accessor."""
    acc = _accessor(g.doc, index)
    if acc.get('componentType') != _FLOAT or acc.get('type') != 'VEC3':
        raise GlbError(f'POSITION accessor {index} is not three 32-bit floats per vertex')
    count = acc['count']
    if count > MAX_VERTICES:
        raise GlbError(f'POSITION accessor {index} has {count} vertices: too many for a served copy')
    lo = [math.inf] * 3
    hi = [-math.inf] * 3
    if count == 0:
        return lo, hi, 0
    base, stride = _region(g, acc, index, 12)
    if stride == 12:
        values = struct.unpack_from(f'<{3 * count}f', g.bin, base)
        columns = (values[0::3], values[1::3], values[2::3])
    else:
        rows = [struct.unpack_from('<3f', g.bin, base + k * stride) for k in range(count)]
        columns = tuple(tuple(r[a] for r in rows) for a in range(3))     # type: ignore[assignment]
    for a, col in enumerate(columns):
        if not all(math.isfinite(v) for v in col):
            raise GlbError(f'POSITION accessor {index} holds a value that is not a finite number')
        lo[a], hi[a] = min(col), max(col)
    return lo, hi, count


def _max_index(g: Glb, index: int) -> int:
    acc = _accessor(g.doc, index)
    ctype = acc.get('componentType')
    if ctype not in _INDEX_TYPES or acc.get('type') != 'SCALAR':
        raise GlbError(f'index accessor {index} is not unsigned 8, 16 or 32-bit integers')
    count = acc['count']
    if count > 3 * MAX_VERTICES:
        raise GlbError(f'index accessor {index} lists {count} indices: too many for a served copy')
    if count == 0:
        return -1
    size = _INDEX_TYPES[ctype]
    base, stride = _region(g, acc, index, size)
    if stride == size:
        return max(struct.unpack_from(f'<{count}{_INDEX_FORMAT[ctype]}', g.bin, base))
    return max(struct.unpack_from(f'<{_INDEX_FORMAT[ctype]}', g.bin, base + k * stride)[0] for k in range(count))


def image_problems(g: Glb) -> list[str]:
    """Each image must be embedded (a buffer view) and be a JPEG or PNG by its magic bytes (and by its mimeType, when it
    names one). A webp, a ktx2, an svg is refused."""
    out: list[str] = []
    views = _list(g.doc, 'bufferViews')
    for i, image in enumerate(_list(g.doc, 'images')):
        if not isinstance(image, dict):
            out.append(f'image {i} is not an object')
            continue
        if 'uri' in image:
            continue                                                       # unsafe_problems names it
        view_index = image.get('bufferView')
        if not isinstance(view_index, int) or isinstance(view_index, bool) or not 0 <= view_index < len(views) \
                or not isinstance(views[view_index], dict):
            out.append(f'image {i} has no data inside the file')
            continue
        view = views[view_index]
        start, length = view.get('byteOffset', 0), view.get('byteLength')
        if not (isinstance(start, int) and isinstance(length, int)) or start < 0 or length < 1 \
                or view.get('buffer', 0) != 0 or start + length > len(g.bin):
            out.append(f'image {i} reads past the end of the file')
            continue
        kind = sniff_image(g.bin[start:start + 8])
        mime = image.get('mimeType')
        if kind is None:
            out.append(f'image {i} is not an embedded JPEG or PNG (a texture must be one of the two)')
        elif isinstance(mime, str) and mime != kind:
            out.append(f'image {i} says {mime[:30]} but its bytes are {kind}')
    return out


def copy_problems(g: Glb, *, size_mm: tuple[float, float, float], limit: int, claimed: int) -> tuple[list[str], CopyFacts]:
    """The checks of a served copy (see the module text). `limit` is the most triangles the copy may have, `claimed` the
    entry's triangle count for it, `size_mm` the entry's [w, h, d] (the file's x, y and z extents)."""
    problems: list[str] = []
    facts = CopyFacts()
    problems.extend(non_identity_nodes(g.doc)[:3])
    try:
        triangles, used = scene_meshes(g.doc)
    except GlbError as exc:
        return [*problems, str(exc)], facts
    facts = CopyFacts(triangles=triangles)
    if triangles != claimed:
        problems.append(f'the file has {triangles} triangles but the entry says {claimed}')
    if triangles > limit:
        problems.append(f'the file has {triangles} triangles: at most {limit} are allowed for this kind and detail')
    if triangles < 1:
        problems.append('the file has no triangles')
    problems.extend(image_problems(g))
    if problems:
        return problems, facts                                      # the data is read only for a file that got this far
    lo = [math.inf] * 3
    hi = [-math.inf] * 3
    try:
        for mesh_index in used:
            for prim in _list(g.doc['meshes'][mesh_index], 'primitives'):
                if prim.get('mode', 4) not in (4, 5, 6):
                    continue
                p_lo, p_hi, vertices = _read_positions(g, prim['attributes']['POSITION'])
                if 'indices' in prim and _max_index(g, prim['indices']) >= vertices:
                    raise GlbError('an index points past the last vertex of its mesh')
                for a in range(3):
                    lo[a], hi[a] = min(lo[a], p_lo[a]), max(hi[a], p_hi[a])
    except (GlbError, struct.error) as exc:
        return [str(exc) if isinstance(exc, GlbError) else 'its geometry is cut short'], facts
    if not all(math.isfinite(v) for v in (*lo, *hi)):
        return ['the file has no vertices'], facts
    extent = (round((hi[0] - lo[0]) * 1000, 3), round((hi[1] - lo[1]) * 1000, 3), round((hi[2] - lo[2]) * 1000, 3))
    facts = CopyFacts(triangles=triangles, extent_mm=extent)
    for got, want, name in zip(extent, size_mm, ('width (x)', 'height (y)', 'depth (z)'), strict=True):
        if abs(got - want) > want * BOUNDS_PCT / 100 + BOUNDS_SLACK_MM:
            problems.append(f'its {name} is {got:.0f} mm but the entry says {want:.0f} mm ({BOUNDS_PCT:.0f} % is allowed)')
    return problems, facts
