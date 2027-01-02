"""Finds the trees, bushes and tufts which came into the models of the trails as plain shapes, so that real plants can stand there.

    python3 tools/scenery/greens.py        (needs numpy; run it again after convert.py made one of these areas anew)

Writes src/resources/reserved/plants/trails.json. For each area:
  far, near   what the game leaves out of <area>_far.glb and <area>_near.glb: of the part called `flat_plain` with this number (`part`; the
              second is what is seen from both sides: leaves, trunks, cloth) the triangles [from, how many, from, how many ...]. `of` is how many it has: another number
              and the file is not the one this was made from
  props       x, y, z, turn, height of each plant, by the names `scenery.plants` of config.json knows
"""
import json, os, sys
import numpy as np

AREAS = ['south', 'creek', 'ridge', 'zen', 'mist', 'dawn', 'top', 'descent']
# areas with a few trees among everything else, in the first part. `keep`: the trunk and the hanging roots stay, a crown is put over them
TOWNS = {'street': {'keep': [10, 107, 18, 120]}, 'summit': {}, 'harbor': {}}
TOWN = os.path.join(os.path.dirname(__file__), '../../src/resources/reserved/town')
OUT = os.path.join(os.path.dirname(__file__), '../../src/resources/reserved/plants/trails.json')
TYPES = {5120: ('i1', 127), 5121: ('u1', 255), 5122: ('<i2', 32767), 5123: ('<u2', 65535), 5125: ('<u4', 1), 5126: ('<f4', 1)}
SIZES = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
# corners closer than this are one. Meters
WELD = 0.02
# tufts whose middles are closer than this are one plant. Meters
CLUMP = 0.8
# smaller than this it is not worth a plant, and wider than that it is no bush but a bed. Meters
LEAST, WIDEST = 0.3, 3


def read_parts(path):
    """The parts of a model as the game reads them: name, corners, triangles, colors"""
    data = open(path, 'rb').read()
    length = int.from_bytes(data[12:16], 'little')
    gltf = json.loads(data[20:20 + length])

    def accessor(index):
        a = gltf['accessors'][index]
        view = gltf['bufferViews'][a['bufferView']]
        kind, most = TYPES[a['componentType']]
        wide = np.dtype(kind).itemsize * SIZES[a['type']]
        stride = view.get('byteStride') or wide
        raw = np.frombuffer(data, 'u1', stride * (a['count'] - 1) + wide, 28 + length + view.get('byteOffset', 0) + a.get('byteOffset', 0))
        values = np.frombuffer(raw[np.arange(a['count'])[:, None] * stride + np.arange(wide)[None]].tobytes(), kind).reshape(-1, SIZES[a['type']]).astype('f8')
        return values / most if a.get('normalized') else values

    def matrix(node):
        m = np.eye(4)
        x, y, z, w = node.get('rotation', [0, 0, 0, 1])
        m[:3, :3] = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)], [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                              [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]) * np.array(node.get('scale', [1, 1, 1]))
        m[:3, 3] = node.get('translation', [0, 0, 0])
        return np.array(node['matrix']).reshape(4, 4).T if 'matrix' in node else m

    parts = []

    def visit(index, parent):
        node = gltf['nodes'][index]
        m = parent @ matrix(node)
        for p in gltf['meshes'][node['mesh']]['primitives'] if 'mesh' in node else []:
            material = gltf['materials'][p['material']]
            corners = accessor(p['attributes']['POSITION']) @ m[:3, :3].T + m[:3, 3]
            base = np.array(material.get('pbrMetallicRoughness', {}).get('baseColorFactor', [1, 1, 1, 1])[:3])
            color = accessor(p['attributes']['COLOR_0'])[:, :3] * base if 'COLOR_0' in p['attributes'] else np.tile(base, (len(corners), 1))
            parts.append((material['name'], corners, accessor(p['indices']).astype(int).reshape(-1, 3), color))
        for child in node.get('children', []):
            visit(child, m)

    for index in gltf['scenes'][gltf.get('scene', 0)]['nodes']:
        visit(index, np.eye(4))
    return parts


def split(corners, triangles, colors):
    """The pieces of a part which hang together"""
    _, welded = np.unique(np.round(corners / WELD).astype(int), axis=0, return_inverse=True)
    welded = welded.ravel()
    parent = np.arange(welded.max() + 1)

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    for a, b, c in welded[triangles]:
        a, b, c = find(a), find(b), find(c)
        parent[b] = a
        parent[c] = a
    roots = np.array([find(a) for a in welded[triangles[:, 0]]])
    pieces = []
    for root in np.unique(roots):
        own = np.nonzero(roots == root)[0]
        points = corners[triangles[own]].reshape(-1, 3)
        r, g, b = colors[triangles[own]].reshape(-1, 3).mean(0)
        pieces.append({'own': own, 'points': points, 'low': points.min(0), 'high': points.max(0), 'green': g > r * 1.15 and g > b * 1.15, 'brown': r > b * 1.2 and r >= g})
    return pieces


def foot(piece, top=False):
    """The middle of its lowest (highest) end: trunks lean"""
    heights = piece['points'][:, 1]
    tall = piece['high'][1] - piece['low'][1]
    end = heights > piece['high'][1] - 0.15 * tall if top else heights < piece['low'][1] + 0.15 * tall
    x, _, z = piece['points'][end].mean(0)
    return x, piece['high' if top else 'low'][1], z


def runs(pieces):
    gone = np.unique(np.concatenate([p['own'] for p in pieces]))
    starts = np.concatenate([[0], np.nonzero(np.diff(gone) != 1)[0] + 1])
    ends = np.concatenate([starts[1:], [len(gone)]])
    return [int(v) for a, b in zip(starts, ends) for v in (gone[a], b - a)]


def turn(x, z):
    """Any, but always the same"""
    return round((abs(x) * 7.13 + abs(z) * 3.77) % 6.283, 2)


def place(x, y, z, height):
    return [round(float(x), 2), round(float(y), 2), round(float(z), 2), turn(x, z), round(float(height), 2)]


def find_town_trees(area, keep=None):
    """Trunks with something green on top, and greens as high as a tree, whose trunk was cut off with the edge of the area"""
    _, corners, triangles, colors = [p for p in read_parts(os.path.join(TOWN, f'{area}_far.glb')) if p[0] == 'flat_plain'][0]
    pieces = split(corners, triangles, colors)
    props = {'trailTree': [], 'trailCrown': []}
    gone = []
    if keep:
        x0, z0, x1, z1 = keep
        inside = [p for p in pieces if p['low'][0] > x0 and p['high'][0] < x1 and p['low'][2] > z0 and p['high'][2] < z1 and p['low'][1] > 11]
        gone = [p for p in inside if p['green']]
        trunks = [p for p in pieces if p['brown'] and len(p['own']) == 24 and x0 < p['low'][0] < x1 and z0 < p['low'][2] < z1 and p['high'][1] - p['low'][1] > 5]
        x, y, z = np.mean([foot(t) for t in trunks], axis=0)
        props['trailCrown'].append(place(x, y, z, max(p['high'][1] for p in gone) - y))
    else:
        greens = [p for p in pieces if p['green'] and len(p['own']) <= 20 and p['high'][1] - p['low'][1] > 2]
        for trunk in [p for p in pieces if p['brown'] and len(p['own']) in (16, 28) and p['high'][1] - p['low'][1] > 3]:
            x, y, z = foot(trunk, True)
            crown = [g for g in greens if g['low'][0] - 0.3 < x < g['high'][0] + 0.3 and g['low'][2] - 0.3 < z < g['high'][2] + 0.3 and g['low'][1] - 1 < y < g['high'][1] + 2.5]
            if crown:
                x, y, z = foot(trunk)
                props['trailCrown' if len(crown[0]['own']) == 20 else 'trailTree'].append(place(x, y, z, max(g['high'][1] for g in crown) - y))
                gone += [trunk, *crown]
        done = {id(p) for p in gone}
        for g in [g for g in greens if id(g) not in done and g['high'][1] - g['low'][1] > 6]:
            x, _, z = (g['low'] + g['high']) / 2
            props['trailTree'].append(place(x, g['low'][1], z, g['high'][1] - g['low'][1]))
            gone.append(g)
    print(area, props)
    return {'props': props, 'far': {'part': 0, 'of': len(triangles), 'gone': runs(gone)}}


def main():
    found = {area: find_town_trees(area, **options) for area, options in TOWNS.items()}
    for area in AREAS:
        out = {'props': {'trailTree': [], 'trailBush': [], 'trailTuft': []}}
        for level in ['far', 'near']:
            _, corners, triangles, colors = [p for p in read_parts(os.path.join(TOWN, f'{area}_{level}.glb')) if p[0] == 'flat_plain'][1]
            pieces = split(corners, triangles, colors)
            greens = [p for p in pieces if p['green']]
            gone = []
            for trunk in [p for p in pieces if p['brown'] and p['high'][1] - p['low'][1] > 1.2 and level == 'far']:
                x, y, z = foot(trunk, True)
                crown = [g for g in greens if len(g['own']) == 12 and g['low'][0] - 0.3 < x < g['high'][0] + 0.3 and g['low'][2] - 0.3 < z < g['high'][2] + 0.3 and g['low'][1] - 1 < y < g['high'][1] + 2.5]
                if crown:
                    x, y, z = foot(trunk)
                    out['props']['trailTree'].append(place(x, y, z, max(g['high'][1] for g in crown) - y))
                    gone += [trunk, *crown]
            done = {id(p) for p in gone}
            rest = [g for g in greens if id(g) not in done and max(g['high'][0] - g['low'][0], g['high'][2] - g['low'][2]) < WIDEST]
            gone += rest
            if level == 'far':
                lonely = [g for g in rest if len(g['own']) == 12]
                if lonely:
                    print(f'{area}: {len(lonely)} crowns without a trunk')
                for g in rest:
                    x, y, z = (g['low'] + g['high']) / 2
                    out['props']['trailBush'].append(place(x, g['low'][1], z, max(g['high'][0] - g['low'][0], g['high'][2] - g['low'][2])))
            else:
                middles = np.array([(g['low'] + g['high']) / 2 for g in rest])
                free = np.ones(len(rest), bool)
                for i in np.argsort([-len(g['own']) for g in rest]):
                    if free[i]:
                        near = free & (np.linalg.norm(middles - middles[i], axis=1) < CLUMP)
                        free &= ~near
                        low = np.min([rest[k]['low'] for k in np.nonzero(near)[0]], axis=0)
                        high = np.max([rest[k]['high'] for k in np.nonzero(near)[0]], axis=0)
                        x, _, z = (low + high) / 2
                        wide = max(high[0] - low[0], high[2] - low[2])
                        if wide >= LEAST:
                            out['props']['trailTuft'].append(place(x, low[1], z, wide))
            out[level] = {'part': 1, 'of': len(triangles), 'gone': runs(gone)}
        found[area] = out
        heights = [p[4] for p in out['props']['trailTree']]
        print(area, {k: len(v) for k, v in out['props'].items()}, f'trees {min(heights)} to {max(heights)} m', {k: f"{sum(out[k]['gone'][1::2])} of {out[k]['of']} triangles" for k in ('far', 'near')})
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    json.dump(found, open(OUT, 'w'), separators=(',', ':'))
    print(f'{os.path.getsize(OUT) / 1024:.0f} KB')


if __name__ == '__main__':
    sys.exit(main())
