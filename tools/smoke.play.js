// What tools/smoke.mjs does on the home page (ENTER= of tools/preview.mjs, #1104): presses the mode, waits until one stands in the street, then five seconds more
const isIn = await button(mode)
	.then(() => p.waitForFunction(() => document.body.classList.contains('walking') && !document.querySelector('.pm-load'), null, {timeout: 90000, polling: 250}))
	.then(() => true, e => { console.log(e.message.split('\n')[0]); return false; });
if (isIn) await p.waitForTimeout(5000);
console.log('SMOKE ' + JSON.stringify({isIn, ...await p.evaluate(() => ({
	engine: window.frameTiming?.renderer?.backend.isWebGPUBackend ? 'WebGPU' : 'not WebGPU', stopped: Boolean(document.getElementById('start-stop')), errors: window.smokeErrors,
	partmoor: window.partmoorSource
}))}));
