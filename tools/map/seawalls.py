"""Which dikes, retaining walls, embankments and groynes stand by the sea (#1081). The tile profile sees one way at a time
and cannot tell a sea wall from a river bank, so this looks first and leaves it a list (run by .github/workflows/map.yml).
  python3 tools/map/seawalls.py <ways.osm(.pbf)> <out.txt>     writes the ids of those ways, one a line; needs osmium"""
import math, sys

# A way of these stands by the sea when at least NEAR_SEA_SHARE of its length is this near the coastline, in meters.
# By the whole way: a river dike that only reaches the coast with its end stays out. A groyne reaches out into the sea, so
# it may be further off; inland ones are of rivers, some of them whole river dikes under this tag
NEAR_SEA_METERS = {'dyke': 100, 'embankment': 100, 'retaining_wall': 40, 'groyne': 500}
NEAR_SEA_SHARE = 0.5
# The coastline runs up into river mouths: a wall with that share of its length this near the middle of a river is its bank
NEAR_RIVER_METERS = 150
SAMPLE_METERS = 10          # how often the length of a way is looked at
CELL_DEGREES = 0.002        # of the search grid, about 200 m
METERS_PER_DEGREE = 111320


def kind_of(tags):
    """The kind of wall these tags ask about, or None"""
    if tags.get('man_made') in ('dyke', 'embankment', 'groyne'):
        return tags.get('man_made')
    if tags.get('barrier') == 'retaining_wall':
        return 'retaining_wall'
    return None


class Lines:
    """Segments of the coastline or of rivers, each (lon, lat) to (lon, lat), findable by place"""

    def __init__(self, lines):
        self.cells = {}
        for points in lines:
            for a, b in zip(points, points[1:]):
                for x in range(cell(min(a[0], b[0])), cell(max(a[0], b[0])) + 1):
                    for y in range(cell(min(a[1], b[1])), cell(max(a[1], b[1])) + 1):
                        self.cells.setdefault((x, y), []).append((a, b))

    def is_near(self, point, meters):
        east = METERS_PER_DEGREE * math.cos(math.radians(point[1]))
        cx, cy = cell(point[0]), cell(point[1])
        around = math.ceil(meters / (CELL_DEGREES * east))    # cells to look at on each side
        for x in range(cx - around, cx + around + 1):
            for y in range(cy - around, cy + around + 1):
                for a, b in self.cells.get((x, y), ()):
                    ax, ay = (a[0] - point[0]) * east, (a[1] - point[1]) * METERS_PER_DEGREE
                    dx, dy = (b[0] - a[0]) * east, (b[1] - a[1]) * METERS_PER_DEGREE
                    along = max(0.0, min(1.0, -(ax * dx + ay * dy) / (dx * dx + dy * dy))) if dx or dy else 0.0
                    if math.hypot(ax + dx * along, ay + dy * along) <= meters:
                        return True
        return False


def cell(degrees):
    return math.floor(degrees / CELL_DEGREES)


def samples(points):
    """Points about SAMPLE_METERS apart along the line, each in the middle of its stretch"""
    for a, b in zip(points, points[1:]):
        east = METERS_PER_DEGREE * math.cos(math.radians(a[1]))
        length = math.hypot((b[0] - a[0]) * east, (b[1] - a[1]) * METERS_PER_DEGREE)
        count = max(1, math.ceil(length / SAMPLE_METERS))
        for i in range(count):
            t = (i + 0.5) / count
            yield (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t), length / count


def near_share(points, lines, meters):
    """How much of the length of the line is that near one of the lines, 0 to 1"""
    near = total = 0.0
    for point, length in samples(points):
        total += length
        near += length if lines.is_near(point, meters) else 0.0
    return near / total if total else 0.0


def is_sea_wall(points, kind, coast, rivers):
    return (near_share(points, coast, NEAR_SEA_METERS[kind]) >= NEAR_SEA_SHARE and
            near_share(points, rivers, NEAR_RIVER_METERS) < NEAR_SEA_SHARE)


def read(path):
    """(coastlines, rivers, walls) of an OpenStreetMap file; a wall is (id, kind, points)"""
    import osmium
    coastlines, rivers, walls = [], [], []
    for way in osmium.FileProcessor(path).with_locations():
        if not way.is_way():
            continue
        coastline, river, kind = way.tags.get('natural') == 'coastline', way.tags.get('waterway') == 'river', kind_of(way.tags)
        if not coastline and not river and not kind:
            continue
        points = [(node.lon, node.lat) for node in way.nodes if node.location.valid()]
        if len(points) < 2:
            continue
        if coastline:
            coastlines.append(points)
        if river:
            rivers.append(points)
        if kind:
            walls.append((way.id, kind, points))
    return coastlines, rivers, walls


def main(source, out):
    coastlines, rivers, walls = read(source)
    coast, river = Lines(coastlines), Lines(rivers)
    chosen = [(way, kind) for way, kind, points in walls if is_sea_wall(points, kind, coast, river)]
    with open(out, 'w') as f:
        f.writelines(f'{way}\n' for way, _ in chosen)
    for name in NEAR_SEA_METERS:
        print(f'{name}: {sum(kind == name for _, kind in chosen)} of {sum(kind == name for _, kind, _ in walls)} stand by the sea')


if __name__ == '__main__':
    main(*sys.argv[1:])
