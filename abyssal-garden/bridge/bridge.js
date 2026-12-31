// ============================================================================
// ours, not the author's: what the game needs of the garden (#1118)
// ============================================================================
// Runs after main.js in the same function, as his own dev.js does.
//   ?from=x,y,z,tx,ty,tz   where one comes in, and the point looked at
//   tells the game         'ready' once it can be entered, 'surface' when one has come up, 'failed' when the graphics card is gone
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
  };

  window.enterGarden = () => {
    isIn = true; deep = false;
    release();
    F[VX] = F[VY] = F[VZ] = lkx = lky = l2x = l2y = mdx = mdy = 0;
    lookAt(...(hasFrom ? from : POSES[0]));
    F[LAST] = performance.now(); dynN = dynG = dynGN = 0; dynT = -300;
    holdFrames(false);
    go();
  };
  window.parkGarden = () => {
    isIn = false;
    holdFrames(true);
    if (document.pointerLockElement) document.exitPointerLock();
    ui(false); release();
    if (AC) AC.suspend();
  };
  // his own listeners open the menu and go on with the sound; these come after them
  document.addEventListener('pointerlockchange', () => { if (!isIn) ui(false); });
  document.addEventListener('visibilitychange', () => { if (!isIn && AC) AC.suspend(); });

  device.lost.then((l) => { if (l.reason !== 'destroyed') tellGame('failed'); });
  onClose(() => { render = () => 0; keep('abyssalLoad', ''); if (AC) AC.close(); });

  mark('ready');
  tellGame('ready');
}
