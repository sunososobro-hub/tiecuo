"""Prepare textures for the web: every png/jpg under src/resources/textures becomes webp, unused ones go away,
and src/resources/placeholders.json gets a 16 px version of each, shown until the real file arrives.
  python3 tools/textures.py        needs pillow. Safe to run again after adding a png."""
import base64, io, json, os
from PIL import Image
R = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'src/resources')
F = os.path.join(R, 'resources.json'); res = json.load(open(F)); out = {}; used = set()
LOSSLESS = ('/textures/data/',)
for name, r in res.items():
    if r['type'] != 'image': continue
    src = R + r['url']; dst = os.path.splitext(src)[0] + '.webp'
    if not os.path.exists(src) or src == dst: src = dst[:-5] + '.png'          # a new png for a texture already listed as webp
    if os.path.exists(src):
        im = Image.open(src); im = im.convert('RGBA' if 'A' in im.getbands() or 'transparency' in im.info else 'RGB')
        if im.mode == 'RGBA' and im.getextrema()[3][0] == 255: im = im.convert('RGB')
        kw = dict(lossless=True) if r['url'].startswith(LOSSLESS) else dict(quality=90 if 'normal' in r['url'] else 84)
        im.save(dst, method=6, exact=True, **kw)
    r['url'] = os.path.splitext(r['url'])[0] + '.webp'; used.add(os.path.abspath(dst)); im = Image.open(dst); b = io.BytesIO()
    im.resize((16, 16), Image.BOX).save(b, 'webp', quality=70, method=6); out[name] = 'data:image/webp;base64,' + base64.b64encode(b.getvalue()).decode()
for d, _, fs in os.walk(R + '/textures'):
    for f in fs:
        if os.path.abspath(os.path.join(d, f)) not in used: os.remove(os.path.join(d, f))
json.dump(res, open(F, 'w'), indent=1); json.dump(out, open(R + '/placeholders.json', 'w'), indent=0)
print(len(out), 'textures', sum(os.path.getsize(u) for u in used) // 1024, 'kB')
