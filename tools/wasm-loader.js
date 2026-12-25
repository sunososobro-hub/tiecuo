// straight-skeleton carries its wasm as base64 inside its JS. Write it out as a file of its own,
// so the download is smaller and the browser can compile it while it arrives (#7).
const crypto = require('crypto');

module.exports = function (source) {
	const found = source.match(/data:application\/octet-stream;base64,([A-Za-z0-9+/=]+)/);
	if (!found) {
		throw new Error('wasm-loader: no inlined wasm found, has straight-skeleton changed?');
	}
	const wasm = Buffer.from(found[1], 'base64');
	const name = `straight-skeleton.${crypto.createHash('sha256').update(wasm).digest('hex').slice(0, 20)}.wasm`;
	this.emitFile(`js/${name}`, wasm);
	// The package was built to read only inlined wasm, so teach its reader to fetch a file.
	// Three tries: without this file no building is made.
	const failure = 'throw"both async and sync fetching of the wasm failed"';
	if (!source.includes(failure)) {
		throw new Error('wasm-loader: the wasm reader has changed in straight-skeleton');
	}
	const fetchFile = 'return(function load(left){return fetch(A).then(function(r){if(!r.ok)throw r.status;return r.arrayBuffer()})' +
		'.then(function(b){return new Uint8Array(b)}).catch(function(e){if(left>1)return load(left-1);throw e})})(3)';
	// a bare name is looked up next to the worker's script, which is in js/
	return source.replace(found[0], name).replace(failure, fetchFile);
};
