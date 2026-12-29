// What left the screen for the gear's menu is still there and works (#903), for tools/preview.mjs, standing or driving, phone or computer:
//   PHONE=1 MENU=1 MODE=當殭屍 SIZE=844x390 GPU=webgl PLAY=tools/hud.play.js node tools/preview.mjs <folder>
const say=(name,ok,...more)=>{console.log(ok?'OK ':'BAD',name,...more.map(v=>JSON.stringify(v)));if(!ok)process.exitCode=1};
await p.waitForFunction(()=>document.body.classList.contains('walking'),null,{timeout:180000});
await p.waitForTimeout(8000);await shot('playing');
const seen=s=>p.evaluate(s=>[...document.querySelectorAll(s)].filter(e=>e.getClientRects().length).length,s);
say('no frame count, sound button, view button or report button on the screen',await seen('#frame-meter,.walk-mute,[data-phone=view],[aria-label^=截圖回報]')===0);
await p.evaluate(()=>document.exitPointerLock());
const gear=()=>p.click('[aria-label=選單]',{timeout:60000});
const items=()=>p.$$eval('[data-hud-tool]',all=>all.map(e=>e.textContent));
await gear();const had=await items();say('menu has view, sound, report',had.length===3&&had[0]==='換視角'&&had[2]==='截圖回報',had);await shot('menu');
await p.click('[data-hud-tool=sound]');await gear();say('sound turns over',(await items())[1]!==had[1],await items());
await p.click('[data-hud-tool=sound]');await gear();say('and back',(await items())[1]===had[1]);
await p.click('[data-hud-tool=view]');await p.waitForTimeout(3000);await shot('view');
await gear();await p.click('[data-hud-tool=shot]');
say('the report says how it went',await p.waitForSelector('[role=status]:has-text("送")',{timeout:90000}).then(()=>true,()=>false));await shot('report');
await gear();await p.getByRole('button',{name:'顯示幀率'}).click();await p.waitForTimeout(3000);say('the menu brings the frame count back',await seen('#frame-meter')===1);
