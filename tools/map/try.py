"""On a pull request: cut a made-up corner and look that the new kinds arrive (map.yml).
  python3 tools/map/try.py write try.osm      then seawalls.py of it, and cut it to try.mbtiles with -Dtiecuo.seawalls
  python3 tools/map/try.py read try.mbtiles"""
import gzip, sqlite3, struct, sys

OSM = '''<?xml version="1.0" encoding="UTF-8"?>
<osm version="0.6">
 <node id="1" version="1" lat="25.001" lon="121.001"><tag k="highway" v="traffic_signals"/></node>
 <node id="2" version="1" lat="25.002" lon="121.002"/>
 <node id="3" version="1" lat="25.002" lon="121.003"/>
 <node id="4" version="1" lat="25.003" lon="121.003"/>
 <node id="6" version="1" lat="25.004" lon="121.004"><tag k="shop" v="beverages"/><tag k="name" v="try-drinks"/></node>
 <node id="7" version="1" lat="25.005" lon="121.005"><tag k="railway" v="subway_entrance"/><tag k="layer" v="-1"/><tag k="name" v="try-metro"/></node>
 <node id="8" version="1" lat="25.006" lon="121.006"><tag k="amenity" v="fuel"/><tag k="name" v="try-fuel"/></node>
 <node id="9" version="1" lat="25.0060" lon="121.0010"/>
 <node id="10" version="1" lat="25.0060" lon="121.0020"/>
 <node id="11" version="1" lat="25.0070" lon="121.0020"/>
 <node id="12" version="1" lat="25.0080" lon="121.0010"/>
 <node id="13" version="1" lat="25.0080" lon="121.0020"/>
 <node id="14" version="1" lat="25.0090" lon="121.0020"/>
 <node id="17" version="1" lat="25.0030" lon="121.0060"/>
 <node id="18" version="1" lat="25.0030" lon="121.0070"/>
 <node id="19" version="1" lat="25.0040" lon="121.0070"/>
 <node id="101" version="1" lat="25.0010" lon="121.0010"/>
 <node id="102" version="1" lat="25.0010" lon="121.0090"/>
 <node id="103" version="1" lat="25.0014" lon="121.0020"/>
 <node id="104" version="1" lat="25.0014" lon="121.0030"/>
 <node id="105" version="1" lat="25.0060" lon="121.0030"/>
 <node id="106" version="1" lat="25.0060" lon="121.0040"/>
 <node id="107" version="1" lat="25.0012" lon="121.0040"/>
 <node id="108" version="1" lat="25.0012" lon="121.0050"/>
 <node id="109" version="1" lat="25.0017" lon="121.0060"/>
 <node id="110" version="1" lat="25.0017" lon="121.0070"/>
 <node id="111" version="1" lat="25.0045" lon="121.0080"/>
 <node id="112" version="1" lat="25.0045" lon="121.0090"/>
 <node id="113" version="1" lat="25.0030" lon="121.0080"/>
 <node id="114" version="1" lat="25.0030" lon="121.0090"/>
 <node id="115" version="1" lat="25.0035" lon="121.0080"/>
 <node id="116" version="1" lat="25.0035" lon="121.0090"/>
 <node id="117" version="1" lat="25.0038" lon="121.0090"/>
 <node id="118" version="1" lat="25.0085" lon="121.0080"/>
 <node id="119" version="1" lat="25.0085" lon="121.0090"/>
 <node id="120" version="1" lat="25.0095" lon="121.0010"/>
 <node id="121" version="1" lat="25.0095" lon="121.0020"/>
 <node id="122" version="1" lat="25.0095" lon="121.0030"/>
 <node id="123" version="1" lat="25.0095" lon="121.0040"/>
 <node id="124" version="1" lat="25.0095" lon="121.0050"/>
 <node id="125" version="1" lat="25.0095" lon="121.0060"/>
 <node id="126" version="1" lat="25.0095" lon="121.0070"/>
 <node id="127" version="1" lat="25.0095" lon="121.0080"/>
 <way id="15" version="1"><nd ref="9"/><nd ref="10"/><nd ref="11"/><nd ref="9"/><tag k="leisure" v="marina"/><tag k="natural" v="water"/><tag k="seamark:type" v="harbour"/></way>
 <way id="16" version="1"><nd ref="12"/><nd ref="13"/><nd ref="14"/><nd ref="12"/><tag k="man_made" v="breakwater"/></way>
 <way id="20" version="1"><nd ref="17"/><nd ref="18"/><nd ref="19"/><nd ref="17"/><tag k="man_made" v="quay"/><tag k="surface" v="paving_stones"/></way>
 <way id="5" version="1"><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="2"/><tag k="building" v="yes"/><tag k="shop" v="convenience"/><tag k="brand" v="7-Eleven"/></way>
 <way id="201" version="1"><nd ref="101"/><nd ref="102"/><tag k="natural" v="coastline"/></way>
 <way id="202" version="1"><nd ref="103"/><nd ref="104"/><tag k="man_made" v="dyke"/><tag k="width" v="4"/><tag k="material" v="concrete"/></way>
 <way id="203" version="1"><nd ref="105"/><nd ref="106"/><tag k="man_made" v="dyke"/></way>
 <way id="204" version="1"><nd ref="107"/><nd ref="108"/><tag k="barrier" v="retaining_wall"/></way>
 <way id="205" version="1"><nd ref="109"/><nd ref="110"/><tag k="barrier" v="retaining_wall"/></way>
 <way id="206" version="1"><nd ref="111"/><nd ref="112"/><tag k="man_made" v="breakwater"/><tag k="surface" v="rock"/></way>
 <way id="207" version="1"><nd ref="113"/><nd ref="114"/><tag k="man_made" v="groyne"/></way>
 <way id="208" version="1"><nd ref="115"/><nd ref="116"/><nd ref="117"/><nd ref="115"/><tag k="man_made" v="groyne"/></way>
 <way id="209" version="1"><nd ref="118"/><nd ref="119"/><tag k="man_made" v="groyne"/></way>
 <way id="210" version="1"><nd ref="120"/><nd ref="121"/><tag k="highway" v="primary"/><tag k="bridge" v="yes"/><tag k="layer" v="1"/></way>
 <way id="211" version="1"><nd ref="122"/><nd ref="123"/><tag k="railway" v="rail"/><tag k="bridge" v="viaduct"/></way>
 <way id="212" version="1"><nd ref="124"/><nd ref="125"/><tag k="highway" v="primary"/><tag k="bridge" v="no"/></way>
 <way id="213" version="1"><nd ref="126"/><nd ref="127"/><tag k="highway" v="primary"/></way>
</osm>
'''

# layer seaBarrier (#1081): what has to be in it, (type, MVT geometry: 2 line, 3 area) -> the ways. Nothing else: the breakwater
# drawn closed (16) is in layer harbour; the far dike and wall, the groyne 830 m inland (209) and the coast stay out
SEA_BARRIERS = {('seaWall', 2): {202, 204}, ('seaBreakwater', 2): {206}, ('seaGroyne', 2): {207}, ('seaGroyne', 3): {208}}


# layer bridge (#686): the road and the viaduct, not bridge=no (212) and not a road on the ground (213)
BRIDGES = {210: ('primary', None, 'yes', 1), 211: (None, 'rail', 'viaduct', 0)}


def fields(data):
    """(number, value) of a protobuf message: a number for wire type 0, else the bytes"""
    i = 0

    def varint():
        nonlocal i
        value = shift = 0
        while True:
            byte = data[i]
            i += 1
            value |= (byte & 127) << shift
            shift += 7
            if byte < 128:
                return value

    while i < len(data):
        key = varint()
        number, wire = key >> 3, key & 7
        if wire == 0:
            yield number, varint()
        else:
            size = varint() if wire == 2 else {1: 8, 5: 4}[wire]
            yield number, data[i:i + size]
            i += size


def features(tile):
    """(layer, tags, geometry type, geometry) of an unpacked vector tile"""
    for number, layer in fields(tile):
        if number != 3:
            continue
        parts = list(fields(layer))
        name = next(v for n, v in parts if n == 1).decode()
        keys = [v.decode() for n, v in parts if n == 3]
        values = [value(v) for n, v in parts if n == 4]
        for n, feature in parts:
            if n != 2:
                continue
            own = dict(fields(feature))
            numbers = list(varints(own.get(2, b'')))
            tags = {keys[numbers[i]]: values[numbers[i + 1]] for i in range(0, len(numbers), 2)}
            yield name, tags, own.get(3, 0), own.get(4, b'')


def varints(data):
    value = shift = 0
    for byte in data:
        value |= (byte & 127) << shift
        shift += 7
        if byte < 128:
            yield value
            value = shift = 0


def value(data):
    """A string, or a number as the game reads it: sint and double"""
    number, raw = next(fields(data))
    if number == 1:
        return raw.decode()
    if number == 3:
        return struct.unpack('<d', raw)[0]
    return (raw >> 1) ^ -(raw & 1) if number == 6 else raw


if sys.argv[1] == 'write':
    with open(sys.argv[2], 'w') as f:
        f.write(OSM)
else:
    found = {}
    barriers, tags_of = {}, {}
    bridges = {}
    for zoom, data in sqlite3.connect(sys.argv[2]).execute('select zoom_level, tile_data from tiles'):
        data = gzip.decompress(data)
        for word in (b'trafficSignals', b'supply', b'7-Eleven', b'shops', b'try-drinks', b'try-metro', b'try-fuel', b'harbourBasin', b'harbourLand', b'harbourType', b'breakwater', b'paving_stones'):
            if word in data:
                found.setdefault(word.decode(), set()).add(zoom)
        for layer, tags, kind, _ in features(data):
            if layer == 'bridge':
                if zoom != 16 or kind != 2:
                    sys.exit(f'FAIL bridge at zoom {zoom}, geometry {kind}')
                bridges[tags['osmId']] = (tags.get('highway'), tags.get('railway'), tags.get('bridge'), tags.get('layer'))
            if layer == 'seaBarrier':
                if zoom != 16:
                    sys.exit(f'FAIL seaBarrier at zoom {zoom}')
                barriers.setdefault((tags['type'], kind), set()).add(tags['osmId'])
                tags_of[tags['osmId']] = tags
    print(bridges)
    if bridges != BRIDGES:
        sys.exit('FAIL the bridges are not as expected')
    print(barriers)
    if barriers != SEA_BARRIERS:
        sys.exit('FAIL the sea barriers are not as expected')
    # the types the game reads them with: a width that is not a double reads as nothing
    if (tags_of[202].get('width'), tags_of[202].get('material'), tags_of[206].get('surface')) != (4.0, 'concrete', 'rock'):
        sys.exit(f'FAIL tags of the sea barriers: {tags_of[202]} {tags_of[206]}')
    if not isinstance(tags_of[202]['width'], float):
        sys.exit('FAIL width is not a double')
    print(found)
    expected = {'trafficSignals': {16}, 'harbourBasin': {16}, 'harbourLand': {16}, 'harbourType': {16}, 'breakwater': {16}, 'paving_stones': {16}, **{word: {14} for word in ('supply', '7-Eleven', 'shops', 'try-drinks', 'try-metro', 'try-fuel')}}
    if found != expected:
        sys.exit('FAIL not as expected')
