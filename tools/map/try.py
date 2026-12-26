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
        for word in (b'trafficSignals', b'supply', b'7-Eleven'):
            if word in data:
                found.setdefault(word.decode(), set()).add(zoom)
    print(found)
    if found != {'trafficSignals': {16}, 'supply': {14}, '7-Eleven': {14}}:
        sys.exit('FAIL not as expected')
