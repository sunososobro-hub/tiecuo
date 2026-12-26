// Pictures of the real map app with made-up map tiles, for places that cannot reach the tile servers. No real data, made-up hills.
//   npm run build && node tools/preview.mjs <out folder> [name=lat,lon,pitch,yaw,distance ...]     WAIT=45000 ms per picture. Needs playwright and Chrome
// TIME=2026-12-26T04:00Z sets the clock: the light on the map follows it. FLAT_LAND=1 takes the hills away
// WALK=1 clicks the middle of the picture to stand there, with made-up hands in the place of the library's; WALK=forward also walks on. TILT=300 turns the head down by that many pixels of mouse. SIZE=390x844 sets the window
// River country (issue #121) is at 24.72438,121.29181; views in docs/map-rules.md
// FRAMES=1 prints how long a frame takes (software drawing: only good for before and after) and how many triangles it has, shadows too, BUILD=folder takes another build
// REAL=1 uses the real map (needs curl and the network), CHROME=path picks the browser
// ENGINE=three draws with the new engine on WebGPU, GPU=webgl takes that away from it (docs/engine-three.md)
// DPR=2 draws as a sharp phone screen does
// PHONE=1 is a touch screen. FIRST=1 presses V: see through one's own eyes. TURN=600 turns round by that many pixels of mouse, to see the person from the front. WALKWAIT=ms on the ground before the picture
// MENU=1 goes through the home page and the page where one chooses (no address is used): pictures of both, then of the chosen town.
//   COUNTY=台南市 picks the county, ROLLS=3 takes so many pictures of new people; use MESHMOOR=<checkout> for the backdrop and the people
// CLEAN=1 leaves out the buttons and panels. A second made-up town lies along the real line of the street in Luzhou (issue #91, streetRows.ts): street91 in the views below
// The made-up town is a street grid of 7 x 7 tiles around Yangmei, open country outside; see tile() to add areas or other roads.
import {execFileSync} from 'node:child_process';import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import zlib from 'node:zlib';import {createRequire} from 'node:module';
const R=createRequire(new URL('../package.json',import.meta.url)),{chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'/opt/npm-tools/node_modules/playwright');const Pbf=R('pbf');
const m={exports:{}};new Function('exports','module',fs.readFileSync(new URL('../src/lib/tile-processing/vector/providers/pbf/vector_tile.js',import.meta.url),'utf8'))(m.exports,m);const Tile=m.exports.Tile;
const B=process.env.BUILD||new URL("../build",import.meta.url).pathname,T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.webp':'image/webp','.json':'application/json','.wasm':'application/wasm','.png':'image/png'};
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
// A river of 45 m, bending, near the coast of Hsinchu. rv(east, south) in meters
const RV={x:54848,y:28120},rv=(e,s)=>[RV.x+.5+e/LZm,RV.y+.5+s/LZm];
{const bend=e=>70*Math.sin(e/170)+18*Math.sin(e/47),half=e=>22+7*Math.sin(e/90+1),side=(a,b,k)=>{const o=[];for(let e=a;e<=b;e+=22)o.push(rv(e,bend(e)+k*half(e)));return o};
 RV.pieces=[[-600,60],[60,720]].map(([a,b])=>[...side(a,b,-1),...side(a,b,1).reverse()]);RV.middle=[-590,-300,-150,0,100,200,300,500,700].map(e=>rv(e,bend(e)));
 RV.stream=[[150,-420],[120,-330],[160,-240],[130,-150],[140,20]].map(p=>rv(...p));RV.pond=[[-250,-260],[-170,-280],[-120,-230],[-150,-180],[-240,-190]].map(p=>rv(...p));
 RV.field=[[170,-300],[420,-300],[420,-60],[170,-60]].map(p=>rv(...p));RV.meadow=[[-60,60],[60,90],[80,230],[-60,230]].map(p=>rv(...p));RV.sea=[[-1500,-900],[-640,-900],[-600,-300],[-590,0],[-610,400],[-650,900],[-1500,900]].map(p=>rv(...p));
 RV.wood=[[370,-560],[900,-520],[860,-190],[560,-165],[370,-180]].map(p=>rv(...p));RV.shrubs=[[60,-200],[130,-200],[130,-160],[60,-160]].map(p=>rv(...p));
 RV.houses=[];for(let e=-280;e<-60;e+=16)for(const k of[-1,1]){const s0=bend(e)+k*(half(e)+16),q=[[e,s0],[e+11,s0],[e+11,s0+14],[e,s0+14]];RV.houses.push(q.map(p=>rv(...p)))}
 RV.roads=[['secondary',[rv(0,-700),rv(0,700)]],['residential',[rv(-600,-140),rv(700,-140)]],['residential',[rv(330,-500),rv(350,500)]]]}
// Sutherland-Hodgman against the tile with its buffer
function clipArea(p){for(const[k,lim,sign]of[[0,-.03,1],[0,1.03,-1],[1,-.03,1],[1,1.03,-1]]){const o=[];p.forEach((b,i)=>{const a=p.at(i-1),da=(a[k]-lim)*sign,db=(b[k]-lim)*sign;if(da*db<0){const t=da/(da-db);o.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t])}if(db>=0)o.push(b)});p=o;if(!p.length)break}return p}
function tile(x,y){const keys=['type','osmId','osmType','pathType','width','buildingType','waterwayType'],values=[],features=[];const val=(k,v)=>{values.push({[k]:v,...{}});return values.length-1};
 const zz=v=>(v<<1)^(v>>31);const E=4096;
 const add=(type,tags,pts)=>{const t=[];for(const[k,v]of Object.entries(tags)){t.push(keys.indexOf(k),val(typeof v==='string'?'string_value':k==='width'?'double_value':'sint_value',v))}
  const g=[];let px=0,py=0;pts.forEach(([a,b],i)=>{const X=Math.round(a*E),Y=Math.round(b*E);if(i==0)g.push(9);if(i==1)g.push(((pts.length-1)<<3)|2);g.push(zz(X-px),zz(Y-py));px=X;py=Y});if(type==3)g.push(15);features.push({id:0,type,tags:t,geometry:g})};
 const area=(type,poly)=>{const c=clipArea(poly.map(([a,b])=>[a-x,b-y]));if(c.length>2)add(3,{type,osmId:7000000+(x%100)*100+y%100,osmType:1},c)};
 const far=Math.max(Math.abs(x-cx),Math.abs(y-cy));let id=(x%1000)*100000+(y%1000)*100+1;const road=(c,p)=>add(2,{type:'path',osmId:id++,osmType:1,pathType:c},p);
 if(Math.abs(x-54882)<=2&&Math.abs(y-28049)<=2){
  const main=clipLine(lz(-600,0),lz(600,0),x,y);if(main)road('secondary',main);
  for(const q of luzhou.sides){const c=clipLine(lz(q,-120),lz(q,120),x,y);if(c)road('residential',c)}for(const d of[-38,38]){const c=clipLine(lz(-450,d),lz(450,d),x,y);if(c)road('residential',c)}
  luzhou.houses.forEach((h,i)=>{const xs=h.map(p=>p[0]-x),ys=h.map(p=>p[1]-y);if(Math.max(...xs)>0&&Math.min(...xs)<1&&Math.max(...ys)>0&&Math.min(...ys)<1)add(3,{type:'building',osmId:4000000+i,osmType:1},h.map(p=>[p[0]-x,p[1]-y]))})
 }else if(Math.abs(x-RV.x)<=3&&Math.abs(y-RV.y)<=3){
  // River country (issue #121): a river in two pieces as OpenStreetMap has them, its centre line, a stream, a pond, two bridges, fields, a wood (issue #249), the sea in the west
  RV.pieces.forEach(p=>area('water',p));area('water',RV.pond);area('farmland',RV.field);area('grass',RV.meadow);area('water',RV.sea);area('forest',RV.wood);area('scrub',RV.shrubs);
  for(const[line,width,waterwayType]of[[RV.middle,20,'river'],[RV.stream,3,'stream']])for(let i=1;i<line.length;i++){const c=clipLine(line[i-1],line[i],x,y);if(c)add(2,{type:'waterway',osmId:7100000+i,osmType:1,width,waterwayType},c)}
  RV.houses.forEach((h,i)=>{const q=h.map(([a,b])=>[a-x,b-y]);if(q.every(([a,b])=>a>0&&a<1&&b>0&&b<1))add(3,{type:'building',osmId:7200000+i,osmType:1},q)});
  for(const[c,line]of RV.roads){const l=clipLine(line[0],line[1],x,y);if(l)road(c,l)}
 }else if(far<=3){road('secondary',[[0,.5],[1,.5]]);for(let k=0;k<4;k++)road('residential',[[.1+k*.25,0],[.1+k*.25,1]]);road('residential',[[0,.2],[1,.2]]);road('residential',[[0,.8],[.5,.82],[1,.8]]);
  // a signalised crossroads (#212), as the map would give it
  if(x===cx&&y===cy)add(1,{type:'trafficSignals',osmId:id++,osmType:1},[[.35,.5]]);
  // drawn buildings only in the west half: made-up houses must stay near them, the east half has roads alone
  if(x<=cx)for(const u of[.17,.23,.42,.48,.67,.73])for(const v of[.24,.35,.46,.54,.65,.76])add(3,{type:'building',osmId:id++,osmType:1},[[u,v],[u+.02,v],[u+.02,v+.02],[u,v+.02]]);
  // big blocks as the footprint data has them (rows of houses seen as one), and a school which must stay whole
  if(x<=cx){add(3,{type:'building',osmId:id++,osmType:1},[[.13,.514],[.21,.514],[.21,.534],[.13,.534]]);add(3,{type:'building',osmId:id++,osmType:1},[[.38,.514],[.45,.514],[.45,.534],[.38,.534]]);
   add(3,{type:'building',osmId:id++,osmType:1,buildingType:'school'},[[.63,.514],[.71,.514],[.71,.534],[.63,.534]]);
   // an untagged block on the same school ground, which must stay whole too
   add(3,{type:'building',osmId:id++,osmType:1},[[.73,.514],[.81,.514],[.81,.534],[.73,.534]]);
   // an L-shaped block on the corner of two roads
   add(3,{type:'building',osmId:id++,osmType:1},[[.612,.211],[.688,.211],[.688,.232],[.633,.232],[.633,.28],[.612,.28]])}
  // a row of townhouses as footprint data has them, right on the road: arcades and shop signs (#181)
  if(x===cx&&y===cy){const m=1/553;for(const[v0,deep]of[[.2+5*m,12],[.2-17*m,12]]){let u=.4;for(const w of[6,6.4,5.8,6.6,13,6,6.2]){add(3,{type:'building',osmId:id++,osmType:1},[[u,v0],[u+w*m,v0],[u+w*m,v0+deep*m],[u,v0+deep*m]]);u+=w*m}}}
  if((x+y)%3==0)add(3,{type:'farmland',osmId:id++,osmType:1},[[.4,.55],[.55,.55],[.55,.75],[.4,.75]])
  if((x+y)%3==1)add(3,{type:'grass',osmId:id++,osmType:1},[[.63,.25],[.82,.25],[.82,.45],[.63,.45]])
 }else road('unclassified',[[0,.4],[1,.4]]);
 const p=new Pbf();Tile.write({layers:[{version:2,name:'a',features,keys,values,extent:E}]},p);return Buffer.from(p.finish())}
// Made-up elevation as Terrarium PNG tiles (256 x 256): flat 150 m, a terrace 30 m higher north of the town and a 40 m hill east of it. FLAT=1 to leave it out
const height=(e,n)=>process.env.FLAT_LAND?150:150+30*Math.min(1,Math.max(0,(n-120)/80))+40*Math.exp(-((e-260)**2+(n+40)**2)/120**2);
function chunk(type,data){const b=Buffer.alloc(12+data.length);b.writeUInt32BE(data.length,0);b.write(type,4);data.copy(b,8);b.writeUInt32BE(zlib.crc32(b.subarray(4,8+data.length)),8+data.length);return b}
function elevation(z,x,y){const N=256,nz=2**z,m=40075016.7*Math.cos(lat)/2**16,raw=Buffer.alloc(N*(1+N*3));for(let j=0;j<N;j++)for(let i=0;i<N;i++){const h=height(((x+i/256)/nz*n-cx-.5)*m,(cy+.5-(y+j/256)/nz*n)*m)+32768,o=j*(1+N*3)+1+i*3;raw[o]=h>>8;raw[o+1]=h&255;raw[o+2]=Math.floor(h%1*256)}
 const head=Buffer.alloc(13);head.writeUInt32BE(N,0);head.writeUInt32BE(N,4);head[8]=8;head[9]=2;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])}
function flatTile(){const N=256,raw=Buffer.alloc(N*(1+N*3));for(let j=0;j<N;j++)for(let i=0;i<N;i++){const o=j*(1+N*3)+1+i*3,edge=i<6||j<6;raw[o]=edge?30:80+(j>>1);raw[o+1]=edge?30:80+(i>>1);raw[o+2]=edge?30:200}
 const head=Buffer.alloc(13);head.writeUInt32BE(N,0);head.writeUInt32BE(N,4);head[8]=8;head[9]=2;return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',head),chunk('IDAT',zlib.deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])}
// The made-up tiles as one PMTiles file, the only kind of map the app reads (fetchVectorTile.ts): 19 x 19 tiles around each town, nothing compressed
const varint=v=>{const o=[];while(v>127){o.push(v%128+128);v=Math.floor(v/128)}o.push(v);return o};
const archive=(()=>{const {zxyToTileId}=R('pmtiles'),seen=new Map();for(const[a,b]of[[cx,cy],[54882,28049],[RV.x,RV.y]])for(let i=-9;i<=9;i++)for(let j=-9;j<=9;j++)seen.set(zxyToTileId(16,a+i,b+j),[a+i,b+j]);
 const list=[...seen].sort((a,b)=>a[0]-b[0]).map(([id,[x,y]])=>({id,data:tile(x,y)}));let at=0;const offsets=list.map(e=>{const o=at;at+=e.data.length;return o});
 const dir=Buffer.from([...varint(list.length),...list.flatMap((e,i)=>varint(e.id-(i?list[i-1].id:0))),...list.flatMap(()=>[1]),...list.flatMap(e=>varint(e.data.length)),...offsets.flatMap(o=>varint(o+1))]);
 const head=Buffer.alloc(127),meta=Buffer.from('{}'),start=127+dir.length+2;head.write('PMTiles');head[7]=3;[127,dir.length,127+dir.length,2,start,0,start,at,list.length,list.length,list.length].forEach((v,i)=>head.writeBigUInt64LE(BigInt(v),8+i*8));
 head[96]=1;head[97]=1;head[98]=1;head[99]=1;head[100]=16;head[101]=16;return Buffer.concat([head,dir,meta,...list.map(e=>e.data)])})();
// The player's right hand as tubes: forearm, palm, four fingers and a thumb. Fingers to -z, back of the hand up
const handGLB=()=>{const P=[],N=[],I=[];const tube=(a,b,ra,rb,flat=1)=>{const d=b.map((v,i)=>v-a[i]),l=Math.hypot(...d),w=d.map(v=>v/l),k=Math.hypot(w[2],w[0]),u=[w[2]/k,0,-w[0]/k],v=[w[1]*u[2]-w[2]*u[1],w[2]*u[0]-w[0]*u[2],w[0]*u[1]-w[1]*u[0]],o=P.length/3,rings=[[-ra,0],[-ra*.7,.7*ra],[0,ra],[l,rb],[l+rb*.7,.7*rb],[l+rb,0]];
 for(const[t,r]of rings)for(let j=0;j<12;j++){const c=Math.cos(j*Math.PI/6),q=Math.sin(j*Math.PI/6),e=t<=0?t/ra:t>=l?(t-l)/rb:0,m=Math.sqrt(Math.max(0,1-e*e));for(let i=0;i<3;i++){P.push(a[i]+w[i]*t+(u[i]*c+v[i]*q*flat)*r);N.push(w[i]*e+(u[i]*c+v[i]*q)*m)}}
 for(let i=0;i<5;i++)for(let j=0;j<12;j++){const n=(j+1)%12,A=o+i*12+j,B=o+i*12+n;I.push(A,B,A+12,B,B+12,A+12)}};
 tube([0,0,.32],[0,0,.03],.045,.028);tube([0,0,0],[0,-.004,-.07],.034,.04,.45);for(const[x,l]of[[-.03,.07],[-.01,.08],[.01,.075],[.03,.058]]){tube([x,0,-.095],[x,-.014,-.095-l*.5],.0095,.009);tube([x,-.014,-.095-l*.5],[x,-.04,-.095-l*.85],.009,.0075)}tube([-.03,-.008,-.02],[-.062,-.02,-.075],.013,.0095);
 const bin=Buffer.concat([new Float32Array(P),new Float32Array(N),new Uint32Array(I)].map(a=>Buffer.from(a.buffer))),n=P.length*4,count=P.length/3;let j=JSON.stringify({asset:{version:'2.0'},scenes:[{nodes:[0]}],nodes:[{mesh:0}],meshes:[{primitives:[{attributes:{POSITION:0,NORMAL:1},indices:2,material:0}]}],materials:[{pbrMetallicRoughness:{baseColorFactor:[.6,.34,.22,1]}}],buffers:[{byteLength:bin.length}],bufferViews:[{buffer:0,byteOffset:0,byteLength:n},{buffer:0,byteOffset:n,byteLength:n},{buffer:0,byteOffset:2*n,byteLength:I.length*4}],accessors:[{bufferView:0,componentType:5126,count,type:'VEC3'},{bufferView:1,componentType:5126,count,type:'VEC3'},{bufferView:2,componentType:5125,count:I.length,type:'SCALAR'}]});while(j.length%4)j+=' ';
 const u32=(...v)=>Buffer.from(new Uint32Array(v).buffer);return Buffer.concat([u32(0x46546C67,2,28+j.length+bin.length,j.length,0x4E4F534A),Buffer.from(j),u32(bin.length,0x004E4942),bin])};
const s=http.createServer((q,r)=>{let u=q.url.split('?')[0];if(u.endsWith('/'))u+='index.html';fs.readFile(B+u,(e,b)=>{r.writeHead(e?404:200,{'content-type':T[path.extname(u)]||'application/octet-stream'});r.end(b)})});await new Promise(y=>s.listen(0,'127.0.0.1',y));
const b=await chromium.launch({executablePath:process.env.CHROME||(fs.existsSync('/usr/bin/google-chrome')?'/usr/bin/google-chrome':undefined),args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist',...(process.env.ENGINE?['--enable-unsafe-webgpu','--use-webgpu-adapter=swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader']:[])]});
const [,,out,...asked]=process.argv;fs.mkdirSync(out,{recursive:true});const views=asked.length?asked:['street=24.912878,121.143494,14,0,45','air=24.912380,121.144043,24,60,130','street91=25.08046,121.48010,4.9,306,20','far=24.912131,121.144318,22,45,1500'];const c=await b.newContext({hasTouch:!!process.env.PHONE,isMobile:!!process.env.PHONE,deviceScaleFactor:+(process.env.DPR||1),viewport:(([width,height])=>({width,height}))((process.env.SIZE||'1000x600').split('x').map(Number))});if(process.env.TIME)await c.addInitScript(t=>{localStorage.setItem('mapTimeMode','0');const D=Date,shift=t-D.now();window.Date=class extends D{constructor(...a){a.length?super(...a):super(D.now()+shift)}static now(){return D.now()+shift}}},Date.parse(process.env.TIME));const h={'access-control-allow-origin':'*'};let tiles=0;
if(process.env.FRAMES)await c.addInitScript(()=>{const P=WebGL2RenderingContext.prototype;window.__tris=0;for(const[name,count,times]of[['drawElements',1],['drawElementsInstanced',1,4],['drawArrays',2],['drawArraysInstanced',2,3]]){const old=P[name];P[name]=function(...a){if(a[0]===this.TRIANGLES)window.__tris+=a[count]/3*(times===undefined?1:a[times]);return old.apply(this,a)}}});
await c.route(/^https:/,r=>{const u=r.request().url();
 // REAL=1 reads our own map over the network instead (roads and houses as they are; the hills stay made up, so use FLAT_LAND=1)
 if(process.env.REAL&&u.startsWith('https://tiecuo-map.')){const range=r.request().headers().range;const body=execFileSync('curl',['-sSf',...(range?['-H','range: '+range]:[]),u],{maxBuffer:1e8});tiles++;return r.fulfill({status:range?206:200,body,headers:{...h,'access-control-allow-headers':'*'}})}
 // MESHMOOR=<checkout> answers for the model library with the files of that checkout (real people and hands)
 if(process.env.MESHMOOR&&u.startsWith('https://models.jovenven.com/')){const q=decodeURIComponent(u.slice(28).split('?')[0]);if(q.startsWith('o/')){const f=path.join(process.env.MESHMOOR,q.slice(2));return fs.existsSync(f)?r.fulfill({body:fs.readFileSync(f),headers:h}):r.fulfill({status:404,headers:h})}if(q.startsWith('v/')&&q.endsWith('version.json'))return r.fulfill({json:{ref:'0'.repeat(40)},headers:h});const files=Object.fromEntries(execFileSync('git',['-C',process.env.MESHMOOR,'ls-files'],{maxBuffer:1e8}).toString().split('\n').map(f=>[f,f]));return r.fulfill({json:{files},headers:h})}
 // the flat map's tiles (2D, far up): a made-up picture, redder to the south and greener to the east, with a dark edge at the north and west
 if(u.startsWith('https://tile.openstreetmap.org/'))return r.fulfill({body:flatTile(),headers:h});
 if(u.endsWith('/v/map.json'))return r.fulfill({json:{file:'t/made-up.pmtiles',area:'made-up',timestamp:''},headers:h});
 if(u.endsWith('/t/made-up.pmtiles')){const[,from,to]=(r.request().headers().range||'').match(/(\d+)-(\d+)/)||[0,0,archive.length-1];tiles++;const part=archive.subarray(+from,+to+1);return r.fulfill({status:206,body:part,headers:{...h,'access-control-allow-headers':'*','content-range':`bytes ${from}-${+from+part.length-1}/${archive.length}`}})}if(process.env.WALK&&u.endsWith('/v/main.json'))return r.fulfill({json:{files:{'styles/modern/realistic/characters/hands_human.glb':'made-up-hands'}},headers:h});if(process.env.WALK&&u.endsWith('/o/made-up-hands'))return r.fulfill({body:handGLB(),headers:h});const g=u.match(/terrarium\/(\d+)\/(\d+)\/(\d+)\.png/);if(g&&!process.env.FLAT)return r.fulfill({body:elevation(+g[1],+g[2],+g[3]),headers:h});if(/interpreter/.test(u)){const at=(a,b)=>({lat:Math.atan(Math.sinh(Math.PI*(1-2*(cy+b)/n)))*180/Math.PI,lon:(cx+a)/n*360-180});return r.fulfill({json:{elements:[{type:'node',id:1,...at(.43,.47),tags:{shop:'convenience',brand:'7-Eleven'}},{type:'node',id:2,...at(.43,.55),tags:{shop:'convenience',brand:'全家便利商店'}}]},headers:h})}return r.abort()});
const query='?'+[process.env.WALK==='link'?'':'fly',process.env.ENGINE&&`engine=${process.env.ENGINE}`,process.env.GPU&&`gpu=${process.env.GPU}`].filter(Boolean).join('&');
if(process.env.MENU){const p=await c.newPage();p.on('pageerror',e=>console.log('ERR',e.message));p.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|ERR_/.test(m.text()))console.log(m.text().slice(0,300))});
 const shot=n=>p.screenshot({path:`${out}/${n}.png`,timeout:120000}),button=t=>p.getByRole('button',{name:t}).first().click({timeout:120000});
 await p.goto(`http://127.0.0.1:${s.address().port}/${query.replace(/fly&?/,'')}`,{waitUntil:'commit',timeout:120000});await p.getByText('準備好了').waitFor({timeout:180000});await p.waitForTimeout(3000);await shot('home');
 await button('開始生存');if(process.env.COUNTY)await p.selectOption('select',process.env.COUNTY);
 for(let i=0;i<+(process.env.ROLLS||1);i++){if(i)await button('重骰');await p.getByText('左右拖曳可以轉著看').waitFor({timeout:180000});await p.waitForTimeout(+(process.env.ROLLWAIT||6000));await shot('choose'+i)}
 console.log(await p.locator('h2 ~ div').nth(1).innerText());await button('就是他了');await p.waitForTimeout(+(process.env.WAIT||45000));await shot('game');console.log('address',await p.evaluate(()=>location.hash),'map requests',tiles);
 // and once more: the game is kept when the page goes, and 繼續 takes it up again
 await p.reload({waitUntil:'commit'});await p.getByText('準備好了').waitFor({timeout:180000});await p.waitForTimeout(3000);await shot('home-again');console.log('kept',await p.evaluate(()=>JSON.stringify(JSON.parse(localStorage.getItem('survival')||'{}').who||null)));await button('繼續');await p.waitForTimeout(+(process.env.WAIT||45000));await shot('game-again');
 await b.close();s.close();process.exit(0)}
for(const v of views){const[name,hash]=v.split('=');const p=await c.newPage();const seen=new Set();p.on('console',m=>{if(['error','warning'].includes(m.type())&&!/Failed to load resource|ERR_|Failed to (load|fetch) tile/i.test(m.text())&&!seen.has(m.text())&&seen.size<30){seen.add(m.text());console.log(name,m.text().slice(0,300))}});p.on('pageerror',e=>console.log('ERR',e.message));
 await p.goto(`http://127.0.0.1:${s.address().port}/${query}#${hash}`,{waitUntil:'commit',timeout:120000});await p.waitForTimeout(+(process.env.WAIT||45000));if(process.env.WALK){const{width,height}=p.viewportSize(),x=width/2,y=height*.55;const little=p.locator('button',{hasText:'小黃人'});if(await little.count())await little.click({timeout:60000});await p.mouse.click(x,y,{delay:80});await p.waitForFunction(()=>document.body.classList.contains('walking'),null,{timeout:120000}).catch(()=>console.log(name,'did not get to the ground'));if(process.env.TILT){await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x,y+ +process.env.TILT,{steps:4});await p.mouse.up()}if(process.env.FIRST)await p.keyboard.press('KeyV');if(process.env.TURN){await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+ +process.env.TURN,y,{steps:8});await p.mouse.up()}if(process.env.WALK==='forward')await p.keyboard.down('KeyW');await p.waitForTimeout(+(process.env.WALKWAIT||30000))}if(process.env.FRAMES)console.log(name,'ms per frame, triangles per frame',await p.evaluate(()=>new Promise(y=>{const t=[];const f=()=>{t.push(performance.now());if(t.length===1)window.__tris=0;t.length<21?requestAnimationFrame(f):y([Math.round((t[20]-t[0])/20),Math.round(window.__tris/20)])};requestAnimationFrame(f)})));if(process.env.CLEAN)await p.evaluate(()=>{const c=[...document.querySelectorAll('canvas')].sort((a,b)=>b.clientWidth-a.clientWidth)[0];for(let e=c;e&&e!==document.body;e=e.parentElement)for(const o of e.parentElement.children)if(o!==e)o.style.display='none'});await p.screenshot({path:`${out}/${name}.png`,timeout:120000});console.log(name,'map requests',tiles);await p.close()}
await b.close();s.close();
