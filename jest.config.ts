import type {Config} from '@jest/types';

const config: Config.InitialOptions = {
	verbose: true,
	testSequencer: '<rootDir>/tools/jest-sequencer.js',
	setupFiles: ['<rootDir>/tools/jest-mapmoor.ts'],
	// Types are checked once, by `npm run typecheck`, which covers every test (quickTests.test.ts); not again on each machine that runs tests (#1104)
	transform: {
		'^.+\\.(tsx?|m?js)$': ['ts-jest', {isolatedModules: true}],
	},
	moduleNameMapper: {
		'~/(.*)': '<rootDir>/src/$1'
	},
};

export default config;