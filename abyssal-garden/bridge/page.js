// The page of the garden: his template and his files, in the order of his build.mjs, with before.js in front, bridge.js
// behind, and main.js.patch.js on his main.js (#1118)
const {createHash} = require('crypto');
const {readFileSync} = require('fs');
const path = require('path');
const patchMain = require('./main.js.patch');
const {quickMath, quickWorld, quickNear} = require('./quicker');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = name => read(`source/src/${name}.js`);

module.exports = function makePage() {
	const {text: main, grower} = patchMain(source('main'));

	grower.NEAR = quickNear(grower.NEAR);

	const grow = [quickMath(source('math')), quickWorld(source('world')), read('bridge/grow.js').replace(/\/\*([A-Z]+)\*\/\n/g, (_, name) => grower[name])].join('\n');
	// another one whenever anything that has a say in the world has changed: the worker, the rock, the places looked at
	const grown = createHash('sha256').update([grow, source('shaders'), main].join('\n')).digest('hex').slice(0, 16);
	const js = [
		`const GROWN = '${grown}';`,
		`const GROW = ${JSON.stringify(grow).replace(/<\//g, '<\\/')};`, read('bridge/before.js'),
		source('quality'), source('math'), source('shaders'), source('world'), read('bridge/life.js'), main, source('audio'), read('bridge/bridge.js')
	].join('\n');
	// told to the game that opened the page; alone in a tab nobody listens
	const tell = 'const tellGame = (garden, more) => { if (parent !== window) parent.postMessage({garden, ...more}, location.origin); };';
	const script = `${tell}
(async()=>{${js}
})().catch(e=>{console.error(e);document.body.className='l e';document.getElementById('s').textContent=(e.cause?'':'Failed to start: ')+e.message;tellGame('failed',{why:String(e.message||e)})});`;

	return read('source/template.html')
		.replace('<html lang=en>', () => `<!--\nAbyssal Garden, https://github.com/Noniv/abyssal-garden\nChanged for this game: how it is loaded (in steps and in a worker), entered and left. See abyssal-garden/README.md\n\n${read('LICENSE').trim()}\n-->\n<html lang=en>`)
		.replace('/*SCRIPT*/', () => script);
};
