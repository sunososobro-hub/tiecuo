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

/** A pull request that adds this much to a download that is over already makes it worse, whoever put it over */
const AllowedAnyway = 0.01;

/**
 * Whether a pull request puts the download over (#1268): the same limit as on dev, asked before the merge.
 * @param limits `download` of tools/perfgate-base.json
 * @param next sizes with the pull request
 * @param before sizes of dev without it
 * @returns `worse` holds the pull request; `known` was over before it, and is for whoever put it there
 */
function judgeDownload(limits, next, before) {
	const worse = [], known = [];
	for (const name of Object.keys(limits)) {
		const isOver = sizes => compare({download: {[name]: limits[name]}}, {download: sizes}).length > 0;
		if (!isOver(next)) continue;
		const text = `${compare({download: {[name]: limits[name]}}, {download: next})[0]}, ${before[name] ?? 'not measured'} without this pull request`;
		(isOver(before) && next[name] - before[name] <= limits[name] * AllowedAnyway ? known : worse).push(text);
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

module.exports = {compare, judgeDownload, findGrowth, findOverCap, Allowed, MostMemory, Parts, pickParts};
