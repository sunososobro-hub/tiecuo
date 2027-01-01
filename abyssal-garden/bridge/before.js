// ============================================================================
// ours, not the author's: what stands before his program (#1118)
// ============================================================================
// The garden is made ready behind the game and then stands still until it is entered, on the thread and the graphics
// card the game draws with. What he does in one go is done here in small steps, or beside it in a worker (main.js.patch.js)
const pageStart = performance.now(), gardenTimes = window.gardenTimes = [];
// [what was begun, seconds since the page was]: read by whoever measures. The game hears it too, and how much is done
let doneShare = 0;
const tellShare = (share) => {
  doneShare = Math.max(doneShare, share);
  tellGame('step', { what: gardenTimes[gardenTimes.length - 1][0], share: doneShare });
};
const mark = (what, share = 0) => {
  gardenTimes.push([what, +((performance.now() - pageStart) / 1000).toFixed(2)]);
  tellShare(share);
};

// his frame loop stops while nobody looks: the next frame is kept, not asked for
let isHeld = false, heldFrame = null;
const requestAnimationFrame = (f) => { if (isHeld) heldFrame = f; else window.requestAnimationFrame(f); };
const holdFrames = (is) => {
  isHeld = is;
  if (!is && heldFrame) { const f = heldFrame; heldFrame = null; window.requestAnimationFrame(f); }
};

// a phone begins at his lowest level of detail and stays there; how many pixels and how far one sees he finds out himself
const isPhone = matchMedia('(pointer:coarse)').matches;
if (isPhone) try { if (!/^2/.test(localStorage.abyssal)) localStorage.abyssal = '2'; } catch {}

// Behind the game his title, bar and menu are not there at all: his own fading takes time, and a tab in the background
// puts it off until the garden is shown. Not when the page is loaded anew while one is in: then his bar is what one sees
const setBehind = (is) => document.documentElement.toggleAttribute('data-behind', is);
document.head.insertAdjacentHTML('beforeend', '<style>[data-behind] #m { visibility: hidden !important; opacity: 0 !important; }' +
  ' [data-behind] #m, [data-behind] #m *, [data-behind] canvas { transition: none !important; }</style>');
setBehind(!!window.frameElement && window.frameElement.style.opacity !== '1');

let isClosed = false;
const closing = [];
/** What to let go of when the garden goes, also in the middle of being made */
const onClose = (f) => closing.push(f);
window.closeGarden = () => { isClosed = true; isHeld = true; for (const f of closing.splice(0)) f(); };

/** Somebody is under water and waits: from now on nothing is put off to the next picture of the game */
let isHurried = false;
window.hurryGarden = () => { isHurried = true; };

/** Lets the game draw a picture in between. Goes nowhere once the garden is closed. The timer: hidden tabs draw none */
const calm = () => new Promise((r) => {
  let isDone = false;
  const go = () => { if (!isDone && !isClosed) { isDone = true; r(); } };
  if (isHurried) { setTimeout(go); return; }
  window.requestAnimationFrame(() => setTimeout(go)); setTimeout(go, 100);
});

/** `?wait`: the shaders and the big models are made ready, which takes little memory, and the world itself only once the
 * game calls growGarden(). A phone with little memory does so near the water (#1281) */
const wading = new Promise((r) => { window.growGarden = r; });
if (!new URLSearchParams(location.search).has('wait')) window.growGarden();

/** What a phone keeps of the grown world goes by this; on a computer it is several times as big, and grown on the shore */
const stockKey = (level) => isPhone ? `${GROWN} ${level}` : null;

/** One job of grow.js in a worker of its own. GROW is grow.js with his files in it */
const inWorker = (level, job, buffers = []) => new Promise((done, fail) => {
  const url = URL.createObjectURL(new Blob([`const LV = ${level}, THIN = 1 << LV;\n${GROW}`], { type: 'text/javascript' }));
  const worker = new Worker(url);
  const end = () => { worker.terminate(); URL.revokeObjectURL(url); };
  onClose(end);
  worker.onmessage = (e) => { if (e.data === 'kept') end(); else done(e.data); };
  worker.onerror = (e) => { end(); fail(new Error('The world did not grow: ' + e.message)); };
  worker.postMessage({ ...job, key: stockKey(level) }, buffers);
});
/** The big models need nothing of the rock: begun with the page, and there by the time the rest is */
let modelsGrown = null;
const growModels = (level) => { modelsGrown = inWorker(level, { what: 'models' }); modelsGrown.catch(() => 0); };
/** The world this phone has grown before, or null */
const findWorld = (level) => isPhone ? inWorker(level, { what: 'find' }).catch(() => null) : null;
/** Kept for the next time once the graphics card has its own, when the page lets go of it: while it grows there is no room for a
 * second one. What the page still needs is copied, the rest handed over */
const keepWorld = (level, CI, CG, T, Wd, floors) => {
  if (!isPhone) return;
  const big = [T.vb, T.ib.buffer, Wd.big.buf, Wd.bigF.buf, Wd.small.buf, Wd.glints.buffer, Wd.volD.buffer, Wd.gm.buffer];
  inWorker(level, { what: 'keep', all: { CI, CG, T, Wd, floors } }, big).catch(() => 0);
};
/** The world out of the rock: seconds of work, unless it was found */
const growWorld = async (level, D, flyPts, POSES, found) => {
  const [world, models] = await Promise.all([found || inWorker(level, { what: 'rest', rock: { D, flyPts, POSES } }, [D.buffer]), modelsGrown]);
  return Object.assign(world, models);
};
