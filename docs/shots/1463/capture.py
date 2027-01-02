import argparse
import base64
import json
import os
import hashlib
import re
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--out",default=".")
parser.add_argument("--scene", choices=["noon", "sunset", "estuary"], required=True)
parser.add_argument("--track-from", type=Path)
parser.add_argument("--frame-limit", type=int, default=5, choices=range(2, 17))
args=parser.parse_args()
minutes = 720 if args.scene == "noon" else 1080
out=Path(args.out)
out.mkdir(parents=True,exist_ok=True)
width,height=1280,720
with sync_playwright() as pw:
    flags=["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-angle=swiftshader"]
    browser=pw.chromium.launch(executable_path=os.getenv("CHROME","/usr/bin/chromium"),args=flags,headless=True)
    commit = subprocess.check_output(
        ["git", "-C", str(Path(__file__).resolve().parent.parent / "tin-apocalypse"), "rev-parse", "HEAD"], text=True
    ).strip()
    context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1, ignore_https_errors=True)
    context.add_init_script(f"""(() => {{
        window.qaMinutes = {minutes};
        const originalTimeout = window.setTimeout;
        window.setTimeout = (callback, delay, ...args) =>
            originalTimeout(callback, delay >= 4000 && delay <= 30000 ? delay * 4 : delay, ...args);
        localStorage.setItem('settings', JSON.stringify({{quality: {{statusValue: '3'}}}}));
        window.captureDraws = 0;
        for (const key of ['drawArrays','drawElements','drawArraysInstanced','drawElementsInstanced','clear']) {{
            const target = WebGL2RenderingContext.prototype;
            const original = target[key];
            target[key] = function(...inputs) {{
                if (window.captureDraws > 0) return original.apply(this, inputs);
            }};
        }}
        const nextFrame = requestAnimationFrame.bind(window);
        const heldFrames = [];
        window.requestAnimationFrame = callback => nextFrame(t => {{
            if (window.captureFrozen) heldFrames.push(callback);
            else callback(t);
        }});
        window.resumeCaptureFrames = () => {{
            window.captureFrozen = false;
            for (const callback of heldFrames.splice(0)) window.requestAnimationFrame(callback);
        }};
    }})();
    """)
    cache = Path(__file__).resolve().parent / "tile-cache"
    cache.mkdir(exist_ok=True)
    def load_tile(route):
        url = route.request.url
        requested = route.request.headers.get("range")
        key = hashlib.sha256((url + str(requested)).encode()).hexdigest()
        data = cache / key
        header = cache / (key + ".header")
        if not data.exists():
            command = ["curl", "-fsS", "--retry", "1", "--max-time", "20", "-D", str(header), "-o", str(data)]
            if requested:
                command += ["-H", "Range: " + requested]
            subprocess.run([*command, url], check=True)
        headers = {"access-control-allow-origin": "*", "access-control-expose-headers": "ETag,Content-Range,Content-Length"}
        raw_header = header.read_text()
        for name in ("Content-Range", "Content-Type", "ETag"):
            matches = re.findall(rf"^{name}: (.+)$", raw_header, re.IGNORECASE | re.MULTILINE)
            if matches:
                headers[name] = matches[-1].strip()
        if requested:
            actual = headers.get("Content-Range", "").split("/")[0].replace("bytes ", "bytes=")
            if actual != requested:
                data.unlink(missing_ok=True)
                raise ValueError(f"PMTiles range mismatch {requested} vs {actual}")
        route.fulfill(status=206 if requested else 200, headers=headers, body=data.read_bytes())
    context.route("https://map.jovenven.com/**", load_tile)
    page = context.new_page()
    seen = set()
    page.on("response", lambda response: seen.add(response.url) if response.ok else None)
    page.on("response", lambda response: print("MAP", response.status, response.request.headers.get("range"), response.headers.get("content-range"), flush=True) if "pmtiles" in response.url and len(seen) < 180 else None)
    page.on("requestfailed", lambda r: print("MAPFAIL", r.failure, r.url, flush=True) if "pmtiles" in r.url else None)
    page.on("pageerror", lambda error: print(f"PAGE {error}", flush=True))
    page.on("console", lambda msg: print(f"BOOT {msg.text[:350]}", flush=True) if any(s in msg.text.lower() for s in ("mapmoor", "partmoor", "webgl", "webgpu", "meshmoor")) else None)

    url="http://127.0.0.1:3101/?nostats=1&mode=relax&mapmoor=local&partmoor=local&gpu=webgl"
    if args.scene == "estuary":
        url += "&debug&fly#25.16217,121.40406,28,119,380"
    page.goto(url,wait_until="domcontentloaded",timeout=90_000)
    page.wait_for_function("window.captureNavigator && window.viewQA",timeout=100_000)
    import time
    start=time.monotonic()
    while time.monotonic()-start<240:
        state=page.evaluate("""() => {
            const map=[...viewQA.systemManager.systems.values()].find(s => typeof s.countAround==="function" && s.tiles instanceof Map);
            const n=captureNavigator;
            return {tiles:[...map.tiles.values()].filter(t=>t.extrudedMesh).length,
                nav:n.camera.position,yaw:n.yaw,pitch:n.pitch,
                sea:!!window.seaMix, walking:n.walkState,hash:location.hash,
                fov:n.camera.effectiveFov, sun:viewQA.light.outdoor.toLight,
                canvas:[document.getElementById("canvas").width,document.getElementById("canvas").height]};
        }""")
        print("LOAD",round(time.monotonic()-start),state,flush=True)
        if state["tiles"] >= (9 if args.scene == "estuary" else 5) and state["sea"] and (args.scene == "estuary" or state["walking"] == "walking"):
            break
        page.wait_for_timeout(4000)
    else:
        raise RuntimeError("Real tiles or wave field unavailable")
    page.evaluate("() => {window.captureFrozen=true;window.captureDraws=1}")
    frames = args.frame_limit if args.scene != "estuary" else 1
    track = []
    if args.track_from:
        deadline = time.monotonic() + 300
        while not args.track_from.exists() and time.monotonic() < deadline:
            time.sleep(1)
    reference = json.loads(args.track_from.read_text())["track"] if args.track_from else None
    if reference is not None and len(reference) != frames:
        raise ValueError("Track length does not match the shot")
    for frame in range(frames):
        t = frame / 15
        pose = page.evaluate("""([base,t,isEstuary,fixed])=>{
            const n=captureNavigator,c=n.camera;
            const heading = 315 * Math.PI / 180;
            const yaw = fixed?.yaw ?? (isEstuary ? base.yaw : heading + (t - 0.5) * Math.PI / 18);
            const pitch = fixed?.pitch ?? (isEstuary ? base.pitch : 15 * Math.PI / 180);
            const along = isEstuary ? 0 : 18 * (t - 0.5);
            const x = fixed?.x ?? (base.nav.x - along * Math.sin(heading));
            const z = fixed?.z ?? (base.nav.z + along * Math.cos(heading));
            const y = fixed?.y ?? (base.nav.y + (isEstuary ? 0 : 10));
            c.position.set(x,y,z);
            const h=Math.cos(pitch);
            c.lookAt(new c.position.constructor(x+h*Math.cos(yaw),y-Math.sin(pitch),z+h*Math.sin(yaw)),false);
            c.updateMatrixWorld();
            c.updateMatrixWorldInverse();
            return {x,y,z,yaw,pitch};
        }""",[state,t,args.scene == "estuary",reference[frame] if reference else None])
        track.append(pose)
        for name,weight in [("a",0),("b",1)]:
            pixels=page.evaluate("""([value,time]) => {
                seaMix.value=value;
                paintQA(time);
                return document.getElementById("canvas").toDataURL("image/png");
            }""",[weight,30+t*2])
            (out/f"{name}-{frame:03}.png").write_bytes(base64.b64decode(pixels.split(",",1)[1]))
        print("CAPTURE",args.scene,frame,pose,flush=True)
    assets = sorted(u for u in seen if any(k in u for k in ("partmoor", "mapmoor", "meshmoor", "version.json")))
    (out/"run.json").write_text(json.dumps(dict(url=url,commit=commit,minutes=minutes,state=state,track=track,browser=browser.version,viewport=[width,height],assets=assets),indent=2))
    context.close()
    browser.close()
