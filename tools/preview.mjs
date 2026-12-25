// Pictures of the real map app with made-up map tiles, for places that cannot reach the tile servers. No real data, made-up hills.
//   npm run build && node tools/preview.mjs <out folder> [name=lat,lon,pitch,yaw,distance ...]     WAIT=45000 ms per picture. Needs playwright and Chrome
// CLEAN=1 leaves out the buttons and panels. A second made-up town lies along the real line of the street in Luzhou (issue #91, streetRows.ts): street91 in the views below
// The made-up town is a street grid of 7 x 7 tiles around Yangmei, open country outside; see tile() to add areas or other roads.
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import zlib from 'node:zlib';import {createRequire} from 'node:module';
const R=createRequire(new URL('../package.json',import.meta.url)),{chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'/opt/npm-tools/node_modules/playwright');const Pbf=R('pbf');
const m={exports:{}};new Function('exports','module',fs.readFileSync(new URL('../src/lib/tile-processing/vector/providers/pbf/vector_tile.js',import.meta.url),'utf8'))(m.exports,m);const Tile=m.exports.Tile;
const B=new URL('../build',import.meta.url).pathname,T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.json':'application/json','.wasm':'application/wasm','.png':'image/png'};
const n=2**16,lat=24.9137*Math.PI/180;const cx=Math.floor((121.1457+180)/360*n),cy=Math.floor((1-Math.log(Math.tan(lat)+1/Math.cos(lat))/Math.PI)/2*n);
// Luzhou: one main street through the MRT station, side streets, and outlines as footprint data has them: uneven, set back 3 to 8 m, with gaps. In tiles, m = meters
const LZ={x:54882.759,y:28049.025},LZm=40075016.7*Math.cos(25.0805*Math.PI/180)/2**16,LZd=(()=>{const h=Math.hypot(2.49,1.81);return[2.49/h,1.81/h]})();
const lz=(s,d)=>[LZ.x+(LZd[0]*s-LZd[1]*d)/LZm,LZ.y+(LZd[1]*s+LZd[0]*d)/LZm];
const luzhou=(()=>{let r=91;const rnd=()=>(r=r*16807%2147483647)/2147483647;const houses=[],sides=[-330,-215,-95,40,150,270,380];
 for(const side of[1,-1])for(let s=-440;s<440;){const w=[9,14,22,30,46][Math.floor(rnd()*5)],d0=10+rnd()*5,deep=11+rnd()*8;const hit=sides.find(q=>s<q+6&&s+w>q-6);if(hit!==undefined){s=hit+6.5;continue}
  houses.push([[s,d0],[s+w,d0+rnd()],[s+w,d0+deep],[s,d0+deep]].map(([a,b])=>lz(a,b*side)));if(side<0)houses.at(-1).reverse();s+=w+[.3,1.2,3,5,11][Math.floor(rnd()*5)]}
 for(const side of[1,-1])for(const row of[48,75])for(let s=-430;s<430;s+=24)if(!sides.some(q=>Math.abs(s+9-q)<16))houses.push([[s,row],[s+18,row],[s+18,row+11],[s,row+11]].map(([a,b])=>lz(a,b*side))),side<0&&houses.at(-1).reverse();
 return{houses,sides}})();
function clipLine(a,b,x,y){const e=.03;let t0=0,t1=1;for(const[p,q,lo]of[[a[0],b[0],x],[a[1],b[1],y]]){const d=q-p;if(Math.abs(d)<1e-12){if(p<lo-e||p>lo+1+e)return null;continue}const u=(lo-e-p)/d,v=(lo+1+e-p)/d;t0=Math.max(t0,Math.min(u,v));t1=Math.min(t1,Math.max(u,v))}return t0<t1?[t0,t1].map(t=>[a[0]+(b[0]-a[0])*t-x,a[1]+(b[1]-a[1])*t-y]):null}
function tile(x,y){const keys=['type','osmId','osmType','pathType','width','buildingType'],values=[],features=[];const val=(k,v)=>{values.push({[k]:v,...{}});return values.length-1};
 const zz=v=>(v<<1)^(v>>31);const E=4096;
 const add=(type,tags,pts)=>{const t=[];for(const[k,v]of Object.entries(tags)){t.push(keys.indexOf(k),val(typeof v==='string'?'string_value':k==='width'?'double_value':'sint_value',v))}
  const g=[];let px=0,py=0;pts.forEach(([a,b],i)=>{const X=Math.round(a*E),Y=Math.round(b*E);if(i==0)g.push(9);if(i==1)g.push(((pts.length-1)<<3)|2);g.push(zz(X-px),zz(Y-py));px=X;py=Y});if(type==3)g.push(15);features.push({id:0,type,tags:t,geometry:g})};
 const far=Math.max(Math.abs(x-cx),Math.abs(y-cy));let id=(x%1000)*100000+(y%1000)*100+1;const road=(c,p)=>add(2,{type:'path',osmId:id++,osmType:1,pathType:c},p);
 if(Math.abs(x-54882)<=2&&Math.abs(y-28049)<=2){
  const main=clipLine(lz(-600,0),lz(600,0),x,y);if(main)road('secondary',main);
  for(const q of luzhou.sides){const c=clipLine(lz(q,-120),lz(q,120),x,y);if(c)road('residential',c)}for(const d of[-38,38]){const c=clipLine(lz(-450,d),lz(450,d),x,y);if(c)road('residential',c)}
  luzhou.houses.forEach((h,i)=>{const xs=h.map(p=>p[0]-x),ys=h.map(p=>p[1]-y);if(Math.max(...xs)>0&&Math.min(...xs)<1&&Math.max(...ys)>0&&Math.min(...ys)<1)add(3,{type:'building',osmId:4000000+i,osmType:1},h.map(p=>[p[0]-x,p[1]-y]))})
 }else if(far<=3){road('secondary',[[0,.5],[1,.5]]);for(let k=0;k<4;k++)road('residential',[[.1+k*.25,0],[.1+k*.25,1]]);road('residential',[[0,.2],[1,.2]]);road('residential',[[0,.8],[.5,.82],[1,.8]]);
  // drawn buildings only in the west half: made-up houses must stay near them, the east half has roads alone
  if(x<=cx)for(const u of[.17,.23,.42,.48,.67,.73])for(const v of[.24,.35,.46,.54,.65,.76])add(3,{type:'building',osmId:id++,osmType:1},[[u,v],[u+.02,v],[u+.02,v+.02],[u,v+.02]]);
  // big blocks as the footprint data has them (rows of houses seen as one), and a school which must stay whole
  if(x<=cx){add(3,{type:'building',osmId:id++,osmType:1},[[.13,.514],[.21,.514],[.21,.534],[.13,.534]]);add(3,{type:'building',osmId:id++,osmType:1},[[.38,.514],[.45,.514],[.45,.534],[.38,.534]]);
   add(3,{type:'building',osmId:id++,osmType:1,buildingType:'school'},[[.63,.514],[.71,.514],[.71,.534],[.63,.534]]);
   // an untagged block on the same school ground, which must stay whole too
   add(3,{type:'building',osmId:id++,osmType:1},[[.73,.514],[.81,.514],[.81,.534],[.73,.534]]);
   // an L-shaped block on the corner of two roads
   add(3,{type:'building',osmId:id++,osmType:1},[[.612,.211],[.688,.211],[.688,.232],[.633,.232],[.633,.28],[.612,.28]])}
  if((x+y)%3==0)add(3,{type:'farmland',osmId:id++,osmType:1},[[.4,.55],[.55,.55],[.55,.75],[.4,.75]])
  if((x+y)%3==1)add(3,{type:'grass',osmId:id++,osmType:1},[[.63,.25],[.82,.25],[.82,.45],[.63,.45]])
 }else road('unclassified',[[0,.4],[1,.4]]);
 const p=new Pbf();Tile.write({layers:[{version:2,name:'a',features,keys,values,extent:E}]},p);return Buffer.from(p.finish())}
// The app reads its map from one PMTiles file (fetchVectorTile.ts), so the made-up tiles within 12 tiles of both towns go into one, uncompressed
async function archive(){const{zxyToTileId}=await import(new URL('../node_modules/pmtiles/dist/esm/index.js',import.meta.url));const all=new Map();
 for(const[ox,oy]of[[cx,cy],[54882,28049]])for(let y=oy-12;y<=oy+12;y++)for(let x=ox-12;x<=ox+12;x++)all.set(zxyToTileId(16,x,y),tile(x,y));
 const entries=[...all].sort((a,b)=>a[0]-b[0]),p=new Pbf();p.writeVarint(entries.length);entries.forEach(([id],i)=>p.writeVarint(id-(i?entries[i-1][0]:0)));entries.forEach(()=>p.writeVarint(1));entries.forEach(e=>p.writeVarint(e[1].length));entries.forEach((e,i)=>p.writeVarint(i?0:1));
 const root=Buffer.from(p.finish()),meta=Buffer.from('{}'),data=Buffer.concat(entries.map(e=>e[1])),head=Buffer.alloc(127);if(root.length>16384-127)throw Error('Root directory too long');head.write('PMTiles');head[7]=3;
 const at=127+root.length+meta.length;[127,root.length,127+root.length,meta.length,at,0,at,data.length,entries.length,entries.length,entries.length].forEach((v,i)=>head.writeBigUInt64LE(BigInt(v),8+i*8));head.set([1,1,1,1,16,16],96);
 return Buffer.concat([head,root,meta,data])}
// Made-up elevation as Terrarium PNG tiles (256 x 256): flat 150 m, a terrace 30 m higher north of the town and a 40 m hill east of it. FLAT=1 to leave it out
const height=(e,n)=>150+30*Math.min(1,Math.max(0,(n-120)/80))+40*Math.exp(-((e-260)**2+(n+40)**2)/120**2);
function chunk(type,data){const b=Buffer.alloc(12+data.length);b.writeUInt32BE(data.length,0);b.write(type,4);data.copy(b,8);b.writeUInt32BE(zlib.crc32(b.subarray(4,8+data.length)),8+data.length);return b}
function elevation(z,x,y){const N=256,nz=2**z,m=40075016.7*Math.cos(lat)/2**16,raw=Buffer.alloc(N*(1+N*3));for(let j=0;j<N;j++)for(let i=0;i<N;i++){const h=height(((x+i/256)/nz*n-cx-.5)*m,(cy+.5-(y+j/256)/nz*n)*m)+32768,o=j*(1+N*3)+1+i*3;raw[o]=h>>8;raw[o+1]=h&255;raw[o+2]=Math.floor(h%1*256)}
 const head=Buffer.alloc(13);head.writeUInt32BE(N,0);head.writeUInt32BE(N,4);head[8]=8;head[9]=2;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])}
const s=http.createServer((q,r)=>{let u=q.url.split('?')[0];if(u.endsWith('/'))u+='index.html';fs.readFile(B+u,(e,b)=>{r.writeHead(e?404:200,{'content-type':T[path.extname(u)]||'application/octet-stream'});r.end(b)})});await new Promise(y=>s.listen(0,'127.0.0.1',y));
const b=await chromium.launch({executablePath:'/usr/bin/google-chrome',args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const [,,out,...asked]=process.argv;fs.mkdirSync(out,{recursive:true});const views=asked.length?asked:['street=24.912878,121.143494,14,0,45','air=24.912380,121.144043,24,60,130','street91=25.08046,121.48010,4.9,306,20','far=24.912131,121.144318,22,45,1500'];const c=await b.newContext({viewport:{width:1000,height:600}});const h={'access-control-allow-origin':'*'};let tiles=0;const map=await archive();
await c.route(/^https:/,r=>{const u=r.request().url();if(u.endsWith('/v/map.json'))return r.fulfill({json:{file:'preview.pmtiles',area:'preview',timestamp:''},headers:h});
 if(u.endsWith('/preview.pmtiles')){if(r.request().method()==='OPTIONS')return r.fulfill({status:204,headers:{...h,'access-control-allow-headers':'range'}});tiles++;const[from,to]=(r.request().headers().range||`bytes=0-${map.length-1}`).match(/\d+/g).map(Number),part=map.subarray(from,to+1);return r.fulfill({status:206,body:part,headers:{...h,'content-range':`bytes ${from}-${from+part.length-1}/${map.length}`,'content-length':String(part.length)}})}
 const g=u.match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/);if(g&&!process.env.FLAT)return r.fulfill({body:elevation(+g[1],+g[2],+g[3]),headers:h});return r.abort()});
for(const v of views){const[name,hash]=v.split('=');const p=await c.newPage();const seen=new Set();p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/Failed to load resource|ERR_/i.test(m.text())&&!seen.has(m.text())&&seen.size<6){seen.add(m.text());console.log(name,m.text().slice(0,300))}});p.on('pageerror',e=>console.log('ERR',e.message));
 await p.goto(`http://127.0.0.1:${s.address().port}/#${hash}`,{waitUntil:'commit',timeout:120000});await p.waitForTimeout(+(process.env.WAIT||45000));if(process.env.CLEAN)await p.evaluate(()=>{const c=[...document.querySelectorAll('canvas')].sort((a,b)=>b.clientWidth-a.clientWidth)[0];for(let e=c;e&&e!==document.body;e=e.parentElement)for(const o of e.parentElement.children)if(o!==e)o.style.visibility='hidden'});await p.screenshot({path:`${out}/${name}.png`,timeout:120000});console.log(name,'tiles',tiles);await p.close()}
await b.close();s.close();
