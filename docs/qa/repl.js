// PLAY=docs/qa/repl.js: the game stays open and takes commands one by one. QA_CMD=<folder> (made if missing).
// <folder>/<n>.js is the body of an async function (p, shot, out); what it returns goes to <n>.out. A file starting with "quit" ends it.
const fs = await import('node:fs');
const d = process.env.QA_CMD || out + '/cmd';
fs.mkdirSync(d, {recursive: true});
const log = s => fs.appendFileSync(d + '/console.log', new Date().toISOString().slice(11, 19) + ' ' + s + '\n');
p.on('console', m => ['error', 'warning'].includes(m.type()) && !/Failed to load resource|ERR_/.test(m.text()) && log(m.type() + ' ' + m.text().slice(0, 300)));
p.on('pageerror', e => log('PAGEERR ' + e.message));
const Run = Object.getPrototypeOf(async () => {}).constructor;

for (let i = 1; ;) {
	const f = `${d}/${i}.js`;

	if (!fs.existsSync(f)) {
		await new Promise(y => setTimeout(y, 300));
		continue;
	}

	const code = fs.readFileSync(f, 'utf8');

	if (code.startsWith('quit')) {
		break;
	}

	let result;

	try {
		result = await new Run('p', 'shot', 'out', code)(p, shot, out);
	} catch (e) {
		result = 'FAIL ' + e.message;
	}

	fs.writeFileSync(`${d}/${i++}.out`, JSON.stringify(result) ?? 'ok');
}
