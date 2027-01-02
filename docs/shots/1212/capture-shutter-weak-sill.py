import argparse
import base64
import json
import math
import os
import hashlib
import re
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument("--out", default="./shutter-weak-sill")
parser.add_argument("--cloud-stills", action="store_true", help="Static Cloud comparison only")
parser.add_argument("--sill", type=float, default=0.12)
args = parser.parse_args()
if not 0 <= args.sill < 0.24:
    parser.error("--sill must be between 0 and 0.24 (exclusive)")
out = Path(args.out)
out.mkdir(parents=True, exist_ok=True)
fixed_time = "2026-12-30T03:00:00.000Z"
width, height = 960, 540
rails = 0.24
variants = {"a": (0, 0), "b": (rails, args.sill)}
with sync_playwright() as pw:
    flags = ["--disable-background-timer-throttling"]
    if args.cloud_stills:
        flags += ["--disable-dev-shm-usage", "--enable-unsafe-swiftshader", "--use-angle=swiftshader"]
    browser = pw.chromium.launch(
        executable_path=os.getenv("CHROME", "/usr/bin/chromium" if args.cloud_stills else None),
        args=flags, headless=args.cloud_stills,
    )
    probe = browser.new_page()
    gpu = probe.evaluate("""() => {
        const gl=document.createElement("canvas").getContext("webgl2", {failIfMajorPerformanceCaveat:true})
          || document.createElement("canvas").getContext("webgl2");
        const ext=gl?.getExtension("WEBGL_debug_renderer_info");
        return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
    }""")
    probe.close()
    print("GPU",gpu,flush=True)
    if not args.cloud_stills and (not gpu or re.search(r"swiftshader|llvmpipe|softpipe|software|lavapipe|basic render", gpu, re.I)):
        raise RuntimeError(f"Hardware WebGL2 required. Detected: {gpu}")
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
    for variant in ("on",):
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
            window.captureRequestFrame = nextFrame;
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
            curtain_color = b'e.colorNode=(0,h.vhs)((0,h.fRR)((0,h.A1o)("color","vec3").mul((0,h.CD7)((0,h.R3C)(1),(0,h.A1o)("shade","vec3"),n))),1),e}();'
            if curtain_color in data:
                print("PATCH_CURTAIN",url,flush=True)
                if data.count(curtain_color) != 1:
                    raise RuntimeError("Ambiguous curtain material")
                contact = (
                    b'e.colorNode=(0,h.vhs)((0,h.fRR)((0,h.A1o)("color","vec3").mul((0,h.CD7)((0,h.R3C)(1),(0,h.A1o)("shade","vec3"),n))),1);'
                    b'const qaRailStrength=h.e5(0),qaSillStrength=h.e5(0),qaX=h.e5(0),qaZ=h.e5(0);'
                    b'window.shutterContactAB={rail:qaRailStrength,sill:qaSillStrength,x:qaX,z:qaZ};'
                    b'const qaLocal=(0,h.fRR)(a),qaPlace=(0,h.fRR)(t.xz);'
                    b'const qaTarget=qaPlace.x.sub(qaX).abs().lessThan(.2).and(qaPlace.y.sub(qaZ).abs().lessThan(.2)).select(1,0);'
                    b'const qaRail=qaLocal.x.abs().smoothstep(1.68,1.80);'
                    b'const qaSill=qaLocal.y.smoothstep(0,.13).oneMinus();'
                    b'e.colorNode=(0,h.vhs)(e.colorNode.rgb.mul(qaRail.mul(qaRailStrength).max(qaSill.mul(qaSillStrength)).mul(qaTarget).oneMinus()),1);'
                    b'return e}();'
                )
                color_at=data.index(curtain_color)
                return_at=data.rfind(b"return e.positionNode=", color_at-550, color_at)
                if return_at < 0:
                    raise RuntimeError("Cannot isolate the curtain material return")
                data=data[:return_at]+data[return_at+len(b"return "):]
                data=data.replace(curtain_color,contact)
            render_hook = b'this.light.update(this.systemManager,this.camera.position)'
            if render_hook in data:
                if data.count(render_hook) != 1:
                    raise RuntimeError("Ambiguous scene redraw")
                print('PATCH_REDRAW',url,flush=True)
                data=data.replace(render_hook,b'(window.shutterContactPaint=()=>{this.updateCamera(0);this.drawPicture()},this.light.update(this.systemManager,this.camera.position))')
            route.fulfill(status=200, content_type="text/javascript", body=data)

        context.route(re.compile(r"^https://tiecuo\.pages\.dev/js/[^?]+\.js"), pin_game_script)
        context.route(re.compile(r"^https://cdn\.jsdelivr\.net/gh/sunososobro-hub/mapmoor@[^/]+/dist/mapmoor\.js"), pin_response)
        if args.cloud_stills:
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
        url = ("https://tiecuo.pages.dev/?nostats=1&debug&day=1&clock=11:00&mapmoor=local"
               "&partmoor=local&cloud=0.65&mist=4&look=default&gpu=webgl#24.91370,121.14570,5,0,20")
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
        while time.monotonic() - start < 300:
            stats = page.evaluate("window.doorEvidence.stats()")
            candidates = page.evaluate("window.doorEvidence.findClosed()")
            print("LOAD", round(time.monotonic()-start), stats, "closed", len(candidates), flush=True)
            if time.monotonic()-start >= 35 and any(d["key"] == "54821,28082|259.896655370406|537.0121916345322" for d in candidates) and stats["tiles"]>=5 and stats["buffers"] and stats["walking"]:
                break
            page.wait_for_timeout(5000)
        else:
            raise RuntimeError("Did not find a usable closed shutter in loaded real-map tiles")
        (out/"candidates.json").write_text(json.dumps(candidates,indent=2))
        door = next(d for d in candidates if d["key"] == "54821,28082|259.896655370406|537.0121916345322")
        print("TARGET", json.dumps(door), flush=True)
        if door["key"] != "54821,28082|259.896655370406|537.0121916345322":
            raise RuntimeError(f"Expected the previous closed shutter, got {door['key']}")
        print("HOOKS",page.evaluate("() => [typeof window.shutterContactAB,typeof window.shutterContactPaint]"),flush=True)
        if not page.evaluate("() => Boolean(window.shutterContactAB && window.shutterContactPaint)"):
            raise RuntimeError("Material and redraw hooks are required")
        pose = {"priorXYZ":[2865121.9860049784,171.61943949496577,13485870.847521158],
                "yaw":4.420700003130243,"pitch":0.02447099748166162}
        base = page.evaluate("""([door,pose]) => {
            window.captureFrozen=true;
            const nav = window.captureNavigator;
            nav.isThirdPerson = false;
            const evidence = window.doorEvidence.evidence(door);
            const world = evidence.nearby[0];
            if (!evidence.hasCurtainModel || evidence.nearby.length !== 1 ||
                world.lift !== 0 || !document.body.classList.contains("walking")) {
                throw new Error("First-person, closed shutter instance required");
            }
            const {origin} = window.testDoorSystem.curtains;
            const contact = window.shutterContactAB;
            contact.x.value = world.x - origin.x;
            contact.z.value = world.z - origin.z;
            window.captureDraws = 1;
            window.renderWalkFrame = ([x,y,z,yaw,pitch,rail,sill]) => {
                const camera = nav.camera;
                nav.yaw = yaw;
                nav.pitch = pitch;
                camera.position.set(x,y,z);
                const h = Math.cos(pitch);
                const aim = new camera.position.constructor(
                    x+h*Math.cos(yaw), y-Math.sin(pitch), z+h*Math.sin(yaw));
                camera.lookAt(aim,false);
                camera.updateMatrixWorld();
                camera.updateMatrixWorldInverse();
                contact.rail.value = rail;
                contact.sill.value = sill;
                window.shutterContactPaint();
                const canvas = document.getElementById("canvas");
                if (canvas.width !== 576 || canvas.height !== 324) throw new Error("Expected low quality");
                return canvas;
            };
            return evidence;
        }""",[door,pose])
        renderer = page.evaluate("""() => {
            const gl=document.getElementById("canvas").getContext("webgl2");
            if (!gl) throw new Error("Expected the game to use WebGL2");
            const ext=gl.getExtension("WEBGL_debug_renderer_info");
            return ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null;
        }""")
        if not args.cloud_stills and (not renderer or re.search(r"swiftshader|llvmpipe|softpipe|software|lavapipe|basic render",renderer,re.I)):
            raise RuntimeError(f"Game canvas requires hardware WebGL2. Detected: {renderer}")
        capture = Path(__file__).with_name("record-shutter-weak-sill.js").read_text()
        page.evaluate(capture)
        record = {}
        if args.cloud_stills:
            for name, strength in {**variants,"previous":(rails,rails)}.items():
                pixels = page.evaluate("""([pose,strength]) => window.captureShutterStill(pose,strength,3.5)""",[pose,strength])
                (out/f"{name}.png").write_bytes(base64.b64decode(pixels.split(",",1)[1]))
                print("STILL",name,flush=True)
        else:
            for name, strength in variants.items():
                result = page.evaluate("""([pose,strength]) => window.recordShutterWalk(pose,strength)""",[pose,strength])
                (out/f"{name}.webm").write_bytes(base64.b64decode(result.pop("data").split(",",1)[1]))
                record[name] = result
                print("TAKE",name,result,flush=True)
        (out/"run.json").write_text(json.dumps({
            "mode":"cloud-stills" if args.cloud_stills else "hardware-realtime",
            "weather":{"sky_time":"11:00","cloud":0.65,"cloud_layer":True,"mist":4},
            "canvas":[576,324],"url":url,"tin_commit":commit,"browser":browser.version,
            "gpu":renderer,"door":door,"closed_instance":base,"pose_reference":pose,
            "seconds":4,"speed":1.05,"distance":4.2,"variants_rail_sill":variants,"takes":record,
            "map_archives":sorted(u for u in seen if ".pmtiles" in u),
        },indent=2))
        if record and not all(take["normalCadence"] for take in record.values()):
            raise RuntimeError("Recorded cadence fell below acceptance. Inspect run.json before using clips.")
        context.close()
    browser.close()
