// Run the existing Tin map Preview against the base and candidate library checkouts.
// MESHMOOR_BEFORE=... MESHMOOR_AFTER=... CHROME=... node tools/a4-preview.mjs <output>
import {execFileSync} from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
const base = process.env.MESHMOOR_BEFORE;
const candidate = process.env.MESHMOOR_AFTER;
if (!base || !candidate || !process.argv[2]) throw Error('set both Meshmoor checkouts and output directory');
if (!fs.existsSync('build/index.html')) throw Error('npm ci && npm run build first');
const out = path.resolve(process.argv[2]);
fs.mkdirSync(out,{recursive:true});
const sha = root => execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim();
const before = sha(base), after = sha(candidate);
const raw = execFileSync('git',['-C',candidate,'diff','--name-only','--diff-filter=A',before,after,'--','styles'],{encoding:'utf8'});
const added = new Set(raw.trim().split('\n').filter(f=>f.endsWith('_mid.glb')||f.endsWith('_far.glb')));
if (!added.size) throw Error('no new LODs found');
const runs=[];
for (const gpu of ['webgl','webgpu']) {
	for (const [version, dir] of [['before',base],['after',candidate]]) {
		const name = gpu + '-' + version;
		const log=execFileSync('node',['tools/preview.mjs',path.join(out,name),'store=24.91370,121.14570,40,0,260'],{
			encoding:'utf8',maxBuffer:16*1024*1024,timeout:300000,
			env:{...process.env,ENGINE:'three',GPU:gpu,SIZE:'540x320',PHONE:'1',TIME:'2026-12-26T04:00Z',
				STORE:'{"quality":{"statusValue":"3"}}',STORES:'1',QUERY:'nostats=1',WAIT:'14000',
				PROBE:'tools/a4-preview-probe.js',PLAY:'tools/a4-preview.play.js',MESHMOOR:path.resolve(dir)}
		});
		fs.writeFileSync(path.join(out,name+'.log'),log);
		const data=JSON.parse(log.split('\n').find(l=>l.startsWith('A4_MAP ')).slice(7));
		if (gpu==='webgpu'?!data.adapter||!data.report.includes('WebGPU'):!data.webgl||!data.report.includes('WebGL2')) throw Error('wrong renderer '+name);
		const hits=Object.keys(data.requests).filter(p=>added.has(p)&&data.requests[p]===200);
		if (version==='before'&&hits.length) throw Error('baseline used candidate');
		runs.push({gpu,version,hits,...data});
		console.log(name,'rAF fps',data.fps,'A4 downloads',hits.length);
		fs.writeFileSync(path.join(out,'map.json'),JSON.stringify({before,after,runs},null,2));
	}
}
