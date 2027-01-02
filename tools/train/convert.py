"""The line of the scenery train (#1163): 民權西路 to 淡水, out of https://github.com/pondahai/train_sim (MIT, Copyright (c)
2025-2026 彭大海; map data in it © OpenStreetMap contributors, ODbL).

  git clone https://github.com/pondahai/train_sim <folder> && git -C <folder> checkout <commit of train.json>
  pip install numpy scipy pillow numba PyOpenGL pygame
  python3 tools/train/convert.py <folder> [out folder, src/resources/train]

Their own scene_parser.py reads the scene and their own vertex functions (web_export.OBJECT_SPECS) make the shapes; nothing
of the scene format is read here. Kept: the track, the stations, the viaducts and the walls of the tunnel. None of their
pictures or sounds; no signs, land, trees, houses or roads. From scene.txt itself only the lines train.json names (`lines`:
the way down into the ground south of 圓山 is written there). The segments are counted from `anchor`, and the places from
the station `origin`, so that a line made longer leaves the files it had as they were.
One thing is taken out: where a concrete slab lies on the ballast (both at one height on the viaduct before 淡水, dark
and light by turns in the game), the ballast under it is not drawn.
At the end tracks.py goes over the files: bed and rails of the tracks are laid by the game itself (#1282). After it stations.py gives the stations their materials and furniture (#1328).

line.json: the path, the stations, the platforms to stand on, where each tunnel has a roof (`mouths`), which material
each run of vertices has and the segments the shapes come in.
seg-<d>.bin.gz, one per segment of some SEGMENT chunks: per vertex int16 x, y, z (centimetres from the chunk's origin;
y above the flat land of the reference) and uint16 d (quarters of a metre along the line from the segment's `base`). The game
fetches the ones near (lib/scenery/trainSegments.ts) and adds the height of its own land at d.
"""
import bisect
import contextlib
import gzip
import io
import json
import math
import os
import subprocess
import sys

import numpy as np
from scipy.spatial import ConvexHull, cKDTree

import concrete
import stations as stations_of
import tracks

HERE = os.path.dirname(os.path.abspath(__file__))
WORLD = 20037508.34
CHUNK = 200.0
# chunks to a file: 1.4 km
SEGMENT = 7
# metres: spans of a tunnel closer than this are one tunnel
SAME = 50.0
NEAR = 120.0
PIECE = 20.0
# the track's ballast and a concrete slab this close in height are one face drawn twice: the slab stays
LAYERED = 0.15
# metres over the rail: a floor in this band is a platform
PLATFORM = (0.5, 1.6)
# metres: ballast is cut no finer to follow the edge of a slab
EDGE = 1.5
# metres: a piece longer than this near a slab is looked at in halves
LOOK = 4.0
# metres: how far a piece a slab covers in part is let down; more than LAYERED
SUNK = 0.2


def mercator(lat, lon):
    """MathUtils.degrees2meters of the game: x to the north, z to the east."""
    return math.log(math.tan((90 + lat) * math.pi / 360)) * WORLD / math.pi, lon * WORLD / 180


def shorten(triangles):
    """Triangles with no side over PIECE metres: the land under a long one is not flat."""
    todo, done = list(triangles), []
    while todo:
        t = todo.pop()
        sides = [np.linalg.norm(t[(k + 1) % 3] - t[k]) for k in range(3)]
        k = int(np.argmax(sides))
        if sides[k] <= PIECE:
            done.append(t)
            continue
        a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
        m = (a + b) / 2
        todo += [np.array([a, m, c]), np.array([m, b, c])]
    return np.concatenate(done)


def spans(found):
    """(from, to) pairs joined into one per tunnel: two tunnels are apart by more than SAME."""
    joined = []
    for a, b in sorted(found):
        if joined and a - joined[-1][1] <= SAME:
            joined[-1][1] = max(joined[-1][1], b)
        else:
            joined.append([a, b])
    return [[round(a, 1), round(b, 1)] for a, b in joined]


def under_slabs(ballast, slabs):
    """The ballast (lists of (vertices, d), three by three) without what a slab covers. Both are of the reference, at the
    same height on the viaduct before 淡水: drawn together they show dark and light by turns, and flicker from afar."""
    cell, grid = 8.0, {}
    for v, _ in slabs:
        for t in v.reshape(-1, 3, 3):
            x, z = t[:, 0], t[:, 2]
            for i in range(int(x.min() // cell), int(x.max() // cell) + 1):
                for j in range(int(z.min() // cell), int(z.max() // cell) + 1):
                    grid.setdefault((i, j), []).append(t)
    grid = {k: np.array(v) for k, v in grid.items()}

    def covered(p):
        t = grid.get((int(p[0] // cell), int(p[2] // cell)))
        if t is None:
            return False
        a, b, c = t[:, 0], t[:, 1], t[:, 2]
        ux, uz = b[:, 0] - a[:, 0], b[:, 2] - a[:, 2]
        vx, vz = c[:, 0] - a[:, 0], c[:, 2] - a[:, 2]
        den = ux * vz - vx * uz
        flat = np.abs(den) > 1e-6
        den = np.where(flat, den, 1)
        px, pz = p[0] - a[:, 0], p[2] - a[:, 2]
        s = (px * vz - vx * pz) / den
        r = (ux * pz - px * uz) / den
        y = a[:, 1] + s * (b[:, 1] - a[:, 1]) + r * (c[:, 1] - a[:, 1])
        return bool(np.any(flat & (s >= -1e-4) & (r >= -1e-4) & (s + r <= 1.0001) & (np.abs(y - p[1]) <= LAYERED)))

    def nearby(t):
        low, high = (t.min(axis=0) // cell).astype(int), (t.max(axis=0) // cell).astype(int)
        return any((i, j) in grid for i in range(low[0], high[0] + 1) for j in range(low[2], high[2] + 1))

    def cut(t, td):
        """What is left of one triangle: None when none of it is covered, so that it stays as it was"""
        centre = t.mean(axis=0)
        sides = [np.linalg.norm(t[(k + 1) % 3] - t[k]) for k in range(3)]
        k = int(np.argmax(sides))
        # a little inside the corners, so that a shared edge does not count
        hits = [covered(p) for p in [*(t * 0.97 + centre * 0.03), *((t + t[[1, 2, 0]]) / 2 * 0.97 + centre * 0.03), centre]]
        if all(hits):
            return []
        # a long piece can be covered where none of the seven points looks
        if sides[k] <= (EDGE if any(hits) else LOOK) or not any(hits) and not nearby(t):
            # covered in part: it goes down under the slab, so that the slab's own straight edge shows and no hole does
            return [(t - (0, SUNK, 0), td)] if any(hits) else None
        a, b, c = k, (k + 1) % 3, (k + 2) % 3
        m, md = (t[a] + t[b]) / 2, (td[a] + td[b]) / 2
        halves = [(np.array([t[a], m, t[c]]), np.array([td[a], md, td[c]])), (np.array([m, t[b], t[c]]), np.array([md, td[b], td[c]]))]
        left = [cut(*h) for h in halves]
        if all(l is None for l in left):
            return None
        return [piece for h, l in zip(halves, left) for piece in ([h] if l is None else l)]

    kept = []
    for v, d in ballast:
        left_v, left_d = [], []
        for i in range(0, len(v), 3):
            t, td = v[i:i + 3], d[i:i + 3]
            left = cut(t, td)
            for piece, along in [(t, td)] if left is None else left:
                left_v.append(piece)
                left_d.append(along)
        if left_v:
            kept.append((np.concatenate(left_v), np.concatenate(left_d)))
    return kept


def main(ref, out):
    with open(os.path.join(HERE, 'train.json'), encoding='utf-8') as f:
        rules = json.load(f)
    head = subprocess.run(['git', '-C', ref, 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
    dirty = subprocess.run(['git', '-C', ref, 'status', '--porcelain', '--untracked-files=no'], capture_output=True, text=True, check=True).stdout
    if head != rules['commit'] or dirty:
        sys.exit(f"the checkout has to be {rules['commit']} and unchanged, it is {head}")
    sys.path.insert(0, os.path.abspath(ref))
    sys.dont_write_bytecode = True
    with contextlib.redirect_stdout(io.StringIO()):
        import scene_parser
        import web_export
        scene = scene_parser.parse_scene_file(os.path.join(os.path.abspath(ref), rules['scene']), load_textures=False)
    # only the first route of the scene: the next one starts over at the far end of the city
    first = web_export._split_routes(scene.track)[0][1]
    start, end = rules['from'], min(rules['to'], first)
    stations = [s for s in web_export._export_stations(scene) if start <= s['distance'] <= end]

    # the line driven: the first route of the scene, sampled every 2 m
    samples, travelled = [], 0.0
    for segment in scene.track.segments:
        if travelled >= min(end, first - 0.01):
            break
        for offset in np.arange(0.0, segment.length, 2.0):
            if start <= travelled + offset <= end:
                p, _ = segment.get_position_orientation(offset)
                samples.append((travelled + offset, p[0], p[1], p[2]))
        travelled += segment.length
    samples = np.array(samples)

    origin_station = next(s for s in stations if s['name'] == rules['origin'])
    at = int(np.searchsorted(samples[:, 0], origin_station['distance']))
    lat0, lon0 = scene.world_to_latlon(samples[at, 1], samples[at, 3])
    ox, oz = mercator(lat0, lon0)
    scale = 1 / math.cos(math.radians(lat0))

    def local(wx, wz):
        """Their world to metres north and east of the origin, as the game's map has it."""
        x, z = mercator(*scene.world_to_latlon(wx, wz))
        return (x - ox) / scale, (z - oz) / scale

    path = np.array([(d, *local(x, z), y) for d, x, y, z in samples])
    tree = cKDTree(path[:, 1:3])

    def place(v):
        """(n, 3) of their world to (n, 3) of ours, the distance along the line of each and how far from it."""
        xz = np.array([local(x, z) for x, _, z in v])
        gap, i = tree.query(xz)
        return np.column_stack([xz[:, 0], v[:, 1], xz[:, 1]]), path[i, 0], gap

    anchor = rules['anchor']

    def chunk_of(d):
        return chunks.setdefault(int((d - anchor) // CHUNK), {'shapes': {}, 'lines': []})

    def rail_at(d):
        """Their height of the rail at d meters along the line."""
        return np.interp(d, path[:, 0], path[:, 3])

    materials = rules['materials']
    named = {name: i for i, m in enumerate(materials) for name in m['from']}
    plain = [m['key'] for m in materials].index('plain')
    chunks, counts, unmapped, platforms = {}, {}, {}, []
    slabs = []
    # of each tunnel of train.json: where its walls and its roof are found
    walls, roofs = [[] for _ in rules['tunnels']], [[] for _ in rules['tunnels']]

    for attr, world_vertices, file_index, _ in web_export.OBJECT_SPECS:
        for line_id, data in getattr(scene, attr):
            # a line of the scene itself has its number only, one of an imported file has the file before it
            source = str(line_id).rsplit(':', 1)[0]
            if isinstance(line_id, int):
                source = rules['scene']
                if not any(a <= line_id <= b for a, b in rules['lines'].get(source, [])):
                    continue
            elif source not in rules['files']:
                continue
            picture = os.path.splitext(os.path.basename(data[file_index] or ''))[0]
            only = rules['files'].get(source)
            if any(word in picture for word in rules['never']) or (only is not None and picture not in only):
                continue
            v = np.asarray(world_vertices(data), dtype=float)
            if not len(v) or len(v) % 3 or not np.isfinite(v).all():
                continue
            v = v[:, :3]
            centre = (v.min(axis=0) + v.max(axis=0)) / 2
            (c,), (cd,), (gap,) = place(centre[None])
            # past an end of the line everything is nearest that end: only what is close to it
            if gap > NEAR or (cd <= start + 1 or cd >= end - 1) and gap > 40:
                continue
            ours, d, gaps = place(v)
            # what lies low and far beside the line: the way to the yard of 北投, whose rails are not driven
            far = rules['far'].get(source)
            if far and gaps.mean() > far['gap'] and ours[:, 1].max() < far['under']:
                continue
            key = named.get(picture, plain)
            if picture not in named:
                unmapped[picture or '(none)'] = unmapped.get(picture or '(none)', 0) + 1
            counts[source] = counts.get(source, 0) + 1
            chunk = chunk_of(cd)
            chunk['shapes'].setdefault(key, []).append((ours, d))
            if picture in rules['slabs']:
                slabs.append((ours, d))
            if picture in rules['platforms']:
                over = ours[:, 1].max() - rail_at(cd)
                top = ours[ours[:, 1] > ours[:, 1].max() - 0.02][:, [0, 2]]
                top = np.unique(top.round(2), axis=0)
                # the floor beside the cars: not a concourse above it, nor a hall below
                if len(top) >= 3 and PLATFORM[0] <= over <= PLATFORM[1]:
                    hull = top[ConvexHull(top).vertices]
                    platforms.append({'d': round(float(cd), 1), 'y': round(float(ours[:, 1].max()), 2), 'corners': hull.round(2).tolist()})
            for tunnel, found, roof in zip(rules['tunnels'], walls, roofs):
                if source == tunnel['file'] and picture in tunnel['pictures'] and gap < 8:
                    found.append((float(d.min()), float(d.max())))
                    for t, td in zip(ours.reshape(-1, 3, 3), d.reshape(-1, 3)):
                        if np.min(t[:, 1] - rail_at(td)) > tunnel['roof']:
                            roof.append((float(td.min()), float(td.max())))

    # the track itself, both directions: ballast triangles and the rails as line pieces
    ballast = [m['key'] for m in materials].index('ballast')
    pieces = 0
    for segment in scene.track.segments:
        if not segment.ballast_vertices:
            segment._generate_render_vertices()
        if not segment.points:
            continue
        middle = np.asarray(segment.points[len(segment.points) // 2], dtype=float)
        if place(middle[None])[2][0] > 20 and place(np.asarray(segment.points, dtype=float))[2].min() > 20:
            continue
        kept = False
        if segment.ballast_vertices:
            v = shorten(np.array(segment.ballast_vertices, dtype=float).reshape(-1, 3, 3))
            for tri in range(0, len(v), 96):
                ours, d, gap = place(v[tri:tri + 96])
                if gap.mean() < 25 and start <= d.mean() < end:
                    chunk_of(d.mean())['shapes'].setdefault(ballast, []).append((ours, d))
                    kept = True
        for strip in (segment.rail_left_vertices, segment.rail_right_vertices):
            if not strip:
                continue
            p = np.array(strip, dtype=float).reshape(-1, 3)
            p = np.concatenate([p[:1], *[np.linspace(a, b, int(math.ceil(np.linalg.norm(b - a) / PIECE)) + 1)[1:] for a, b in zip(p[:-1], p[1:])]])
            ours, d, gap = place(p)
            for i in range(len(p) - 1):
                if gap[i] < 25 and gap[i + 1] < 25:
                    chunk_of(d[i])['lines'].append((ours[i:i + 2], d[i:i + 2]))
                    kept = True
        pieces += kept

    for chunk in chunks.values():
        if ballast in chunk['shapes']:
            chunk['shapes'][ballast] = under_slabs(chunk['shapes'][ballast], slabs)
            if not chunk['shapes'][ballast]:
                del chunk['shapes'][ballast]

    # one tunnel of train.json is one of the line; `fromStart`: it has no mouth where the line begins
    tunnels, mouths = [], []
    for tunnel, found, roof in zip(rules['tunnels'], walls, roofs):
        if not found or not roof:
            sys.exit(f"no walls or roof of the tunnel of {tunnel['file']}")
        low = start if tunnel.get('fromStart') else min(a for a, _ in found)
        tunnels.append([round(low, 1), round(max(b for _, b in found), 1)])
        covered = spans(roof)
        mouths.append([round(float(start), 1) if tunnel.get('fromStart') else covered[0][0], covered[-1][1]])

    numbers = sorted(chunks)
    # SEGMENT chunks to a file; south of the last of `cuts` the files are cut where train.json says, so that the two
    # stations with much to fetch do not come with each other's neighbours
    def group_of(number):
        low = anchor + number * CHUNK
        return (0, bisect.bisect_right(rules['cuts'], low)) if low < rules['cuts'][-1] else (1, number // SEGMENT)

    groups_of = [[n for n in numbers if group_of(n) == key] for key in sorted({group_of(n) for n in numbers})]
    # a short tail goes with the one before it
    if len(groups_of) > 1 and len(groups_of[-1]) < SEGMENT / 2:
        groups_of[-2:] = [groups_of[-2] + groups_of[-1]]

    segments, files, vertices = [], {}, 0

    for group in groups_of:
        base = math.floor(min(float(d.min()) for n in group for parts in [*chunks[n]['shapes'].values(), chunks[n]['lines']] for _, d in parts))
        blob, listed, count = io.BytesIO(), [], 0

        def write(parts, origin):
            nonlocal count
            p = np.concatenate([a for a, _ in parts]) - origin
            d = np.concatenate([b for _, b in parts])
            q = np.round(p * 100)
            assert np.abs(q).max() < 32000, 'a shape reaches too far from its chunk'
            along = np.round((d - base) * 4)
            assert 0 <= along.min() and along.max() <= 0xffff, 'a segment is too long for its distances'
            rows = np.zeros((len(p), 4), dtype='<i2')
            rows[:, :3] = q
            rows[:, 3] = along.astype('<u2').view('<i2')
            blob.write(rows.tobytes())
            first, count = count, count + len(rows)
            return first, len(rows)

        for number in group:
            chunk = chunks[number]
            i = int(np.abs(path[:, 0] - (anchor + (number + 0.5) * CHUNK)).argmin())
            origin = np.array([round(float(path[i, 1])), 0.0, round(float(path[i, 2]))])
            drawn = [[key, *write(chunk['shapes'][key], origin)] for key in sorted(chunk['shapes'])]
            lines = list(write(chunk['lines'], origin)) if chunk['lines'] else None
            listed.append({'x': origin[0], 'z': origin[2], 'from': anchor + number * CHUNK, 'groups': drawn, 'lines': lines})

        name = f"seg-{max(start, int(anchor + group[0] * CHUNK))}.bin.gz"
        files[name] = gzip.compress(blob.getvalue(), 9, mtime=0)
        vertices += count
        segments.append({
            'file': name, 'from': max(start, anchor + group[0] * CHUNK), 'to': min(end, anchor + (group[-1] + 1) * CHUNK), 'base': base,
            'vertices': count, 'chunks': listed,
        })

    # every third sample, in step with `anchor`, and both ends
    first_step = int(np.searchsorted(path[:, 0], anchor)) % 3
    step = sorted({0, len(path) - 1, *range(first_step, len(path), 3)})
    meta = {
        'source': {'repo': rules['repo'], 'commit': head, 'licence': 'MIT, Copyright (c) 2025-2026 彭大海', 'map': '© OpenStreetMap contributors (ODbL)'},
        'origin': {'lat': round(lat0, 8), 'lon': round(lon0, 8)},
        'from': start,
        'to': end,
        'trackLength': round(float(path[-1, 0] - path[0, 0]), 1),
        'trackSegments': pieces,
        'vertices': vertices,
        'objects': dict(sorted(counts.items())),
        'plain': dict(sorted(unmapped.items())),
        'stations': stations,
        'tunnels': tunnels,
        # from the one mouth to the other, under the roof
        'mouths': mouths,
        # d, metres north, metres east, metres above their flat land
        'path': [[round(float(path[i, 0]), 1), round(float(path[i, 1]), 2), round(float(path[i, 2]), 2), round(float(path[i, 3]), 2)] for i in step],
        'platforms': sorted(platforms, key=lambda p: p['d']),
        'materials': [{k: v for k, v in m.items() if k != 'from'} for m in materials],
        'segments': segments,
    }
    os.makedirs(out, exist_ok=True)
    with open(os.path.join(out, 'line.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    for old in os.listdir(out):
        if old.endswith('.bin.gz'):
            os.remove(os.path.join(out, old))
    for name, data in files.items():
        with open(os.path.join(out, name), 'wb') as f:
            f.write(data)
    print(json.dumps({k: meta[k] for k in ('trackLength', 'trackSegments', 'vertices', 'objects', 'plain', 'stations', 'tunnels')}, ensure_ascii=False))
    print('platforms', len(platforms), 'json', os.path.getsize(os.path.join(out, 'line.json')), {n: len(d) for n, d in files.items()})
    # the bed and the rails, out of the files just written
    tracks.lay(out)
    # what the stations are made of, and their furniture
    stations_of.lay(out)
    # and what is concrete without the reference saying so
    concrete.pour(out)


if __name__ == '__main__':
    if len(sys.argv) not in (2, 3):
        sys.exit(__doc__)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) == 3 else os.path.join(HERE, '../../src/resources/train'))
