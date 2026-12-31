"""Temporary (#1081), removed before the merge: compares the cut of main with the cut of this branch for a few harbours,
and looks at the walls of all of Taiwan to check the reach of seawalls.py."""
import gzip, json, math, sqlite3, struct, subprocess, sys
from collections import Counter

import seawalls

src = open('tools/map/try.py').read()
exec(src[src.index('def fields(data):'):src.index("if sys.argv[1] == 'write':")])


def tiles(path):
    query = 'select zoom_level, tile_column, tile_row, tile_data from tiles'
    return {(z, x, y): gzip.decompress(d) for z, x, y, d in sqlite3.connect(path).execute(query)}


def length(points):
    east = seawalls.METERS_PER_DEGREE * math.cos(math.radians(points[0][1]))
    return sum(math.hypot((b[0] - a[0]) * east, (b[1] - a[1]) * seawalls.METERS_PER_DEGREE) for a, b in zip(points, points[1:]))


def harbour(name):
    base, new = tiles(f'base-{name}.mbtiles'), tiles(f'new-{name}.mbtiles')
    lines, different, old_count = {}, Counter(), Counter()
    for key in sorted(set(base) | set(new)):
        def old_features(data):
            return Counter((layer, json.dumps(tags, sort_keys=True), kind, bytes(geometry))
                           for layer, tags, kind, geometry in features(data) if layer != 'seaBarrier')
        a, b = old_features(base.get(key, b'')), old_features(new.get(key, b''))
        for feature in (a - b) + (b - a):
            different[(key[0], feature[0])] += 1
        if key[0] == 16:
            old_count.update(f[0] for f in a.elements() if f[0] == 'harbour')
        for layer, tags, kind, _ in features(new.get(key, b'')):
            if layer == 'seaBarrier':
                lines.setdefault((tags['type'], {2: 'line', 3: 'area'}[kind]), set()).add(tags['osmId'])
    ways = {}
    import osmium
    for way in osmium.FileProcessor(f'{name}.osm.pbf').with_locations():
        if way.is_way():
            points = [(n.lon, n.lat) for n in way.nodes if n.location.valid()]
            if len(points) > 1:
                ways[way.id] = points
    size = lambda path: __import__('os').path.getsize(path)
    print(f'## {name}')
    for (kind, shape), ids in sorted(lines.items()):
        print(f'{kind} {shape}: {len(ids)} ways, {sum(length(ways[i]) for i in ids if i in ways):.0f} m')
    print(f'harbour features at zoom 16: {old_count["harbour"]}; other layers that differ: {dict(different) or "none"}')
    a, b = size(f'out/base-{name}.pmtiles'), size(f'out/{name}.pmtiles')
    print(f'pmtiles: {a} -> {b} bytes ({(b - a) / a:+.3%})')


def taiwan():
    subprocess.run(['osmium', 'tags-filter', 'taiwan-latest.osm.pbf', 'w/waterway=river', 'w/man_made=breakwater,groyne',
                    '-o', 'extra-ways.osm.pbf', '--overwrite'], check=True)
    coastlines, walls = seawalls.read('shore.osm.pbf')
    coast = seawalls.Coast(coastlines)
    import osmium
    rivers, drawn = [], Counter()
    drawn_length = Counter()
    for way in osmium.FileProcessor('extra-ways.osm.pbf').with_locations():
        if not way.is_way():
            continue
        points = [(n.lon, n.lat) for n in way.nodes if n.location.valid()]
        if len(points) < 2:
            continue
        if way.tags.get('waterway') == 'river':
            rivers.append(points)
        if way.tags.get('man_made') in ('breakwater', 'groyne'):
            shape = 'closed' if way.is_closed() else 'open'
            drawn[(way.tags.get('man_made'), shape)] += 1
            drawn_length[(way.tags.get('man_made'), shape)] += length(points)
    river = seawalls.Coast(rivers)
    print('## all of Taiwan')
    for key, count in sorted(drawn.items()):
        print(f'{key[0]} {key[1]}: {count} ways, {drawn_length[key] / 1000:.1f} km')
    print(f'coastline ways {len(coastlines)}, wall candidates {len(walls)}')
    shares = {}
    for reach in (25, 40, 60, 100, 150, 250):
        for way, kind, points in walls:
            shares[(way, reach)] = seawalls.near_sea_share(points, coast, reach)
        chosen = [(way, kind, points) for way, kind, points in walls if shares[(way, reach)] >= seawalls.NEAR_SEA_SHARE]
        by_river = [w for w in chosen if seawalls.near_sea_share(w[2], river, 150) >= 0.5]
        for name in seawalls.NEAR_SEA_METERS:
            own = [w for w in chosen if w[1] == name]
            print(f'reach {reach:3} m {name:15} {len(own):5} ways {sum(length(w[2]) for w in own) / 1000:7.1f} km, '
                  f'along a river too: {sum(w[1] == name for w in by_river)}')
    chosen = [(way, kind, points) for way, kind, points in walls if seawalls.is_sea_wall(points, kind, coast)]
    print('chosen with a river within 150 m:')
    for way, kind, points in sorted(chosen, key=lambda w: -length(w[2])):
        if seawalls.near_sea_share(points, river, 150) >= 0.5:
            print(f'  {way} {kind} {length(points):.0f} m at {points[0][1]:.4f},{points[0][0]:.4f}')


if __name__ == '__main__':
    for argument in sys.argv[1:]:
        taiwan() if argument == 'taiwan' else harbour(argument)
