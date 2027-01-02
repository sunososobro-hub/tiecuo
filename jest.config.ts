import type {Config} from '@jest/types';

const {Slow}: {Slow: Record<string, number>} = require('./tools/slow-tests.js');

// TESTS=fast leaves the slow ones out, TESTS=slow runs them alone (tools/slow-tests.js); otherwise all
const slow = `/(${Object.keys(Slow).join('|')})\\.test\\.ts$`;

const config: Config.InitialOptions = {
	verbose: true,
	...(process.env.TESTS === 'fast' ? {testPathIgnorePatterns: ['/node_modules/', slow]} : process.env.TESTS === 'slow' ? {testRegex: slow} : {}),
	testSequencer: '<rootDir>/tools/jest-sequencer.js',
	setupFiles: ['<rootDir>/tools/jest-mapmoor.ts'],
	// Types are checked once, by `npm run typecheck`, which covers every test (checks.test.ts); not again on each machine that runs tests (#1104)
	transform: {
		'^.+\\.(tsx?|m?js)$': ['ts-jest', {isolatedModules: true}],
	},
	moduleNameMapper: {
		'~/(.*)': '<rootDir>/src/$1',
		// Both are one file of three.js. Two here, the same for whoever asks: else the mock of one is that of the other, by which tests the worker ran before
		'^three/webgpu$': '<rootDir>/node_modules/three/build/three.webgpu.js',
		'^three/tsl$': '<rootDir>/node_modules/three/build/three.webgpu.nodes.js'
	},
};

export default config;