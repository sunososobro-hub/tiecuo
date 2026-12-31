// What tools/promotegate.mjs does on the home page (ENTER= of tools/preview.mjs, issue #1053): presses the mode and times how long until the
// cover is gone and the street can be played, then the longest frame of the seconds after. Clocks of the page, so this script's own delay is not in it
await p.evaluate(() => {
	const told = window.gateEntered = {seconds: null, longestMs: 0};
	let pressed = null, covered = false, entered = null, last = null;
	window.addEventListener('click', () => { pressed ??= performance.now(); }, {capture: true});
	const see = now => {
		const cover = document.querySelector('.pm-load');
		covered ||= pressed !== null && Boolean(cover);
		if (entered !== null) {
			told.longestMs = Math.max(told.longestMs, now - last);
			if (now - entered >= 5000) { told.done = true; return; }
		} else if (covered && !cover && document.body.classList.contains('walking')) {
			entered = now;
			told.seconds = (now - pressed) / 1000;
		}
		last = now;
		requestAnimationFrame(see);
	};
	requestAnimationFrame(see);
});
await button(mode);
await p.waitForFunction(() => window.gateEntered.done, null, {timeout: 600000, polling: 500}).catch(() => console.log('did not get in'));
console.log('ENTER ' + JSON.stringify(await p.evaluate(() => window.gateEntered)));
