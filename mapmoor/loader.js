/* mapmoor 0.9.0 loader | MIT (c) 2026 sunososobro-hub | https://github.com/sunososobro-hub/mapmoor | see NOTICE | built from src/, do not edit */

// src/loader.ts
var Repo = "sunososobro-hub/mapmoor";
var Versions = `https://raw.githubusercontent.com/${Repo}/main/versions.json`;
var Preview = `https://raw.githubusercontent.com/${Repo}/channels/preview.json`;
var Cdn = `https://cdn.jsdelivr.net/gh/${Repo}@`;
var Hello = "mapmoor:hello";
var message = (e) => e instanceof Error ? e.message : String(e);
function isRef(v) {
  const r = v;
  return !!r && typeof r === "object" && /^[0-9a-f]{40}$/.test(r.commit) && /^[0-9a-f]{16}$/.test(r.build);
}
function pickRelease(versions, channel) {
  if (!versions || typeof versions !== "object") return null;
  const v = versions;
  const own = Object.prototype.hasOwnProperty.call(v, channel) ? v[channel] : null;
  return isRef(own) ? own : isRef(v.default) ? v.default : null;
}
function within(ms, what, work, stop) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${what}: no answer in ${ms} ms`));
      stop?.();
    }, ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
async function evaluateText(text) {
  const host = globalThis;
  const slot = `__mapmoor_${Math.random().toString(36).slice(2)}`;
  const url = URL.createObjectURL(new Blob(
    [`globalThis.${slot}=(()=>{${text}
return Mapmoor;})();`],
    { type: "text/javascript" }
  ));
  try {
    if (typeof document !== "undefined") {
      await new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.onload = () => {
          script.remove();
          resolve();
        };
        script.onerror = () => {
          script.remove();
          reject(new Error("the code could not be run"));
        };
        script.src = url;
        document.head.append(script);
      });
    } else {
      let isModule = typeof host.importScripts !== "function";
      if (!isModule) {
        try {
          host.importScripts(url);
        } catch (e) {
          if (!(e instanceof TypeError)) throw e;
          isModule = true;
        }
      }
      if (isModule) await import(
        /* webpackIgnore: true */
        /* @vite-ignore */
        url
      );
    }
    if (!host[slot]) throw new Error("the code could not be run");
    return host[slot];
  } finally {
    delete host[slot];
    URL.revokeObjectURL(url);
  }
}
function checked(candidate, build, needs) {
  const api = candidate;
  if (!api || typeof api.build !== "string" || typeof api.version !== "string") throw new Error("not a mapmoor release");
  if (build !== null && api.build !== build) throw new Error(`wrong build: wanted ${build}, got ${api.build}`);
  const missing = needs.filter((name) => typeof api[name] !== "function");
  if (missing.length) throw new Error(`missing: ${missing.join(", ")}`);
  return api;
}
var Link = class {
  constructor(worker, watch = false) {
    this.waiting = /* @__PURE__ */ new Map();
    /** Rejects if the worker says `error`; null where that is not listened for */
    this.broken = null;
    const target = worker;
    if (watch && typeof target.addEventListener === "function") {
      this.broken = new Promise((_, reject) => {
        target.addEventListener("error", (e) => reject(new Error(`worker: ${e.message || "broke"}`)));
      });
      this.broken.catch(() => {
      });
    }
    const { port1, port2 } = new MessageChannel();
    this.port = port1;
    port1.onmessage = (e) => {
      this.waiting.get(e.data.id)?.(e.data);
      this.waiting.delete(e.data.id);
    };
    worker.postMessage({ type: Hello }, [port2]);
  }
  async try(id, text, build, needs) {
    const asked = new Promise((resolve) => {
      this.waiting.set(id, resolve);
      this.send({ type: "try", id, text, build, needs });
    });
    const answer = await (this.broken ? Promise.race([asked, this.broken]) : asked);
    if ("error" in answer) throw new Error(`worker: ${answer.error}`);
    if (answer.build !== build) throw new Error(`worker runs another build: page ${build}, worker ${answer.build}`);
  }
  /** The worker closes the line after either of these */
  use(id, source, commit) {
    this.send({ type: "use", id, source, commit });
  }
  stop(reason) {
    this.send({ type: "stop", reason });
    this.port.close();
  }
  send(m) {
    this.port.postMessage(m);
  }
};
async function download(request, channel, pin, versionsTimeoutMs, signal) {
  const code = async (ref2) => {
    const response = await request(`${Cdn}${ref2.commit}/dist/mapmoor.js`, { signal, cache: "force-cache" });
    if (!response.ok) throw new Error(`code: HTTP ${response.status}`);
    return response.text();
  };
  const list = async () => {
    const stop = new AbortController();
    const cancel = () => stop.abort();
    signal.addEventListener("abort", cancel, { once: true });
    try {
      return await within(versionsTimeoutMs, "version list", (async () => {
        const response = await request(channel === "preview" ? Preview : Versions, { signal: stop.signal, cache: "no-cache" });
        return response.ok ? response.json() : null;
      })(), cancel);
    } catch {
      return null;
    } finally {
      signal.removeEventListener("abort", cancel);
    }
  };
  const early = pin && code(pin);
  early?.catch(() => {
  });
  const ref = pickRelease(await list(), channel) ?? pin;
  if (!ref) throw new Error("no release to load");
  return { ref, text: await (early && ref.commit === pin.commit ? early : code(ref)) };
}
async function loadMapmoor(options) {
  const {
    channel,
    needs,
    local,
    pin,
    workers = [],
    localOnly = false,
    versionsTimeoutMs = 5e3,
    timeoutMs = 12e3,
    workerTimeoutMs = 5e3,
    waitForWorkers = false,
    retryWaitsMs = [],
    newWorkers,
    fetch: request = fetch.bind(globalThis),
    evaluate = evaluateText
  } = options;
  if (pin && !isRef(pin)) throw new Error("mapmoor: pin needs a 40-character commit and a 16-character build");
  const started = performance.now();
  const link = (w) => new Link(w, waitForWorkers);
  let links = workers.map(link);
  let lastId = 0;
  const attempt = async (get) => {
    const id2 = ++lastId, to = links;
    const t0 = performance.now();
    const { ref: ref2, text: text2 } = await get();
    const t1 = performance.now();
    const api2 = checked(await evaluate(text2), ref2 && ref2.build, needs);
    const t2 = performance.now();
    await Promise.all(to.map((l) => l.try(id2, text2, api2.build, needs)));
    return { id: id2, api: api2, ref: ref2, text: text2, times: { downloadMs: t1 - t0, evaluateMs: t2 - t1, workersMs: performance.now() - t2 } };
  };
  const patiently = (what, work) => waitForWorkers ? work : within(workerTimeoutMs, what, work);
  let onlineError = null;
  let done = null;
  for (let round = 0; !done; round++) {
    onlineError = localOnly ? "local copy asked for" : null;
    if (!localOnly) {
      const abort = new AbortController();
      try {
        done = await within(
          timeoutMs,
          "online release",
          attempt(() => download(request, channel, pin, versionsTimeoutMs, abort.signal))
        );
      } catch (e) {
        onlineError = message(e);
        console.warn("mapmoor: using the local copy;", onlineError);
      } finally {
        abort.abort();
      }
    }
    if (done) break;
    try {
      done = await patiently("local copy", attempt(async () => ({
        ref: null,
        text: typeof local === "string" ? local : await local()
      })));
    } catch (e) {
      const reason = `mapmoor: ${message(e)}`, wait = retryWaitsMs[round];
      if (wait === void 0 || newWorkers) for (const l of links) l.stop(reason);
      if (wait === void 0) throw new Error(reason);
      console.warn(`${reason}; trying again in ${wait} ms`);
      await new Promise((resolve) => setTimeout(resolve, wait));
      if (newWorkers) links = newWorkers().map(link);
    }
  }
  const { id, api, ref, text, times } = done;
  const source = ref ? "online" : "local", commit = ref && ref.commit;
  for (const l of links) l.use(id, source, commit);
  return {
    api,
    source,
    commit,
    version: api.version,
    build: api.build,
    onlineError,
    times: { ...times, totalMs: performance.now() - started },
    addWorker: async (worker) => {
      const added = link(worker), late = ++lastId;
      try {
        await patiently("worker", added.try(late, text, api.build, needs));
      } catch (e) {
        const reason = `mapmoor: ${message(e)}`;
        added.stop(reason);
        throw new Error(reason);
      }
      added.use(late, source, commit);
    }
  };
}
function receiveMapmoor(options = {}) {
  const { needs: own = [], scope = globalThis, evaluate = evaluateText } = options;
  return new Promise((resolve, reject) => {
    const tried = /* @__PURE__ */ new Map();
    const hello = (event) => {
      const e = event;
      if (e.data?.type !== Hello) return;
      e.stopImmediatePropagation();
      scope.removeEventListener("message", hello);
      const port = e.ports[0];
      const answer = (m) => port.postMessage(m);
      port.onmessage = async ({ data: m }) => {
        if (m.type === "try") {
          try {
            const api2 = checked(await evaluate(m.text), m.build, [...m.needs, ...own]);
            tried.set(m.id, api2);
            answer({ id: m.id, build: api2.build });
          } catch (error) {
            answer({ id: m.id, error: message(error) });
          }
          return;
        }
        port.close();
        if (m.type === "stop") return reject(new Error(m.reason));
        const api = tried.get(m.id);
        tried.clear();
        resolve({ api, source: m.source, commit: m.commit, version: api.version, build: api.build });
      };
    };
    scope.addEventListener("message", hello);
  });
}
export {
  evaluateText,
  loadMapmoor,
  pickRelease,
  receiveMapmoor
};
