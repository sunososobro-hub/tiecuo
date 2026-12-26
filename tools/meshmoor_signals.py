"""Taiwanese traffic light: a pole at the roadside with an arm over the lane and a lying three-lamp head (red on the driver's left), unlit.
  python3 tools/street/signals.py        needs numpy; then python3 tools/catalog.py --update and a photo (tools/shots.mjs)
Metres, ground at y = 0. The pole stands at the origin, the arm reaches to -x, the lamps face +z (towards the traffic coming)."""
import json, math, os
from build import Mesh, OUT
STEEL, DARK, VISOR, BOX = '#8d9598', '#2b2f31', '#1b1d1e', '#c9ccc8'
RED, AMBER, GREEN = '#4a1d1a', '#4d3c17', '#17392b'        # dead lamps: the power is out
YELLOW, BLACK = '#e6b422', '#26282a'

def disc(m, x, y, z, r, col, k=12):
    for i in range(k):
        a, b = (2 * math.pi * j / k for j in (i, i + 1))
        m.tri((x, y, z), (x + r * math.cos(a), y + r * math.sin(a), z), (x + r * math.cos(b), y + r * math.sin(b), z), col)

def traffic_light():
    m = Mesh()
    m.rod((0, -.8, 0), (0, 6.3, 0), .13, STEEL, .09)
    for i in range(5): m.rod((0, .3 + i * .22, 0), (0, .52 + i * .22, 0), .137, BLACK if i % 2 else YELLOW, caps=False)
    m.rod((0, 5.75, 0), (-4.4, 5.95, 0), .075, STEEL, .05)
    m.rod((0, 6.25, 0), (-2.2, 5.86, 0), .022, STEEL, k=5)
    m.box(-4.55, 5.62, -.02, -3.05, 6.12, .2, DARK)        # the head
    for x, col in zip((-4.3, -3.8, -3.3), (RED, AMBER, GREEN)):
        disc(m, x, 5.87, .203, .18, col)
        for j in range(6):                                  # visor over the lamp
            a, b = (math.pi * (.08 + .84 * t / 6) for t in (j, j + 1))
            P = lambda t, z: (x + .21 * math.cos(t), 5.87 + .21 * math.sin(t), z)
            m.quad(P(a, .2), P(a, .42), P(b, .42), P(b, .2), VISOR); m.quad(P(b, .2), P(b, .42), P(a, .42), P(a, .2), VISOR)
    m.box(-.15, 2.6, .08, .15, 3.0, .22, DARK)             # pedestrian head on the pole
    disc(m, 0, 2.89, .224, .08, RED); disc(m, 0, 2.71, .224, .08, GREEN)
    m.box(-.2, 1.5, -.3, .2, 2.15, -.11, BOX)              # control box, behind
    return m

if __name__ == '__main__':
    F = os.path.join(OUT, 'index.json'); raw = open(F, encoding='utf8').read(); ix = json.loads(raw)
    items = ix['categories']['street']['items']
    items['traffic_light'] = {'zh': '紅綠燈', **traffic_light().save('street', 'traffic_light')}
    print(items['traffic_light'])
    open(F, 'w', encoding='utf8').write(json.dumps(ix, ensure_ascii=False, indent=1 if '\n ' in raw else None) + ('\n' if raw.endswith('\n') else ''))
