"""Landmarks beside the line (#1356) out of https://github.com/pondahai/train_sim (MIT, Copyright (c) 2025-2026 彭大海; map data
in it © OpenStreetMap contributors, ODbL).

  GIT_LFS_SKIP_SMUDGE=1 git clone https://github.com/pondahai/train_sim <folder> && git -C <folder> checkout <commit of train.json>
  pip install numpy scipy pillow numba PyOpenGL pygame shapely
  python3 tools/train/landmarks.py <folder> [out folder, src/resources/landmarks] [--any]     --any takes another commit, to try it

Their scene_parser.py reads the scene, with the place and the turn of every file in it, and the vertex functions of their
renderer.py make the shapes: neither the format nor a place is written here. Which files, and what their pictures become, is in
landmarks.json; one more landmark is one more line there. Nothing of their pictures is taken: a picture is a material of the
game or a plain color, a palette is colors of ours by the place in it, and a card (a thin box that only carries a picture with
holes) is cut out as `card` says. What landmarks.json does not know is drawn plain and said at the end.

index.json, which the game always has: where each is, how far off it is seen, which ways of the map give way, and its decks.
  decks: [half a width, lanes one way, the other way, meters of sidewalk on each side, then x, z, y of each bend]
  outline: rings [x, z, x, z, ...] around all of it, holes as well: what of the map is in there gives way (`clear` of landmarks.json: meters around it)
  anchors: where it stands on the ground [x, z]. Meters north and east of the origin; y over the land of the reference
<name>.bin.gz: the shapes. Uint32 length of the JSON that follows, the JSON, then int32 (centimetres), little endian: all x, all y, all z, each
less the one before it, three vertices to a triangle. JSON: `vertices` and `groups`, each [material or "", how many vertices are seen from afar,
runs of [color, vertices]].
"""
import contextlib
import gzip
import io
import json
import math
import os
import subprocess
import sys

import numpy as np
import shapely

HERE = os.path.dirname(os.path.abspath(__file__))
WORLD = 20037508.34
PLAIN = '#bdb9b0'
# metres: a box no thicker than this carries a picture
CARD = 0.05
# metres: ends of decks closer than this are one, and a deck that ends lower over the land than `LAND` stands on it
JOINT = 1.2
LAND = 0.25
# metres: two decks over each other that differ by less are one road, and how much the narrower one goes below the other
LAYERED = 0.4
LOWER = 0.05
# metres: openings narrower than twice this, and square metres: yards smaller than this, are part of an outline
GAP = 1
HOLE = 60
# metres: how far an outline may be from what it goes around
SMOOTH = 0.8


def mercator(lat, lon):
    """MathUtils.degrees2meters of the game: x to the north, z to the east."""
    return math.log(math.tan((90 + lat) * math.pi / 360)) * WORLD / math.pi, lon * WORLD / 180


def ears(ring):
    """Triangles of a simple outline, by cutting off its corners."""
    cross = lambda a, b, c: (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    points = [tuple(p) for p in ring]
    if sum(a[0] * b[1] - a[1] * b[0] for a, b in zip(points, points[1:] + points[:1])) < 0:
        points.reverse()
    done = []
    while len(points) > 3:
        for i, b in enumerate(points):
            a, c = points[i - 1], points[(i + 1) % len(points)]
            if cross(a, b, c) > 1e-9 and not any(
                    p not in (a, b, c) and min(cross(a, b, p), cross(b, c, p), cross(c, a, p)) >= 0 for p in points):
                done.append((a, b, c))
                del points[i]
                break
        else:
            sys.exit('an outline of landmarks.json crosses itself')
    return done + [tuple(points)]


def outline_of(triangles, clear):
    """Rings around what triangles (n, 3, [x, z]) cover from above, `clear` meters away from it."""
    flat = shapely.polygons(triangles)
    whole = shapely.unary_union(flat[shapely.area(flat) > 1e-4])
    # rails and posts that nearly touch are one; no bends that nobody sees
    whole = whole.buffer(clear + GAP, join_style='mitre').buffer(-GAP, join_style='mitre').simplify(SMOOTH)
    rings = [ring for part in getattr(whole, 'geoms', [whole]) for ring in (part.exterior, *(hole for hole in part.interiors if shapely.Polygon(hole).area > HOLE))]
    return [[round(float(c), 1) for point in ring.coords[:-1] for c in point] for ring in rings]


def cut_out(card, wide, high):
    """The triangles of a card, 0..1 across and up."""
    if 'outline' in card:
        return ears(card['outline'])
    if 'star' in card:
        spikes, inner = card['star']
        ring = [(0.5 + 0.5 * r * math.sin(a), 0.5 + 0.5 * r * math.cos(a))
                for k in range(spikes * 2) for a, r in [(k * math.pi / spikes, 1 if k % 2 == 0 else inner)]]
        return [((0.5, 0.5), a, b) for a, b in zip(ring, ring[1:] + ring[:1])]
    bars = card['bars']
    half_u, half_v = bars['wide'] / 2 / wide, bars['wide'] / 2 / high
    boxes = [(0, v - half_v, 1, v + half_v) for v in bars['across']]
    # `up`: so many of them, `every`: one in so many meters
    count = bars['up'] if 'up' in bars else max(2, round(wide / bars['every']) + 1)
    boxes += [(u - half_u, bars['across'][0], u + half_u, bars['across'][-1]) for u in np.linspace(half_u, 1 - half_u, count)]
    return [t for a, b, c, d in boxes for t in (((a, b), (c, b), (c, d)), ((a, b), (c, d), (a, d)))]


def main(ref, out, any_commit):
    with open(os.path.join(HERE, 'landmarks.json'), encoding='utf-8') as f:
        rules = json.load(f)
    with open(os.path.join(HERE, 'train.json'), encoding='utf-8') as f:
        pinned = json.load(f)
    head = subprocess.run(['git', '-C', ref, 'rev-parse', 'HEAD'], capture_output=True, text=True, check=True).stdout.strip()
    dirty = subprocess.run(['git', '-C', ref, 'status', '--porcelain', '--untracked-files=no'], capture_output=True, text=True, check=True).stdout
    if dirty or head != pinned['commit'] and not any_commit:
        sys.exit(f"the checkout has to be {pinned['commit']} and unchanged, it is {head}")
    sys.path.insert(0, os.path.abspath(ref))
    sys.dont_write_bytecode = True
    with contextlib.redirect_stdout(io.StringIO()):
        import renderer
        import scene_parser
        scene = scene_parser.parse_scene_file(os.path.join(os.path.abspath(ref), rules['scene']), load_textures=False)

    # of each kind: what makes its vertices, and where its picture and the place on it stand in the data
    kinds = {'building': (scene.buildings, renderer.building_world_vertices, 16, 10), 'cylinder': (scene.cylinders, renderer.cylinder_world_vertices, 15, 9),
             'sphere': (scene.spheres, renderer.sphere_world_vertices, 15, 9), 'flexroof': (scene.flexroofs, renderer.flexroof_world_vertices, 16, None)}
    wanted = {name for landmark in rules['landmarks'] for name in landmark['files']}
    objects, other = {name: [] for name in wanted}, {}
    for attr, listed in vars(scene).items():
        for entry in listed if isinstance(listed, list) else []:
            if isinstance(entry, tuple) and len(entry) == 2 and isinstance(entry[1], tuple):
                source = str(entry[0]).rsplit(':', 1)[0]
                if source in wanted:
                    kind = entry[1][0]
                    if kind in kinds:
                        objects[source].append((kind, entry[1]))
                    else:
                        other[f'{source}: {attr}'] = other.get(f'{source}: {attr}', 0) + 1

    def look_of(picture):
        return next((rules['pictures'][k] for k in sorted(rules['pictures'], key=len, reverse=True) if picture.startswith(k)), None)

    def swatch_of(look, uv):
        n = look['across']
        return int(uv[0] * n) + n * int((1 - uv[1]) * n)

    unknown, listed, report = {}, [], {}
    os.makedirs(out, exist_ok=True)
    for old in os.listdir(out):
        if old.endswith('.bin.gz'):
            os.remove(os.path.join(out, old))

    for landmark in rules['landmarks']:
        decks_of, leave = landmark.get('decks', {}), landmark.get('leave', [])
        shapes, segments, counts = [], [], {}
        for source in landmark['files']:
            if not objects[source]:
                sys.exit(f'{source} is not in the scene')
            for kind, data in objects[source]:
                _, vertices_of, file_at, uv_at = kinds[kind]
                picture = os.path.splitext(os.path.basename(data[file_at] or ''))[0]
                # a color of a palette alone: its name and the place of it
                look = look_of(picture) or {}
                swatch = swatch_of(look, data[uv_at:uv_at + 2]) if 'swatches' in look else None
                if picture in leave or f'{picture} {swatch}' in leave:
                    continue
                v = np.asarray(vertices_of(data), dtype=float)[:, :3]
                if not len(v) or len(v) % 3 or not np.isfinite(v).all():
                    continue
                shapes.append((kind, data, picture, v, data[uv_at:uv_at + 2] if uv_at else (0, 0)))
        land = landmark['ground'].get('y')
        if land is None:
            land = min(v[:, 1].min() for _, _, _, v, _ in shapes) + landmark['ground']['over']

        everything = np.concatenate([v for _, _, _, v, _ in shapes])
        middle = (everything.min(axis=0) + everything.max(axis=0)) / 2
        lat0, lon0 = scene.world_to_latlon(middle[0], middle[2])
        ox, oz = mercator(lat0, lon0)
        scale = 1 / math.cos(math.radians(lat0))
        # their world is flat and so is a landmark: the corners say how it lies on the map
        corners = [(middle[0] + a, middle[2] + b) for a, b in ((0, 0), (100, 0), (0, 100))]
        at = [[(m - o) / scale for m, o in zip(mercator(*scene.world_to_latlon(*c)), (ox, oz))] for c in corners]
        turn = np.array([np.subtract(at[1], at[0]) / 100, np.subtract(at[2], at[0]) / 100])

        def place(v):
            """(n, 3) of their world to meters north, over their land, east of the origin."""
            xz = (v[:, [0, 2]] - middle[[0, 2]]) @ turn + at[0]
            return np.column_stack([xz[:, 0], v[:, 1] - land, xz[:, 1]])

        groups = {}
        for kind, data, picture, v, uv in shapes:
            deck = decks_of.get(picture)
            ours = place(v).reshape(-1, 3, 3)
            # the map of the game counts the other way round: so that the front of a triangle stays its front
            if np.linalg.det(turn) < 0:
                ours = ours[:, [0, 2, 1]]
            if deck:
                normal = np.cross(ours[:, 1] - ours[:, 0], ours[:, 2] - ours[:, 0])
                flat = np.abs(normal[:, 1]) > 0.8 * np.linalg.norm(normal, axis=1)
                top = flat & (ours[:, :, 1].mean(axis=1) > ours[:, :, 1].mean())
                # on the ground the map has that road already
                if ours[top][:, :, 1].max() < LAND / 2:
                    continue
                c = np.unique(ours[top].reshape(-1, 3).round(4), axis=0)
                if len(c) != 4:
                    sys.exit(f'a deck of {picture} is no box')
                across = min(range(1, 4), key=lambda i: abs(np.linalg.norm(c[i] - c[0]) - data[7]))
                a = (c[0] + c[across]) / 2
                b = sum(c[i] for i in range(1, 4) if i != across) / 2
                segments.append((a, b, data[7] / 2, picture))
                # the game lays the road on it
                ours = ours[~top]
            counts[picture] = counts.get(picture, 0) + 1
            look = {'key': 'concrete'} if deck else look_of(picture)
            if look is None:
                unknown[picture or '(none)'] = unknown.get(picture or '(none)', 0) + 1
                look = {'color': PLAIN}
            color = look.get('color', '#ffffff')
            if 'swatches' in look:
                color = look['swatches'][swatch_of(look, uv)]
            sizes = sorted(data[7:10] if kind == 'building' else [data[7] * 2, data[7] * 2, data[8]] if kind == 'cylinder' else np.ptp(v, axis=0))
            if 'card' in look and kind == 'building' and min(data[7:9]) <= CARD:
                # from the box as it lies in itself to where it stands
                box = np.asarray(kinds[kind][1]((data[0], 0., 0., 0., 0., 0., 0., *data[7:])), dtype=float)[:, :3]
                # with no turn at all their parser may still turn it half round: both are the same card
                fit, *_ = np.linalg.lstsq(np.column_stack([box, np.ones(len(box))]), place(v), rcond=None)
                low, high = box.min(axis=0), box.max(axis=0)
                # thin from front to back, or from side to side
                along, thin = (0, 2) if data[8] <= CARD else (2, 0)
                points = np.ones((0, 4))
                for t in cut_out(look['card'], high[along] - low[along], data[9]):
                    corners = np.ones((3, 4))
                    corners[:, [along, 1]] = low[[along, 1]] + np.array(t) * (high - low)[[along, 1]]
                    corners[:, thin] = (low[thin] + high[thin]) / 2
                    points = np.concatenate([points, corners])
                ours = (points @ fit).reshape(-1, 3, 3)
                sizes = [sizes[0], *([0.1, 0.1] if 'bars' in look['card'] else sizes[1:])]
            is_small = sizes[1] < rules['small']
            groups.setdefault(look.get('key', ''), {}).setdefault((is_small, color), []).append(ours)

        # the decks: chains of boxes, one behind the other
        chains = []
        for a, b, half, picture in segments:
            last = chains[-1] if chains else None
            if last and last['half'] == half and last['picture'] == picture:
                end = last['points'][-1]
                if len(last['points']) == 2 and min(np.linalg.norm(last['points'][0] - p) for p in (a, b)) < JOINT:
                    last['points'].reverse()
                    end = last['points'][-1]
                if np.linalg.norm(end - b) < JOINT:
                    a, b = b, a
                if np.linalg.norm(end - a) < JOINT:
                    last['points'][-1] = (end + a) / 2
                    last['points'].append(b)
                    continue
            chains.append({'half': half, 'picture': picture, 'points': [a, b]})
        # where a ramp leaves a road both lie at one height: the narrower one a little lower, or they would flicker
        for i, chain in enumerate(chains):
            for j, wider in enumerate(chains):
                if (-wider['half'], j) >= (-chain['half'], i):
                    continue
                for p in chain['points']:
                    for a, b in zip(wider['points'], wider['points'][1:]):
                        way, off = (b - a)[[0, 2]], (p - a)[[0, 2]]
                        t = min(1, max(0, off @ way / (way @ way)))
                        top = a[1] + (b[1] - a[1]) * t
                        if np.linalg.norm(off - way * t) < wider['half'] + chain['half'] and -LAYERED < p[1] - top < LAYERED:
                            p[1] = min(p[1], top - LOWER)
        anchors, decks = [], []
        for chain in chains:
            deck = decks_of[chain['picture']]
            walk = next((w for least, w in deck['walk'] if chain['half'] * 2 >= least), 0)
            decks.append([chain['half'], *deck['lanes'], walk, *(round(float(p), 2) for x, y, z in chain['points'] for p in (x, z, y))])
            anchors += [[round(float(x), 1), round(float(z), 1)] for x, y, z in (chain['points'][0], chain['points'][-1]) if y < LAND]

        columns, groups_out = [], []
        for key in sorted(groups):
            runs, far = [], 0
            for small, color in sorted(groups[key]):
                triangles = np.concatenate(groups[key][(small, color)])
                columns.append(triangles.reshape(-1, 3))
                runs.append([color, len(triangles) * 3])
                far += 0 if small else len(triangles) * 3
            groups_out.append([key, far, runs])
        v = np.round(np.concatenate(columns) * 100).astype('<i4')
        header = json.dumps({'vertices': len(v), 'groups': groups_out}, separators=(',', ':')).encode()
        header += b' ' * (-len(header) % 4)
        body = b''.join(np.diff(v[:, k], prepend=0).astype('<i4').tobytes() for k in range(3))
        packed = gzip.compress(np.array([len(header)], dtype='<u4').tobytes() + header + body, 9, mtime=0)
        with open(os.path.join(out, f"{landmark['name']}.bin.gz"), 'wb') as f:
            f.write(packed)
        flat = v[:, [0, 2]] / 100
        entry = {
            'name': landmark['name'], 'lat': round(lat0, 8), 'lon': round(lon0, 8), 'reach': math.ceil(float(np.hypot(flat[:, 0], flat[:, 1]).max())),
            'within': landmark['within'], 'near': landmark['near'],
        }
        if landmark.get('solid'):
            entry['solid'] = True
        if 'clear' in landmark:
            entry['outline'] = outline_of(np.concatenate([part for group in groups.values() for listed_parts in group.values() for part in listed_parts])[:, :, [0, 2]], landmark['clear'])
        if 'smooth' in landmark:
            entry['smooth'] = landmark['smooth']
        if decks:
            entry.update(ways=landmark['ways'], anchors=anchors, decks=decks)
        listed.append(entry)
        report[landmark['name']] = {'objects': counts, 'vertices': len(v), 'from afar': sum(g[1] for g in groups_out), 'bytes': len(packed),
                                    'decks': len(decks), 'anchors': len(anchors), 'low': round(float(v[:, 1].min()) / 100, 2), 'high': round(float(v[:, 1].max()) / 100, 2)}

    index = {
        'source': {'repo': pinned['repo'], 'commit': head, 'licence': 'MIT, Copyright (c) 2025-2026 彭大海', 'map': '© OpenStreetMap contributors (ODbL)'},
        'materials': rules['materials'], 'landmarks': listed,
    }
    with open(os.path.join(out, 'index.json'), 'w', encoding='utf-8') as f:
        json.dump(index, f, ensure_ascii=False, separators=(',', ':'))
        f.write('\n')
    print(json.dumps(report, ensure_ascii=False, indent=1))
    print('index.json', os.path.getsize(os.path.join(out, 'index.json')), 'bytes. Pictures not in landmarks.json:', unknown or 'none', '. Other kinds of shapes, left out:', other or 'none')


if __name__ == '__main__':
    words = [w for w in sys.argv[1:] if w != '--any']
    if len(words) not in (1, 2):
        sys.exit(__doc__)
    main(words[0], words[1] if len(words) == 2 else os.path.join(HERE, '../../src/resources/landmarks'), '--any' in sys.argv)
