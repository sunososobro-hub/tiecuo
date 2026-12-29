"""Buildings OpenStreetMap does not have, from Overture Maps, as an OpenStreetMap file to merge into the one of Taiwan (run by .github/workflows/map.yml).
  python3 tools/map/footprints.py taiwan.osm.pbf taiwan.poly drawn.geojsonseq out.osm.pbf      needs duckdb, osmium, shapely
OpenStreetMap wins: an outline that touches one of its buildings is left out. Where they come from and the credit they need: docs/map-data.md"""
import re, sys, urllib.request

import duckdb, osmium, shapely

BUCKET = 'overturemaps-us-west-2'
LISTING = f'https://{BUCKET}.s3.us-west-2.amazonaws.com/?list-type=2&prefix=release/&delimiter=/'
SOURCES = ['doi:10.5281/zenodo.8174931']       # CC BY 4.0. Check the license before adding one
MIN_AREA_M2, MIN_COUNT = 12, 1_000_000         # smaller ones are sheds or noise; fewer in all means something went wrong
M2_PER_DEG2 = 111320 * 111320 * 0.914          # at 24 degrees north
FIRST_WAY, NODE_GAP = 4_000_000_000, 1000      # way numbers OpenStreetMap is far from using, under 2^32 or the site draws only their shadows; nodes go on after its last one


def read_poly(path):
    rings, ring = [], None
    for line in open(path).read().splitlines()[1:]:
        parts = line.split()
        if len(parts) == 2 and ring is not None:
            ring.append((float(parts[0]), float(parts[1])))
        elif parts == ['END']:
            if ring:
                rings.append(shapely.Polygon(ring))
            ring = None
        elif parts:
            ring = []
    return shapely.union_all(rings)


def main(osm, poly, drawn, out):
    border = read_poly(poly)
    west, south, east, north = border.bounds
    release = sorted(re.findall(r'release/([0-9][^/<]+)/', urllib.request.urlopen(LISTING, timeout=60).read().decode()))[-1]
    db = duckdb.connect()
    db.sql("install spatial; load spatial; install httpfs; load httpfs; set s3_region='us-west-2'")
    rows = db.execute(f"""select ST_AsWKB(geometry)::blob from read_parquet('s3://{BUCKET}/release/{release}/theme=buildings/type=building/*.parquet')
        where bbox.xmin between ? and ? and bbox.ymin between ? and ? and list_contains(?, sources[1].dataset) order by id""",
        [west, east, south, north, SOURCES]).fetchall()
    found = shapely.get_parts(shapely.from_wkb([bytes(r[0]) for r in rows]))
    shapely.prepare(border)
    found = found[shapely.contains(border, found) & (shapely.area(found) * M2_PER_DEG2 >= MIN_AREA_M2)]
    with open(drawn) as f:
        tree = shapely.STRtree(shapely.make_valid(shapely.from_geojson([line.strip('\x1e\n') for line in f])))
    taken = set(tree.query(found, predicate='intersects')[0].tolist())
    node = max(o.id for o in osmium.FileProcessor(osm, osmium.osm.NODE)) + NODE_GAP
    ways = []
    with osmium.SimpleWriter(out, overwrite=True) as writer:
        for i, shape in enumerate(found):
            if i in taken:
                continue
            points = shape.exterior.coords[:-1]
            for x, y in points:
                writer.add_node(osmium.osm.mutable.Node(id=node, version=1, location=(x, y)))
                node += 1
            ways.append((node - len(points), len(points)))
        for i, (first, count) in enumerate(ways):
            writer.add_way(osmium.osm.mutable.Way(id=FIRST_WAY + i, version=1, nodes=[*range(first, first + count), first], tags={'building': 'yes'}))
    print(f'Overture {release}: {len(rows)} outlines, {len(found)} in Taiwan, {len(taken)} touch a building of OpenStreetMap, {len(ways)} added')
    if len(ways) < MIN_COUNT:
        sys.exit('FAIL far fewer than usual')


main(*sys.argv[1:])
