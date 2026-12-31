// Fingers on a phone's game, for tools/preview.mjs (#607): walk, look, fire, the settings with their slider and scrolling, the
// phone really turned in the middle, typing a place. Every point is said as the player sees it, sideways, and put on the page here,
// so the same run does for a page that stays upright (SIZE=390x844) and one that lies (SIZE=844x390).
//   PHONE=1 MENU=1 SIZE=390x844 GPU=webgl AT=22.66045,121.47445 MESHMOOR=../meshmoor PLAY=tools/phone-touch.play.js node tools/preview.mjs <folder>
const cdp=await p.context().newCDPSession(p),size=p.viewportSize(),upright=size.height>size.width,W=Math.max(size.width,size.height),H=Math.min(size.width,size.height);
// how the picture lies in the page: not turned, or with its left edge at the top (left) or the bottom (right)
let lies=!upright,side='left';const at=([x,y],id=0)=>lies?{x,y,id}:side==='left'?{x:H-y,y:x,id}:{x:y,y:W-x,id};
const send=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points});
// the app's own actions, among what its panels were given
const state=()=>p.evaluate(()=>{if(!window.gameActions)for(const e of document.querySelectorAll('*')){const k=Object.keys(e).find(k=>k.startsWith('__reactContainer$'));const todo=k?[e[k]]:[];while(todo.length&&!window.gameActions){const f=todo.pop();if(!f)continue;const v=f.memoizedProps?.value;if(v&&typeof v.getControlsStateHash==='function')window.gameActions=v;todo.push(f.sibling,f.child)}}
 const[lat,lon,pitch,yaw]=gameActions.getControlsStateHash().replace('#','').split(',').map(Number);return{lat,lon,pitch,yaw,mode:document.querySelector('[data-mode]')?.dataset.mode,inner:[innerWidth,innerHeight],turned:document.documentElement.dataset.turned}});
const drag=async(from,to,{hold=0,steps=6,during}={})=>{await send('touchStart',[at(from)]);for(let i=1;i<=steps;i++){await send('touchMove',[at(from.map((v,k)=>v+(to[k]-v)*i/steps))]);await p.waitForTimeout(60)}await p.waitForTimeout(hold);const seen=during&&await during();await send('touchEnd',[]);await p.waitForTimeout(1500);return seen};
const tap=async to=>{await send('touchStart',[at(to)]);await p.waitForTimeout(80);await send('touchEnd',[]);await p.waitForTimeout(1200)};
// where something is for the player
const where=async s=>{const b=await p.locator(s).first().boundingBox();const c=[b.x+b.width/2,b.y+b.height/2];return lies?c:side==='left'?[c[1],H-c[0]]:[W-c[1],c[0]]};
const say=(name,ok,...more)=>{console.log(ok?'OK ':'BAD',name,...more.map(v=>JSON.stringify(v)));if(!ok)process.exitCode=1};
const turnBetween=(a,b)=>((b-a+540)%360)-180;
if(process.env.MODE==='飆車')await p.waitForFunction(()=>document.querySelector('[data-mode]')?.dataset.mode==='drive',null,{timeout:120000});
const s0=await state();say('sideways picture',s0.inner[0]===W&&s0.inner[1]===H,s0);
if(s0.mode==='drive'){
 const gas=await where('[data-phone=gas]'),left=await where('[data-phone=left]');await shot('drive');
 await send('touchStart',[at(gas,1)]);await p.waitForTimeout(3000);await send('touchStart',[at(gas,1),at(left,2)]);await p.waitForTimeout(2500);await shot('drive-left');await send('touchEnd',[]);
 await p.waitForTimeout(2000);const s=await state();say('gas and left drive to the left',Math.hypot(s.lat-s0.lat,s.lon-s0.lon)>3e-5&&turnBetween(s0.yaw,s.yaw)<-1,s0,s);
 const brake=await where('[data-phone=brake]');await send('touchStart',[at(brake)]);await p.waitForTimeout(4000);await send('touchEnd',[]);await p.waitForTimeout(1500);
 const out=await where('[data-action=E]').catch(()=>null);if(out){await tap(out);await p.waitForTimeout(2000)}say('out of the car',(await state()).mode==='walk',await state());return}
const mode=await drag([W*.12,H*.7],[W*.12,H*.7-70],{hold:5000,during:async()=>{await shot('walking');return(await state()).mode}});const s1=await state();
say('left thumb up walks',mode==='moving'&&Math.hypot(s1.lat-s0.lat,s1.lon-s0.lon)>5e-6,mode,s1);
await drag([W*.55,H*.4],[W*.55+100,H*.4]);const s2=await state();say('to the right looks right only',turnBetween(s1.yaw,s2.yaw)>10&&Math.abs(s2.pitch-s1.pitch)<4,s1,s2);
await drag([W*.55,H*.3],[W*.55,H*.3+60]);const s3=await state();say('down looks down only',s3.pitch-s2.pitch>5&&Math.abs(turnBetween(s2.yaw,s3.yaw))<4,s2,s3);
const ammo=()=>p.evaluate(()=>document.body.innerText.match(/(\d+)\s*發/)?.[1]);
const before=await ammo();await send('touchStart',[at(await where('[data-action=fire]'))]);await p.waitForTimeout(1500);await shot('fire');await send('touchEnd',[]);await p.waitForTimeout(1500);say('the trigger fires',+(await ammo()??0)<+before,before,await ammo());
await tap(await where('[aria-label=選單]'));await tap(await where('[data-hud-tool=view]'));await p.waitForTimeout(2500);await shot('view');
await tap(await where('[aria-label=選單]'));await shot('menu');
const box=await where('#go-to-place');await tap(box);say('typing: the field has the focus',await p.evaluate(()=>document.activeElement.id==='go-to-place'));await shot('typing');
// no emulated phone has a keyboard: said to be there, over the lower part of the page
if(upright){await p.evaluate(()=>{Object.defineProperty(visualViewport,'height',{configurable:true,get:()=>480});visualViewport.dispatchEvent(new Event('resize'))});await p.waitForTimeout(500);const b=await p.locator('#go-to-place').boundingBox();say('the keyboard does not cover the field',b.y+b.height<=480&&b.y>=0,b);await tap(await where('#go-to-place'));await shot('keyboard');await p.evaluate(()=>{delete visualViewport.height;visualViewport.dispatchEvent(new Event('resize'))})}
await p.evaluate(()=>document.activeElement.blur());await p.waitForTimeout(800);
await tap(await where('.pm-more'));await tap(await where('button:text-is("設定")'));await shot('settings');
const slider='input[aria-label=總音量]',scroller=()=>p.evaluate(()=>{let e=document.querySelector('input[aria-label=總音量]');while(e&&!(e.scrollHeight>e.clientHeight+4&&/auto|scroll/.test(getComputedStyle(e).overflowY)))e=e.parentElement;return e?e.scrollTop:null});
const top0=await scroller(),mid=await where('div:text-is("按住射")');await drag([mid[0],H*.8],[mid[0],H*.35],{steps:12});const top1=await scroller();say('a finger up scrolls the settings',top1>top0,top0,top1);await shot('scrolled');
await p.locator(slider).evaluate(e=>e.scrollIntoView({block:'center'}));await p.waitForTimeout(500);
const v0=await p.locator(slider).inputValue(),b=await p.locator(slider).boundingBox(),long=lies?b.width:b.height,c=await where(slider);await drag([c[0]+long/2-10,c[1]],[c[0]-long/4,c[1]],{steps:10});const v1=await p.locator(slider).inputValue();say('the slider follows the finger',Math.abs(v1-25)<=10,v0,v1);await shot('slider');
if(upright){const mark=await p.evaluate(()=>window.mark=Math.random());
 const round=async to=>{await p.getByRole('button',{name:'轉過來'}).evaluate(e=>e.scrollIntoView({block:'center'}));await p.waitForTimeout(300);await tap(await where('button:text-is("轉過來")'));side=to;await p.waitForTimeout(1500);say('turned round',(await state()).turned===to)};
 await round('right');await shot('other-side');await tap(await where('[aria-label=選單]'));const r0=await state();await drag([W*.55,H*.4],[W*.55+100,H*.4]);const r1=await state();say('looks right on the other side too',turnBetween(r0.yaw,r1.yaw)>10,r0.yaw,r1.yaw);
 await tap(await where('[aria-label=選單]'));await tap(await where('.pm-more'));await tap(await where('button:text-is("設定")'));await round('left');await tap(await where('[aria-label=選單]'));
 await p.setViewportSize({width:size.height,height:size.width});await p.waitForTimeout(6000);lies=true;await shot('really-turned');const s=await state();say('really turned: not turned twice',s.turned==='no'&&s.inner[0]===W,s);
 await drag([W*.55,H*.4],[W*.55+100,H*.4]);const t=await state();say('and still looks right',turnBetween(s.yaw,t.yaw)>10,s.yaw,t.yaw);
 await p.setViewportSize(size);await p.waitForTimeout(4000);lies=false;await shot('upright-again');const u=await state();say('upright again',u.turned==='left'&&u.inner[0]===W&&await p.evaluate(()=>window.mark)===mark,u)}
