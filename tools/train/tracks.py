"""The tracks of the scenery train (#1282): out of what convert.py wrote, the bed under the rails is taken away and the middle of
each track is written in its place, so that the game can lay its own bed with sleepers and fastenings, and rails with a height.

  python3 tools/train/tracks.py [folder convert.py wrote, src/resources/train]     needs numpy and scipy

convert.py calls it at its end. It works on convert.py's files only, nothing of the reference is read or run, and only once on
the same files: to change something here, take them as convert.py left them (from git: `src/resources/train` of 389d2c69 is the
pinned commit of the reference) and run it again.

- The reference has both rails as lines. The left ones, half a gauge to the right, are the middle of their track. They are joined
  end to end, whichever piece or file they were in, and only the points that a curve needs stay.
- Over switches it has no lines, only the plates of the ways across: their middles become tracks too.
- The reference's thin plate under the rails (`plate` of train.json) goes; what it lay on sinks by `sink`, for the land bends under it.
- A track is `slab` or `sleepers` by what its plate was made of.
- The walls of the viaducts (`parapet`) become a material of their own.

line.json: `tracks` of a chunk in the place of `lines`, of each run [what it lies on, its first row, how many, meters from the
beginning of its track, lower than the others by `cross` or 0]. A row is x, y, z of the middle between the heads of the rails, and d.
"""
import gzip
import json
import math
import os
import sys

import numpy as np
from scipy.spatial import cKDTree

HERE = os.path.dirname(os.path.abspath(__file__))
# meters between the places at which a track is looked at
STEP = 1.0
# meters two ends of rail lie apart at most that are one rail: they were rounded to centimeters
JOIN = 0.06


def read(folder):
    with open(os.path.join(folder, 'line.json'), encoding='utf-8') as f:
        line = json.load(f)
    rows = {}
    for segment in line['segments']:
        with open(os.path.join(folder, segment['file']), 'rb') as f:
            rows[segment['file']] = np.frombuffer(gzip.decompress(f.read()), '<i2').reshape(-1, 4)
    return line, rows


def unpack(rows, first, count, chunk, segment):
    """(n, 3) meters from the line's origin and d of each"""
    part = rows[first:first + count]
    return part[:, :3] / 100 + (chunk['x'], 0, chunk['z']), segment['base'] + part[:, 3].astype('<u2') / 4


def right_of(way):
    """To the right of a way (north, east)"""
    return np.column_stack([-way[:, 1], way[:, 0]])


def find_middles(pieces, along, gauge):
    """Of the pieces of rail (n, 2, 3) the left ones, moved into the middle of their track"""
    way = (pieces[:, 1] - pieces[:, 0])[:, [0, 2]]
    length = np.linalg.norm(way, axis=1)
    keep = length > 0.02
    pieces, along, way, length = pieces[keep], along[keep], way[keep], length[keep]
    way = way / length[:, None]
    # every rail as points half a meter apart, to find the one beside
    points, of = [], []
    for i, (a, b) in enumerate(pieces):
        n = math.ceil(length[i] / 0.5) + 1
        points.append(np.linspace(a, b, n))
        of.append(np.full(n, i))
    points, of = np.concatenate(points), np.concatenate(of)
    tree = cKDTree(points[:, [0, 2]])
    beside = pieces.mean(axis=1)[:, [0, 2]] + right_of(way) * gauge
    left = np.zeros(len(pieces), bool)
    for i, near in enumerate(tree.query_ball_point(beside, 0.4)):
        for j in {of[k] for k in near}:
            if j != i and way[i] @ way[j] > 0.998:
                off = (beside[i] - pieces[j, 0][[0, 2]]) @ np.array([-way[j][1], way[j][0]])
                left[i] |= abs(off) < 0.07 and abs(pieces[j].mean(axis=0)[1] - pieces[i].mean(axis=0)[1]) < 0.3
    return pieces[left], along[left]


def join(pieces, along, apart=JOIN):
    """Pieces end to end: a list of (points, d)"""
    starts = cKDTree(pieces[:, 0])
    way = pieces[:, 1] - pieces[:, 0]
    way /= np.linalg.norm(way, axis=1)[:, None]
    following, taken = {}, set()
    for i in range(len(pieces)):
        options = [(-(way[i] @ way[j]), j) for j in starts.query_ball_point(pieces[i, 1], apart) if j != i and way[i] @ way[j] > 0.99]
        for _, j in sorted(options):
            if j not in taken:
                following[i] = j
                taken.add(j)
                break
    chains = []
    for i in range(len(pieces)):
        if i in taken:
            continue
        points, d = [pieces[i, 0]], [along[i, 0]]
        while i is not None:
            points.append(pieces[i, 1])
            d.append(along[i, 1])
            i = following.get(i)
        chains.append((np.array(points), np.array(d)))
    return chains


def to_middle(points, d, half):
    """The left rail (or the middle itself, `half` 0), sampled every STEP meters, moved `half` a gauge to the right. What is
    rounded is smoothed away"""
    far = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(points, axis=0), axis=1))])
    keep = np.concatenate([[True], np.diff(far) > 1e-6])
    far, points, d = far[keep], points[keep], d[keep]
    at = np.linspace(0, far[-1], max(2, int(round(far[-1] / STEP)) + 1))
    p = np.column_stack([np.interp(at, far, points[:, k]) for k in range(3)])
    d = np.interp(at, far, d)
    n = min(3, (len(p) - 1) // 2)
    smooth = p.copy()
    for i in range(1, len(p) - 1):
        k = min(n, i, len(p) - 1 - i)
        smooth[i] = p[i - k:i + k + 1].mean(axis=0)
    way = np.gradient(smooth[:, [0, 2]], axis=0)
    way /= np.linalg.norm(way, axis=1)[:, None]
    smooth[:, [0, 2]] += right_of(way) * half
    return smooth, d, at


def find_crossings(triangles, d, middle, rule):
    """The ways over a switch: the reference has their plates, but no lines of rail. As pieces (n, 2, 3) along the middle of
    each plate no track runs on yet, at the height of its rails, and d"""
    tree, width = cKDTree(middle), rule['plate']['wide']
    found, along = [], []
    for t, td in zip(triangles, d):
        if t[:, 1].max() - t[:, 1].min() > 0.05:
            continue
        gap, near = tree.query(t.mean(axis=0))
        over = t.mean(axis=0)[1] - middle[near, 1]
        # the upper face of a plate, beside a track
        if gap > 14 or not -0.045 < over < 0.01:
            continue
        for k in range(3):
            a, b, c = t[k], t[(k + 1) % 3], t[(k + 2) % 3]
            across = b - a
            if abs(np.linalg.norm(across) - width) > 0.12:
                continue
            m = (a + b) / 2
            # the corner opposite is beside the one end or the other
            other = min((c - across / 2, c + across / 2), key=lambda q: abs((q - m) @ across))
            way = other - m
            length = np.linalg.norm(way)
            if length < 0.3 or abs(way @ across) > 0.2 * length * width:
                continue
            ahead = middle[min(near + 1, len(middle) - 1)] - middle[max(near - 1, 0)]
            ends, far = (m, other), (td[k], td[(k + 2) % 3])
            if way @ ahead < 0:
                ends, far = ends[::-1], far[::-1]
            off = (m + other) / 2
            off = off - middle[tree.query(off)[1]]
            beside = abs(off[0] * ahead[2] - off[2] * ahead[0]) / np.hypot(ahead[0], ahead[2])
            if abs(way @ ahead) < 0.8 * length * np.linalg.norm(ahead) or beside < 0.25:
                continue
            found.append(ends)
            along.append(far)
            break
    if not found:
        return np.zeros((0, 2, 3)), np.zeros((0, 2))
    found, along = np.array(found), np.array(along)
    # both triangles of a face say the same
    _, once = np.unique(found.mean(axis=1).round(1), axis=0, return_index=True)
    found = found[np.sort(once)] + (0, rule['plate']['under'], 0)
    return found, along[np.sort(once)]


def thin(points, most, apart):
    """The numbers of the points a line needs to stay within `most` meters of all of them (Douglas-Peucker), `apart` at most"""
    kept, todo = {0, len(points) - 1}, [(0, len(points) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        way = points[b] - points[a]
        length = np.linalg.norm(way)
        rest = points[a + 1:b] - points[a]
        gap = np.linalg.norm(rest - np.outer(rest @ way / length ** 2, way), axis=1)
        k = a + 1 + int(gap.argmax())
        if gap.max() <= most:
            if length <= apart:
                continue
            k = (a + b) // 2
        kept.add(k)
        todo += [(a, k), (k, b)]
    return sorted(kept)


def cover(triangles, p, low, high):
    """Which triangle (or -1) is the highest at p between `low` and `high` meters from it"""
    a, b, c = triangles[:, 0], triangles[:, 1], triangles[:, 2]
    ux, uz, vx, vz = b[:, 0] - a[:, 0], b[:, 2] - a[:, 2], c[:, 0] - a[:, 0], c[:, 2] - a[:, 2]
    den = ux * vz - vx * uz
    flat = np.abs(den) > 1e-6
    den = np.where(flat, den, 1)
    px, pz = p[0] - a[:, 0], p[2] - a[:, 2]
    s, r = (px * vz - vx * pz) / den, (ux * pz - px * uz) / den
    y = a[:, 1] + s * (b[:, 1] - a[:, 1]) + r * (c[:, 1] - a[:, 1]) - p[1]
    y = np.where(flat & (s >= -1e-3) & (r >= -1e-3) & (s + r <= 1.001) & (y > low) & (y < high), y, -np.inf)
    return int(y.argmax()) if len(y) and y.max() > -np.inf else -1


def lay(folder):
    with open(os.path.join(HERE, 'train.json'), encoding='utf-8') as f:
        rules = json.load(f)
    rule = rules['tracks']
    line, files = read(folder)
    if any('tracks' in chunk for s in line['segments'] for chunk in s['chunks']):
        sys.exit('the tracks are laid already: take the files as convert.py wrote them')

    materials = [m['key'] for m in rules['materials']]
    old = [m['key'] for m in line['materials']]
    beds = {'concrete': 'slab', 'ballast': 'sleepers'}
    parapet = materials.index('parapet')

    shapes, pieces, distances = [], [], []
    for segment in line['segments']:
        rows = files[segment['file']]
        for chunk in segment['chunks']:
            groups = {}
            for key, first, count in chunk['groups']:
                v, d = unpack(rows, first, count, chunk, segment)
                groups[materials.index(old[key])] = (v.reshape(-1, 3, 3), d.reshape(-1, 3))
            shapes.append((segment, chunk, groups))
            if chunk['lines']:
                v, d = unpack(rows, *chunk['lines'], chunk, segment)
                pieces.append(v.reshape(-1, 2, 3))
                distances.append(d.reshape(-1, 2))

    left, left_d = find_middles(np.concatenate(pieces), np.concatenate(distances), rule['gauge'])
    chains = [to_middle(*chain, rule['gauge'] / 2) for chain in join(left, left_d)]
    chains = sorted((c for c in chains if c[2][-1] >= rule['least']), key=lambda c: -c[2][-1])
    middle = np.concatenate([p for p, _, _ in chains])
    plates = [groups[materials.index(key)] for _, _, groups in shapes for key in beds if materials.index(key) in groups]
    ways, ways_d = find_crossings(np.concatenate([t for t, _ in plates]), np.concatenate([d for _, d in plates]), middle, rule)
    crossings = [to_middle(*chain, 0) for chain in join(ways, ways_d, 0.25)]
    crossings = sorted((c for c in crossings if c[2][-1] >= rule['least']), key=lambda c: -c[2][-1])
    print('switches', [(round(float(d[0])), round(float(at[-1]))) for _, d, at in crossings])
    chains += crossings
    middle = np.concatenate([p for p, _, _ in chains])
    # with their heights: one track goes over another at 北投
    tree = cKDTree(middle)

    def beside(points):
        """Meters from the nearest track, seen from above, and over the heads of its rails"""
        near = tree.query(points.reshape(-1, 3))[1].reshape(points.shape[:-1])
        gap = points - middle[near]
        return np.hypot(gap[..., 0], gap[..., 2]), gap[..., 1]

    # what each track lies on, before the plate is gone
    floors = {bed: [] for bed in beds.values()}
    for _, _, groups in shapes:
        for key, bed in beds.items():
            if materials.index(key) in groups:
                floors[bed].append(groups[materials.index(key)][0])
    floors = {bed: np.concatenate(t) for bed, t in floors.items()}
    names = list(floors)
    all_floors = np.concatenate([floors[n] for n in names])
    first_of = np.cumsum([0] + [len(floors[n]) for n in names])
    centres = all_floors.mean(axis=1)[:, [0, 2]]
    floor_tree = cKDTree(centres)
    reach = 25.0

    def bed_at(p):
        near = np.array(floor_tree.query_ball_point(p[[0, 2]], reach))
        # the rail on the left, not the middle: a joint of two triangles may run there
        k = cover(all_floors[near], p, -0.3, 0.05) if len(near) else -1
        return 0 if k < 0 else int(np.searchsorted(first_of, near[k], side='right') - 1)

    runs, done = [], None
    for points, d, at in chains:
        kinds = np.array([bed_at(p + (0.03, 0, 0.02)) for p in points[::4]]).repeat(4)[:len(points)]
        # a single odd one is a gap between two plates
        half = 6
        kinds = np.array([np.bincount(kinds[max(0, i - half):i + half + 1]).argmax() for i in range(len(kinds))])
        # where it runs over one laid before it lies lower, or both would flicker
        low = np.zeros(len(points), bool) if done is None else done.query(points[:, [0, 2]])[0] < rule['width']
        done = cKDTree(np.concatenate([points[:, [0, 2]]] + ([] if done is None else [done.data])))
        number = np.floor((d - rules['anchor']) / 200).astype(int)
        change = [0, *(np.flatnonzero((np.diff(kinds) != 0) | (np.diff(number) != 0) | (np.diff(low.astype(int)) != 0)) + 1), len(points) - 1]
        for a, b in zip(change[:-1], change[1:]):
            if b <= a:
                continue
            kept = [a + k for k in thin(points[a:b + 1], rule['bend'], rule['apart'])]
            runs.append((int(number[a]), names[kinds[a]], points[kept], d[kept], float(at[a]), rule['cross'] if low[a] else 0))

    removed, walls, vertices = 0, 0, 0
    numbers = {round((chunk['from'] - rules['anchor']) / 200): chunk['from'] for _, chunk, _ in shapes}
    placed = 0
    for segment in line['segments']:
        blob, count = [], 0
        base = segment['base']

        def write(points, d, chunk):
            nonlocal count
            q = np.round((points.reshape(-1, 3) - (chunk['x'], 0, chunk['z'])) * 100)
            assert np.abs(q).max() < 32000
            along = np.round((d.reshape(-1) - base) * 4)
            assert 0 <= along.min() and along.max() <= 0xffff
            rows = np.column_stack([q.astype('<i2'), along.astype('<u2').view('<i2')]).astype('<i2')
            blob.append(rows.tobytes())
            first, count = count, count + len(rows)
            return first, len(rows)

        for owner, chunk, groups in shapes:
            if owner is not segment:
                continue
            for key in beds:
                number = materials.index(key)
                if number not in groups:
                    continue
                t, d = groups[number]
                gap, over = beside(t)
                # the plate: thin, as wide as the sleepers are long; at a switch in larger pieces
                plate = ((gap < rule['plate']['reach']) & (over > rule['plate']['low']) & (over < rule['plate']['high'])).all(axis=1) & \
                    (beside(t.mean(axis=1))[0] < rule['plate']['half'])
                removed += int(plate.sum())
                # what it lay on
                t = t.copy()
                floor = (gap < rule['floor']['half']) & (over > rule['floor']['low']) & (over < rule['floor']['high'])
                t[:, :, 1] -= np.where(floor, rule['sink'], 0)
                n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0])
                n /= np.maximum(np.linalg.norm(n, axis=1), 1e-9)[:, None]
                tall = t[:, :, 1].max(axis=1) - t[:, :, 1].min(axis=1)
                top = over.max(axis=1)
                wall = (key == 'concrete') & ~plate & (np.abs(n[:, 1]) < 0.05) & (gap.min(axis=1) < rule['parapet']['reach']) & \
                    (tall > rule['parapet']['tall'][0]) & (tall < rule['parapet']['tall'][1]) & \
                    (top > rule['parapet']['top'][0]) & (top < rule['parapet']['top'][1])
                walls += int(wall.sum())
                groups[number] = (t[~plate & ~wall], d[~plate & ~wall])
                if wall.any():
                    groups[parapet] = (t[wall], d[wall])
            chunk['groups'] = [[key, *write(*groups[key], chunk)] for key in sorted(groups) if len(groups[key][0])]
            del chunk['lines']
            chunk['tracks'] = []
            for number, bed, points, d, at, low in runs:
                if numbers.get(number) == chunk['from']:
                    chunk['tracks'].append([bed, *write(points, d, chunk), round(at, 2), low])
                    placed += 1
        segment['vertices'] = count
        vertices += count
        with open(os.path.join(folder, segment['file']), 'wb') as f:
            f.write(gzip.compress(b''.join(blob), 9, mtime=0))
    if placed != len(runs):
        sys.exit(f'{len(runs) - placed} runs of track lie in no chunk')

    line['vertices'] = vertices
    line['materials'] = [{k: v for k, v in m.items() if k != 'from'} for m in rules['materials']]
    with open(os.path.join(folder, 'line.json'), 'w', encoding='utf-8') as f:
        json.dump(line, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    total = {n: round(sum(float(np.linalg.norm(np.diff(r[2], axis=0), axis=1).sum()) for r in runs if r[1] == n)) for n in names}
    print('tracks', len(chains), 'longest', [round(float(c[2][-1])) for c in chains[:4]], 'meters', total, 'runs', len(runs), 'rows', sum(len(r[2]) for r in runs))
    print('rails', sum(len(p) for p in pieces), 'left', len(left), 'plate triangles gone', removed, 'parapet triangles', walls, 'vertices', vertices)


if __name__ == '__main__':
    lay(sys.argv[1] if len(sys.argv) > 1 else os.path.join(HERE, '../../src/resources/train'))
