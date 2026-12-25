#!/usr/bin/env python3
"""Outlines of the characters on shop signs, from Noto Sans CJK TC Black (SIL OFL 1.1).
    python3 tools/sign_glyphs.py [NotoSansCJK-Black.ttc]     writes src/resources/signGlyphs.json. Needs fonttools
Per character a list of polygons, each a list of rings (the first is the outline, the others are holes): x, y, x, y ... from 0 to 200, y up."""
import json, pathlib, re, sys
from fontTools.ttLib import TTCollection
from fontTools.pens.recordingPen import DecomposingRecordingPen

root = pathlib.Path(__file__).resolve().parent.parent
source = (root / 'src/lib/tile-processing/tile3d/taiwan/shopSigns.ts').read_text()
chars = sorted(set(''.join(re.findall(r"(?:name|short): '([^']+)'", source))))
fonts = TTCollection(sys.argv[1] if len(sys.argv) > 1 else '/usr/share/fonts/opentype/noto/NotoSansCJK-Black.ttc')
font = next(f for f in fonts if f['name'].getDebugName(1).startswith('Noto Sans CJK TC'))
glyphs, cmap, em = font.getGlyphSet(), font.getBestCmap(), font['head'].unitsPerEm

def rings(char):
    pen = DecomposingRecordingPen(glyphs); glyphs[cmap[ord(char)]].draw(pen); out = []
    for op, args in pen.value:
        if op == 'moveTo': out.append([args[0]])
        elif op == 'lineTo': out[-1].append(args[0])
        elif op == 'curveTo':
            a, (b, c, d) = out[-1][-1], args
            for t in (.5, 1): out[-1].append(tuple((1-t)**3*a[i] + 3*(1-t)**2*t*b[i] + 3*(1-t)*t*t*c[i] + t**3*d[i] for i in (0, 1)))
    result = []
    for ring in out:
        points = []
        for x, y in ring:
            p = (round(x / em * 200), round((y + .12 * em) / em * 200))
            if not points or points[-1] != p: points.append(p)
        if points[0] == points[-1]: points.pop()
        if len(points) > 2: result.append(points)
    return result

area = lambda r: sum(a[0]*b[1] - b[0]*a[1] for a, b in zip(r, r[1:] + r[:1])) / 2
def inside(p, r):
    c = False
    for a, b in zip(r, r[1:] + r[:1]):
        if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0]-a[0]) * (p[1]-a[1]) / (b[1]-a[1]) + a[0]: c = not c
    return c

data = {}
for char in chars:
    all_rings = rings(char); sign = 1 if area(max(all_rings, key=lambda r: abs(area(r)))) > 0 else -1
    outer = [[r] for r in all_rings if area(r) * sign > 0]
    for hole in (r for r in all_rings if area(r) * sign < 0):
        owners = [p for p in outer if sum(inside(q, p[0]) for q in hole) > len(hole) / 2]
        if owners: min(owners, key=lambda p: abs(area(p[0]))).append(hole)
    data[char] = [[[v for q in r for v in q] for r in p] for p in outer]
(root / 'src/resources/signGlyphs.json').write_text(json.dumps(data, ensure_ascii=False, separators=(',', ':')) + '\n')
print(len(data), 'characters')
