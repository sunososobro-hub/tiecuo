export {};

const run = (play: (steps: typeof import('./firstSteps'), stats: typeof import('../../playStats')) => void): string[] => {
	const told: string[] = [];
	jest.isolateModules(() => {
		const stats = require('../../playStats');
		stats.attach({event: (name: string, label: string) => name === 'btn' && told.push(label), playing: (): void => {}, flush: (): void => {}});
		play(require('./firstSteps'), stats);
	});

	return told;
};

test('each step before the first bite is told once, and nothing after it', () => {
	expect(run((steps, stats) => {
		steps.beginFirstSteps(false);
		steps.firstStep('miss');
		steps.firstStep('miss');
		stats.step('bite');
		steps.firstStep('refill');
	})).toEqual(['first-miss']);
});

test('two playing tell nothing', () => {
	expect(run(steps => {
		steps.beginFirstSteps(true);
		steps.firstStep('coach');
	})).toEqual([]);
});

test('nothing is told before a game of 當殭屍 began: 打殭屍 has the same moves', () => {
	expect(run(steps => steps.firstStep('miss'))).toEqual([]);
});

test('walking two metres is told, being put elsewhere is not', () => {
	expect(run(steps => {
		steps.beginFirstSteps(false);
		steps.firstWalk(0, 0, 2);
		steps.firstWalk(100, 0, 2);
		steps.firstWalk(101, 0, 2);
	})).toEqual([]);
	expect(run(steps => {
		steps.beginFirstSteps(false);

		for (let i = 0; i <= 10; i++) {
			steps.firstWalk(i, 0, 2);
		}
	})).toEqual(['first-walk']);
});
