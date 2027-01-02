// Deals the test files out to the shards by how long they take, so that no runner gets all the slow ones (#1104). Jest's own way goes by the
// hash of the name: 60 seconds for one shard, 175 for another. Only the split and the order: every file runs in exactly one shard.
const Sequencer = require('@jest/test-sequencer').default;

/** Seconds on a runner of GitHub, 2026-12-31, of the files over ten. A wrong or missing number costs time, never a test */
const Slow = {
	'interiors/upstairsSlopeMap': 36, 'interiors/upstairsSlopeMapMore': 36, 'interiors/upstairsSteepMap': 51, 'wallWalk/indoors': 51, 'wallWalk/indoorsHill': 48, 'wallWalk/wallWalk': 44,
	'roadScan/roadScan': 42, 'interiors/walkInSteep': 41, 'interiors/walkInSteepest': 41, 'interiors/upstairsSlope': 41, 'wallWalk/wallWalkLong': 40,
	'interiors/upstairsMap': 39, 'interiors/towers': 75, 'interiors/blocks': 25, 'interiors/blocksSteep': 25, 'wallWalk/indoorsCityMore': 38, 'interiors/walkIn': 38, 'interiors/walkInGentle': 38, 'people/householder': 35,
	'wallWalk/indoorsCity': 35, 'interiors/upstairsSteep': 32, 'coastScan/coastScan': 25, 'interiors/upstairs': 24, 'worker/shopsOnRoads': 23, 'worker/laneTraffic': 27, 'worker/parking': 16,
	'three/bank': 18, 'interiors/furnish': 11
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
