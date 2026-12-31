// ============================================================================
// ours, not the author's: what stands before his program (#1118)
// ============================================================================
// The garden is made ready behind the game and then stands still until it is entered, on the thread and the graphics
// card the game draws with. What he does in one go is done here in small steps, or beside it in a worker (main.js.patch.js)
const pageStart = performance.now(), gardenTimes = window.gardenTimes = [];
// [what was begun, seconds since the page was]: read by whoever measures
const mark = (what) => gardenTimes.push([what, +((performance.now() - pageStart) / 1000).toFixed(2)]);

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

/** Lets the game draw a picture in between. Goes nowhere once the garden is closed. The timer: hidden tabs draw none */
const calm = () => new Promise((r) => {
  let isDone = false;
  const go = () => { if (!isDone && !isClosed) { isDone = true; r(); } };
  window.requestAnimationFrame(() => setTimeout(go)); setTimeout(go, 100);
});

/** The world out of the rock, in a worker: seconds of work. GROW is grow.js with his files in it */
const growWorld = (level, D, flyPts, POSES) => new Promise((done, fail) => {
  const url = URL.createObjectURL(new Blob([`const LV = ${level}, THIN = 1 << LV;\n${GROW}`], { type: 'text/javascript' }));
  const worker = new Worker(url);
  const end = () => { worker.terminate(); URL.revokeObjectURL(url); };
  onClose(end);
  worker.onmessage = (e) => { end(); done(e.data); };
  worker.onerror = (e) => { end(); fail(new Error('The world did not grow: ' + e.message)); };
  worker.postMessage({ D, flyPts, POSES }, [D.buffer]);
});
