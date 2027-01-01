import fs from 'fs';
const read=f=>fs.readFileSync(f,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l));
for(const f of process.argv.slice(2)){
 const b=read(f+'.jsonl').filter(x=>!x.error), all=read(f+'.walks.jsonl'), r=b.filter(x=>x.front!==null);
 const eaves=b=>b.floor+(b.walls??3.3+3.2*b.upper);
 console.log('==',f.split('/').pop(),'棟',b.length,'懸空',r.filter(x=>x.floor-x.front>.5).length,'蓋住',r.filter(x=>x.front-x.floor>.5).length,'牆邊地高>1',r.filter(x=>x.max-x.floor>1).length,'>3',r.filter(x=>x.max-x.floor>3).length,'過簷',r.filter(x=>x.walls!==0&&x.max>eaves(x)+.1).length,'平均一樓',(r.reduce((a,x)=>a+x.floor,0)/r.length).toFixed(3));
 for(const v of ['part1','now']){const w=all.filter(x=>x.version===v);
 console.log(' '+v);
 for(const k of ['walks','yards','tiled']){const p=w.filter(x=>x.kind===k);console.log('  ',k,p.length,'段',Math.round(p.reduce((a,x)=>a+x.all,0)),'m2；被切',p.filter(x=>x.low>=.5).length,'段',p.reduce((a,x)=>a+x.low,0).toFixed(0),'m2 最深',Math.max(0,...p.map(x=>x.deepest)));}
 const o=w.filter(x=>x.kind==='onFace'&&!x.isIndoors),c={};o.forEach(x=>c[x.type.replace(/\d+$/,'')]=(c[x.type.replace(/\d+$/,'')]??0)+1);console.log('   切面上',o.length,JSON.stringify(c),'屋內',w.filter(x=>x.kind==='onFace'&&x.isIndoors).length);
 const h=w.filter(x=>x.kind==='house');console.log('   屋內有地高>1m',h.length,'棟',h.reduce((a,x)=>a+x.high,0),'m2；超過一半',h.filter(x=>x.high>x.all/2).length,'棟；穿出屋頂',h.filter(x=>x.out>0).length,'棟',h.reduce((a,x)=>a+x.out,0),'m2', h.filter(x=>x.out>0).map(x=>`${x.lat.toFixed(5)},${x.lon.toFixed(5)}:${x.out}/${x.all} top${x.top} w${x.walls}`).slice(0,12).join(' '));}
}
