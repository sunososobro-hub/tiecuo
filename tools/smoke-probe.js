// What goes wrong in the page from the start, for tools/smoke.play.js (PROBE= of tools/preview.mjs, #1104)
window.smokeErrors = [];
{
	const told = console.error;
	console.error = (...all) => {
		window.smokeErrors.push(all.map(one => one?.message ?? String(one)).join(' ').slice(0, 300));
		told.apply(console, all);
	};
	addEventListener('error', e => { if (e.message) window.smokeErrors.push(e.message); });
	addEventListener('unhandledrejection', e => window.smokeErrors.push(`rejected: ${e.reason?.message ?? e.reason}`));
}
