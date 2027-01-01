"""The stations of the scenery train (#1328): out of what convert.py and tracks.py wrote, which face gets which material of a
station, and where its furniture stands.

  python3 tools/train/stations.py [folder convert.py wrote, src/resources/train]     needs numpy and scipy

convert.py calls it at its end, after tracks.py. Like tracks.py it works on their files only, nothing of the reference is read or
run, and only once on the same files: to change something here, take them as tracks.py left them (from git: `src/resources/train`
of 3e6a3db6) and run it again. All numbers are in `stations` of train.json, heights in meters over the platform.

The stations of the reference are boxes and cylinders, one after the other, so each can be told by its material, size and height:
- `faces`: the first rule a face meets gives it another material: what looks down from a roof is its ceiling, what looks up from a
  platform its floor. What meets none stays as it was.
- `band`: the walls of tiles are cut where the row with the red band begins and ends.
- `windows`: a hole for a window in the walls of tiles, in the middle between two columns. The reference has them in its pictures
  only, which are not taken, so where they are is worked out here.
- `gates`, `benches`, `boards`, `beams`: the box that stands for one is taken out, and where it stood goes into line.json, for the
  game to put a model of the library there. Stations without such boxes get none.

line.json: `fittings`, of each [what, d, x, y, z, and where its other end is: x, z]. x and z are meters north and east of the line's
origin, y as in `path`; the passengers' side is on the right of the way from the one end to the other.
"""
import gzip
import json
import math
import os
import sys

import numpy as np
from scipy.sparse import coo_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import ConvexHull, QhullError, cKDTree

from tracks import unpack

HERE = os.path.dirname(os.path.abspath(__file__))


def bodies(t):
    """The triangles (n, 3, 3) as lists of those that hang together"""
    _, corner = np.unique(np.round(t.reshape(-1, 3), 2), axis=0, return_inverse=True)
    corner = corner.reshape(-1, 3)
    n = corner.max() + 1
    a, b = np.concatenate([corner[:, [0, 1]], corner[:, [1, 2]]]).T
    label = connected_components(coo_matrix((np.ones(len(a)), (a, b)), (n, n)), directed=False)[1][corner[:, 0]]
    order = np.argsort(label, kind='stable')
    return np.split(order, np.flatnonzero(np.diff(label[order])) + 1)


class Body:
    """One box or cylinder: its long side, seen from above, and its size"""

    def __init__(self, key, t, d, of):
        self.key, self.t, self.d, self.of = key, t, d, of
        v = t.reshape(-1, 3)
        flat = v[:, [0, 2]]
        self.low, self.high = float(v[:, 1].min()), float(v[:, 1].max())
        self.along = float(d.mean())
        try:
            hull = flat[ConvexHull(flat).vertices]
            sides = np.roll(hull, -1, axis=0) - hull
            sides = sides[np.linalg.norm(sides, axis=1) > 0.02]
        except QhullError:
            hull, sides = flat, np.array([flat[np.argmax(np.linalg.norm(flat - flat[0], axis=1))] - flat[0]])
        best = None
        for side in sides / np.maximum(np.linalg.norm(sides, axis=1), 1e-9)[:, None]:
            across = np.array([-side[1], side[0]])
            u, w = hull @ side, hull @ across
            size = (np.ptp(u), np.ptp(w))
            if best is None or size[0] * size[1] < best[0]:
                best = (size[0] * size[1], size, side, across, (u.min() + u.max()) / 2, (w.min() + w.max()) / 2)
        _, size, way, across, u, w = best
        if size[1] > size[0]:
            size, way, across, u, w = size[::-1], across, -way, w, -u
        self.long, self.wide, self.way, self.across = float(size[0]), float(size[1]), way, across
        self.middle = way * u + across * w

    @property
    def tall(self):
        return self.high - self.low

    def ends(self):
        return self.middle - self.way * self.long / 2, self.middle + self.way * self.long / 2

    def has(self, points, more=0.0):
        """Which of the points (n, 2) lie within it, seen from above"""
        off = np.atleast_2d(points) - self.middle
        return (np.abs(off @ self.way) <= self.long / 2 + more) & (np.abs(off @ self.across) <= self.wide / 2 + more)


def fits(body, rule, floor):
    """Is a body of the material, size and height a rule asks for"""
    sizes = {'long': body.long, 'wide': body.wide, 'tall': body.tall, 'low': body.low - floor, 'high': body.high - floor}
    return body.key in rule['from'] and all(low <= sizes[k] <= high for k, (low, high) in rule.get('size', {}).items())


def cut(t, d, height):
    """Triangles cut along a level: none of what comes out reaches over it from below"""
    out, out_d = [], []
    for v, along in zip(t, d):
        over = v[:, 1] - height
        if (over <= 0.005).all() or (over >= -0.005).all():
            out.append(v)
            out_d.append(along)
            continue
        ring, ring_d = [], []
        for k in range(3):
            j = (k + 1) % 3
            ring.append(v[k])
            ring_d.append(along[k])
            if over[k] * over[j] < 0:
                share = over[k] / (over[k] - over[j])
                ring.append(v[k] + (v[j] - v[k]) * share)
                ring_d.append(along[k] + (along[j] - along[k]) * share)
        for sign in (1, -1):
            keep = [i for i in range(len(ring)) if (ring[i][1] - height) * sign >= -1e-6]
            for k in range(1, len(keep) - 1):
                three = [keep[0], keep[k], keep[k + 1]]
                out.append(np.array([ring[i] for i in three]))
                out_d.append(np.array([ring_d[i] for i in three]))
    return np.array(out).reshape(-1, 3, 3), np.array(out_d).reshape(-1, 3)


def pierce(body, places, rule, floor):
    """A wall (one box) with holes of eight sides: `places` in meters from its middle along its way"""
    half, cell = rule['wide'] / 2, rule['wide'] / 2 + 0.2
    corner = half * math.tan(math.pi / 8)
    middle = floor + rule['up']
    ring = [(corner, half), (half, corner), (half, -corner), (corner, -half), (-corner, -half), (-half, -corner), (-half, corner), (-corner, half)]
    square = [(corner, cell), (cell, corner), (cell, -corner), (corner, -cell), (-corner, -cell), (-cell, -corner), (-cell, corner), (-corner, cell)]
    faces = []

    def quad(a, b, c, e):
        faces.extend([(a, b, c), (a, c, e)])

    edges = [-body.long / 2, *(u for p in places for u in (p - cell, p + cell)), body.long / 2]
    for side in (-body.wide / 2, body.wide / 2):
        def at(u, y):
            return (u, y, side)
        for a, b in zip(edges[:-1:2], edges[1::2]):
            quad(at(a, body.low), at(b, body.low), at(b, body.high), at(a, body.high))
        for p in places:
            quad(at(p - cell, body.low), at(p + cell, body.low), at(p + cell, middle - cell), at(p - cell, middle - cell))
            quad(at(p - cell, middle + cell), at(p + cell, middle + cell), at(p + cell, body.high), at(p - cell, body.high))
            for k in range(8):
                j = (k + 1) % 8
                quad(*(at(p + u, middle + y) for u, y in (ring[k], square[k], square[j], ring[j])))
            for sx in (-1, 1):
                for sy in (-1, 1):
                    faces.append((at(p + sx * corner, middle + sy * cell), at(p + sx * cell, middle + sy * cell), at(p + sx * cell, middle + sy * corner)))
    w = body.wide / 2
    for p in places:
        for k in range(8):
            (u, y), (s, z) = ring[k], ring[(k + 1) % 8]
            quad((p + u, middle + y, -w), (p + s, middle + z, -w), (p + s, middle + z, w), (p + u, middle + y, w))
    for y in (body.low, body.high):
        quad((-body.long / 2, y, -w), (body.long / 2, y, -w), (body.long / 2, y, w), (-body.long / 2, y, w))
    for u in (-body.long / 2, body.long / 2):
        quad((u, body.low, -w), (u, body.high, -w), (u, body.high, w), (u, body.low, w))

    local = np.array(faces)
    flat = body.middle + local[..., :1] * body.way + local[..., 2:] * body.across
    t = np.stack([flat[..., 0], local[..., 1], flat[..., 1]], axis=-1)
    # d goes evenly from the one end to the other
    v, along = body.t.reshape(-1, 3), body.d.reshape(-1)
    slope, start = np.polyfit((v[:, [0, 2]] - body.middle) @ body.way, along, 1)
    return t, start + slope * local[..., 0]


def lay(folder):
    with open(os.path.join(HERE, 'train.json'), encoding='utf-8') as f:
        rules = json.load(f)
    rule = rules['stations']
    with open(os.path.join(folder, 'line.json'), encoding='utf-8') as f:
        line = json.load(f)
    if 'fittings' in line:
        sys.exit('the stations are done already: take the files as tracks.py wrote them')
    materials = [m['key'] for m in rules['materials']]
    old = [m['key'] for m in line['materials']]
    path = np.array(line['path'])

    shapes, tracks = [], {}
    for segment in line['segments']:
        with open(os.path.join(folder, segment['file']), 'rb') as f:
            rows = np.frombuffer(gzip.decompress(f.read()), '<i2').reshape(-1, 4)
        for chunk in segment['chunks']:
            groups = {}
            for key, first, count in chunk['groups']:
                v, d = unpack(rows, first, count, chunk, segment)
                groups[old[key]] = [(v.reshape(-1, 3, 3), d.reshape(-1, 3))]
            shapes.append((segment, chunk, groups))
            tracks[chunk['from']] = [(run, rows[run[1]:run[1] + run[2]]) for run in chunk['tracks']]

    fittings, told = [], []
    for station in line['stations']:
        here = station['distance']
        rail = float(np.interp(here, path[:, 0], path[:, 3]))
        tops = [p['y'] for p in line['platforms'] if abs(p['d'] - here) < rule['reach'] and 0.5 < p['y'] - rail < 1.6]
        floor = float(np.median(tops))
        # everything of the station, one by one
        found = []
        for number, (_, chunk, groups) in enumerate(shapes):
            if chunk['from'] > here + rule['reach'] + 200 or chunk['from'] + 200 < here - rule['reach'] - 200:
                continue
            for key, parts in list(groups.items()):
                if key not in rule['looks_at']:
                    continue
                rest = []
                for t, d in parts:
                    near = np.abs(d.mean(axis=1) - here) < rule['reach'] + 150
                    beside = cKDTree(path[:, 1:3]).query(t.mean(axis=1)[:, [0, 2]])[0] < rule['beside']
                    for of in bodies(t):
                        if near[of].all() and beside[of].any() and abs(float(d[of].mean()) - here) < rule['reach']:
                            found.append(Body(key, t[of], d[of], number))
                        else:
                            rest.append((t[of], d[of]))
                groups[key] = rest
        count = {}
        gone = set()
        platforms = [b for b in found if b.key == 'platform' and abs(b.high - floor) < 0.1]

        def is_on(points, more=0.0):
            return any(p.has(points, more).any() for p in platforms)

        def add(what, d, a, y, b):
            fittings.append([what, round(float(d), 1), *(round(float(c), 2) for c in (a[0], y, a[1], b[0], b[1]))])
            count[what] = count.get(what, 0) + 1

        def face(a, b, passengers):
            """The two ends, so that `passengers` (north, east) lies to the right"""
            way = b - a
            return (a, b) if np.array([-way[1], way[0]]) @ passengers > 0 else (b, a)

        # the doors along the edge: their glass
        for b in found:
            if fits(b, rule['gates'], floor):
                edge = [s for s in (1, -1) if is_on(b.middle + b.across * s * rule['gates']['edge'])]
                if len(edge) != 1:
                    continue
                gone.add(id(b))
                add('gate', b.along, *(lambda e: (e[0], floor, e[1]))(face(*b.ends(), b.across * edge[0])))

        # benches: the seat, and whatever stands within it
        seats = [b for b in found if fits(b, rule['benches'], floor) and is_on(b.middle)]
        for b in seats:
            for other in found:
                if other is b or other.key not in rule['benches']['with'] or other.high > floor + 1.1 or other.low < floor - 0.05 or other.long > b.long + 0.1:
                    continue
                if b.has(other.middle, 0.1)[0]:
                    gone.add(id(other))
            gone.add(id(b))
            n = max(1, round(b.long / rule['benches']['model']))
            a, e = b.middle - b.way * rule['benches']['model'] * n / 2, b.middle + b.way * rule['benches']['model'] * n / 2
            if b.wide > rule['benches']['double']:
                sides = [(s, rule['benches']['deep']) for s in (1, -1)]
            else:
                # away from the one behind it, or else towards the nearer edge
                beside = [o for o in seats if o is not b and np.linalg.norm(o.middle - b.middle) < 1.6]
                away = (b.middle - beside[0].middle) @ b.across if beside else -1
                sides = [(1 if away > 0 else -1, 0)]
            for s, off in sides:
                move = b.across * s * off
                for k in range(n):
                    p, q = a + (e - a) * k / n + move, a + (e - a) * (k + 1) / n + move
                    add('bench', b.along, *(lambda f: (f[0], floor, f[1]))(face(p, q, b.across * s)))

        # boards: two thin posts, whatever hung between them was a picture
        posts = [b for b in found if fits(b, rule['boards'], floor) and is_on(b.middle)]
        while posts:
            b = posts.pop()
            pair = [o for o in posts if rule['boards']['apart'][0] < np.linalg.norm(o.middle - b.middle) < rule['boards']['apart'][1]]
            if not pair:
                continue
            o = min(pair, key=lambda o: np.linalg.norm(o.middle - b.middle))
            posts.remove(o)
            gone |= {id(b), id(o)}
            # the empty plate between them
            between = (b.middle + o.middle) / 2
            gone |= {id(p) for p in found if p.key in rule['boards']['from'] and p.wide < 0.2 and 1 < p.long < 2.6 and
                     np.linalg.norm(p.middle - between) < 0.3 and floor + 0.5 < p.low and p.high < floor + 3.2}
            add('board', b.along, b.middle, floor, o.middle)

        for b in found:
            if fits(b, rule['beams'], floor) and is_on(np.array([b.middle, *(b.middle + b.way * b.long * s for s in (-0.3, 0.3))]), rule['beams']['beside']):
                gone.add(id(b))
                add('beam', b.along, *(lambda e: (e[0], b.high - rule['beams']['model'], e[1]))(b.ends()))

        # windows in the walls of tiles, between the columns
        columns = [b for b in found if fits(b, rule['windows']['columns'], floor)]
        for b in [b for b in found if fits(b, rule['windows']['walls'], floor) and len(b.t) == 12 and id(b) not in gone]:
            row = sorted({round(float((c.middle - b.middle) @ b.way), 1) for c in columns if abs((c.middle - b.middle) @ b.across) < rule['windows']['near']})
            places = [(p + q) / 2 for p, q in zip(row[:-1], row[1:]) if rule['windows']['apart'][0] < q - p < rule['windows']['apart'][1]]
            places = [p for p in places if abs(p) < b.long / 2 - 1.2]
            # nothing may stand before it, as a lift does
            places = [p for p in places if not any(
                o is not b and id(o) not in gone and o.key in rule['windows']['blocked'] and o.low < floor + 1.4 and o.high > floor + 2.6 and
                o.long < 12 and o.has(b.middle + b.way * p, 1.0)[0] for o in found)]
            if not places:
                continue
            b.t, b.d = pierce(b, places, rule['windows'], floor)
            for p in places:
                m = b.middle + b.way * p
                add('window', np.interp(p, [-b.long / 2, b.long / 2], [b.d.min(), b.d.max()]), m - b.way * 0.6,
                    floor + rule['windows']['up'] - rule['windows']['model'] / 2, m + b.way * 0.6)

        for b in found:
            if id(b) in gone:
                continue
            groups = shapes[b.of][2]
            t, d = b.t, b.d
            band = rule['band']
            if b.key in band['from'] and b.low < floor + band['high'] and b.high > floor + 0.5:
                for level in (band['low'], band['high']):
                    t, d = cut(t, d, floor + level)
            n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
            area = np.linalg.norm(n, axis=1)
            n /= np.maximum(area, 1e-9)[:, None]
            # boxes: which way is out is told by their middle, not by how their corners run
            centre = (b.t.reshape(-1, 3).min(axis=0) + b.t.reshape(-1, 3).max(axis=0)) / 2
            if len(b.t) >= 8:
                n *= np.where(((t.mean(axis=1) - centre) * n).sum(axis=1) < 0, -1, 1)[:, None]
            looks = np.where(n[:, 1] > 0.6, 'up', np.where(n[:, 1] < -0.6, 'down', 'side'))
            heights = t[:, :, 1].mean(axis=1) - floor
            to = np.array([b.key] * len(t), dtype=object)
            taken = np.zeros(len(t), bool)
            for r in rule['faces']:
                if fits(b, r, floor):
                    here_too = ~taken & np.isin(looks, r.get('looks', ['up', 'down', 'side']))
                    to[here_too] = r['to']
                    taken |= here_too
            if b.key in band['from']:
                row = (looks == 'side') & (heights > band['low']) & (heights < band['high']) & (b.high > floor + 0.5)
                to[row] = band['to']
            for key in set(to):
                groups.setdefault(key, []).append((t[to == key], d[to == key]))
                told.append((station['name'], key, float(area[to == key].sum() / 2)))
        print(station['name'], count)

    vertices = 0
    for segment in line['segments']:
        blob, count = [], 0
        for owner, chunk, groups in shapes:
            if owner is not segment:
                continue
            listed = []
            for key in sorted(groups, key=materials.index):
                parts = [p for p in groups[key] if len(p[0])]
                if not parts:
                    continue
                v = np.concatenate([t for t, _ in parts]).reshape(-1, 3)
                d = np.concatenate([a for _, a in parts]).reshape(-1)
                q = np.round((v - (chunk['x'], 0, chunk['z'])) * 100)
                assert np.abs(q).max() < 32000
                along = np.round((d - segment['base']) * 4)
                assert 0 <= along.min() and along.max() <= 0xffff
                blob.append(np.column_stack([q.astype('<i2'), along.astype('<u2').view('<i2')]).astype('<i2').tobytes())
                listed.append([materials.index(key), count, len(q)])
                count += len(q)
            chunk['groups'] = listed
            chunk['tracks'] = []
            for run, rows in tracks[chunk['from']]:
                blob.append(rows.tobytes())
                chunk['tracks'].append([run[0], count, *run[2:]])
                count += len(rows)
        segment['vertices'] = count
        vertices += count
        with open(os.path.join(folder, segment['file']), 'wb') as f:
            f.write(gzip.compress(b''.join(blob), 9, mtime=0))

    line['vertices'] = vertices
    line['materials'] = [{k: v for k, v in m.items() if k != 'from'} for m in rules['materials']]
    line['fittings'] = sorted(fittings, key=lambda f: (f[1], f[0]))
    with open(os.path.join(folder, 'line.json'), 'w', encoding='utf-8') as f:
        json.dump(line, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    # what has no picture yet, for somebody to look at
    bare = {m['key'] for m in rules['materials'] if not m.get('texture') and not m.get('surface')}
    for name in [s['name'] for s in line['stations']]:
        left = {}
        for station, key, area in told:
            if station == name and key in bare:
                left[key] = left.get(key, 0) + area
        print(name, 'one color:', {k: round(v) for k, v in sorted(left.items(), key=lambda x: -x[1]) if v >= 1})
    print('vertices', vertices, 'fittings', len(fittings), 'files', sum(os.path.getsize(os.path.join(folder, s['file'])) for s in line['segments']))


if __name__ == '__main__':
    lay(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '../../src/resources/train'))
