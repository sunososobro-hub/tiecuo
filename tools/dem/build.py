"""Cut terrain heights out of the 20 m DTM of Taiwan's Ministry of the Interior (data.gov.tw/dataset/178729,
Open Government Data License 1.0: free to use, the source must be named) into one PMTiles file.
  python3 tools/dem/build.py <the .tif out of the zip "不分幅_全台20MDEM(2026)"> dem.pmtiles
  needs: numpy pillow pyproj pmtiles.  tgos.tw refuses GitHub runners, so the zip is downloaded in a browser.
Tiles are 512 x 512 at the zooms the app asks for (12 near, 9 far). A pixel is (height + 500) * 4 as uint16,
0 = no data (sea, islands, restricted mountains; the app fills those from Terrain Tiles). Each row is stored as
differences from the pixel to its left, then gzip."""
import gzip, math, sys
import numpy as np
from PIL import Image
from pyproj import Transformer
from pmtiles.writer import Writer
from pmtiles.tile import zxy_to_tileid, TileType, Compression

SIZE, ZOOMS, NODATA, OFFSET, STEPS = 512, {9: 7, 12: 1}, -32767, 500, 4      # zoom: how many source pixels are averaged into one
BOUNDS = (119.9, 21.8, 122.1, 25.4)
Image.MAX_IMAGE_PIXELS = None


def shrink(a, n):
    """Average n x n blocks over the pixels that have data."""
    if n == 1:
        return a
    h, w = a.shape[0] // n * n, a.shape[1] // n * n
    b = a[:h, :w].reshape(h // n, n, w // n, n)
    ok = b != NODATA
    count = ok.sum(axis=(1, 3))
    total = np.where(ok, b, 0).sum(axis=(1, 3), dtype=np.float64)
    return np.where(count * 2 >= n * n, total / np.maximum(count, 1), NODATA).astype(np.float32)


def tile_of(lon, lat, z):
    n = 2 ** z
    return int((lon + 180) / 360 * n), int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)


def main(source, out):
    image = Image.open(source)
    pixel = image.tag_v2[33550][0]
    left, top = image.tag_v2[33922][3], image.tag_v2[33922][4]
    full = np.asarray(image, dtype=np.float32)
    to_twd97 = Transformer.from_crs(4326, 3826, always_xy=True)      # TWD97 / TM2 zone 121, the grid of the DTM
    tiles = {}
    for z, n in ZOOMS.items():
        data, step = shrink(full, n), pixel * n
        (x0, y0), (x1, y1) = tile_of(BOUNDS[0], BOUNDS[3], z), tile_of(BOUNDS[2], BOUNDS[1], z)
        for x in range(x0, x1 + 1):
            for y in range(y0, y1 + 1):
                # the same places the app reads out of a height tile: (i + 1) / 512 of the way across
                at = (np.arange(SIZE) + 1) / SIZE
                lon = (x + at) / 2 ** z * 360 - 180
                lat = np.degrees(np.arctan(np.sinh(math.pi * (1 - 2 * (y + at) / 2 ** z))))
                e, north = to_twd97.transform(*np.meshgrid(lon, lat))
                col, row = (e - left) / step - 0.5, (top - north) / step - 0.5
                c, r = np.floor(col).astype(int), np.floor(row).astype(int)
                fc, fr = col - c, row - r
                total, weight = np.zeros(col.shape), np.zeros(col.shape)
                for dc, dr, w in ((0, 0, (1 - fc) * (1 - fr)), (1, 0, fc * (1 - fr)), (0, 1, (1 - fc) * fr), (1, 1, fc * fr)):
                    cc, rr = c + dc, r + dr
                    inside = (cc >= 0) & (rr >= 0) & (cc < data.shape[1]) & (rr < data.shape[0])
                    value = np.where(inside, data[rr.clip(0, data.shape[0] - 1), cc.clip(0, data.shape[1] - 1)], NODATA)
                    w = np.where(value != NODATA, w, 0)
                    total += value * w
                    weight += w
                ok = weight >= 0.5
                if not ok.any():
                    continue
                height = total / np.maximum(weight, 1e-9)
                packed = np.where(ok, np.clip(np.round((height + OFFSET) * STEPS), 1, 65535), 0).astype(np.uint16)
                rows = np.diff(packed, axis=1, prepend=np.uint16(0))
                tiles[zxy_to_tileid(z, x, y)] = gzip.compress(rows.astype('<u2').tobytes(), 9, mtime=0)
        print('zoom', z, 'done,', len(tiles), 'tiles so far', flush=True)
    with open(out, 'wb') as f:
        writer = Writer(f)
        for key in sorted(tiles):
            writer.write_tile(key, tiles[key])
        e7 = [int(v * 1e7) for v in BOUNDS]
        writer.finalize({'tile_type': TileType.UNKNOWN, 'tile_compression': Compression.GZIP,
                         'min_lon_e7': e7[0], 'min_lat_e7': e7[1], 'max_lon_e7': e7[2], 'max_lat_e7': e7[3]},
                        {'attribution': '內政部地政司 2026年版全臺灣20公尺網格數值地形模型 (政府資料開放授權條款第1版)'})


main(*sys.argv[1:])
