import json
import subprocess
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFont

root = Path(sys.argv[1])
run_file = root / "run.json"
run = json.loads(run_file.read_text())
frames = run["frames"]
fps = run["fps"]
font_path = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
font = ImageFont.truetype(font_path, 18)

def read_frame(variant, number):
    return Image.open(root / variant / f"{number:04d}.png").convert("RGB")

for frame in frames:
    number = frame["number"]
    before = np.array(read_frame("a", number), dtype=np.int16)
    after = np.array(read_frame("b", number), dtype=np.int16)
    if before.shape != (324, 576, 3) or after.shape != before.shape:
        raise RuntimeError(f"Unexpected dimensions in frame {number}")
    delta = np.max(np.abs(after - before), axis=2)
    y, x = np.where(delta > 3)
    if not x.size:
        raise RuntimeError(f"No visible shading change in frame {number}")
    frame["changed_pixels_gt_3"] = int(x.size)
    frame["change_bounds_xyxy"] = [int(x.min()), int(y.min()), int(x.max() + 1), int(y.max() + 1)]

run_file.write_text(json.dumps(run, indent=2))
selected = [0, len(frames)//2, len(frames)-1]
sheet = Image.new("RGB", (968, 306 * (len(selected) + 1)), "#15212b")
draw = ImageDraw.Draw(sheet)
for row, number in enumerate(selected):
    top = row * 306
    for column, variant in enumerate(("a", "b")):
        x = 488 * column
        name = "A  ORIGINAL" if variant == "a" else "B  CONTACT SHADOW"
        draw.text((x+12, top+7), f"{name}   {frames[number]['seconds']:.1f}s", font=font, fill="white")
        sheet.paste(read_frame(variant, number).resize((480,270), Image.Resampling.LANCZOS), (x,top+34))
top = len(selected) * 306
for column, variant in enumerate(("a", "b")):
    x = 488 * column
    label = "A" if variant == "a" else "B"
    draw.text((x+12, top+7), f"{label}   END FRAME DETAIL", font=font, fill="white")
    detail = read_frame(variant, selected[-1]).crop((184, 151, 472, 313))
    sheet.paste(detail.resize((480,270), Image.Resampling.BICUBIC), (x,top+34))
sheet.save(root / "shutter-walk-ab-stills.jpg", quality=93, subsampling=0)

def ffmpeg(*options):
    subprocess.run(["ffmpeg", "-y", "-hide_banner", "-loglevel", "error", *map(str, options)], check=True)

labels = [
    f"[{i}:v]pad=iw:ih+36:0:36:color=0x15212b,drawtext=fontfile={font_path}:"
    f"text='{label}':x=12:y=8:fontsize=18:fontcolor=white[{tag}]"
    for i, label, tag in [(0, "A   ORIGINAL", "a"), (1, "B   CONTACT SHADOW", "b")]
]
ffmpeg("-framerate", fps, "-i", root/"a/%04d.png", "-framerate", fps, "-i", root/"b/%04d.png",
       "-filter_complex", ";".join(labels + ["[a][b]hstack=inputs=2[out]"]), "-map", "[out]",
       "-c:v", "libx264", "-threads", 2, "-crf", 17, "-pix_fmt", "yuv420p", "-movflags", "+faststart",
       root/"shutter-walk-ab.mp4")
ffmpeg("-i", root/"shutter-walk-ab.mp4", "-filter_complex_threads", 1, "-filter_complex",
       "fps=6,scale=960:-2:flags=lanczos,split[p][v];[p]palettegen=max_colors=128[g];[v][g]paletteuse=dither=bayer:bayer_scale=3",
       "-loop", 0, root/"shutter-walk-ab.gif")
print(json.dumps({"frames":len(frames),"samples":[frames[i] for i in selected]},indent=2))
