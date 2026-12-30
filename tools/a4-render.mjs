// Controlled renderer test for the local A4 preview. Uses the same renderer package as the map.
// MESHMOOR_BEFORE=<base checkout> MESHMOOR_AFTER=<A4 checkout> CHROME=<chromium> node tools/a4-render.mjs <output>
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require = createRequire(import.meta.url);
const {chromium} = require(process.env.PLAYWRIGHT || 'playwright');
const before = path.resolve(process.env.MESHMOOR_BEFORE);
const after = path.resolve(process.env.MESHMOOR_AFTER);
const out = path.resolve(process.argv[2]);
const three = path.resolve('node_modules/three-webgpu');
const checks = [['adColumn','廣告柱'],['transmissionTower','高壓電塔'],['utilityPole','電線桿'],
	['trafficLight','紅綠燈'],['hydrant','消防栓'],['towerCrane','塔吊'],['windTurbine','風力機'],
	['streetLamp','路燈'],['gasStation','加油站'],['fridge','冰箱']];
const config = JSON.parse(fs.readFileSync('src/resources/config.json')).models;
const models = checks.map(([name, label]) => {
	const entry = config[name], file = typeof entry === 'string' ? entry : entry.path;
	const paths = [file, file.replace(/\.glb$/, '_mid.glb'), file.replace(/\.glb$/, '_far.glb')];
	if (!fs.readFileSync(path.join(before, file)).equals(fs.readFileSync(path.join(after, file)))) throw Error('source changed '+file);
	for (const p of paths.slice(1)) {
		if (fs.existsSync(path.join(before,p)) || !fs.existsSync(path.join(after,p))) throw Error('not a new A4 LOD '+p);
	}
	return {name,label,paths};
});
const sha = root => execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
fs.mkdirSync(out,{recursive:true});
const server = http.createServer((req,res)=>{
	const u = decodeURIComponent(new URL(req.url,'http://localhost').pathname);
	if (u === '/') return res.end('<!doctype html><style>body{margin:0}</style><script type="importmap">{"imports":{"three":"/three/build/three.webgpu.js","three/webgpu":"/three/build/three.webgpu.js","three/tsl":"/three/build/three.tsl.js","three/addons/":"/three/examples/jsm/"}}</script>');
	const [root, ...parts] = u.slice(1).split('/');
	const base = {three,before,after}[root];
	const file = base && path.resolve(base, ...parts);
	if (!file || !file.startsWith(base + path.sep)) {res.writeHead(404);return res.end();}
	fs.readFile(file,(err,data)=>{
		if(err){res.writeHead(404);return res.end();}
		res.writeHead(200,{'Content-Type':file.endsWith('.js')?'text/javascript':file.endsWith('.glb')?'model/gltf-binary':'application/octet-stream'});
		res.end(data);
	});
});
await new Promise(y=>server.listen(0,'127.0.0.1',y));
const browser=await chromium.launch({executablePath:process.env.CHROME,args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist','--enable-unsafe-webgpu','--use-webgpu-adapter=swiftshader','--enable-features=Vulkan','--use-vulkan=swiftshader']});
try {
	for (const backend of (process.env.BACKEND?[process.env.BACKEND]:['webgpu','webgl'])) {
		const page=await browser.newPage({viewport:{width:960,height:432}});
		page.on('pageerror',e=>console.log('PAGEERROR',String(e)));
		await page.goto('http://127.0.0.1:'+server.address().port);
		const result=await page.evaluate(async ({models,backend})=>{
			const T=await import('three');
			const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
			const r=new T.WebGPURenderer({antialias:true,preserveDrawingBuffer:true,forceWebGL:backend==='webgl',powerPreference:'high-performance'});
			r.setSize(960,432);document.body.appendChild(r.domElement);
			if (window.GPUAdapter) {
				const request = GPUAdapter.prototype.requestDevice;
				GPUAdapter.prototype.requestDevice = function (...args) {
					window.gpuInfo = {vendor:this.info.vendor,architecture:this.info.architecture,fallback:this.info.isFallbackAdapter};
					return request.apply(this,args);
				};
			}
			await r.init();
			const actual=r.backend.isWebGPUBackend?'webgpu':'webgl';
			if(actual!==backend) throw Error('wrong renderer '+actual);
			const device=actual==='webgpu'?r.backend.device:null;
			const gl=actual==='webgl'?r.backend.gl:null;
			const info=actual==='webgpu'?window.gpuInfo:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
			const target=new T.RenderTarget(960,432,{samples:4});
			r.setRenderTarget(target);
			// A readback of a completed offscreen frame forces both backends to finish the draw.
			const sync=async()=>{await r.readRenderTargetPixelsAsync(target,0,0,1,1);if(device)await device.queue.onSubmittedWorkDone();};
			const scene=new T.Scene();scene.background=new T.Color(0xe7ecef);
			const light=new T.DirectionalLight(0xffefd6,2.25);light.position.set(4,6,4);scene.add(light,new T.HemisphereLight(0xe8f3ff,0xd4c5b6,2));
			const camera=new T.OrthographicCamera(-480,480,216,-216,.1,1000);camera.position.z=500;
			const loader=new GLTFLoader(),all=[];
			for(const [i,m] of models.entries()){
				const levels=await Promise.all(m.paths.map((p,j)=>loader.loadAsync('/'+(j?'after':'before')+'/'+p)));
				const bounds=new T.Box3().setFromObject(levels[0].scene,true);
				const center=bounds.getCenter(new T.Vector3()),diameter=bounds.getSize(new T.Vector3()).length();
				all.push(levels.map(({scene:obj})=>{
					const g=new T.Group(); obj.position.sub(center);g.add(obj);g.scale.setScalar(2/diameter);
					const part=new T.Group();part.add(g);scene.add(part);part.visible=false;return part;
				}));
			}
			let selected=[], lastDraw=null;
			r.info.autoReset=false;
			const layouts={near:Array(10).fill(0),mid:Array(10).fill(1),far:Array(10).fill(2),mixed:[0,1,2,2,1,2,0,2,1,2]};
			function place(layout,useLOD,frame){
				all.forEach((objects,i)=>{
					const k=useLOD?layout[i]:0;
					for(const [j,obj] of objects.entries()){
						obj.visible=j===k;
						if(obj.visible){obj.position.set(190*(i%5-2),i<5?103:-103,0);obj.scale.setScalar([90,64,28][layout[i]]);obj.rotation.set(.22,.35+frame*.015,0);}
					}
				});
				selected=layout.map((v,i)=>useLOD?v:0);
			}
			async function draw(layout,useLOD,frame){
				const t=performance.now();place(layout,useLOD,frame);r.info.reset();r.render(scene,camera);lastDraw={triangles:r.info.render.triangles,calls:r.info.render.drawCalls};await sync();return performance.now()-t;
			}
			const runs=Object.fromEntries(Object.keys(layouts).map(k=>[k,[]]));
			for(const layout of Object.values(layouts))for(const v of [false,true])for(let k=0;k<4;k++)await draw(layout,v,k);
			for(let round=0;round<8;round++){
				for(const [name,layout] of Object.entries(layouts)){
					const pair={},rot=layout.slice(round).concat(layout.slice(0,round));
					for(const v of round%2?[true,false]:[false,true]){
						const ms=[];for(let f=0;f<12;f++)ms.push(await draw(rot,v,f));
						pair[v?'lod':'original']={ms,fps:ms.length*1000/ms.reduce((a,b)=>a+b,0),...lastDraw};
					}
					runs[name].push(pair);
				}
			}
			// The same change in apparent distance, with and without selecting another mesh.
			// All levels are loaded and warmed: this measures geometry switching, not network latency.
			const switchRuns=[];
			for(let j=0;j<6;j++){
				const pair={};
				for(const v of j%2?[true,false]:[false,true]){
					const samples=[];
					for(const k of [0,1,2,1,0]){
						const ms=[];for(let f=0;f<4;f++)ms.push(await draw(Array(10).fill(k),v,f));
						samples.push({level:k,selected:[...selected],ms});
					}
					pair[v?'lod':'original']=samples;
				}
				switchRuns.push(pair);
			}
			const cold=[];
			for(const i of [8,9]){
				const m=models[i];
				place(layouts.near,false,0);
				await draw(layouts.near,false,0);
				const start=performance.now();
				const coldModel=(await loader.loadAsync('/after/'+m.paths[1]+'?cold='+i)).scene;
				const loaded=performance.now();
				// Match the already warmed LOD transform; replace only the inner scene with the freshly decoded scene.
				const warm=all[i][1], parent=warm.children[0], existing=parent.children[0];
				coldModel.position.copy(existing.position);
				parent.remove(existing);parent.add(coldModel);
				const layout=Array(10).fill(0);layout[i]=1;
				const first=await draw(layout,true,0);
				const stable=await draw(layout,true,1);
				cold.push({model:m.name,loadMs:loaded-start,firstDrawMs:first,stableDrawMs:stable});
				parent.remove(coldModel);parent.add(existing);
			}
			window.a4Shot=async(useLOD)=>{
				await draw(layouts.mixed,useLOD,0);
				const pixels=await r.readRenderTargetPixelsAsync(target,0,0,960,432);
				const c=document.createElement('canvas');c.width=960;c.height=432;
				const data=new Uint8ClampedArray(pixels.length);
				const stride=960*4;
				for(let y=0;y<432;y++){
					const sy=actual==='webgl'?431-y:y;
					data.set(pixels.subarray(sy*stride,(sy+1)*stride),y*stride);
				}
				c.getContext('2d').putImageData(new ImageData(data,960,432),0,0);
				return c.toDataURL('image/png').split(',')[1];
			};
			return {backend:actual,software:true,readback:'1 pixel, 960x432 offscreen, MSAA 4',revision:T.REVISION,adapter:info,runs,switchRuns,cold};
		},{models,backend});
		fs.writeFileSync(path.join(out,backend+'.json'),JSON.stringify({...result,models,before:sha(before),after:sha(after)},null,2));
		for(const lod of [false,true]){
			const file=path.join(out,backend+'-'+(lod?'lod':'original')+'.png');
			const png=await page.evaluate(v=>window.a4Shot(v),lod);
			fs.writeFileSync(file,Buffer.from(png,'base64'));
		}
		console.log(backend, result.revision, Object.keys(result.runs));
		await page.close();
	}
} finally {await browser.close();server.close();}
