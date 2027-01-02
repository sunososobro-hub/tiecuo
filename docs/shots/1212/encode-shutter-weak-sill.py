import json
import subprocess
import sys
from pathlib import Path

root = Path(sys.argv[1])
run = json.loads((root/"run.json").read_text())
if run["mode"] != "hardware-realtime" or not all(
    run["takes"].get(name, {}).get("normalCadence") for name in ("a","b")
):
    raise SystemExit("Need two passing hardware takes")
count = {}
trim = {}
for name in ("a","b"):
    clip = root/f"{name}.webm"
    probe = json.loads(subprocess.check_output([
        "ffprobe","-v","error","-select_streams","v:0","-show_frames",
        "-show_entries","frame=best_effort_timestamp_time","-of","json",str(clip),
    ]))
    pts = [float(frame["best_effort_timestamp_time"]) for frame in probe["frames"]]
    if len(pts) < 2 or pts[-1]-pts[0] < 3.8:
        raise SystemExit(f"{clip.name}: invalid recording duration")
    trim[name] = max(0.0, pts[-1]-4.0)
    pts = [time for time in pts if time >= trim[name]]
    if len(pts) < 2 or pts[-1]-pts[0] < 3.8:
        raise SystemExit(f"{clip.name}: incomplete walk after removing recorder startup")
    gaps = [b-a for a,b in zip(pts,pts[1:])]
    fps = len(gaps)/(pts[-1]-pts[0])
    slow = sum(gap>0.05 for gap in gaps)/len(gaps)
    if fps < 27 or slow > 0.1:
        raise SystemExit(f"{clip.name}: encoded capture below normal cadence ({fps:.1f} fps, {slow:.1%} slow intervals)")
    count[name] = {"frames":len(pts),"measured_fps":round(fps,2),"slow_fraction":round(slow,4)}

font = "DejaVu Sans"
filters = []
for index,(name,label) in enumerate((("a","A   ORIGINAL"),("b","B   WEAKER SILL"))):
    filters.append(
        f"[{index}:v]trim=start={trim[name]:.6f},setpts=PTS-STARTPTS,fps=60,pad=iw:ih+32:0:32:color=0x15212b,"
        f"drawtext=font='{font}':text='{label}':x=12:y=7:fontcolor=white:fontsize=18[v{index}]"
    )
filters.append("[v0][v1]hstack=shortest=1[v]")
subprocess.run([
    "ffmpeg","-y","-i",str(root/"a.webm"),"-i",str(root/"b.webm"),
    "-filter_complex",";".join(filters),"-map","[v]",
    "-an","-c:v","libx264","-crf","16","-pix_fmt","yuv420p","-movflags","+faststart",
    str(root/"shutter-weak-sill-hardware-ab.mp4"),
],check=True)
run["encoded_capture"] = count
(root/"run.json").write_text(json.dumps(run,indent=2))
print(json.dumps(count,indent=2))
