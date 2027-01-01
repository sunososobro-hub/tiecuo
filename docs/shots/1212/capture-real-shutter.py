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
parser.add_argument("--candidate", type=int, default=0)
parser.add_argument("--side", type=float, default=2.6)
parser.add_argument("--depth", type=float, default=5.5)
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
    commit = "68abd8da899568d0fbe12566d856f33a2a2c5f71"
    entry = "index.f49186035aa752755a46.js"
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
        "https://tiecuo.pages.dev/version.json": (200, json_headers, json.dumps({"commit": commit, "date": "2027-01-01 15:19"}).encode()),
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
            nav_pattern = rb'getCurrentState\(\)\{(?=const\{x:\w+,y:\w+,z:\w+\}="walking"===this.walkState\?this.eye:this.camera.position)'
            data = re.sub(nav_pattern, b'getCurrentState(){window.captureNavigator=this;', data)
            data = data.replace(b'this.loadCurtain()', b'(window.testDoorSystem=this,this.loadCurtain())')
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
        page.wait_for_function("window.captureNavigator && window.testDoorSystem", timeout=120_000)
        if len(sky_clock_patched) != 1:
            raise RuntimeError("The renderer clock override did not match exactly once")
        print("SKY_CLOCK 11:00", *sky_clock_patched, flush=True)
        page.evaluate("""() => {
            const sys = window.testDoorSystem;
            const find = check => [...sys.systemManager.systems.values()].find(check);
            const map = find(s => typeof s.countAround === 'function' && s.tiles instanceof Map);
            const controls = find(s => typeof s.collision?.getDoors === 'function' && s.freeNavigator);
            if (!map || !controls) throw new Error('Missing usable street geometry or navigation system');
            const nav = window.captureNavigator;
            window.doorEvidence = {
                findClosed() {
                    const ds = [];
                    for (const [tileId, tile] of map.tiles) {
                        if (!tile.extrudedMesh || !tile.projectedMesh) continue;
                        for (const door of controls.collision.getDoors(tile)) {
                            if (!door.shutter || door.shutter.isOpen || door.shutter.lift !== 0 || door.shutter.rest !== 0) continue;
                            const x = door.x + tile.position.x, z = door.z + tile.position.z;
                            const distance = Math.hypot(x-nav.camera.position.x,z-nav.camera.position.z);
                            if (distance > 160 || distance < 3) continue;
                            const n = Math.hypot(door.inX, door.inZ);
                            if (!(n > 0)) continue;
                            const lat = (2 * Math.atan(Math.exp(x/6378137)) - Math.PI/2)*180/Math.PI;
                            const lon = z/6378137*180/Math.PI;
                            ds.push({key:[tileId,door.x,door.z].join('|'),tileId,x,z,lat,lon,distance,
                                inX:door.inX/n,inZ:door.inZ/n,scale:door.scale,floor:door.floorHeight,
                                kind:door.kind,closed:!door.shutter.isOpen,lift:door.shutter.lift,rest:door.shutter.rest});
                        }
                    }
                    return ds.sort((a,b) => a.distance-b.distance);
                },
                stand(door, along, depth) {
                    const x = door.x-door.inX*depth-door.inZ*along;
                    const z = door.z-door.inZ*depth+door.inX*along;
                    const ground = nav.getGroundHeight(x,z);
                    if (ground == null) throw new Error('Street ground unavailable at shutter');
                    nav.isThirdPerson = false;
                    nav.standOn(x,z,ground);
                    nav.yaw = Math.atan2(door.z-z,door.x-x);
                    nav.pitch = Math.atan2(ground+nav.eyeHeight-(door.floor+1.18*door.scale),Math.hypot(door.x-x,door.z-z));
                    return {x,z,ground,eyeHeight:nav.eyeHeight,yaw:nav.yaw,pitch:nav.pitch};
                },
                stats() { return {tiles:[...map.tiles.values()].filter(t=>t.extrudedMesh).length,walking:document.body.classList.contains('walking'),buffers:sys.curtains.rows.length}; },
                evidence(door) {
                    const {origin, rows} = sys.curtains;
                    const model = sys.curtains.model;
                    const nearby = [];
                    for(let i=0; i<rows.length; i+=9) {
                        const x=origin.x+rows[i], z=origin.z+rows[i+2];
                        if(Math.hypot(x-door.x,z-door.z)<3) nearby.push({x,z,floor:rows[i+1],scale:rows[i+3],turn:rows[i+4],lift:rows[i+5]});
                    }
                    const bottom = model ? Array.from(model.position).filter((_,i)=>i%3===1).reduce((a,b)=>Math.min(a,b),Infinity) : null;
                    return {nearby,hasCurtainModel:!!model,lowestCurtainVertex:bottom,terrainAtDoor:nav.getGroundHeight(door.x,door.z)};
                }
            };
        }""")
        import time
        start = time.monotonic()
        candidates = []
        while time.monotonic() - start < args.max_load:
            stats = page.evaluate("window.doorEvidence.stats()")
            candidates = page.evaluate("window.doorEvidence.findClosed()")
            print("LOAD", round(time.monotonic()-start), stats, "closed", len(candidates), flush=True)
            if time.monotonic()-start >= args.wait and len(candidates)>args.candidate and stats["tiles"]>=5 and stats["buffers"]:
                break
            page.wait_for_timeout(5000)
        else:
            raise RuntimeError("Did not find a usable closed shutter in loaded real-map tiles")
        (out/"candidates.json").write_text(json.dumps(candidates,indent=2))
        door = candidates[args.candidate]
        print("TARGET", json.dumps(door), flush=True)
        poses = [("shutter",args.side,args.depth,args.candidate)]
        states = {}
        for name, side, depth, choice in poses:
            door = candidates[choice]
            pose = page.evaluate("""([door,side,depth]) => window.doorEvidence.stand(door,side,depth)""",[door,side,depth])
            page.evaluate("""() => new Promise(resolve => {
                window.captureDraws = 1;
                window.resumeCaptureFrames();
                let frames = 0;
                function step() {
                    if (++frames < 3) return requestAnimationFrame(step);
                    window.captureFrozen = true;
                    resolve();
                }
                requestAnimationFrame(step);
            })""")
            state=page.evaluate("""door => ({
                hash:location.hash,
                pose: window.captureNavigator.camera.position,
                pitch: window.captureNavigator.pitch,
                yaw: window.captureNavigator.yaw,
                walking:document.body.classList.contains('walking'),
                thirdPerson:window.captureNavigator.isThirdPerson,
                scene:window.doorEvidence.stats(),
                curtain:window.doorEvidence.evidence(door),
                canvas:[document.getElementById('canvas').width,document.getElementById('canvas').height],
                entry:Array.from(document.scripts,s=>s.src).filter(Boolean)
            })""",door)
            if not state["walking"] or state["thirdPerson"] or not any(src.endswith(entry) for src in state["entry"]):
                raise RuntimeError("First-person or pinned runtime check failed")
            if not state["curtain"]["hasCurtainModel"] or not any(c["lift"]==0 for c in state["curtain"]["nearby"]):
                raise RuntimeError("The closed curtain is not in the renderer's instance buffer")
            print("CAPTURE", name, json.dumps(state), flush=True)
            page.screenshot(path=out/f"{name}.png", timeout=180_000)
            states[name] = {"door":door,"placement":pose,"render":state}
            (out/"run.json").write_text(json.dumps({"sky_time":"11:00","url":url,"tin_commit":commit,"browser":browser.version,
                "states":states,"map_archives":sorted(u for u in seen if ".pmtiles" in u)},indent=2))
            if args.scout_file:
                deadline=time.monotonic()+120
                while time.monotonic()<deadline and not args.scout_file.exists(): time.sleep(1)
                if args.scout_file.exists():
                    request=json.loads(args.scout_file.read_text())
                    args.scout_file.unlink()
                    if request: poses.append((request["name"], request["side"], request["depth"], request["candidate"]))
        context.close()
    browser.close()
