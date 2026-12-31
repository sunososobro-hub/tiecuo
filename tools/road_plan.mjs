// The ground of real map tiles from straight above, as the game lays it out (roads, corners, lines), without the game: seconds instead of minutes.
//   node tools/road_plan.mjs <out.png> <lat,lon> [width in meters = 200] [pixels = 1000]     Needs curl, the network and Chrome. North is up
import {execFileSync} from 'node:child_process';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {createRequire} from 'node:module';import {pathToFileURL} from 'node:url';
const root=new URL('..',import.meta.url).pathname,R=createRequire(root+'package.json'),{chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT||'/opt/npm-tools/node_modules/playwright');
const [,,out,place,width=200,pixels=1000]=process.argv,[lat,lon]=place.split(',').map(Number);
const cache=process.env.REAL_CACHE||'/tmp/tiecuo-map-cache';
globalThis.self=globalThis;globalThis.fetch=async(u,o={})=>{u=String(u.url||u);const h=new Headers(o.headers),range=h.get('range'),kept=path.join(cache,encodeURIComponent(u.slice(8)+(range||'')));
 if(!fs.existsSync(kept)){fs.mkdirSync(cache,{recursive:true});execFileSync('curl',['-sSf','--retry','3','-o',kept+'.part',...(range?['-H','range: '+range]:[]),u]);fs.renameSync(kept+'.part',kept)}return new Response(fs.readFileSync(kept),{status:range?206:200})};
const bundle=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'road-plan-')),'provider.cjs');
await R('esbuild').build({stdin:{contents:"export {default as Provider} from '~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider';export {default as MathUtils} from '~/lib/math/MathUtils';export {setMapmoor} from '~/lib/mapmoor'",resolveDir:root+'src',loader:'ts'},alias:{'~':root+'src'},bundle:true,platform:'node',mainFields:['module','main'],format:'cjs',outfile:bundle,logLevel:'error',plugins:[{name:'function-modules',setup(b){b.onLoad({filter:/VectorAreaHandler\.ts$/},a=>({contents:fs.readFileSync(a.path,'utf8').replace('import * as Simplify','import Simplify'),loader:'ts'}))}}],loader:{'.wasm':'binary','.frag':'text','.vert':'text','.glsl':'text'}});
const {Provider,MathUtils,setMapmoor}=(await import(pathToFileURL(bundle).href)).default;
setMapmoor(new Function(fs.readFileSync(root+'mapmoor/mapmoor.js','utf8')+'\nreturn Mapmoor;')());
const Size=40075016.68/65536,provider=new Provider({overpassEndpoint:'',heightPromise:async p=>new Float64Array(p.length/2)});
const n=65536,la=lat*Math.PI/180,X=(lon+180)/360*n,Y=(1-Math.log(Math.tan(la)+1/Math.cos(la))/Math.PI)/2*n,scale=MathUtils.getMercatorScaleFactorForTile(Math.floor(X),Math.floor(Y),16);
const half=width/2*scale/Size,colors={1:'#b9b4aa',2:'#555',15:'#4d4d4d',16:'#444',17:'#777',18:'#777',8:'#8b4a3f',39:'#ddd',40:'#222',41:'#111',7:'#4c8a35',24:'#8fae6b',42:'#fff',0:'#69a',255:'#69a'};
const shapes=[],houses=[];let took=0;
for(let x=Math.floor(X-half);x<=Math.floor(X+half);x++)for(let y=Math.floor(Y-half);y<=Math.floor(Y+half);y++){
 const t=performance.now(),c=await provider.getCollection({x,y,zoom:16});took+=performance.now()-t;
 for(const f of [...c.projected.map(p=>({...p,z:p.zIndex})),...c.hugging.map(p=>({...p,z:99}))])shapes.push({z:f.z,p:Array.from(f.positionBuffer),uv:Array.from(f.uvBuffer),t:Array.from(f.textureIdBuffer),x,y});
 for(const f of c.extruded)houses.push({p:Array.from(f.positionBuffer),x,y})}
const S=pixels/(2*half),at=(s,i)=>[((s.x+s.p[i+2]/Size)-(X-half))*S,((s.y+1-s.p[i]/Size)-(Y-half))*S];
const list=[];for(const h of houses)for(let i=0;i<h.p.length;i+=9)list.push([-1,'#c9b79c',[at(h,i),at(h,i+3),at(h,i+6)]]);
for(const s of shapes)for(let i=0;i<s.t.length;i+=3){const id=s.t[i]>127&&s.t[i]<255?s.t[i]-128:s.t[i];let c=colors[id]??'#a5b58a';if(s.t[i]===42)c=['#fff','#e8b830','#e03030'][Math.floor(s.uv[i*2]/2)]??'#f0f';if(s.z===99)c={39:'#ff8c1a',7:'#4c8a35',12:'#1d5a1d'}[s.t[i]]??'#a07840';list.push([s.z,c,[0,3,6].map(k=>at(s,i*3+k))])}
const seen=list.filter(([, ,q])=>q.some(([a,b])=>a>-50&&b>-50&&a<+pixels+50&&b<+pixels+50)).sort((a,b)=>a[0]-b[0]);
const b=await chromium.launch(),p=await b.newPage({viewport:{width:+pixels,height:+pixels}});await p.setContent(`<body style="margin:0;background:#cbd3b3"><canvas width=${pixels} height=${pixels}>`);
await p.evaluate(l=>{const c=document.querySelector('canvas').getContext('2d');for(const[,k,q]of l){c.fillStyle=c.strokeStyle=k;c.lineWidth=.4;c.beginPath();q.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.closePath();c.fill();c.stroke()}},seen);
await p.screenshot({path:out});await b.close();console.log(out,seen.length,'triangles,',Math.round(took),'ms to lay out');
