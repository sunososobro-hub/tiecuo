// Pictures of the real map app with made-up map tiles, for places that cannot reach the tile servers. No real data, made-up hills.
//   npm run build && node tools/preview.mjs <out folder> [name=lat,lon,pitch,yaw,distance ...]     WAIT=45000 ms per picture. Needs playwright and Chrome
// The made-up town is a street grid of 7 x 7 tiles around Yangmei, open country outside; see tile() to add areas or other roads.
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {createRequire} from 'node:module';
const R=createRequire(new URL('../package.json',import.meta.url)),{chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'/opt/npm-tools/node_modules/playwright');const Pbf=R('pbf');
const m={exports:{}};new Function('exports','module',fs.readFileSync(new URL('../src/lib/tile-processing/vector/providers/pbf/vector_tile.js',import.meta.url),'utf8'))(m.exports,m);const Tile=m.exports.Tile;
const B=new URL('../build',import.meta.url).pathname,T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.json':'application/json','.wasm':'application/wasm','.png':'image/png'};
const n=2**16,lat=24.9137*Math.PI/180;const cx=Math.floor((121.1457+180)/360*n),cy=Math.floor((1-Math.log(Math.tan(lat)+1/Math.cos(lat))/Math.PI)/2*n);
function tile(x,y){const keys=['type','osmId','osmType','pathType','width','buildingType'],values=[],features=[];const val=(k,v)=>{values.push({[k]:v,...{}});return values.length-1};
 const zz=v=>(v<<1)^(v>>31);const E=4096;
 const add=(type,tags,pts)=>{const t=[];for(const[k,v]of Object.entries(tags)){t.push(keys.indexOf(k),val(typeof v==='string'?'string_value':k==='width'?'double_value':'sint_value',v))}
  const g=[];let px=0,py=0;pts.forEach(([a,b],i)=>{const X=Math.round(a*E),Y=Math.round(b*E);if(i==0)g.push(9);if(i==1)g.push(((pts.length-1)<<3)|2);g.push(zz(X-px),zz(Y-py));px=X;py=Y});if(type==3)g.push(15);features.push({id:0,type,tags:t,geometry:g})};
 const far=Math.max(Math.abs(x-cx),Math.abs(y-cy));let id=(x%1000)*100000+(y%1000)*100+1;const road=(c,p)=>add(2,{type:'path',osmId:id++,osmType:1,pathType:c},p);
 if(far<=3){road('secondary',[[0,.5],[1,.5]]);for(let k=0;k<4;k++)road('residential',[[.1+k*.25,0],[.1+k*.25,1]]);road('residential',[[0,.2],[1,.2]]);road('residential',[[0,.8],[.5,.82],[1,.8]]);
  // drawn buildings only in the west half: made-up houses must stay near them, the east half has roads alone
  if(x<=cx)for(const u of[.17,.23,.42,.48,.67,.73])for(const v of[.24,.35,.46,.54,.65,.76])add(3,{type:'building',osmId:id++,osmType:1},[[u,v],[u+.02,v],[u+.02,v+.02],[u,v+.02]]);
  // big blocks as the footprint data has them (rows of houses seen as one), and a school which must stay whole
  if(x<=cx){add(3,{type:'building',osmId:id++,osmType:1},[[.13,.514],[.21,.514],[.21,.534],[.13,.534]]);add(3,{type:'building',osmId:id++,osmType:1},[[.38,.514],[.45,.514],[.45,.534],[.38,.534]]);
   add(3,{type:'building',osmId:id++,osmType:1,buildingType:'school'},[[.63,.514],[.71,.514],[.71,.534],[.63,.534]]);
   // an untagged block on the same school ground, which must stay whole too
   add(3,{type:'building',osmId:id++,osmType:1},[[.73,.514],[.81,.514],[.81,.534],[.73,.534]])}
  if((x+y)%3==0)add(3,{type:'farmland',osmId:id++,osmType:1},[[.4,.55],[.55,.55],[.55,.75],[.4,.75]])
  if((x+y)%3==1)add(3,{type:'grass',osmId:id++,osmType:1},[[.63,.25],[.82,.25],[.82,.45],[.63,.45]])
 }else road('unclassified',[[0,.4],[1,.4]]);
 const p=new Pbf();Tile.write({layers:[{version:2,name:'a',features,keys,values,extent:E}]},p);return Buffer.from(p.finish())}
// Made-up elevation in Esri's format (LERC2, uncompressed, 257 x 257): flat 150 m, a terrace 30 m higher north of the town and a 40 m hill east of it. FLAT=1 to leave it out
const height=(e,n)=>150+30*Math.min(1,Math.max(0,(n-120)/80))+40*Math.exp(-((e-260)**2+(n+40)**2)/120**2);
function elevation(z,x,y){const N=257,nz=2**z,m=40075016.7*Math.cos(lat)/2**16,v=new Float32Array(N*N);for(let j=0;j<N;j++)for(let i=0;i<N;i++)v[j*N+i]=height(((x+i/256)/nz*n-cx-.5)*m,(cy+.5-(y+j/256)/nz*n)*m);
 let lo=Infinity,hi=-Infinity;for(const h of v){lo=Math.min(lo,h);hi=Math.max(hi,h)}
 const b=Buffer.alloc(6+4+4+6*4+3*8+4+1+v.length*4);let o=b.write('Lerc2 ');const int=k=>o=b.writeInt32LE(k,o),dbl=k=>o=b.writeDoubleLE(k,o);
 int(3);const sum=o;int(0);for(const k of[N,N,N*N,8,b.length,6])int(k);dbl(0);dbl(lo);dbl(hi);int(0);o=b.writeUInt8(1,o);Buffer.from(v.buffer).copy(b,o);
 let a=0xffff,c=0xffff,q=sum+4,words=Math.floor((b.length-q)/2);while(words){let k=Math.min(words,359);words-=k;do{a+=b[q++]<<8;c+=a+=b[q++]}while(--k);a=(a&0xffff)+(a>>>16);c=(c&0xffff)+(c>>>16)}
 if((b.length-sum-4)&1)c+=a+=b[q]<<8;a=(a&0xffff)+(a>>>16);c=(c&0xffff)+(c>>>16);b.writeUInt32LE(((c<<16)|a)>>>0,sum);return b}
const s=http.createServer((q,r)=>{let u=q.url.split('?')[0];if(u.endsWith('/'))u+='index.html';fs.readFile(B+u,(e,b)=>{r.writeHead(e?404:200,{'content-type':T[path.extname(u)]||'application/octet-stream'});r.end(b)})});await new Promise(y=>s.listen(0,'127.0.0.1',y));
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const [,,out,...asked]=process.argv;fs.mkdirSync(out,{recursive:true});const views=asked.length?asked:['street=24.912878,121.143494,14,0,45','air=24.912380,121.144043,24,60,130','far=24.912131,121.144318,22,45,1500'];const c=await b.newContext({viewport:{width:1000,height:600}});const h={'access-control-allow-origin':'*'};let tiles=0;
await c.route(/^https:/,r=>{const u=r.request().url();const k=u.match(/vector\/16\/(\d+)\/(\d+)/);if(k){tiles++;return r.fulfill({body:tile(+k[1],+k[2]),headers:h})}const g=u.match(/Terrain3D\/ImageServer\/tile\/(\d+)\/(\d+)\/(\d+)/);if(g&&!process.env.FLAT)return r.fulfill({body:elevation(+g[1],+g[3],+g[2]),headers:h});return r.abort()});
for(const v of views){const[name,hash]=v.split('=');const p=await c.newPage();const seen=new Set();p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/Failed to load resource|ERR_/i.test(m.text())&&!seen.has(m.text())&&seen.size<6){seen.add(m.text());console.log(name,m.text().slice(0,300))}});p.on('pageerror',e=>console.log('ERR',e.message));
 await p.goto(`http://127.0.0.1:${s.address().port}/#${hash}`,{waitUntil:'commit',timeout:120000});await p.waitForTimeout(+(process.env.WAIT||45000));await p.screenshot({path:`${out}/${name}.png`,timeout:120000});console.log(name,'tiles',tiles);await p.close()}
await b.close();s.close();
