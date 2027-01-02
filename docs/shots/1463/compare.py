import argparse
import subprocess
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFont

parser = argparse.ArgumentParser()
parser.add_argument("scene", type=Path)
parser.add_argument("--limit", type=int)
parser.add_argument("--allow-identical", action="store_true")
args = parser.parse_args()
scene = args.scene
font = ImageFont.truetype("DejaVuSans-Bold.ttf", 20)
left_frames = sorted(scene.glob("a-*.png"))[:args.limit]
right_frames = sorted(scene.glob("b-*.png"))[:args.limit]
assert len(left_frames) == len(right_frames) and left_frames
assert all(a.name[2:] == b.name[2:] for a,b in zip(left_frames, right_frames)), "Unmatched A/B frames"

for index, (left_path, right_path) in enumerate(zip(left_frames, right_frames)):
    with Image.open(left_path) as left, Image.open(right_path) as right:
        assert left.size == right.size
        if not args.allow_identical and not ImageChops.difference(left.convert("RGB"), right.convert("RGB")).getbbox():
            raise RuntimeError(f"Identical frames: {left_path} {right_path}")
        width, height = left.size
        canvas = Image.new("RGB", (2 * width, height + 38), "#141a20")
        canvas.paste(left, (0, 38))
        canvas.paste(right, (width, 38))
        draw = ImageDraw.Draw(canvas)
        draw.text((14, 5), "A  Original", font=font, fill="white")
        draw.text((width + 14, 5), "B  Approved shallow-water palette", font=font, fill="white")
        if index == len(left_frames) // 2:
            canvas.save(scene.parent / f"{scene.name}-ab.png")
        if len(left_frames) > 1:
            canvas.save(scene / f"pair-{index:03}.png")

if len(left_frames) > 1:
    subprocess.run([
        "ffmpeg", "-hide_banner", "-loglevel", "error", "-y",
        "-framerate", "5", "-i", str(scene / "pair-%03d.png"),
        "-c:v", "libx264", "-crf", "17", "-pix_fmt", "yuv420p", "-movflags", "+faststart",
        str(scene.parent / f"{scene.name}-ab.mp4"),
    ], check=True)
