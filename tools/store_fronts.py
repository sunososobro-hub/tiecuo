#!/usr/bin/env python3
"""The two convenience store fronts (#183) and the plain back of a store that stands alone.
    python3 tools/store_fronts.py <out folder> [NotoSansCJK-Black.ttc]     writes store_front_a.glb, store_front_b.glb, store_shell.glb. Needs fonttools, mapbox_earcut, numpy
They belong in meshmoor (styles/taiwan/lowpoly/). Made-up names, no real marks or stripe layouts.
In metres, the wall of the building is z = 0 and the front faces +z. Vertex colors, one mesh, flat shaded."""
import json, pathlib, struct, sys
import numpy as np, mapbox_earcut
from fontTools.ttLib import TTCollection
from fontTools.pens.recordingPen import DecomposingRecordingPen


def linear(rgb):
    return [(c / 3294.6 if c <= 10 else ((c / 255 + .055) / 1.055) ** 2.4) for c in ((rgb >> 16) & 255, (rgb >> 8) & 255, rgb & 255)]

class Mesh:
    def __init__(self): self.p, self.n, self.c = [], [], []
    def triangle(self, a, b, c, color):
        n = np.cross(np.subtract(b, a), np.subtract(c, a)); n = n / np.linalg.norm(n)
        self.p += [a, b, c]; self.n += [n] * 3; self.c += [linear(color)] * 3
    def quad(self, a, b, c, d, color): self.triangle(a, b, c, color); self.triangle(a, c, d, color)
    def box(self, x0, x1, y0, y1, z0, z1, color):
        """All faces but the one against the wall or the ground behind it (-z)"""
        self.quad((x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1), color)
        self.quad((x1, y0, z1), (x1, y0, z0), (x1, y1, z0), (x1, y1, z1), color)
        self.quad((x0, y0, z0), (x0, y0, z1), (x0, y1, z1), (x0, y1, z0), color)
        self.quad((x0, y1, z1), (x1, y1, z1), (x1, y1, z0), (x0, y1, z0), color)
        self.quad((x0, y0, z0), (x1, y0, z0), (x1, y0, z1), (x0, y0, z1), color)
    def disc(self, x, y, r, z, color, sides=20, start=0, sweep=2 * np.pi):
        for i in range(sides):
            a, b = start + sweep * i / sides, start + sweep * (i + 1) / sides
            self.triangle((x, y, z), (x + r * np.cos(a), y + r * np.sin(a), z), (x + r * np.cos(b), y + r * np.sin(b), z), color)
    def text(self, string, x, y, size, z, color):
        """Centered at x, its square from y to y + size"""
        fonts = TTCollection(sys.argv[2] if len(sys.argv) > 2 else '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc')
        font = next(f for f in fonts if f['name'].getDebugName(1).startswith('Noto Sans CJK TC'))
        glyphs, cmap, em = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm
        for i, char in enumerate(string):
            left = x + (i - len(string) / 2) * size * 1.08 + size * .04
            pen = DecomposingRecordingPen(glyphs); glyphs[cmap[ord(char)]].draw(pen); rings = []
            for op, args in pen.value:
                if op == 'moveTo': rings.append([args[0]])
                elif op == 'lineTo': rings[-1].append(args[0])
                elif op == 'curveTo':
                    a, (b, c, d) = rings[-1][-1], args
                    for t in (1 / 3, 2 / 3, 1): rings[-1].append(tuple((1-t)**3*a[k] + 3*(1-t)**2*t*b[k] + 3*(1-t)*t*t*c[k] + t**3*d[k] for k in (0, 1)))
            rings = [r[:-1] if r[0] == r[-1] else r for r in rings]
            area = lambda r: sum(a[0]*b[1] - b[0]*a[1] for a, b in zip(r, r[1:] + r[:1])) / 2
            def inside(p, r):
                c = False
                for a, b in zip(r, r[1:] + r[:1]):
                    if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0]-a[0]) * (p[1]-a[1]) / (b[1]-a[1]) + a[0]: c = not c
                return c
            sign = np.sign(area(max(rings, key=lambda r: abs(area(r)))))
            polygons = [[r] for r in rings if area(r) * sign > 0]
            for hole in (r for r in rings if area(r) * sign < 0):
                owners = [p for p in polygons if inside(hole[0], p[0])]
                if owners: min(owners, key=lambda p: abs(area(p[0]))).append(hole)
            for polygon in polygons:
                flat = np.array([p for r in polygon for p in r], dtype=np.float32)
                ends = np.cumsum([len(r) for r in polygon]).astype(np.uint32)
                for t in mapbox_earcut.triangulate_float32(flat, ends).reshape(-1, 3):
                    a, b, c = [(left + flat[k][0] / em * size, y + (flat[k][1] / em + .12) * size, z) for k in t]
                    if (b[0]-a[0])*(c[1]-a[1]) - (c[0]-a[0])*(b[1]-a[1]) < 0: b, c = c, b
                    self.triangle(a, b, c, color)

    def write(self, path):
        data = [np.array(a, dtype=np.float32) for a in (self.p, self.n, self.c)]
        views, accessors, blob = [], [], b''
        for i, a in enumerate(data):
            views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': a.nbytes, 'target': 34962}); blob += a.tobytes()
            accessors.append({'bufferView': i, 'componentType': 5126, 'count': len(a), 'type': 'VEC3'})
        accessors[0].update(min=data[0].min(0).tolist(), max=data[0].max(0).tolist())
        index = np.arange(len(data[0]), dtype=np.uint32)
        views.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': index.nbytes, 'target': 34963}); blob += index.tobytes()
        accessors.append({'bufferView': 3, 'componentType': 5125, 'count': len(index), 'type': 'SCALAR'})
        name = path.stem
        head = json.dumps({'asset': {'version': '2.0', 'generator': 'tiecuo tools/store_fronts.py', 'copyright': 'CC BY 4.0, sunososobro-hub'},
            'scene': 0, 'scenes': [{'name': name, 'nodes': [0]}], 'nodes': [{'name': name, 'mesh': 0}],
            'meshes': [{'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'COLOR_0': 2}, 'indices': 3, 'material': 0}]}],
            'materials': [{'name': 'vcolor', 'pbrMetallicRoughness': {'roughnessFactor': .6, 'metallicFactor': 0}}],
            'buffers': [{'byteLength': len(blob)}], 'bufferViews': views, 'accessors': accessors}, separators=(',', ':')).encode()
        head += b' ' * (-len(head) % 4)
        path.write_bytes(struct.pack('<5I', 0x46546C67, 2, 28 + len(head) + len(blob), len(head), 0x4E4F534A) + head + struct.pack('<2I', len(blob), 0x004E4942) + blob)
        print(path, len(index) // 3, 'triangles')

White, Wall, Frame, Glass, Dark, Floor, Paint = 0xF2F1EC, 0xE4E2DB, 0xB9BEC2, 0x28434C, 0x2B2F33, 0x8E8C86, 0xE9E7DF
Goods = [0xD9534F, 0xF0AD4E, 0x5BC0DE, 0x7CB86A, 0xE8DCC0, 0x9B7BB8]

def front(look):
    m = Mesh()
    m.box(-4, 4, -1, 4.2, 0, .12, White)
    # the glass, with shelves seen through it and a lit ceiling strip
    for x0, x1 in ((-3.75, -1.15), (1.15, 3.75)):
        m.box(x0, x1, .35, 2.65, .12, .14, Glass)
        m.box(x0, x1, 2.38, 2.48, .14, .145, 0xDDEBE8)
        for row in range(3):
            y = .55 + row * .5
            m.box(x0 + .18, x1 - .18, y - .05, y, .14, .165, Frame)
            for k in range(10):
                x = x0 + .22 + k * .22
                m.box(x, x + .15, y, y + .18 + .08 * ((k + row) % 3), .14, .155, Goods[(k * 5 + row * 2) % len(Goods)])
        for x in (x0, (x0 + x1) / 2, x1): m.box(x - .04, x + .04, .35, 2.65, .12, .2, Frame)
        for y in (.35, 2.65): m.box(x0 - .04, x1 + .04, y - .04, y + .04, .12, .2, Frame)
        m.box(x0, x1, 0, .31, .12, .18, Wall)
    # the sliding door, its sensor and the mat
    m.box(-1.05, 1.05, 0, 2.5, .12, .14, 0x35596A)
    for x in (-1.05, -.53, -.02, .02, .53, 1.05): m.box(x - .03, x + .03, 0, 2.5, .12, .19, Frame)
    for x in (-.14, .14): m.box(x - .02, x + .02, .9, 1.35, .14, .22, Dark)
    m.box(-1.1, 1.1, 2.5, 2.68, .12, .24, Frame); m.box(-.14, .14, 2.53, 2.65, .24, .3, Dark)
    m.box(-.9, .9, 0, .03, .12, .85, 0x55564F)
    # two-wheeler bay in front of the door's sides
    for side in (-1, 1):
        for k in range(4):
            x = side * (1.35 + k * .8)
            m.box(x - .035, x + .035, 0, .025, .8, 2.5, Paint)
        m.box(min(side * 1.315, side * 3.785), max(side * 1.315, side * 3.785), 0, .025, 2.43, 2.5, Paint)
    look(m)
    return m

def warm(m):
    """日日來: cream board, an orange end with a rising sun, a row of small red and green squares under it"""
    m.box(-4.05, 4.05, 2.85, 3.95, .12, .38, 0xFBF1DA)
    m.box(-4.05, -2.35, 2.85, 3.95, .38, .4, 0xF08327)
    m.disc(-3.2, 3.12, .55, .405, 0xFCE9B0, sweep=np.pi)
    m.disc(-3.2, 3.12, .34, .41, 0xD8392B, sweep=np.pi)
    m.box(-3.85, -2.55, 3.04, 3.11, .4, .42, 0xFCE9B0)
    m.text('日日來', .85, 2.98, .82, .385, 0xC9362A)
    for k in range(27):
        x = -4.05 + k * .3
        m.box(x + .03, x + .27, 2.68, 2.85, .12, .34, 0xD8392B if k % 2 else 0x3E9B4F)
    m.box(-4.05, 4.05, 3.95, 4.08, .12, .44, 0xF08327)

def cool(m):
    """青青站: deep teal board with white letters, slanted lime bars at one end, a leaf at the other, a blue awning"""
    m.box(-4.05, 4.05, 3.0, 4.08, .12, .38, 0x0F6B78)
    for k in range(3):
        x = -3.85 + k * .46
        m.quad((x, 3.0, .385), (x + .24, 3.0, .385), (x + .72, 4.08, .385), (x + .48, 4.08, .385), 0xA9D23A)
    m.text('青青站', .25, 3.12, .82, .385, 0xFFFFFF)
    leaf = [(2.55, 3.22), (3.05, 3.2), (3.62, 3.55), (3.75, 3.9), (3.2, 3.86), (2.72, 3.6)]
    for a, b in zip(leaf[1:], leaf[2:]): m.triangle((*leaf[0], .385), (*a, .385), (*b, .385), 0xA9D23A)
    m.quad((2.55, 3.19, .39), (2.6, 3.17, .39), (3.55, 3.76, .39), (3.52, 3.8, .39), 0x0F6B78)
    for k in range(16):
        x0, x1 = -4.05 + k * 8.1 / 16, -4.05 + (k + 1) * 8.1 / 16
        color = 0x2E78C2 if k % 2 == 0 else 0xEAF4FB
        m.quad((x0, 2.74, .85), (x1, 2.74, .85), (x1, 3.0, .38), (x0, 3.0, .38), color)
        m.quad((x0, 2.6, .85), (x1, 2.6, .85), (x1, 2.74, .85), (x0, 2.74, .85), color)
        m.quad((x0, 3.0, .38), (x1, 3.0, .38), (x1, 2.74, .85), (x0, 2.74, .85), color)

def shell():
    m = Mesh()
    m.box(-3.98, 3.98, -1, 4.0, -4, 0, Wall)
    m.quad((3.98, -1, -4), (-3.98, -1, -4), (-3.98, 4.0, -4), (3.98, 4.0, -4), Wall)
    m.box(-4.06, 4.06, 4.0, 4.14, -4.06, 0, Floor)
    return m

if __name__ == '__main__':
    out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
    for name, mesh in (('store_front_a', front(warm)), ('store_front_b', front(cool)), ('store_shell', shell())):
        mesh.write(out / f'{name}.glb')
