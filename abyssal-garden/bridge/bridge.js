// ============================================================================
// ours, not the author's: what the game needs of the garden (#1118)
// ============================================================================
// Runs after main.js in the same function, as his own dev.js does.
//   ?from=x,y,z,tx,ty,tz   where one comes in, and the point looked at
//   tells the game         'step' on the way there, 'ready' once it can be entered, 'surface' when one has come up, 'failed' and
//                          why when the graphics card is gone or it is no fun at this pace
//   ?wait                  (before.js) only what takes little memory, until growGarden()
//   growGarden()           (before.js) goes on to the world itself
//   hurryGarden()          (before.js) somebody waits for it
//   enterGarden()          from the start again; nothing is drawn before
//   parkGarden()           stands still and is silent until it is entered again
//   closeGarden()          (before.js) lets go of the graphics card and the sound at once, before the game takes the page away
{
  const from = (new URLSearchParams(location.search).get('from') || '').split(',').map(Number);
  const hasFrom = from.length === 6 && from.every(Number.isFinite);
  let isIn = false;

  // no start menu. At once: his menu takes the keys away from the game a moment after it opens
  ui(false);
  holdFrames(true);

  // Esc opens the menu, and there one can go back too
  const back = document.createElement('button');
  back.textContent = '回到島上';
  back.onclick = () => tellGame('surface');
  bDive.after(back);

  // his camera stops 1.2 m under the surface
  let deep = false;
  const draw = render;
  render = () => {
    draw();
    if (F[CY] < -3) deep = true;
    else if (deep && F[CY] > -1.5) { deep = false; tellGame('surface'); }
    if (isPhone) watchPace();
  };

  // his picture has given up pixels and distance by then: a phone that still draws fewer than 10 a second is taken back
  const SLOW = 100, PATIENCE = 8;
  let slowFor = 0, count = 0, since = 0;
  const watchPace = () => {
    const now = performance.now(), gone = now - since;
    // the first frame, or one was away
    if (!since || gone > 5e3) { since = now; count = slowFor = 0; return; }
    count++;
    if (gone < 1e3) return;
    slowFor = gone / count > SLOW ? slowFor + gone / 1e3 : 0;
    since = now; count = 0;
    if (slowFor > PATIENCE) { slowFor = 0; tellGame('failed', { why: 'slow' }); }
  };

  // his `go` without the full screen: on a phone the game has it already, and has laid the page on its side
  const swim = () => { sound(); ui(false); bDive.textContent = 'Resume'; if (!isPhone) capture(); };
  bDive.onclick = swim;
  if (isPhone) $('q').style.display = 'none';

  window.enterGarden = () => {
    isIn = true; deep = false;
    // models that came after the world
    startLife();
    release();
    F[VX] = F[VY] = F[VZ] = lkx = lky = l2x = l2y = mdx = mdy = 0;
    lookAt(...(hasFrom ? from : POSES[0]));
    F[LAST] = performance.now(); dynN = dynG = dynGN = 0; dynT = -300;
    since = 0;
    holdFrames(false);
    swim();
    // what was hidden is so by his styles too from here on, before they may move again
    void body.offsetWidth; getComputedStyle($('m')).opacity; getComputedStyle(canvas).filter;
    setBehind(false);
  };
  window.parkGarden = () => {
    isIn = false;
    holdFrames(true);
    if (document.pointerLockElement) document.exitPointerLock();
    setBehind(true);
    ui(false); release();
    if (AC) AC.suspend();
  };
  // his own listeners open the menu and go on with the sound; these come after them
  document.addEventListener('pointerlockchange', () => { if (!isIn) ui(false); });
  document.addEventListener('visibilitychange', () => { if (!isIn && AC) AC.suspend(); });

  device.lost.then((l) => { if (l.reason !== 'destroyed') tellGame('failed', { why: 'lost ' + l.message }); });
  onClose(() => { render = () => 0; keep('abyssalLoad', ''); if (AC) AC.close(); });

  mark('ready', 1);
  tellGame('ready');
}
