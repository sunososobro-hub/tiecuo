// ============================================================================
// ours, not the author's: what the game needs of the garden (#1118)
// ============================================================================
// Runs after main.js in the same function, as his own dev.js does.
//   ?from=x,y,z,tx,ty,tz   where one comes in, and the point looked at
//   tells the game         'ready' once it is drawn, 'surface' when one has come up, 'failed' when the graphics card is gone
//   closeGarden()          lets go of the graphics card and the sound at once, before the game takes the page away
{
  const from = (new URLSearchParams(location.search).get('from') || '').split(',').map(Number);
  if (from.length === 6 && from.every(Number.isFinite)) lookAt(...from);

  // the start menu is skipped; Esc still opens it, and there one can go back too
  go();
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

  device.lost.then((l) => { if (l.reason !== 'destroyed') tellGame('failed'); });
  window.closeGarden = () => {
    render = () => 0;
    keep('abyssalLoad', '');
    if (AC) AC.close();
    device.destroy();
  };

  requestAnimationFrame(() => requestAnimationFrame(() => tellGame('ready')));
}
