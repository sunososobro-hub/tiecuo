import json
from pathlib import Path
import sys
import shutil

from PIL import Image, ImageChops, ImageDraw, ImageFont, ImageStat

root = Path(sys.argv[1])
baseline = Path(sys.argv[2])
fog = Path(sys.argv[3]) if len(sys.argv) > 3 else None
a_path, b_path = root / "0.85-on.png", root / "0.65-on.png"
a_run = json.loads(a_path.with_suffix(".json").read_text())
b_run = json.loads(b_path.with_suffix(".json").read_text())
for key in ("canvases", "scripts", "pose", "cameraState"):
    assert a_run["state"][key] == b_run["state"][key], key
assert a_run["time"] == b_run["time"]
assert a_run["browser"] == b_run["browser"]
archives = lambda run: {u for u in run["responses"] if ".pmtiles" in u}
assert archives(a_run) == archives(b_run)
a = Image.open(a_path).convert("RGB")
b = Image.open(b_path).convert("RGB")
historical = Image.open(baseline / "on.png").convert("RGB")
assert a.size == b.size == (960, 540)
gap, title_height = 8, 46
width, height = a.size
sheet = Image.new("RGB", (2 * width + gap, height + title_height), "#17212b")
sheet.paste(a, (0, title_height))
sheet.paste(b, (width + gap, title_height))
draw = ImageDraw.Draw(sheet)
font = ImageFont.truetype("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", 20)
draw.text((18, 11), "A2   CLOUD 0.85   /   LAYER ON", font=font, fill="white")
draw.text((width + gap + 18, 11), "C   CLOUD 0.65   /   LAYER ON", font=font, fill="white")
sheet.save(root / "cloud-085-vs-065.jpg", quality=96, subsampling=0)

def make_sheet(left, right, left_label, right_label, name):
    sheet.paste(left, (0, title_height))
    sheet.paste(right, (width + gap, title_height))
    draw.rectangle((0, 0, sheet.width, title_height - 1), fill="#17212b")
    draw.text((18, 11), left_label, font=font, fill="white")
    draw.text((width + gap + 18, 11), right_label, font=font, fill="white")
    sheet.save(root / name, quality=96, subsampling=0)

make_sheet(historical, b, "A   ORIGINAL 0.85", "C   CLOUD 0.65", "original-a-vs-065.jpg")
if fog:
    fog_runs = {}
    for case in ("on", "off"):
        run = json.loads((fog / f"{case}.json").read_text())
        fog_runs[case] = {k: run[k] for k in ("url", "time", "browser", "state", "no_fog")}
        shutil.copyfile(fog / f"{case}.png", root / f"no-fog-{case}.png")
    for key in ("hash", "canvases", "scripts"):
        assert fog_runs["on"]["state"][key] == fog_runs["off"]["state"][key], key
    assert all(run["no_fog"] for run in fog_runs.values())
    (root / "no-fog-run.json").write_text(json.dumps(fog_runs, indent=2, ensure_ascii=False) + "\n")
    fog_a = Image.open(fog / "on.png").convert("RGB")
    fog_b = Image.open(fog / "off.png").convert("RGB")
    make_sheet(fog_a, fog_b, "0.65   CLOUD LAYER ON   /   MIST 0", "0.65   CLOUD LAYER OFF   /   MIST 0", "no-fog-layer-ab.jpg")
    crop = (118, 64, 320, 111)
    crop_size = (808, 188)
    detail = Image.new("RGB", (2 * crop_size[0] + gap, crop_size[1] + title_height), "#17212b")
    for index, (im, label) in enumerate([(fog_a, "CLOUD LAYER ON"), (fog_b, "CLOUD LAYER OFF")]):
        x = index * (crop_size[0] + gap)
        detail.paste(im.crop(crop).resize(crop_size, Image.Resampling.BICUBIC), (x, title_height))
        ImageDraw.Draw(detail).text((x + 18, 11), label, font=font, fill="white")
    detail.save(root / "no-fog-sky-detail.jpg", quality=96, subsampling=0)

regions = {
    "upper_sky": (445, 12, 790, 70),
    "lower_sky": (190, 78, 690, 125),
    "horizon": (300, 158, 680, 204),
    "foreground": (325, 393, 635, 478),
}
measurements = {}
diff = ImageChops.difference(a, b)
for name, bounds in regions.items():
    a_stats = ImageStat.Stat(a.crop(bounds).convert("L"))
    b_stats = ImageStat.Stat(b.crop(bounds).convert("L"))
    measurements[name] = {
        "bounds_xyxy": bounds,
        "original_a_luma_mean": round(ImageStat.Stat(historical.crop(bounds).convert("L")).mean[0], 2),
        "a_luma_mean": round(a_stats.mean[0], 2),
        "c_luma_mean": round(b_stats.mean[0], 2),
        "a_luma_stddev": round(a_stats.stddev[0], 2),
        "c_luma_stddev": round(b_stats.stddev[0], 2),
        "mean_absolute_rgb_change": round(sum(ImageStat.Stat(diff.crop(bounds)).mean) / 3, 2),
    }
same_assets = lambda run: {u for u in run["responses"] if u.startswith("https://models.jovenven.com/o/")}
details = {
    "baseline_image": "https://github.com/sunososobro-hub/tin-apocalypse/blob/02e7b0cfd4018443be08287be8b9a46f2c964c36/docs/shots/1212/on.png",
    "tin_commit": "40448f38db0d3ad63d3087a01f16c568495ef44b",
    "camera": b_run["state"]["hash"],
    "pose": b_run["state"]["pose"],
    "sky_time": "11:00",
    "browser": b_run["browser"],
    "canvas_size": b_run["state"]["canvases"][0],
    "a_url": a_run["url"],
    "c_url": b_run["url"],
    "archives": sorted(archives(a_run)),
    "model_asset_request_counts": [len(same_assets(a_run)), len(same_assets(b_run)), len(same_assets(a_run) & same_assets(b_run))],
    "regions": measurements,
}
(root / "cloud-065-run.json").write_text(json.dumps(details, indent=2) + "\n")
print(json.dumps(details, indent=2))
