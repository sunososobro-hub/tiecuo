// Deals the test files out to the shards by how long they take, so that no runner gets all the slow ones (#1104). Jest's own way goes by the
// hash of the name: 60 seconds for one shard, 175 for another. Only the split and the order: every file runs in exactly one shard.
const Sequencer = require('@jest/test-sequencer').default;

/** Seconds on a runner of GitHub, 2026-12-31, of the files over ten. A wrong or missing number costs time, never a test */
const Slow = {
	'world/interiors/walkIn': 152, 'world/interiors/upstairs': 151, 'wallWalk/wallWalk': 124, 'wallWalk/indoors': 90, 'taiwan/town': 59, 'roadScan/roadScan': 50,
	'people/householder': 37, 'interiors/wayOut': 27, 'earthworks/coast': 26, 'worker/shopsOnRoads': 25, 'three/bank': 23, 'coastScan/coastScan': 22, 'three/three': 20,
	'world/library': 16, 'interiors/furnish': 15, 'game/infection': 14, 'duel/duelUsage': 14, 'scenery/island': 14, 'controls/walkCollision': 13, 'app/smoothRate': 13,
	'earthworks/earthworks': 13, 'world/ModelLibrary': 12, 'interiors/partHouse': 12, 'wallWalk/windowLanding': 12, 'controls/lookAround': 11
};
const Others = 3;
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
