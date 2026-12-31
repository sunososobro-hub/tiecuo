// When each visit reached each step (#872): one row a visit in the table pm_path, so that waits can be told by phone or computer, source and
// new or returning, and as a middle value; the shared counter only keeps sums a day and the last step. No personal data: a random id of one page load and times.
// 自己寫 每步時間：partmoor 的 server/stats.js 只存每天加總和最後一步；這次執行拿不到 partmoor 倉庫，之後可以搬過去

/** Step of the game (src/app/playStats.ts) → column. `load` is left out: pm_visit already says that the page was opened, so it costs no write */
const Columns = {home: 'home', press: 'press', in: 'enter', bite: 'bite', end: 'over', broken: 'broken', again: 'again'};
/** What getting in waits for (#874, `Parts` of playStats.ts), each a column `part_…` */
const Parts = ['engine', 'textures', 'models', 'shaders', 'stand', 'street'];
const Times = [...Object.values(Columns), 'gone'];
const Whys = ['start', 'repeat', 'lost'];
const Table = `CREATE TABLE IF NOT EXISTS pm_path(game TEXT NOT NULL,id TEXT NOT NULL,${Times.map(name => `${name} INTEGER`).join(',')},why TEXT,fps INTEGER,PRIMARY KEY(game,id)) WITHOUT ROWID`;
const MaxBody = 16384;
const MaxEvents = 60;
const MaxMs = 864e5;
// columns added after the table first existed: added to an old table in place, its rows stay (NULL there). `ver` is the build of
// the page; fps_part and fps_warm are readings of who left early, each with the seconds it covers (#902)
const Added = ['ver TEXT', 'fps_part INTEGER', 'fps_part_secs INTEGER', 'fps_warm INTEGER', 'fps_warm_secs INTEGER',
	...Parts.map(name => `part_${name} INTEGER`)];
const Version = /^[0-9a-f]{7}$/;
const ready = new WeakSet();

/** What a request says about the way of its visit; null when there is nothing to keep, and then nothing is written */
export function readPath(body, games) {
	if (!body || !games.includes(body.game) || !/^[0-9a-f]{16}$/.test(body.id || '') || !Array.isArray(body.ev)) return null;

	const path = {};

	for (const one of body.ev.slice(0, MaxEvents)) {
		if (!Array.isArray(one)) continue;

		const [name, label, value] = one;

		if (name === 'broke' && Whys.includes(label)) path.why ??= label;
		if (!Number.isFinite(value) || value < 0) continue;

		const number = Math.round(Math.min(value, MaxMs));

		if (name === 'step' && Object.hasOwn(Columns, label)) path[Columns[label]] ??= number;
		if (name === 'gone') path.gone = number;
		if (name === 'part' && Parts.includes(label)) path[`part_${label}`] ??= number;
		if (name === 'fps') {
			path.fps ??= Math.min(number, 240);
			// old pages send no version
			if (Version.test(label)) path.ver ??= label;
		}

		if (name === 'fps_part' || name === 'fps_warm') {
			const [secs, ver] = String(label).split(' ');

			if (!/^[1-9][0-9]?$/.test(secs)) continue;

			path[name] = Math.min(number, 240);
			path[`${name}_secs`] = Number(secs);
			if (Version.test(ver)) path.ver ??= ver;
		}
	}

	return Object.keys(path).length > 0 ? {game: body.game, id: body.id, path} : null;
}

/** Never throws: the game must not notice a broken counter */
export async function keepPath(request, db, games) {
	try {
		if (!db || request.method !== 'POST' || Number(request.headers.get('content-length')) > MaxBody) return;

		const raw = await request.text();
		const found = raw.length > MaxBody ? null : readPath(JSON.parse(raw), games);

		if (!found) return;

		if (!ready.has(db)) {
			await db.prepare(Table).run();

			for (const column of Added) {
				try {
					await db.prepare(`ALTER TABLE pm_path ADD COLUMN ${column}`).run();
				} catch (e) {
					if (!/duplicate column/i.test(String(e?.message))) throw e;
				}
			}
			ready.add(db);
		}

		// the names come from the lists above, never from the request
		const names = Object.keys(found.path);
		// a step is reached once; whoever comes back and goes again has gone at the later time
		const updates = names.map(name => {
			if (name === 'gone') return 'gone=max(coalesce(gone,0),excluded.gone)';

			// of two early readings the one that covers more stays, whichever comes first
			const early = /^fps_(part|warm)/.exec(name)?.[0];

			return early ? `${name}=CASE WHEN ${early}_secs IS NULL OR excluded.${early}_secs>${early}_secs THEN excluded.${name} ELSE ${name} END`
				: `${name}=coalesce(${name},excluded.${name})`;
		});

		await db.prepare(`INSERT INTO pm_path(game,id,${names.join(',')}) VALUES(?,?${',?'.repeat(names.length)}) ON CONFLICT(game,id) DO UPDATE SET ${updates.join(',')}`)
			.bind(found.game, found.id, ...Object.values(found.path)).run();
	} catch { /* dropped on purpose */ }
}
