// Deals the test files out to the shards by how long they take, so that no runner gets all the slow ones (#1104). Jest's own way goes by the
// hash of the name: 60 seconds for one shard, 175 for another. Only the split and the order: every file runs in exactly one shard.
const Sequencer = require('@jest/test-sequencer').default;

/** Seconds on a runner of GitHub, 2026-12-31, of the files over ten. A wrong or missing number costs time, never a test */
const Slow = {
	'interiors/upstairsSlopeMap': 60, 'wallWalk/indoors': 52, 'taiwan/town': 50, 'interiors/walkIn': 50, 'wallWalk/wallWalkLong': 48, 'interiors/walkInSteep': 48,
	'wallWalk/wallWalk': 42, 'interiors/upstairsSteepMap': 42, 'wallWalk/indoorsHill': 40, 'roadScan/roadScan': 39, 'wallWalk/indoorsCity': 34,
	'people/householder': 34, 'interiors/upstairsSlope': 33, 'worker/shopsOnRoads': 32, 'interiors/upstairsMap': 28, 'interiors/upstairsSteep': 27,
	'wallWalk/indoorsCityMore': 26, 'interiors/upstairs': 23, 'coastScan/coastScan': 23, 'wallWalk/windowLanding': 18, 'three/bank': 17, 'controls/openInSteps': 14
};
const Others = 4;
const names = Object.keys(Slow);
const secondsOf = file => Slow[names.find(name => file.replace(/\\/g, '/').endsWith(`/${name}.test.ts`))] ?? Others;
const slowFirst = files => [...files].sort((a, b) => secondsOf(b) - secondsOf(a) || (a < b ? -1 : a > b ? 1 : 0));

/** The files of every shard: the slowest first, each to the shard with the least to do. The same on every runner, whatever order they come in */
function deal(files, shardCount) {
	const shards = Array.from({length: shardCount}, () => ({seconds: 0, files: []}));
	for (const file of slowFirst(files)) {
		const least = shards.reduce((a, b) => (b.seconds < a.seconds ? b : a));
		least.seconds += secondsOf(file);
		least.files.push(file);
	}
	return shards.map(shard => shard.files);
}

module.exports = class extends Sequencer {
	shard(tests, {shardIndex, shardCount}) {
		const mine = new Set(deal(tests.map(test => test.path), shardCount)[shardIndex - 1]);
		return tests.filter(test => mine.has(test.path));
	}

	sort(tests) {
		const order = new Map(slowFirst(tests.map(test => test.path)).map((file, i) => [file, i]));
		return [...tests].sort((a, b) => order.get(a.path) - order.get(b.path));
	}
};
module.exports.deal = deal;
module.exports.Slow = Slow;
