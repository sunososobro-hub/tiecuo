// The page of the garden: his template and his files as they are, in the order of his build.mjs, then bridge.js (#1118)
const {readFileSync} = require('fs');
const path = require('path');

const FILES = ['quality.js', 'math.js', 'shaders.js', 'world.js', 'main.js', 'audio.js'];
const read = file => readFileSync(path.join(__dirname, '..', file), 'utf8');

module.exports = function makePage() {
	const js = [...FILES.map(file => read(`source/src/${file}`)), read('bridge/bridge.js')].join('\n');
	// told to the game that opened the page; alone in a tab nobody listens
	const tell = 'const tellGame = (garden) => { if (parent !== window) parent.postMessage({garden}, location.origin); };';
	const script = `${tell}
(async()=>{${js}
})().catch(e=>{console.error(e);document.body.className='l e';document.getElementById('s').textContent=(e.cause?'':'Failed to start: ')+e.message;tellGame('failed')});`;

	return read('source/template.html')
		.replace('<html lang=en>', () => `<!--\nAbyssal Garden, https://github.com/Noniv/abyssal-garden\n\n${read('LICENSE').trim()}\n-->\n<html lang=en>`)
		.replace('/*SCRIPT*/', () => script);
};
