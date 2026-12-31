import type {Config} from '@jest/types';

const config: Config.InitialOptions = {
	verbose: true,
	setupFiles: ['<rootDir>/tools/jest-mapmoor.ts'],
	transform: {
		'^.+\\.(tsx?|js)$': 'ts-jest',
	},
	moduleNameMapper: {
		'~/(.*)': '<rootDir>/src/$1'
	},
};

export default config;