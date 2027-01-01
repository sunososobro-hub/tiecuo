import argparse
import json
import os
import hashlib
import re
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("hash")
parser.add_argument("--out", default=".")
parser.add_argument("--wait", type=int, default=35)
parser.add_argument("--cloud", default="0.85")
parser.add_argument("--gpu", choices=["webgl", "webgpu"], default="webgl")
parser.add_argument("--cases", default="on,off")
parser.add_argument("--curl-tiles", action="store_true")
parser.add_argument("--max-load", type=int, default=300)
parser.add_argument("--scout-file", type=Path)
parser.add_argument("--bodycam", action="store_true")
parser.add_argument("--lock-camera", action="store_true")
parser.add_argument("--origin", default="https://tiecuo.pages.dev")
args = parser.parse_args()
out = Path(args.out)
out.mkdir(parents=True, exist_ok=True)
fixed_time = "2026-12-30T03:00:00.000Z"
width, height = 960, 540
with sync_playwright() as pw:
    flags = ["--no-sandbox", "--disable-dev-shm-usage", "--enable-unsafe-swiftshader"]
    if args.gpu == "webgpu":
        flags += ["--enable-unsafe-webgpu", "--use-angle=swiftshader"]
    else:
        flags += ["--use-angle=swiftshader"]
    browser = pw.chromium.launch(executable_path=os.getenv("CHROME", "/usr/bin/chromium"), args=flags, headless=True)
    commit = "40448f38db0d3ad63d3087a01f16c568495ef44b"
    entry = "index.4893d62b318bb8177a1f.js"
    html = subprocess.check_output(["curl", "-fsSL", "--max-time", "20", "https://tiecuo.pages.dev/"])
    html, count = re.subn(rb"(?<=/js/)index\.[0-9a-f]+\.js", entry.encode(), html)
    if count != 1:
        raise RuntimeError("Could not select the baseline entry bundle")
    config = subprocess.check_output([
        "curl", "-fsSL", "--max-time", "20",
        f"https://raw.githubusercontent.com/sunososobro-hub/tin-apocalypse/{commit}/src/resources/config.json",
    ])
    json_headers = {"content-type": "application/json", "access-control-allow-origin": "*"}
    pinned = {
        "https://tiecuo.pages.dev/": (200, {"content-type": "text/html; charset=utf-8"}, html),
        "https://tiecuo.pages.dev/config.json": (200, json_headers, config),
        "https://tiecuo.pages.dev/version.json": (200, json_headers, json.dumps({"commit": commit, "date": "2027-01-01 11:19"}).encode()),
        "https://models.jovenven.com/v/tiecuo/version.json": (200, json_headers, b'{"ref":"e89f9f3b71b39f5d59fa54ce821745c124125c8c"}'),
    }
    clouds = args.cloud.split(",")
    captures = [(cloud, variant) for cloud in clouds for variant in args.cases.split(",")]
    for cloud, variant in captures:
        name = f"{cloud}-{variant}" if len(clouds) > 1 else variant
        context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1, ignore_https_errors=True)
        context.add_init_script(f"""(() => {{
            const RealDate = Date;
            const originalTimeout = window.setTimeout;
            window.setTimeout = (callback, delay, ...args) =>
                originalTimeout(callback, delay >= 4000 && delay <= 30000 ? delay * 4 : delay, ...args);
            const offset = RealDate.parse({json.dumps(fixed_time)}) - RealDate.now();
            window.Date = class extends RealDate {{
                constructor(...inputs) {{ super(...(inputs.length ? inputs : [RealDate.now() + offset])); }}
                static now() {{ return RealDate.now() + offset; }}
            }};
            localStorage.setItem('mapTimeMode', '0');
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
        def pin_response(route):
            url = route.request.url
            key = url.split("?")[0]
            if key not in pinned:
                data = subprocess.check_output(["curl", "-fsSL", "--max-time", "20", key])
                media = "application/json" if key.endswith(".json") else "text/javascript" if key.endswith(".js") else "text/html; charset=utf-8"
                pinned[key] = (200, {"content-type": media, "access-control-allow-origin": "*"}, data)
            status, headers, data = pinned[key]
            route.fulfill(status=status, headers=headers, body=data)

        context.route(re.compile(r"^https://tiecuo\.pages\.dev/\?"), pin_response)
        context.route(re.compile(r"^https://raw\.githubusercontent\.com/sunososobro-hub/(mapmoor|partmoor)/.+/versions\.json"), pin_response)
        context.route("https://models.jovenven.com/v/tiecuo/version.json", pin_response)
        context.route("https://tiecuo.pages.dev/version.json", pin_response)
        context.route("https://tiecuo.pages.dev/config.json", pin_response)

        sky_clock_patched = set()

        def pin_game_script(route):
            url = route.request.url.split("?")[0]
            if url not in pinned:
                data = subprocess.check_output(["curl", "-fsSL", "--max-time", "20", url])
                pinned[url] = data
            data = pinned[url]
            clock = b"clock:null,minutes:null,isNight:"
            if clock in data:
                if data.count(clock) != 1:
                    raise ValueError("Ambiguous sky clock in the public build")
                # Only the renderer's clock input is fixed in the test browser.
                data = data.replace(clock, b"get clock(){return null},set clock(value){},get minutes(){return 660},set minutes(value){},isNight:")
                sky_clock_patched.add(url)
            if args.lock_camera:
                camera_marker = b'getCurrentState(){const{x:e,y:t,z:a}="walking"===this.walkState?this.eye:this.camera.position'
                if camera_marker in data:
                    if data.count(camera_marker) != 1:
                        raise RuntimeError("Ambiguous flight camera in this build")
                    data = data.replace(camera_marker, camera_marker.replace(b"getCurrentState(){", b"getCurrentState(){window.captureNavigator=this;"))
            mist_marker = b'return t.has("mist")?w(t.get("mist")):e.systemManager.getSystem(ee.Z).settings.onChange("mist",({statusValue:e})=>w(e),!(0,Rs.PF)()),{update(t)'
            if mist_marker in data:
                if data.count(mist_marker) != 1:
                    raise RuntimeError("Ambiguous visual mist entry point")
                hook = b'window.mistCapture={view:e,choose:w,mode:()=>a,visible:()=>!!c?.visible,uniforms:()=>[u.air.value,u.mist.value,u.beams.value]};'
                data = data.replace(mist_marker, hook + mist_marker)
            route.fulfill(status=200, content_type="text/javascript", body=data)

        context.route(re.compile(r"^https://tiecuo\.pages\.dev/js/[^?]+\.js"), pin_game_script)
        context.route(re.compile(r"^https://cdn\.jsdelivr\.net/gh/sunososobro-hub/mapmoor@[^/]+/dist/mapmoor\.js"), pin_response)
        if args.curl_tiles:
            cache = out.parent / "tile-cache"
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
        gpu = "&gpu=webgl" if args.gpu == "webgl" else ""
        toggle = "&cloudlayer=0" if variant == "off" else ""
        look = "bodycam" if args.bodycam else "default"
        url = f"{args.origin}/?nostats=1&debug&day=1&clock=11:00&mapmoor=local&partmoor=local&cloud={cloud}&mist=4&look={look}{gpu}{toggle}#{args.hash}"
        print(variant, url, flush=True)
        page.goto(url, wait_until="domcontentloaded", timeout=60_000)
        page.locator("canvas").first.wait_for(state="attached", timeout=90_000)
        page.wait_for_function("window.captureNavigator && window.mistCapture", timeout=120_000)
        if len(sky_clock_patched) != 1:
            raise RuntimeError("The renderer clock override did not match exactly once")
        print("SKY_CLOCK 11:00", *sky_clock_patched, flush=True)
        page.evaluate("""() => {
            window.readVisibleMap = () => {
                const {view} = window.mistCapture;
                const tiles = [...view.systemManager.systems.values()]
                    .find(system => typeof system.countAround === 'function' && system.tiles instanceof Map);
                const list = [...(tiles?.tiles ?? [])];
                const near = list.filter(([key]) => {
                    const [x,y] = key.split(',').map(Number);
                    return x >= 54896 && x <= 54898 && y >= 28057 && y <= 28059;
                });
                const owned = near.filter(([,t]) => t.extrudedMesh && t.projectedMesh);
                const target = ['54897,28058'];
                const portTiles = owned.filter(([key]) => target.includes(key));
                const geometry = owned.map(([key,t]) => [
                    key, t.water?.length ?? 0,
                    t.extrudedMesh.data.positionBuffer.length, t.projectedMesh.data.positionBuffer.length,
                ]).sort((a,b) => a[0].localeCompare(b[0]));
                let sceneMeshes = 0;
                view.scene.traverse(node => { if (node.isMesh && node.name !== 'mist') sceneMeshes++; });
                return {
                    walking:document.body.classList.contains('walking'),
                    thirdPerson:window.captureNavigator.isThirdPerson,
                    nearby: near.length, ready: owned.length,
                    waiting: tiles?.queue?.length ?? null,
                    port: portTiles.map(([key, t]) => [
                        key, t.water?.some(v => v > 0) ?? false, t.extrudedMesh.data.positionBuffer.length,
                    ]).sort((a,b) => a[0].localeCompare(b[0])),
                    geometry, sceneMeshes,
                };
            };
        }""")
        import time
        start = time.monotonic()
        settled = None
        previous = None
        pitch, distance = [float(args.hash.split(",")[i]) for i in (2, 4)]
        camera_was_locked = False
        while time.monotonic() - start < args.max_load:
            elapsed = time.monotonic() - start
            status = page.evaluate("window.readVisibleMap()")
            print("LOAD", int(elapsed), json.dumps({k:v for k,v in status.items() if k != "geometry"}), len(seen), flush=True)
            port = status["port"]
            ready = status["walking"] and any(vertices > 0 for _,_,vertices in port)
            if ready and not camera_was_locked:
                if status["thirdPerson"]:
                    page.keyboard.press("KeyV")
                    page.wait_for_timeout(1400)
                    if page.evaluate("Boolean(window.captureNavigator.isThirdPerson)"):
                        raise RuntimeError("Could not switch to first person")
                camera_was_locked = True
            signature = status["geometry"]
            if ready and status["ready"] >= 6 and status["ready"] == status["nearby"] and signature == previous and camera_was_locked:
                settled = settled if settled is not None else elapsed
                if elapsed >= args.wait and elapsed - settled >= 12:
                    break
            else:
                settled = None
            previous = signature
            page.wait_for_timeout(6000)
        else:
            raise RuntimeError("Street geometry and camera did not reach a stable ready state")
        print("READY", json.dumps(status), flush=True)
        if page.evaluate("window.mistCapture.mode()") != "4":
            raise RuntimeError("The stroke must use mist=4")
        states = {}
        visit = [("street", 0.0, 0.0)]
        base_angles = page.evaluate("() => [window.captureNavigator.yaw, window.captureNavigator.pitch]")
        for name, yaw_offset, pitch_offset in visit:
            mode = "4"
            page.evaluate("""([yaw, pitch, turn, tilt]) => {
                window.captureNavigator.yaw = yaw + turn * Math.PI / 180;
                window.captureNavigator.pitch = pitch + tilt * Math.PI / 180;
            }""", [*base_angles, yaw_offset, pitch_offset])
            page.evaluate("""mode => new Promise(resolve => {
                window.mistCapture.choose(mode);
                window.captureDraws = 1;
                window.resumeCaptureFrames();
                let frames = 0;
                function step() {
                    if (++frames < 3) return requestAnimationFrame(step);
                    window.captureFrozen = true;
                    resolve();
                }
                requestAnimationFrame(step);
            })""", mode)
            state = page.evaluate("""() => ({
                hash: location.hash,
                pose: window.captureNavigator.camera.position,
                cameraState: window.captureNavigator.getCurrentState(),
                mistMode: window.mistCapture.mode(),
                puffsVisible: window.mistCapture.visible(),
                airMistBeams: window.mistCapture.uniforms(),
                canvases: Array.from(document.querySelectorAll('canvas'), c => [c.width,c.height]),
                scripts: Array.from(document.scripts, s => s.src).filter(Boolean),
                geometry: window.readVisibleMap()
            })""")
            if not any(src.endswith(entry) for src in state["scripts"]):
                raise RuntimeError("The page did not load the archived baseline entry bundle")
            if not state["geometry"]["walking"] or state["geometry"]["thirdPerson"]:
                raise RuntimeError("The final view is not first person")
            print("CAPTURE", name, json.dumps({k:v for k,v in state.items() if k != "geometry"}), flush=True)
            page.screenshot(path=out / f"{name}.png", timeout=160_000)
            states[name] = state
            if args.scout_file:
                (out / "latest.json").write_text(json.dumps({"name": name, "state": state}, ensure_ascii=False))
                deadline = time.monotonic() + 100
                while time.monotonic() < deadline and not args.scout_file.exists():
                    time.sleep(1)
                if args.scout_file.exists():
                    instruction = json.loads(args.scout_file.read_text())
                    args.scout_file.unlink()
                    if instruction:
                        visit.append((instruction["name"], instruction["yaw"], instruction["pitch"]))
        (out / "run.json").write_text(json.dumps({
            "url": url, "requested_camera_hash": args.hash,
            "sky_time": "11:00", "tin_commit": commit, "browser": browser.version,
            "readiness_seconds": round(elapsed), "conditions": states,
            "map_archives": sorted(u for u in seen if ".pmtiles" in u),
        }, indent=2, ensure_ascii=False))
        context.close()
    browser.close()
