import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

root = Path(sys.argv[1])
a = Image.open(root/"a.png").convert("RGB")
previous = Image.open(root/"previous.png").convert("RGB")
b = Image.open(root/"b.png").convert("RGB")
a_pixels,b_pixels,previous_pixels = (np.asarray(im,dtype=np.int16) for im in (a,b,previous))
delta = b_pixels-previous_pixels
sill_mask = np.max(np.abs(delta),axis=2)>0
y,x = np.where(sill_mask)
if not len(y) or y.min() < 200:
    raise RuntimeError("Weakening the sill must visibly affect only the lower edge")
if delta.min() < 0:
    raise RuntimeError("Weakening the sill should only lighten it")
summary = {
    "previous_to_weak_changed_pixels":int(len(y)),
    "bounds_xyxy":[int(x.min()),int(y.min()),int(x.max()+1),int(y.max()+1)],
    "max_channel_increase":int(delta.max()),
    "average_active_channel_increase":float(delta[sill_mask].mean()),
    "baseline_versus_weak_changed_pixels":int(np.any(a_pixels!=b_pixels,axis=2).sum()),
}
run_path = root/"run.json"
run = json.loads(run_path.read_text())
run["detail"] = summary
run_path.write_text(json.dumps(run,indent=2))
print(json.dumps(summary,indent=2))
crop = (188,165,460,304)
large = (360,184)
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
font = ImageFont.truetype(font_path,15)
sheet = Image.new("RGB",(736,438),"#17212b")
draw = ImageDraw.Draw(sheet)
delta_preview = Image.fromarray(np.uint8(np.clip(np.max(delta,axis=2)*8,0,255))).convert("RGB")
tiles = [(a,"A  ORIGINAL"),
         (b,"B  WEAKER SILL"),
         (previous,"PREVIOUS  STRONGER SILL"),
         (delta_preview,"PREVIOUS TO B  PIXEL DELTA x8")]
for i,(im,title) in enumerate(tiles):
    x = (i%2)*368
    y = (i//2)*218
    draw.text((x+10,y+8),title,font=font,fill="white")
    sheet.paste(im.crop(crop).resize(large,Image.Resampling.NEAREST if i==3 else Image.Resampling.BICUBIC),(x,y+30))
sheet.save(root/"shutter-weak-sill-detail.png")
