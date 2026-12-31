// The page of the garden: his template and his files, in the order of his build.mjs, with before.js in front, bridge.js
// behind, and main.js.patch.js on his main.js (#1118)
const {readFileSync} = require('fs');
const path = require('path');
const patchMain = require('./main.js.patch');

const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');
const source = name => read(`source/src/${name}.js`);

function swapHypot(text) {
	const [before, after] = ['atan2, hypot, exp, round } = Math;', 'atan2, exp, round } = Math;\nconst hypot = (a, b, c = 0, d = 0) => sqrt(a * a + b * b + c * c + d * d);'];

	if (!text.includes(before)) {
		throw new Error('abyssal-garden: math.js has changed at: hypot');
	}

	return text.replace(before, after);
}

module.exports = function makePage() {
	const {text: main, grower} = patchMain(source('main'));
	// `Math.hypot` guards against numbers no garden has and takes half of the time. The world comes out the same, byte for byte
	const math = swapHypot(source('math'));
	const grow = [math, source('world'), read('bridge/grow.js').replace(/\/\*([A-Z]+)\*\/\n/g, (_, name) => grower[name])].join('\n');
	const js = [
		`const GROW = ${JSON.stringify(grow).replace(/<\//g, '<\\/')};`, read('bridge/before.js'),
		source('quality'), source('math'), source('shaders'), source('world'), main, source('audio'), read('bridge/bridge.js')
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
