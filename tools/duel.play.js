// Two players in two pages against a real room server (#890), for tools/preview.mjs. The page `p` has begun a game alone: it must be untouched afterwards.
//   npx wrangler dev -c tools/duel/wrangler.jsonc --port 8787 --var 'ORIGIN:*'      (the server, on this machine)
//   DUEL=shoot the survivor shoots him down, leave he drops out, pictures only looks; without it the zombie bites until it is over
//   CONFIG=<config.json with duel.url http://localhost:8787/room and short times> MENU=1 MODE=當殭屍 AT=22.66045,121.47445 WAIT=8000 MESHMOOR=../meshmoor PLAY=tools/duel.play.js node tools/preview.mjs <folder>
const say=(name,ok,...more)=>{console.log(ok?'OK ':'BAD',name,...more.map(v=>JSON.stringify(v)));if(!ok)process.exitCode=1};
const base=new URL(p.url());const home=base.origin+'/';
const saved=()=>p.evaluate(()=>JSON.stringify(Object.entries(localStorage).filter(([k])=>/infect|survival|lesson|record|slot/.test(k)).sort()));
await p.waitForTimeout(4000);await p.goto('about:blank');const c=p.context();
const a=await c.newPage(),b=await c.newPage();
for(const[n,q]of[['zombie',a],['survivor',b]]){q.on('pageerror',e=>say(n+' page error',false,e.message));q.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|ERR_/.test(m.text()))console.log(n,m.text().slice(0,200))})}
// the button on the screen: the mouse is not caught here
const fire=(q,isDown)=>q.evaluate(isDown=>{const e=document.querySelector('[data-action=fire]'),r=e.getBoundingClientRect();e.dispatchEvent(new PointerEvent(isDown?'pointerdown':'pointerup',{bubbles:true,pointerId:7,isPrimary:true,clientX:r.x+r.width/2,clientY:r.y+r.height/2}))},isDown);
// turns until the other one is straight ahead; how far he was off, radians
const face=async q=>{const{width:w,height:h}=q.viewportSize(),t=await q.evaluate(()=>{const t=Number(document.querySelector('.duel-bar i').style.transform.match(/-?[\d.]+/)?.[0]);return Math.atan2(Math.sin(t),Math.cos(t))});
 if(Math.abs(t)>.05){await q.evaluate(()=>document.exitPointerLock());await q.mouse.move(w/2,h/2);await q.mouse.down();await q.mouse.move(w/2+Math.sign(t)*Math.min(w/3,Math.abs(t)*(+process.env.TURNPX||250)),h/2,{steps:3});await q.mouse.up();await q.waitForTimeout(400)}return t};
const pic=(q,n)=>q.screenshot({path:`${out}/${n}.png`,timeout:300000}).catch(()=>console.log('no picture',n));
const press=(q,t)=>q.getByRole('button',{name:t}).first().click({timeout:300000});
const bar=q=>q.evaluate(()=>[...document.querySelectorAll('.duel-bar:not([hidden]) span, .duel-say:not([hidden])')].map(e=>e.textContent).join(' | '));
const ends=q=>q.evaluate(()=>{const e=document.querySelector('.duel-end:not([hidden])');return e?e.innerText:null});
await a.goto(home+'?duel');await a.getByRole('dialog').waitFor({timeout:300000});const before=await a.evaluate(()=>JSON.stringify({...localStorage}));await pic(a,'duel-panel');
// a code nobody has
await b.goto(home+'?room=ZZZZZ');await b.getByRole('dialog').waitFor({timeout:300000});await press(b,/^加入/);await b.getByText('找不到這間房').waitFor({timeout:30000});say('a wrong code is told',true);
await press(a,'開房當殭屍');await a.locator('strong').first().waitFor({timeout:30000});const code=await a.locator('[role=dialog] strong').innerText();await pic(a,'duel-waiting');say('a room with a code',/^[A-Z2-9]{5}$/.test(code),code);
await b.goto(home+'?room='+code);await b.getByRole('dialog').waitFor({timeout:300000});say('the link brings the code',await b.locator('input[aria-label=房號]').inputValue()===code);await press(b,/^加入/);
for(const q of[a,b])await q.waitForFunction(()=>document.body.classList.contains('walking'),null,{timeout:600000});console.log('both on the way');
for(const q of[a,b])await q.locator('.pm-load').waitFor({state:'detached',timeout:600000});
for(const q of[a,b])await q.waitForFunction(()=>/公尺/.test(document.querySelector('.duel-bar:not([hidden])')?.textContent),null,{timeout:300000});
console.log('zombie:',await bar(a),'\nsurvivor:',await bar(b));await pic(a,'duel-zombie');await pic(b,'duel-survivor');
// the survivor walks off: the zombie sees it
const far=async q=>Number((await bar(q)).match(/(\d+) 公尺/)?.[1]);const f0=await far(a);await b.bringToFront();await b.keyboard.down('KeyW');await b.waitForTimeout(6000);await b.keyboard.up('KeyW');await b.waitForTimeout(2500);const[f1,g1]=[await far(a),await far(b)];say('walking off is seen on the other side',f1>f0+2&&Math.abs(f1-g1)<=2,f0,f1,g1);
await pic(b,'duel-away');
if(process.env.DUEL==='pictures'){
 // face to face, each drawn on the other's screen
 for(const q of[b,a]){await q.bringToFront();for(let i=0;i<6&&Math.abs(await face(q))>.1;i++);await q.waitForTimeout(6000);await pic(q,q===a?'sees-survivor':'sees-zombie')}
}else if(process.env.DUEL==='shoot'){
 // turned round, and fire held until the zombie is down
 await b.waitForFunction(()=>!/秒後開始/.test(document.querySelector('.duel-bar').textContent),null,{timeout:120000});
 let down=null;for(let i=0;i<80&&!down;i++){const t=await face(b);if(Math.abs(t)<.3){await fire(b,true);await b.waitForTimeout(2500);if(i<30)await pic(b,'duel-firing');await fire(b,false)}if(i%6===0)console.log(t.toFixed(2),await bar(a));down=await ends(a)}
 await pic(a,'duel-end-zombie');await pic(b,'duel-end-survivor');say('shot down: the survivor has won on both sides',/輸/.test(down)&&/贏/.test(await ends(b)),down)
}else if(process.env.DUEL==='leave'){
 await b.close();await a.waitForFunction(()=>/斷線中/.test(document.querySelector('.duel-bar')?.textContent),null,{timeout:60000});say('the zombie is told he dropped out',true);
 await a.waitForFunction(()=>/自己玩/.test(document.querySelector('.duel-say')?.textContent),null,{timeout:120000});say('and goes on alone',await a.evaluate(()=>document.querySelector('.duel-bar').hidden&&!document.querySelector('.infect-top').hidden));await pic(a,'duel-alone')
}else{
 // the zombie goes after him and bites until it is over
 await a.waitForFunction(()=>!/秒後開始/.test(document.querySelector('.duel-bar').textContent),null,{timeout:120000});
 let over=null,bitten=0;for(let i=0;i<200&&!over;i++){const t=await face(a),d=await far(a);if(d>1&&Math.abs(t)<.5){await a.keyboard.down('KeyW');await a.waitForTimeout(Math.min(1500,d*150));await a.keyboard.up('KeyW')}
  await fire(a,true);await a.waitForTimeout(120);await fire(a,false);await a.waitForTimeout(250);if(i%8===0)console.log(t.toFixed(2),await bar(a),'//',await bar(b));const n=Number((await bar(b)).match(/被咬 (\d)/)?.[1]);if(n>bitten){bitten=n;await pic(b,'duel-bitten');await pic(a,'duel-biting')}over=await ends(a)}
 say('bites were counted on the way',bitten>=2,bitten);
 await pic(a,'duel-end-zombie');await pic(b,'duel-end-survivor');say('the round ends the same on both sides',Boolean(over)&&(/贏/.test(over)!==/贏/.test(await ends(b))),over,await ends(b))
}
const after=await a.evaluate(()=>JSON.stringify({...localStorage}));const[x,y]=[JSON.parse(before),JSON.parse(after)];const changed=[...new Set([...Object.keys(x),...Object.keys(y)])].filter(k=>x[k]!==y[k]);say('the game alone is as it was',!changed.some(k=>/infect|survival|lesson|record|board|tiecuo-game/.test(k)),changed);
await p.goto(home);
