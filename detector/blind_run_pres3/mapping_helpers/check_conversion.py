"""Check that the DWG -> DXF conversion lost nothing: LibreDWG's own JSON dump of the DWG (dwgread -O JSON) against the DXF
that dwg2dxf wrote (held-out run on Pres-3.dwg, 24 Nov 2026; extends blind_run_suite_revit/mapping_helpers/check_conversion.py
with counts per layer and per type and layer).

Usage: python -B check_conversion.py <dump.json> <plan.dxf> [out.txt]

DWG side: every object of the dump that is an entity (types as LibreDWG names them, mapped to their DXF names: DIMENSION_*,
POLYLINE_2D, VERTEX_2D, ...), its layer (by the layer's handle) and its owner (model space, paper space or a block).
DXF side, read two ways: (1) a raw scan of the DXF group codes (ENTITIES and BLOCKS sections, every entity with a handle,
BLOCK / ENDBLK / SEQEND / VERTEX / ATTRIB included), (2) ezdxf's recover reader, the reader tools/prims.py uses (every block
layout, model space and paper space included; vertices and attributes counted from their parents).
Prints: counts per entity type (dump, raw DXF, ezdxf), counts per layer, every (type, layer) pair that differs, and per handle:
entities missing from the DXF, extra in the DXF, with another type, on another layer, in another owner.
"""
import collections, json, re, sys

DIM = re.compile(r'^DIMENSION_')
MAP = {'VERTEX_2D': 'VERTEX', 'VERTEX_3D': 'VERTEX', 'VERTEX_MESH': 'VERTEX', 'VERTEX_PFACE': 'VERTEX',
       'VERTEX_PFACE_FACE': 'VERTEX', 'POLYLINE_2D': 'POLYLINE', 'POLYLINE_3D': 'POLYLINE', 'POLYLINE_PFACE': 'POLYLINE',
       'POLYLINE_MESH': 'POLYLINE', '_3DFACE': '3DFACE', '_3DSOLID': '3DSOLID', 'TABLE': 'ACAD_TABLE',
       'PROXY_ENTITY': 'ACAD_PROXY_ENTITY'}


def anon(n):
    """DWG keeps anonymous block names *U / *D / *X / *E unnumbered or numbered differently; compare the letter only."""
    return re.sub(r'^(\*[A-Z])\d*$', lambda m: m.group(1), n or '')


def last(v):
    return v[-1] if isinstance(v, list) and v else None


def dwg_side(path):
    J = json.load(open(path, encoding='utf-8', errors='replace'))
    objs = J.get('OBJECTS', [])
    layer_name, block_name = {}, {}
    for o in objs:
        if o.get('object') == 'LAYER': layer_name[last(o.get('handle'))] = o.get('name')
        if o.get('object') == 'BLOCK_HEADER': block_name[last(o.get('handle'))] = o.get('name')
    by_h = {last(o.get('handle')): o for o in objs if o.get('entity')}

    def owner(o, depth=0):
        ow = last(o.get('ownerhandle'))
        if ow in block_name: return block_name[ow]
        em = o.get('entmode')
        if em == 2: return '*Model_Space'
        if em == 1: return '*Paper_Space'
        par = by_h.get(ow)                                           # VERTEX -> POLYLINE, ATTRIB -> INSERT
        return owner(par, depth + 1) if par is not None and depth < 4 else '?'

    ents = {}
    for h, o in by_h.items():
        t = o['entity']
        t = 'DIMENSION' if DIM.match(t) else MAP.get(t, t)
        ents[h] = (t, layer_name.get(last(o.get('layer')), f'?{last(o.get("layer"))}'), anon(owner(o).upper()))
    other = collections.Counter(o.get('object') for o in objs if not o.get('entity'))
    hdr = J.get('HEADER', {})
    return ents, set(layer_name.values()), other, {k: hdr.get(k) for k in ('INSUNITS', 'MEASUREMENT', 'LUNITS', 'EXTMIN', 'EXTMAX')}


def dxf_raw(path):
    """Raw group-code scan: {handle: (type, layer, owner block name)} for every entity in ENTITIES and BLOCKS."""
    ents, brec, layers = {}, {}, set()
    section, cur, blk, in102 = None, None, None, False
    with open(path, encoding='utf-8', errors='replace') as f:
        it = iter(f)
        for code in it:
            code = code.strip(); val = next(it).rstrip('\r\n')
            if code == '0':
                if cur is not None and section in ('ENTITIES', 'BLOCKS') and cur.get('h') is not None: ents[cur['h']] = cur
                cur = None
                if val == 'SECTION': section = 'pending'; blk = None; continue
                if val == 'ENDSEC': section = None; continue
                if section in ('ENTITIES', 'BLOCKS'): cur = {'t': val, 'lay': '0', 'own': None, 'blk': blk}
                elif section == 'TABLES': cur = {'t': val, 'tab': True}
                continue
            if section == 'pending' and code == '2': section = val; continue
            if cur is None: continue
            if code == '102': in102 = val.startswith('{'); continue
            if cur.get('tab'):
                if code == '5': cur['h'] = int(val, 16)
                if code == '2':
                    if cur['t'] == 'LAYER': layers.add(val)
                    if cur['t'] == 'BLOCK_RECORD' and 'h' in cur: brec[cur['h']] = val
                continue
            if code == '5' and 'h' not in cur: cur['h'] = int(val, 16)
            elif code == '8': cur['lay'] = val
            elif code == '330' and not in102 and cur['own'] is None: cur['own'] = int(val, 16)
            elif code == '2' and cur['t'] == 'BLOCK': blk = val; cur['blk'] = blk
    out = {}
    for h, c in ents.items():
        k, own = c, None
        for _ in range(4):                                           # VERTEX -> POLYLINE, ATTRIB -> INSERT -> block record
            own = brec.get(k['own'])
            if own or k['own'] not in ents: break
            k = ents[k['own']]
        own = own or c['blk'] or '?'
        out[h] = (c['t'], c['lay'], anon(own.upper()))
    return out, layers


def dxf_ezdxf(path):
    """ezdxf's recover reader (as tools/prims.py reads the DXF): counts per type, and {handle: layer}."""
    from ezdxf import recover
    doc, aud = recover.readfile(path)
    types, lay = collections.Counter(), {}

    def note(e):
        types[e.dxftype()] += 1
        try: lay[int(e.dxf.handle, 16)] = e.dxf.get('layer', '0')
        except Exception: pass

    for blk in doc.blocks:                                           # model space, paper space and every block definition
        note(blk.block); note(blk.endblk)
        for e in blk:
            note(e)
            if e.dxftype() == 'POLYLINE':
                for v in e.vertices: note(v)
                if getattr(e, 'seqend', None) is not None: note(e.seqend)
            if e.dxftype() == 'INSERT':
                for a in e.attribs: note(a)
                if e.attribs and getattr(e, 'seqend', None) is not None: note(e.seqend)
    h = doc.header
    return types, lay, (len(aud.errors), len(aud.fixes)), {k: h.get(k) for k in ('$INSUNITS', '$MEASUREMENT', '$LUNITS', '$EXTMIN', '$EXTMAX')}


def main():
    out = open(sys.argv[3], 'w', encoding='utf-8') if len(sys.argv) > 3 else sys.stdout
    P = lambda *a: print(*a, file=out)
    E1, L1, other, hdr1 = dwg_side(sys.argv[1])
    E2, L2 = dxf_raw(sys.argv[2])
    T3, LAY3, aud, hdr3 = dxf_ezdxf(sys.argv[2])
    P(f'DWG dump: {len(E1)} entities (BLOCK / ENDBLK / SEQEND / VERTEX / ATTRIB included), {len(L1)} layers; header {hdr1}')
    P(f'DXF raw scan: {len(E2)} entities, {len(L2)} layers; ezdxf: {sum(T3.values())} entities, audit errors {aud[0]} fixes {aud[1]}; header {hdr3}')

    t1 = collections.Counter(t for t, _, _ in E1.values())
    t2 = collections.Counter(t for t, _, _ in E2.values())
    P('\n== entity counts per type: dump | DXF raw scan | DXF read by ezdxf (all spaces and block definitions)')
    for t in sorted(set(t1) | set(t2) | set(T3)):
        flag = '' if t1[t] == t2[t] == T3[t] else '   <-- differs'
        P(f'  {t:20} dump {t1[t]:7}  dxf {t2[t]:7}  ezdxf {T3[t]:7}{flag}')

    l1 = collections.Counter(l for _, l, _ in E1.values())
    l2 = collections.Counter(l for _, l, _ in E2.values())
    l3 = collections.Counter(LAY3.values())
    P('\n== entity counts per layer: dump | DXF raw scan | DXF read by ezdxf')
    for l in sorted(set(l1) | set(l2) | set(l3), key=lambda s: s.upper()):
        flag = '' if l1[l] == l2[l] == l3[l] else '   <-- differs'
        P(f'  {l:44} dump {l1[l]:7}  dxf {l2[l]:7}  ezdxf {l3[l]:7}{flag}')
    P(f'  layers in the layer table only in the DWG: {sorted(L1 - L2)}; only in the DXF: {sorted(L2 - L1)}')

    tl1 = collections.Counter((t, l) for t, l, _ in E1.values())
    tl2 = collections.Counter((t, l) for t, l, _ in E2.values())
    diff = [(k, tl1[k], tl2[k]) for k in sorted(set(tl1) | set(tl2)) if tl1[k] != tl2[k]]
    P(f'\n== (type, layer) pairs: {len(set(tl1) | set(tl2))} in all; pairs whose count differs between dump and DXF: {len(diff)}')
    for k, a, b in diff: P(f'  {k}: dump {a}, dxf {b}')

    ms1 = collections.Counter(l for _, l, o in E1.values() if o == '*MODEL_SPACE')
    ms2 = collections.Counter(l for _, l, o in E2.values() if o == '*MODEL_SPACE')
    P(f'\n== model space only: dump {sum(ms1.values())} entities, DXF {sum(ms2.values())}; layers whose model-space count differs: '
      f'{[(l, ms1[l], ms2[l]) for l in sorted(set(ms1) | set(ms2)) if ms1[l] != ms2[l]]}')

    miss = [h for h in E1 if h not in E2]
    extra = [h for h in E2 if h not in E1]
    td = [h for h in E1 if h in E2 and E1[h][0] != E2[h][0]]
    ld = [h for h in E1 if h in E2 and E1[h][1] != E2[h][1]]
    od = [h for h in E1 if h in E2 and E1[h][2] != E2[h][2]]
    ez_ld = [h for h in E1 if h in LAY3 and LAY3[h] != E1[h][1]]
    ez_miss = [h for h in E1 if h not in LAY3]
    P('\n== matched by handle')
    P(f'  entities of the dump missing from the DXF: {len(miss)} {collections.Counter(E1[h][:2] for h in miss).most_common(10)}')
    P(f'  entities of the DXF not in the dump: {len(extra)} {collections.Counter(E2[h][:2] for h in extra).most_common(10)}')
    P(f'  type changed: {len(td)} {collections.Counter((E1[h][0], E2[h][0]) for h in td).most_common(10)}')
    P(f'  layer changed: {len(ld)} {collections.Counter((E1[h][0], E1[h][1], E2[h][1]) for h in ld).most_common(10)}')
    P(f'  owner changed: {len(od)} {collections.Counter((E1[h][2], E2[h][2]) for h in od).most_common(10)}')
    P(f'  read by ezdxf: missing {len(ez_miss)} {collections.Counter(E1[h][:2] for h in ez_miss).most_common(10)}, '
      f'layer changed {len(ez_ld)} {collections.Counter((E1[h][0], E1[h][1], LAY3[h]) for h in ez_ld).most_common(10)}')

    hl1 = collections.Counter(l for t, l, _ in E1.values() if t == 'HATCH')
    hl2 = collections.Counter(l for t, l, _ in E2.values() if t == 'HATCH')
    P(f'\nHATCH layers in the dump: {dict(hl1.most_common())}')
    P(f'HATCH layers in the DXF:  {dict(hl2.most_common())}')
    P(f'\nnon-entity objects in the dump (tables, dictionaries, ...): {dict(other.most_common())}')
    if out is not sys.stdout: out.close()


if __name__ == '__main__':
    main()
