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
args=parser.parse_args()
out=Path(args.out)
out.mkdir(parents=True,exist_ok=True)
width,height=1280,720
with sync_playwright() as pw:
    flags=["--no-sandbox","--disable-dev-shm-usage","--enable-unsafe-swiftshader","--use-angle=swiftshader"]
    browser=pw.chromium.launch(executable_path=os.getenv("CHROME","/usr/bin/chromium"),args=flags,headless=True)
    commit = "5e244b3e1be68e3dde64849a6647d3dae552c875"
    entry = "index.f9acc20292abeabae550.js"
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
        "https://tiecuo.pages.dev/version.json": (200, json_headers, json.dumps({"commit": commit, "date": "2027-01-02 10:12"}).encode()),
        "https://models.jovenven.com/v/tiecuo/version.json": (200, json_headers, b'{"ref":"6c8222d1b46099cf5e46f67a61bf2e2f12ae691e"}'),
    }
    context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1, ignore_https_errors=True)
    context.add_init_script(f"""(() => {{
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


    def pin_game_script(route):
        url = route.request.url.split("?")[0]
        if url not in pinned:
            data = subprocess.check_output(["curl", "-fsSL", "--max-time", "20", url])
            pinned[url] = data
        data = pinned[url]
        nav_pattern = rb'getCurrentState\(\)\{(?=const\{x:\w+,y:\w+,z:\w+\}="walking"===this.walkState\?this.eye:this.camera.position)'
        data = re.sub(nav_pattern, b'getCurrentState(){window.captureNavigator=this;', data)
        marker=b"return pn.surface({...e,...n?.input,toEye:nn.sub(ln),clip:!1},{...mn,...n?.look,...t})"
        if marker in data:
            assert data.count(marker)==1
            print("Sea experiment attached",url,flush=True)
            # A and B share the same shader. Only near-sea water with the wave field gets the test palette.
            data=data.replace(marker,b"""
                const look={...mn,...n?.look,...t};
                if(e.waves && new URLSearchParams(location.search).get("mode")==="relax"){
                    const weight=window.seaMix??(window.seaMix=h.e5(0));
                    const rgb=hex=>dn(...[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255));
                    look.shallow=rn(rgb(mn.shallow),rgb("#71efcb"),weight);
                    look.middle=rn(rgb(mn.middle),rgb("#149eaa"),weight);
                    look.shelf=rn(2.6,7,weight);
                    look.depthAt=rn(13,40,weight);
                }
                return pn.surface({...e,...n?.input,toEye:nn.sub(ln),clip:!1},look)
            """)
        render_hook = b'this.light.update(this.systemManager,this.camera.position)'
        if render_hook in data:
            if data.count(render_hook) != 1:
                raise RuntimeError("Ambiguous scene redraw")
            print('PATCH_REDRAW',url,flush=True)
            data=data.replace(render_hook,b'(window.viewQA=this,window.paintQA=()=>{this.updateCamera(0);this.drawPicture()},this.light.update(this.systemManager,this.camera.position))')
        route.fulfill(status=200, content_type="text/javascript", body=data)

    context.route(re.compile(r"^https://tiecuo\.pages\.dev/js/[^?]+\.js"), pin_game_script)
    context.route(re.compile(r"^https://cdn\.jsdelivr\.net/gh/sunososobro-hub/mapmoor@[^/]+/dist/mapmoor\.js"), pin_response)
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

    url="https://tiecuo.pages.dev/?nostats=1&mode=relax&mapmoor=local&partmoor=local&gpu=webgl"
    page.goto(url,wait_until="domcontentloaded",timeout=90_000)
    page.wait_for_function("window.captureNavigator && window.viewQA",timeout=140_000)
    import time
    start=time.monotonic()
    while time.monotonic()-start<240:
        state=page.evaluate("""() => {
            const map=[...viewQA.systemManager.systems.values()].find(s => typeof s.countAround==="function" && s.tiles instanceof Map);
            const n=captureNavigator;
            return {tiles:[...map.tiles.values()].filter(t=>t.extrudedMesh).length,
                nav:n.camera.position,yaw:n.yaw,pitch:n.pitch,
                sea:!!window.seaMix, walking:n.walkState,hash:location.hash,
                fov:n.camera.effectiveFov, sun:viewQA.light.sun.position};
        }""")
        print("LOAD",round(time.monotonic()-start),state,flush=True)
        if state["tiles"]>=5 and state["sea"] and state["walking"]=="walking":
            break
        page.wait_for_timeout(4000)
    else:
        raise RuntimeError("Real tiles or wave field unavailable")
    page.evaluate("() => {window.captureFrozen=true;window.captureDraws=1}")
    for label,heading,tilt,alt in [("beach",None,None,0),("coast",315,15,10),("sun",295,10,5)]:
        pose=page.evaluate("""([base,heading,tilt,alt])=>{
            const n=captureNavigator,c=n.camera;
            const {x,y,z}=base.nav;
            const yaw=heading===null?base.yaw:heading*Math.PI/180;
            const pitch=tilt===null?base.pitch:tilt*Math.PI/180;
            const height=y+alt;
            c.position.set(x,height,z);
            const h=Math.cos(pitch);
            c.lookAt(new c.position.constructor(x+h*Math.cos(yaw),height-Math.sin(pitch),z+h*Math.sin(yaw)),false);
            c.updateMatrixWorld();
            c.updateMatrixWorldInverse();
            return {x,y:height,z,yaw,pitch};
        }""",[state,heading,tilt,alt])
        for name,weight in [("a",0),("b",1)]:
            pixels=page.evaluate("""value => {
                seaMix.value=value;
                paintQA();
                return document.getElementById("canvas").toDataURL("image/png");
            }""",weight)
            (out/f"{label}-{name}.png").write_bytes(base64.b64decode(pixels.split(",",1)[1]))
            print("CAPTURE",label,name,pose,flush=True)
        (out/f"{label}.json").write_text(json.dumps(dict(url=url,commit=commit,state=state,pose=pose,browser=browser.version),indent=2))
    context.close()
    browser.close()
