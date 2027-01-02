// What tools/perfgate.mjs calls too much: more than one tenth over the base (issue #744)
const Allowed = 0.1;

function compare(base, now) {
	const worse = [];
	for (const [group, numbers] of Object.entries(base)) {
		for (const [name, limit] of Object.entries(numbers)) {
			const value = now[group]?.[name];
			if (typeof value !== 'number') worse.push(`${group} ${name}: not measured`);
			else if (value > limit * (1 + Allowed)) {
				worse.push(`${group} ${name}: ${limit} -> ${value} (+${value - limit}, +${((value / limit - 1) * 100).toFixed(1)}%)`);
			}
		}
	}
	return worse;
}

/**
 * Whether a pull request itself adds too much to the download (#1512). The base is only the cheap first look: main is measured when something is
 * over it, and then only what the pull request adds to main counts, however big main already is
 * @param limits `download` of tools/perfgate-base.json
 * @param next sizes with the pull request
 * @param before sizes of main without it
 * @returns `worse` holds the pull request; `known` is over the base, but not by its doing
 */
function judgeDownload(limits, next, before) {
	const worse = [], known = [];
	for (const name of Object.keys(limits)) {
		const over = compare({download: {[name]: limits[name]}}, {download: next});
		if (!over.length) continue;
		// without the size of main the base is all there is to hold it to
		const added = Number.isFinite(before[name]) ? compare({download: {[name]: before[name]}}, {download: next}) : over;
		if (added.length) worse.push(Number.isFinite(before[name]) ? `${added[0]}, against main` : `${added[0]}, against the base: main not measured`);
		else known.push(`${over[0]}, ${before[name]} without this pull request`);
	}
	return {worse, known};
}

// Megabytes after each lap over the same ground (issue #786). What comes into view late is one or two steps; what nobody lets go of grows
// with nearly every lap
const LapNoise = 0.3, MostGrowth = 0.02;
const total = ({textures, geometry, targets}) => textures + geometry + targets;

function findGrowth(laps) {
	const steps = laps.slice(1).map((lap, i) => total(lap) - total(laps[i]));
	const grew = steps.filter(step => step > LapNoise).length;
	const first = laps[0], last = laps[laps.length - 1], more = total(last) - total(first);

	if (grew * 2 <= steps.length || more <= total(first) * MostGrowth) return null;

	const kinds = Object.keys(first).map(kind => `${kind} ${first[kind]} -> ${last[kind]}`).join(', ');

	return `memory keeps growing on the same ground: +${more.toFixed(1)} MB in ${steps.length} laps, more in ${grew} of them (${kinds})`;
}

// The most a phone is asked for, textures, geometry and off-screen pictures together, in MB (issue #883). Unlike the base it has no tenth of
// slack and --update does not move it: raising it is a change to this line, with the reason in docs/perf-gate.md
const MostMemory = {bundled: 265, online: 400};

/** `where` is which models were measured: the copies bundled with the game, or those of the online library */
function findOverCap(where, kinds) {
	const sum = +total(kinds).toFixed(1);

	if (sum <= MostMemory[where]) return null;

	const parts = Object.entries(kinds).map(([kind, mb]) => `${kind} ${mb}`).join(', ');

	return `memory with ${where} models: ${sum} MB, over the most of ${MostMemory[where]} MB (${parts})`;
}

/** What ONLY= of perfgate.mjs can ask for, and the parts of the base that each answers for: CI runs them side by side (#1104) */
const Parts = {views: ['street', 'air', 'far', 'ground', 'download'], walk: ['memory', 'hitch'], online: []};
/** Which parts to measure: all, one, or `memory` for both that look at the memory */
const pickParts = only => {
	const parts = !only ? Object.keys(Parts) : only === 'memory' ? ['walk', 'online'] : [only];
	// A name that is none would measure nothing and pass
	if (parts.some(part => !Object.keys(Parts).includes(part))) throw new Error(`ONLY=${only}: ${Object.keys(Parts).join(', ')} or memory`);
	return parts;
};

/**
 * @param before the base, or what OUT= of perfgate.mjs wrote of the version before; `faults` are its own growth and memory over the most
 * @param next the same of what is measured now
 * @param parts what was measured
 * @returns `worse` holds it; `known` are faults that were there before. The most memory of a phone is never excused (#883)
 */
function judge(before, next, parts) {
	const names = parts.flatMap(part => Parts[part]);
	const worse = compare(Object.fromEntries(names.map(name => [name, before.now[name] ?? {}])), next.now), known = [];
	for (const [fault, text] of Object.entries(next.faults)) {
		if (text) (fault !== 'online' && before.faults[fault] ? known : worse).push(text);
	}
	return {worse, known};
}

module.exports = {compare, judge, judgeDownload, findGrowth, findOverCap, Allowed, MostMemory, Parts, pickParts};
