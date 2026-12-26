#!/usr/bin/env python3
"""The second take on the two store fronts (#184), drawn after docs/ref/store-gemini.jpg (branch ref/store-gemini).
    python3 tools/store_fronts_gemini.py <out folder>     writes store_front_a-gemini.glb, store_front_b-gemini.glb. Needs numpy
They belong in meshmoor (styles/taiwan/lowpoly/street/). No names, no real marks or stripe layouts.
In metres, the front glass is at z = 0 and faces +z. A whole small building (back to z = -4) with its porch and parking."""
import math, pathlib, sys
from store_fronts import Mesh

White, Trim, Frame, Glass, Deep, Dark, Ground, Paint, Roof, Metal = (
    0xF2F1EC, 0xD9D7D0, 0xB9BEC2, 0x3A5560, 0x22343C, 0x2B2F33, 0xA9A8A2, 0xEDEBE3, 0x8E8C86, 0xC9CCCB)

A = dict(band=0xFBF1DA, edge=0xD8392B, low=0xF08327, first=0xF08327, second=0x3E9B4F, third=0xD8392B,
         mark=0xD8392B, core=0xF08327, scooters=(0xD8392B, 0xF08327))
B = dict(band=0x2E78C2, edge=0x0F6B78, low=0x2E78C2, first=0x0F6B78, second=0x8FD1A5, third=0xEAF4FB,
         mark=0x0F6B78, core=0x2E78C2, scooters=(0x0F8B8D, 0x2E78C2))

def block(m, x0, x1, y0, y1, z0, z1, color):
    """A box with all six faces"""
    m.box(x0, x1, y0, y1, z0, z1, color)
    m.quad((x1, y0, z0), (x0, y0, z0), (x0, y1, z0), (x1, y1, z0), color)

def slant(m, x, w, y0, y1, z, lean, color):
    """A leaning bar on a face that looks to +z"""
    m.quad((x, y0, z), (x + w, y0, z), (x + w + lean, y1, z), (x + lean, y1, z), color)

def emblem(m, look, x, y, r, z, warm):
    """A made-up mark: a flower of eight dots, or two peaks in a diamond"""
    if warm:
        for i in range(8):
            a = i * math.pi / 4
            m.disc(x + .68 * r * math.cos(a), y + .68 * r * math.sin(a), .32 * r, z, look['mark'], sides=10)
        m.disc(x, y, .5 * r, z + .004, White)
        m.disc(x, y, .3 * r, z + .008, look['core'])
    else:
        m.quad((x, y - r, z), (x + r, y, z), (x, y + r, z), (x - r, y, z), look['mark'])
        for dx, s in ((-.2, .62), (.24, .46)):
            m.triangle((x + (dx - s / 2) * r, y - .28 * r, z + .005), (x + (dx + s / 2) * r, y - .28 * r, z + .005),
                       (x + dx * r, y + (s - .12) * r, z + .005), White)

def wheel(m, x, y, z, r, half, color, sides=12):
    ring = [(y + r * math.sin(i * 2 * math.pi / sides), z + r * math.cos(i * 2 * math.pi / sides)) for i in range(sides)]
    for (ay, az), (by, bz) in zip(ring, ring[1:] + ring[:1]):
        m.quad((x - half, ay, az), (x - half, by, bz), (x + half, by, bz), (x + half, ay, az), color)
        m.triangle((x + half, y, z), (x + half, ay, az), (x + half, by, bz), color)
        m.triangle((x - half, y, z), (x - half, by, bz), (x - half, ay, az), color)

def scooter(m, x, z, color):
    """Parked nose to the door (-z)"""
    for dz in (-.55, .55):
        wheel(m, x, .3, z + dz, .24, .07, Dark)
        for s in (-1, 1): wheel(m, x + s * .075, .3, z + dz, .09, .006, Metal, 8)
    block(m, x - .17, x + .17, .26, .36, z - .34, z + .2, Dark)                      # floor board
    block(m, x - .2, x + .2, .36, .74, z + .12, z + .72, color)                      # rear body
    block(m, x - .15, x + .15, .74, .84, z + .08, z + .62, Dark)                     # seat
    block(m, x - .06, x + .06, .72, .8, z + .72, z + .78, 0xC9362A)                  # tail light
    block(m, x - .17, x + .17, .32, .98, z - .44, z - .32, color)                    # front shield
    block(m, x - .09, x + .09, .48, .6, z - .68, z - .44, color)                     # front mudguard
    block(m, x - .13, x + .13, .95, 1.13, z - .48, z - .3, color)                    # head
    block(m, x - .08, x + .08, .99, 1.08, z - .5, z - .48, 0xF6F1D0)
    block(m, x - .34, x + .34, 1.08, 1.13, z - .38, z - .32, Dark)                   # handlebar

def plant(m, x, z, size):
    block(m, x - .16, x + .16, .06, .4, z - .14, z + .14, 0xA85A36)
    def tuft(cx, cy, cz, r, color):
        top, bottom = (cx, cy + r, cz), (cx, cy - r * .8, cz)
        ring = [(cx + r * .8, cy, cz), (cx, cy, cz + r * .8), (cx - r * .8, cy, cz), (cx, cy, cz - r * .8)]
        for a, b in zip(ring, ring[1:] + ring[:1]):
            m.triangle(a, top, b, color); m.triangle(a, b, bottom, color)
    tuft(x, .4 + size, z, size, 0x3E7D3A); tuft(x - .1, .42 + size * .5, z + .05, size * .7, 0x5A9B47)
    tuft(x + .11, .45 + size * .6, z - .03, size * .65, 0x4C8C40)

def air(m, x, y, z, side=False):
    """An outdoor unit; its fan looks to +z, or to +x on the side wall"""
    if side:
        block(m, x, x + .34, y, y + .6, z - .42, z + .42, White)
        wheel(m, x + .34, y + .3, z - .1, .23, .012, Frame); wheel(m, x + .355, y + .3, z - .1, .07, .012, Dark)
    else:
        block(m, x - .42, x + .42, y, y + .6, z - .34, z, White)
        m.disc(x - .1, y + .3, .23, z + .006, Frame); m.disc(x - .1, y + .3, .07, z + .012, Dark)

def front(look, warm):
    m = Mesh()
    low = look['low']
    # the paved ground, down into the earth for slopes
    block(m, -4.3, 4.3, -1, .06, -4.2, 2.95, Ground)
    # the house behind the glass: back and side walls, a colored foot
    block(m, -3.9, 3.9, .06, 3.9, -4, -.12, White)
    for x0, x1 in ((-3.92, -3.9), (3.9, 3.92)):
        block(m, x0, x1, .06, .6, -4, -.12, low)
        block(m, x0, x1, 2.95, 3.55, -4, -.12, look['band'])
        block(m, x0 - .004, x1 + .004, 2.95, 3.05, -4, -.12, look['first'])
    block(m, -3.9, 3.9, .06, 3.9, -.12, 0, White)
    # a window and pipes on the right side wall, an outdoor unit beside them
    block(m, 3.92, 3.95, 1.25, 2.35, -3.3, -2.3, Frame); block(m, 3.95, 3.96, 1.33, 2.27, -3.22, -2.38, Glass)
    air(m, 3.92, 1.55, -1.1, side=True)
    block(m, 3.92, 3.97, .06, 1.55, -.62, -.57, Metal)
    # the glass front with shelves dim behind it, the sliding door in the middle
    for x0, x1 in ((-3.3, -1.12), (1.12, 3.3)):
        block(m, x0, x1, .3, 2.6, 0, .02, Glass)
        for row, y in enumerate((.6, 1.08, 1.56)):
            block(m, x0 + .15, x1 - .15, y - .04, y, .02, .03, 0x6D8189)
            for k in range(8):
                x = x0 + .2 + k * .23
                color = (0x8D5B57, 0xA0865C, 0x55808C, 0x66805C, 0x9B9478)[(k * 3 + row) % 5]
                block(m, x, x + .16, y, y + .18 + .07 * ((k + row) % 3), .02, .028, color)
        for x in (x0, (x0 + x1) / 2, x1): block(m, x - .035, x + .035, .3, 2.6, 0, .08, Frame)
        for y in (.3, 2.6): block(m, x0 - .035, x1 + .035, y - .035, y + .035, 0, .08, Frame)
        block(m, x0, x1, 1.98, 2.02, .02, .05, look['first'])
    block(m, -1.08, 1.08, .06, 2.6, 0, .02, Deep)
    for x in (-1.05, -.55, -.03, .03, .55, 1.05): block(m, x - .025, x + .025, .06, 2.6, 0, .09, Frame)
    for y in (.1, 2.2, 2.6): block(m, -1.08, 1.08, y - .03, y + .03, 0, .09, Frame)
    for x in (-.14, .14): block(m, x - .02, x + .02, .95, 1.4, .02, .13, Metal)
    block(m, -1.05, 1.05, 1.98, 2.02, .02, .05, look['first'])
    block(m, -.95, .95, .06, .09, .1, .8, 0x55564F)
    # posters on the end walls of the front
    for x in (-3.62, 3.62):
        block(m, x - .2, x + .2, 1.2, 2.2, 0, .03, look['first']); block(m, x - .13, x + .13, 1.45, 2.0, .03, .035, White)
    # two columns that carry the porch
    for x in (-3.78, 3.78):
        block(m, x - .2, x + .2, .06, 2.9, .7, 1.1, White)
        block(m, x - .22, x + .22, .06, .55, .68, 1.12, low)
        block(m, x - .22, x + .22, .55, .65, .68, 1.12, look['second'])
    # the porch and its sign band, with lights under it
    block(m, -4.06, 4.06, 2.9, 3.9, 0, 1.15, look['band'])
    block(m, -4.08, 4.08, 2.86, 2.96, 0, 1.18, look['edge'])
    block(m, -4.08, 4.08, 3.84, 3.92, 0, 1.18, look['edge'])
    for x in (-2.6, -.9, .9, 2.6): block(m, x - .25, x + .25, 2.84, 2.86, .4, .7, 0xF6F1D0)
    # leaning stripes toward both ends, the middle left calm for the mark
    z = 1.156
    for x, w, color in ((-3.95, .42, look['first']), (-3.4, .26, look['third']), (-3.02, .5, look['second']),
                        (-2.4, .22, look['first']), (1.62, .22, look['first']), (1.96, .5, look['second']),
                        (2.62, .26, look['third']), (3.02, .42, look['first'])):
        slant(m, x, w, 2.96, 3.84, z, .5, color)
    block(m, -1.0, 1.0, 2.99, 3.81, 1.15, 1.17, White)
    emblem(m, look, 0, 3.4, .36, 1.176, warm)
    # the upright sign at the left corner
    block(m, -4.5, -4.12, 2.35, 4.12, .86, 1.14, look['edge'])
    block(m, -4.45, -4.17, 2.45, 4.02, 1.14, 1.16, look['band'])
    emblem(m, look, -4.31, 3.5, .13, 1.166, warm)
    for y, c in ((2.65, look['first']), (2.9, look['second'])): slant(m, -4.45, .28, y, y + .16, 1.166, 0, c)
    block(m, -4.14, -4.06, 3.0, 3.1, .94, 1.04, Metal)
    # flat roof and the low wall around it
    block(m, -3.95, 3.95, 3.9, 3.94, -4.0, 1.05, Roof)
    for x0, x1, z0, z1 in ((-4.0, 4.0, -4.05, -3.87), (-4.0, 4.0, .97, 1.15), (-4.0, -3.82, -3.87, .97), (3.82, 4.0, -3.87, .97)):
        block(m, x0, x1, 3.9, 4.24, z0, z1, White)
        block(m, x0 - .03, x1 + .03, 4.24, 4.3, z0 - .03, z1 + .03, Trim)
    air(m, 2.5, 3.94, -2.6); air(m, -2.7, 3.94, -3.2)
    block(m, -.5, .5, 3.94, 4.14, -2.4, -1.6, Metal)
    # lightbox on the pavement, a bin, potted plants
    block(m, -3.75, -3.15, .06, .16, 1.45, 1.85, Dark)
    block(m, -3.7, -3.2, .16, 1.45, 1.55, 1.75, look['edge'])
    block(m, -3.64, -3.26, .3, 1.36, 1.75, 1.765, 0xFBF7E8)
    emblem(m, look, -3.45, 1.1, .14, 1.772, warm)
    for y, c in ((.45, look['first']), (.66, look['second'])): block(m, -3.6, -3.3, y, y + .1, 1.765, 1.772, c)
    block(m, -2.95, -2.45, .06, .98, .18, .66, Metal); block(m, -2.97, -2.43, .98, 1.06, .16, .68, Frame)
    block(m, -2.86, -2.54, .72, .86, .66, .67, Dark)
    plant(m, -1.72, .34, .24); plant(m, -1.3, .34, .18); plant(m, 1.45, .34, .2)
    # parking bays on both sides of the way in, two scooters in the right one
    for side in (-1, 1):
        for x in (1.15, 2.2, 3.25):
            block(m, side * x - .03, side * x + .03, .06, .07, 1.35, 2.85, Paint)
        block(m, min(side * 1.12, side * 3.28), max(side * 1.12, side * 3.28), .06, .07, 1.32, 1.38, Paint)
    for x, color in zip((1.68, 2.73), look['scooters']): scooter(m, x, 2.05, color)
    return m

out = pathlib.Path(sys.argv[1]); out.mkdir(parents=True, exist_ok=True)
for name, look, warm in (('store_front_a-gemini', A, True), ('store_front_b-gemini', B, False)):
    front(look, warm).write(out / f'{name}.glb')
