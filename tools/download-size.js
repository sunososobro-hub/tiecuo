// What a player downloads, in KB: the code and the parts of partmoor gzipped, the other files as they are. tools/promotegate.mjs compares it day by day,
// tools/perfgate.mjs holds a release of partmoor to it. Needs nothing but the build.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const filesIn = dir => fs.readdirSync(dir, {withFileTypes: true}).flatMap(e => (e.isDirectory() ? filesIn(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const zipped = list => Math.round(list.reduce((sum, file) => sum + zlib.gzipSync(fs.readFileSync(file)).length, 0) / 1024);
const isCode = file => /\.(js|css|html|wasm)$/.test(file);

/**
 * @param root the checkout
 * @param build its build
 * @param release a checkout of partmoor to measure instead of the bundled copy
 */
function measureDownload(root, build, release) {
	const built = filesIn(build), pieces = filesIn(path.join(root, 'partmoor')).filter(file => file.endsWith('.js'));
	return {
		codeKB: zipped(built.filter(isCode)),
		assetsKB: Math.round(built.filter(file => !isCode(file)).reduce((sum, file) => sum + fs.statSync(file).size, 0) / 1024),
		// the parts the game loads, gzipped: from the release when one is measured
		partmoorKB: zipped(release ? pieces.map(file => {
			// loader.js is not built: it lies at the root of partmoor
			const dist = path.join(release, 'dist', path.basename(file)), top = path.join(release, path.basename(file));
			// what is bundled with the game and no part of its own (underwater/base) stays the game's file
			return [dist, top, file].find(one => fs.existsSync(one));
		}) : pieces)
	};
}

module.exports = {measureDownload};
