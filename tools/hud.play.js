// What left the screen for the gear's menu is still there and works (#903), for tools/preview.mjs, standing or driving, phone or computer:
//   PHONE=1 MENU=1 MODE=當殭屍 SIZE=844x390 GPU=webgl PLAY=tools/hud.play.js node tools/preview.mjs <folder>
const say=(name,ok,...more)=>{console.log(ok?'OK ':'BAD',name,...more.map(v=>JSON.stringify(v)));if(!ok)process.exitCode=1};
await p.waitForFunction(()=>document.body.classList.contains('walking'),null,{timeout:180000});
await p.waitForTimeout(8000);await shot('playing');
const seen=s=>p.evaluate(s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length).length,s);
say('no frame count, sound button, view button or report button on the screen',await seen('#frame-meter,.walk-mute,[data-phone=view],[aria-label^=截圖回報]')===0);
await p.evaluate(()=>document.exitPointerLock());
const gear=()=>p.click('[aria-label=選單]',{timeout:60000});
const shown=name=>p.locator('.pm-menu').getByRole('button',{name,exact:true});
// on a wide screen with a mouse the rest is already unfolded (partmoor#152)
const unfold=async()=>{if(await p.getAttribute('.pm-more','aria-expanded')!=='true')await p.click('.pm-more')};
const word=()=>p.locator('[data-hud-tool=sound]').evaluate(e=>e.firstChild.textContent);
await gear();await shot('menu');const had=await word();
say('menu has view, sound and the place to go to',await seen('[data-hud-tool=view],[data-hud-tool=sound],#go-to-place')===3);
await p.click('[data-hud-tool=sound]');say('sound turns over, the menu stays',await word()!==had,await word());
await p.click('[data-hud-tool=sound]');say('and back',await word()===had);
await unfold();await shot('menu-more');
say('the rest is behind more',await seen('[data-hud-tool=shot],[data-stat=nav-home],[data-stat=nav-settings],[data-stat=frame-meter],[data-stat=copy-perf]')===5);
await shown('繼續').click();say('closes',await seen('.pm-menu')===0);
await gear();await p.click('[data-hud-tool=view]');await p.waitForTimeout(3000);await shot('view');
await gear();await unfold();await p.click('[data-hud-tool=shot]');
say('the report says how it went',await p.waitForSelector('[role=status]:has-text("送")',{timeout:90000}).then(()=>true,()=>false));await shot('report');
await gear();await unfold();await shown('顯示幀率').click();await p.waitForTimeout(3000);say('the menu brings the frame count back',await seen('#frame-meter')===1);
