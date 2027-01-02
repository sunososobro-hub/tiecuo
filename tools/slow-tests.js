// The slow tests. Needs no package: the first job of pr-validate reads it too
/** Seconds on a runner of GitHub, 2026-12-31, of the files that take long: a tenth of the tests, three quarters of the time. A pull request runs them only
 * where they look (tools/checks-plan.js), and daily.yml runs all (#1466). A wrong or missing number costs time, never a test */
const Slow = {
	'interiors/upstairsSlopeMap': 36, 'interiors/upstairsSlopeMapMore': 36, 'interiors/upstairsSteepMap': 51, 'wallWalk/indoors': 51, 'wallWalk/indoorsHill': 48, 'wallWalk/wallWalk': 44,
	'roadScan/roadScan': 42, 'interiors/walkInSteep': 41, 'interiors/walkInSteepest': 41, 'interiors/upstairsSlope': 41, 'wallWalk/wallWalkLong': 40,
	'interiors/upstairsMap': 39, 'interiors/towers': 75, 'interiors/blocks': 25, 'interiors/blocksSteep': 25, 'wallWalk/indoorsCityMore': 38, 'interiors/walkIn': 38, 'interiors/walkInGentle': 38, 'people/householder': 35,
	'wallWalk/indoorsCity': 35, 'interiors/upstairsSteep': 32, 'coastScan/coastScan': 25, 'interiors/upstairs': 24, 'worker/shopsOnRoads': 23, 'worker/laneTraffic': 27, 'worker/parking': 16,
	'three/bank': 18, 'interiors/furnish': 11, 'fittings/fittingsOnTiles': 48, 'train/train': 38, 'twoTiles/twoTiles': 25, 'interiors/homeHiding': 20,
	// The same places as those above, so a pull request elsewhere need not wait for them either
	'wallWalk/windowLanding': 9, 'interiors/wallCorners': 8, 'interiors/blockWings': 7, 'worker/channels': 7, 'gates/gates': 7, 'interiors/wayOut': 6, 'interiors/blockPlan': 6, 'controls/openInSteps': 6,
	'controls/landmarkLanding': 38, 'worker/mapmoorOnline': 8, 'controls/lookAround': 7, 'controls/townWalk': 5, 'controls/bridgeWalk': 3
};
const isSlow = file => Object.keys(Slow).some(name => file.endsWith(`/${name}.test.ts`));

module.exports = {Slow, isSlow};
