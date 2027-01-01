// The workers that grow the world (#1118): math.js and world.js of the author stand before this, and the places in
// capitals are filled with what main.js.patch.js takes out of his main.js, in the order it has there. Two halves for two
// workers: the big models, and all that grows on the rock. A phone keeps both (#1281): the same page grows the same world,
// so the next time it is read instead of worked out. `key` says which page and level it is of; without one nothing is kept
const STOCK = 'tiecuo-garden', PATIENCE = 3000;
const asked = (request) => new Promise((done, fail) => { request.onsuccess = () => done(request.result); request.onerror = request.onblocked = () => fail(request.error); });
const openStock = () => {
  const request = indexedDB.open(STOCK, 1);
  request.onupgradeneeded = () => request.result.createObjectStore('world');
  return asked(request);
};
/** null when it is not there, is of another page, or the browser does not say in time */
const look = (name, key) => key ? Promise.race([
  openStock().then((db) => asked(db.transaction('world').objectStore('world').get(name))).then((kept) => kept && kept.key === key ? kept.all : null).catch(() => null),
  new Promise((done) => setTimeout(done, PATIENCE, null))]) : null;
/** Settles when it is written, or cannot be */
const keepAll = (db, name, key, all) => new Promise((done) => {
  try {
    const t = db.transaction('world', 'readwrite');
    t.oncomplete = t.onerror = t.onabort = done;
    t.objectStore('world').put({ key, all }, name);
  } catch { done(); }
});
const keep = async (name, key, all) => {
  const db = key && await Promise.race([openStock().catch(() => null), new Promise((done) => setTimeout(done, PATIENCE, null))]);
  if (db) await keepAll(db, name, key, all);
};
const sendAll = (all) => {
  const buffers = new Set(), look = (o) => {
    if (ArrayBuffer.isView(o)) buffers.add(o.buffer);
    else if (o instanceof ArrayBuffer) buffers.add(o);
    else if (o && typeof o === 'object') Object.values(o).forEach(look);
  };
  look(all);
  postMessage(all, [...buffers]);
};
const makeModels = () => {
/*MESHES*/
  // functions cannot be sent, and what only the generator needs is not
  return { allV, allI, meshes: meshes.map((m) => ({ ib: { length: m.ib.length }, i0: m.i0, v0: m.v0 })) };
};
const makeRest = ({ D, flyPts, POSES }) => {
  {
/*ROCK*/
  }
/*NEAR*/
  const T = buildTerrain(D);
  const Wd = makeWorld(D, T, flyPts, POSES);
  const floors = POSES.map((p) => p[1] + Wd.gy(p[0], p[2]));
  Wd.gy = T.smp = T.wp = T.wn = 0;
  return { CI, CG, T, Wd, floors };
};
// the page ends the worker at 'kept'
onmessage = async ({ data: { what, key, rock, all } }) => {
  if (what === 'find') sendAll(await look('rest', key));
  else if (what === 'keep') await keep('rest', key, all);
  else if (what === 'models') {
    const kept = await look('models', key), models = kept || makeModels();
    if (!kept) await keep('models', key, models);
    sendAll(models);
  } else sendAll(makeRest(rock));
  postMessage('kept');
};
