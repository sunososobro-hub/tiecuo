// Driving with thumbs on a phone held sideways, for tools/preview.mjs (#613): the car goes only while the gas is held, the same
// thumb slides to the brake and back, the arrows work meanwhile.
// 飆車 has to be on the home page (MoreModes in Menu.tsx, for the build that is tried only). NODRAW=1 is many times faster, with empty pictures.
//   PHONE=1 MENU=1 MODE=飆車 SIZE=844x390 GPU=webgl PLAY=tools/phone-drive.play.js node tools/preview.mjs <folder>
const cdp=await p.context().newCDPSession(p);
const touch=(type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
const where=async s=>{const b=await p.locator(s).first().boundingBox();return[b.x+b.width/2,b.y+b.height/2]};
// the app's own actions, among what its panels were given
const look=()=>p.evaluate(()=>{if(!window.gameActions)for(const e of document.querySelectorAll('*')){const k=Object.keys(e).find(k=>k.startsWith('__reactContainer$'));const todo=k?[e[k]]:[];while(todo.length&&!window.gameActions){const f=todo.pop();if(!f)continue;const v=f.memoizedProps?.value;if(v&&typeof v.getControlsStateHash==='function')window.gameActions=v;todo.push(f.sibling,f.child)}}
 const[lat,lon,,yaw]=gameActions.getControlsStateHash().replace('#','').split(',').map(Number);const on=n=>getComputedStyle(document.querySelector(`[data-phone=${n}]`)).backgroundColor.startsWith('rgba(179');
 return{lat,lon,yaw,mode:document.querySelector('[data-mode]').dataset.mode,gas:on('gas'),brake:on('brake')}});
const metres=(a,b)=>Math.hypot((b.lat-a.lat)*111320,(b.lon-a.lon)*101000);
const moved=async ms=>{const a=await look();await p.waitForTimeout(ms);const b=await look();return[+metres(a,b).toFixed(2),b]};
// without a graphics card a second of the game takes many: waits until it went that far
const goes=async(far,ms=30000)=>{const a=await look();let b=a;for(const end=Date.now()+ms;Date.now()<end&&metres(a,b)<far;b=await look())await p.waitForTimeout(500);return[+metres(a,b).toFixed(2),b]};
const rest=async()=>{for(let i=0;i<40;i++)if((await moved(1500))[0]<.05)return true;return false};
const say=(name,ok,...more)=>{console.log(ok?'OK ':'BAD',name,...more.map(v=>JSON.stringify(v)));if(!ok)process.exitCode=1};
await p.waitForFunction(()=>document.querySelector('[data-mode]')?.dataset.mode==='drive',null,{timeout:120000});
const gas=await where('[data-phone=gas]'),brake=await where('[data-phone=brake]'),left=await where('[data-phone=left]');
let[d,s]=await moved(4000);say('in the car: does not go by itself',d<.1,d,s);await shot('drive-standing');
await touch('touchStart',gas);[d,s]=await goes(3);say('gas held: goes',d>=3&&s.gas,d,s);await shot('drive-gas');
await touch('touchEnd');s=await look();say('gas let go: rolls to a stop',!s.gas&&await rest(),s);
await touch('touchStart',gas);await p.waitForTimeout(2500);const a=await look();await touch('touchStart',gas,left);[d,s]=await goes(4);say('gas and arrow: goes and turns left',d>=4&&((s.yaw-a.yaw+540)%360)-180<-1,d,a.yaw,s.yaw);await shot('drive-turn');
await touch('touchMove',brake,left);[d,s]=await moved(300);say('slid to the brake, arrow still held',s.brake&&!s.gas,s);await shot('drive-brake');
await touch('touchMove',brake,left);say('stands on the brake, not backwards',await rest(),await look());
await touch('touchMove',gas,left);[d,s]=await goes(2);say('slid back to the gas: goes on',d>=2&&s.gas&&!s.brake,d,s);
await touch('touchEnd');say('stands again',await rest());
await touch('touchStart',brake);[d,s]=await goes(1);say('brake held from standing: moves',d>=1&&s.brake,d,s);await touch('touchEnd');await rest();
await touch('touchStart',await where('[data-action=Q]'));await p.waitForTimeout(100);await touch('touchEnd');await p.waitForTimeout(3000);say('out of the car',(await look()).mode==='walk');
