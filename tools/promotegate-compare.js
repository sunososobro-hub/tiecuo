// What tools/promotegate.mjs calls worse than the live version (issue #993, docs/perf-gate.md). Pure: numbers in, words out.
/** More than one tenth over the live version is worse, as in tools/perfgate-compare.js */
const Allowed = 0.1;
/** Time is taken on a busy machine: docs/perf-gate.md has how much two runs of the same version differ */
const AllowedTime = {all: 0.1, script: 0.2};
/** Waiting from the press to the street (#1053): worse when slower by more than the share and by more than the seconds */
const AllowedEnter = {share: 0.1, seconds: 0.5};

const median = list => {
	const sorted = [...list].sort((a, b) => a - b), middle = sorted.length >> 1;
	return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/** Pixels of a WebP, PNG or JPEG, read off its head. Null for anything else */
function pictureSize(data) {
	const b = Buffer.from(data.buffer ?? data, data.byteOffset ?? 0, data.byteLength);
	if (b.length < 30) return null;
	if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') {
		const kind = b.toString('latin1', 12, 16);
		if (kind === 'VP8X') return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
		if (kind === 'VP8 ') return [b.readUInt16LE(26) & 0x3fff, b.readUInt16LE(28) & 0x3fff];
		if (kind === 'VP8L') { const bits = b.readUInt32LE(21); return [(bits & 0x3fff) + 1, (bits >>> 14 & 0x3fff) + 1]; }
	}
	if (b.readUInt32BE(0) === 0x89504e47) return [b.readUInt32BE(16), b.readUInt32BE(20)];
	if (b.readUInt16BE(0) === 0xffd8) {
		for (let at = 2; at + 9 < b.length;) {
			if (b[at] !== 0xff) return null;
			const mark = b[at + 1];
			if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return [b.readUInt16BE(at + 7), b.readUInt16BE(at + 5)];
			at += 2 + b.readUInt16BE(at + 2);
		}
	}
	return null;
}

const MB = 1048576;
/** On the graphics card, with the smaller copies of itself */
const pictureMB = data => { const size = pictureSize(data); return size ? size[0] * size[1] * 4 * 4 / 3 / MB : 0; };

/** What a file of the library costs: triangles of all its meshes, megabytes of its pictures on the card, kilobytes to download */
function weigh(file, data) {
	const own = {triangles: 0, picturesMB: 0, downloadKB: data.length / 1024};
	if (!/\.glb$/.test(file)) return {...own, picturesMB: pictureMB(data)};
	const length = data.readUInt32LE(12), gltf = JSON.parse(data.toString('utf8', 20, 20 + length)), start = 28 + length;
	for (const mesh of gltf.meshes ?? []) {
		for (const part of mesh.primitives) {
			if ((part.mode ?? 4) === 4) own.triangles += Math.floor(gltf.accessors[part.indices ?? part.attributes.POSITION].count / 3);
		}
	}
	for (const image of gltf.images ?? []) {
		if (image.bufferView === undefined) continue;
		const {byteOffset = 0, byteLength} = gltf.bufferViews[image.bufferView];
		own.picturesMB += pictureMB(data.subarray(start + byteOffset, start + byteOffset + byteLength));
	}
	return own;
}

const add = weights => weights.reduce((a, b) => ({
	triangles: a.triangles + b.triangles, picturesMB: a.picturesMB + b.picturesMB, downloadKB: a.downloadKB + b.downloadKB
}), {triangles: 0, picturesMB: 0, downloadKB: 0});

/** What lies beside a model in the library and is used with it, by the ends of the names */
const Beside = ['_mid.glb', '_far.glb', '_dead.webp', '_dead_normal.webp', '_dead_orm.webp'];
const withBeside = (file, has) => [file, ...(/\.glb$/.test(file) ? Beside.map(end => file.replace(/\.glb$/, end)).filter(has) : [])];

const fileOf = entry => (typeof entry === 'string' ? entry : entry?.path ?? entry?.file);

/** Things both versions use, by code name, whose file is another one now: `[name, live file, next file]` */
function findSwaps(live, next) {
	const swaps = [];
	for (const kind of ['models', 'assets']) {
		for (const [name, entry] of Object.entries(next[kind] ?? {})) {
			const was = fileOf(live[kind]?.[name]), is = fileOf(entry);
			const isUsed = config => !(config.notWired ?? []).includes(name);
			if (was && is && was !== is && isUsed(live) && isUsed(next)) swaps.push([name, was, is]);
		}
	}
	return swaps;
}

const round = value => (Math.abs(value) >= 100 ? Math.round(value) : +value.toFixed(1));

/**
 * @param accepted `{measure: {most, why}}` of tools/promotegate-accept.json: a cost the owner agreed to, up to that number
 * @returns a list to fill with `check`, and what came out: `worse` holds the promotion, `accepted` is told only
 */
function createVerdict(accepted = {}) {
	const worse = [], agreedTo = [], rows = [];
	return {
		worse, accepted: agreedTo, rows,
		/** @param slack below this much more nothing is said: rounding, one more person on the street */
		check(measure, live, next, allowed = Allowed, slack = 0) {
			const isNumber = [live, next].every(Number.isFinite);
			const isWorse = !isNumber || next > live * (1 + allowed) && next - live > slack;
			const agreed = accepted[measure];
			const isAgreed = isWorse && isNumber && agreed?.why && next <= agreed.most;
			rows.push({measure, live, next, isWorse, isAgreed: Boolean(isAgreed)});
			if (!isWorse) return;
			const text = isNumber ? `${measure}: ${round(live)} -> ${round(next)} (+${live ? `${((next / live - 1) * 100).toFixed(1)}%` : round(next)})` : `${measure}: not measured`;
			isAgreed ? agreedTo.push(`${text}, accepted up to ${agreed.most}: ${agreed.why}`) : worse.push(text);
		},
		/** Told in the table, never red */
		note(measure, live, next) { rows.push({measure, live, next, isWorse: false, isAgreed: false, isNote: true}); },
		/** A picture is no cost: accepted by its name, whatever the number */
		worsePicture(measure, live, next, ratio) {
			const agreed = accepted[measure], text = `${measure}: ${live.toPrecision(3)} -> ${next.toPrecision(3)} (x${ratio.toFixed(2)})`;
			rows.push({measure, live, next, isWorse: true, isAgreed: Boolean(agreed?.why)});
			agreed?.why ? agreedTo.push(`${text}, accepted: ${agreed.why}`) : worse.push(text);
		},
		/** Something that is wrong by itself, whatever the live version does */
		fail(text) { worse.push(text); }
	};
}

const mean = list => list.reduce((sum, value) => sum + value, 0) / list.length;

/** What each frame took, live and next in turns: `[{drawn, code}]` of both, one for each round. The ratio of every round, and the middle one */
function pairTimes(live, next, frames, what) {
	// code: a frame in which the browser tidied up says nothing. Drawn: a frame with new shadows takes longer, so all of a round of them count
	const middle = frames === 'code' ? median : mean;
	const each = rows => rows.map(round => middle(round[frames].map(row => row[what])));
	const a = each(live), b = each(next);
	const ratios = a.map((value, i) => b[i] / value);
	return {live: median(a), next: median(a) * median(ratios), ratios};
}

/** Seconds to get in, one of each version in every round: live, and next by the middle ratio of the rounds. A run that never got in: not measured */
function pairEnters(live, next) {
	if (![...live, ...next].every(Number.isFinite)) return {live: NaN, next: NaN};
	const middle = median(live);
	return {live: middle, next: middle * median(live.map((value, i) => next[i] / value))};
}

/** Draws or triangles of a frame */
const meanOf = (rows, what) => mean(rows.flatMap(round => round.code).map(row => row[what]));

/**
 * The pictures of one file and of the one in its place (promotegate-pictures.mjs). Finds what is gone, black, blurred or of another size;
 * not whether it is more beautiful
 */
function judgePictures(verdict, name, live, next) {
	if (next.cover < 0.002) return verdict.fail(`${name}: nothing to be seen in the picture of the new file`);
	const share = (what, least, most) => {
		const ratio = next[what] / live[what];
		// the live one shows nothing to compare with
		if (Number.isFinite(ratio) && (ratio < least || ratio > most)) verdict.worsePicture(`${name} picture ${what}`, live[what], next[what], ratio);
	};
	share('cover', 0.7, 1.4);
	share('light', 0.6, 1.6);
	share('detail', 0.7, Infinity);
	if (next.black - live.black > 0.1) verdict.worsePicture(`${name} picture black`, live.black, next.black, next.black / live.black);
}

/** The same place in both versions: a view that went dark, white or empty */
function judgeShots(verdict, live, next) {
	for (const [what, least, most] of [['light', 0.75, 1.33], ['detail', 0.7, Infinity]]) {
		const ratio = next[what] / live[what];
		if (!(ratio >= least && ratio <= most)) verdict.worsePicture(`view ${what}`, live[what], next[what], ratio);
	}
	if (next.black - live.black > 0.1) verdict.worsePicture('view black', live.black, next.black, next.black / live.black);
}

module.exports = {judgePictures, judgeShots, Allowed, AllowedEnter, AllowedTime, median, pictureSize, weigh, add, withBeside, findSwaps, createVerdict, pairTimes, pairEnters, meanOf};
