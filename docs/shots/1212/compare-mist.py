import json
from pathlib import Path
import sys

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

root = Path(sys.argv[1])
variants = ("default", "mist4", "mist0")
run_path = root / "run.json"
run = json.loads(run_path.read_text())
states = run["conditions"]
baseline = states["default"]
for name in variants[1:]:
    for key in ("hash", "pose", "cameraState", "canvases", "scripts"):
        assert states[name][key] == baseline[key], (name, key)
    assert states[name]["geometry"]["geometry"] == baseline["geometry"]["geometry"], name
assert states["mist4"]["mistMode"] == "4"
assert states["mist0"]["mistMode"] == "0"
assert states["mist0"]["airMistBeams"] == [0, 0, 0]
assert not states["mist4"]["puffsVisible"] and not states["mist0"]["puffsVisible"]

images = {name: Image.open(root / f"{name}.png").convert("RGB") for name in variants}
labels = {
    "default": f"DEFAULT  /  MIST {baseline['mistMode']}",
    "mist4": "MIST 4  /  DISTANCE ONLY",
    "mist0": "MIST 0  /  OFF",
}
width, height = images["default"].size
gap, header = 8, 45
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 19)
sheet = Image.new("RGB", (3 * width + 2 * gap, height + header), "#17212b")
for index, name in enumerate(variants):
    x = index * (width + gap)
    sheet.paste(images[name], (x, header))
    ImageDraw.Draw(sheet).text((x + 18, 11), labels[name], font=font, fill="white")
sheet.save(root / "mist-comparison.jpg", quality=94, subsampling=0)

regions = {
    "ridge_and_sky": (460, 12, 770, 62),
    "harbor": (350, 275, 620, 410),
    "foreground": (325, 430, 655, 495),
    "town_and_hill": (680, 131, 944, 265),
}
metrics = {}
for label, bounds in regions.items():
    stats = {"box_xyxy": bounds}
    reference = images["mist0"].crop(bounds)
    for name in variants:
        crop = images[name].crop(bounds)
        luma = ImageStat.Stat(crop.convert("L"))
        absolute = ImageStat.Stat(ImageChops.difference(crop, reference))
        stats[name] = {
            "mean_luma": round(luma.mean[0], 2),
            "luma_stddev": round(luma.stddev[0], 2),
            "mean_absolute_rgb_delta_vs_mist0": round(sum(absolute.mean) / 3, 2),
        }
    metrics[label] = stats
run["image_regions"] = metrics
run_path.write_text(json.dumps(run, indent=2, ensure_ascii=False) + "\n")
print(json.dumps(metrics, ensure_ascii=False, indent=2))
