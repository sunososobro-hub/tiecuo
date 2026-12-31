// Deals the test files out to the shards by how long they take, so that no runner gets all the slow ones (#1104). Jest's own way goes by the
// hash of the name: 60 seconds for one shard, 175 for another. Only the split and the order: every file runs in exactly one shard.
const Sequencer = require('@jest/test-sequencer').default;

/** Seconds on a runner of GitHub, 2026-12-31, of the files over ten. A wrong or missing number costs time, never a test */
const Slow = {
	'interiors/upstairsSlope': 90, 'wallWalk/indoors': 90, 'interiors/upstairsSteep': 75, 'interiors/walkIn': 62, 'interiors/walkInSteep': 62,
	'wallWalk/indoorsCity': 56, 'interiors/upstairs': 50, 'wallWalk/wallWalk': 48, 'roadScan/roadScan': 45, 'wallWalk/wallWalkLong': 40, 'taiwan/town': 38,
	'people/householder': 38, 'worker/shopsOnRoads': 25, 'coastScan/coastScan': 22, 'three/bank': 20, 'app/partmoorOnline': 15, 'wallWalk/windowLanding': 14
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
