"""On a pull request: cut a made-up corner and look that the new kinds arrive (map.yml).
  python3 tools/map/try.py write try.osm      then cut it to try.mbtiles
  python3 tools/map/try.py read try.mbtiles"""
import gzip, sqlite3, sys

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
 <way id="15" version="1"><nd ref="9"/><nd ref="10"/><nd ref="11"/><nd ref="9"/><tag k="leisure" v="marina"/><tag k="natural" v="water"/><tag k="seamark:type" v="harbour"/></way>
 <way id="16" version="1"><nd ref="12"/><nd ref="13"/><nd ref="14"/><nd ref="12"/><tag k="man_made" v="breakwater"/></way>
 <node id="17" version="1" lat="25.0030" lon="121.0060"/>
 <node id="18" version="1" lat="25.0030" lon="121.0070"/>
 <node id="19" version="1" lat="25.0040" lon="121.0070"/>
 <way id="20" version="1"><nd ref="17"/><nd ref="18"/><nd ref="19"/><nd ref="17"/><tag k="man_made" v="quay"/><tag k="surface" v="paving_stones"/></way>
 <way id="5" version="1"><nd ref="2"/><nd ref="3"/><nd ref="4"/><nd ref="2"/><tag k="building" v="yes"/><tag k="shop" v="convenience"/><tag k="brand" v="7-Eleven"/></way>
</osm>
'''

if sys.argv[1] == 'write':
    with open(sys.argv[2], 'w') as f:
        f.write(OSM)
else:
    found = {}
    for zoom, data in sqlite3.connect(sys.argv[2]).execute('select zoom_level, tile_data from tiles'):
        data = gzip.decompress(data)
        for word in (b'trafficSignals', b'supply', b'7-Eleven', b'shops', b'try-drinks', b'try-metro', b'try-fuel', b'harbourBasin', b'harbourLand', b'harbourType', b'breakwater', b'paving_stones'):
            if word in data:
                found.setdefault(word.decode(), set()).add(zoom)
    print(found)
    expected = {'trafficSignals': {16}, 'harbourBasin': {16}, 'harbourLand': {16}, 'harbourType': {16}, 'breakwater': {16}, 'paving_stones': {16}, **{word: {14} for word in ('supply', '7-Eleven', 'shops', 'try-drinks', 'try-metro', 'try-fuel')}}
    if found != expected:
        sys.exit('FAIL not as expected')
