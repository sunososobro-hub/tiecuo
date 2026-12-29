import {createTutorial, describeTutorial, Lesson, passTutorial} from "./tutorial";

describe('the first game\'s lesson', () => {
	test('walking the way and then felling one goes on', () => {
		const tutorial = createTutorial();

		expect(passTutorial(tutorial, 1, Lesson.walk - 1, 0, 0)).toBe('walk');
		expect(describeTutorial(tutorial, true)).toContain('1 公尺');
		expect(passTutorial(tutorial, 1, 1, 5, 0)).toBe('fire');
		expect(passTutorial(tutorial, 1, 0, 3, 1)).toBe('goal');
		expect(passTutorial(tutorial, Lesson.goalSeconds, 0, 0, 0)).toBe('done');
		expect(describeTutorial(tutorial, false)).toBe('');
	});

	test('with nobody to fell, rounds are enough', () => {
		const tutorial = createTutorial();
		passTutorial(tutorial, 1, Lesson.walk, 0, 0);

		expect(passTutorial(tutorial, 1, 0, Lesson.rounds, 0)).toBe('goal');
	});

	test('doing nothing, it is over within 40 seconds', () => {
		const tutorial = createTutorial();
		let seconds = 0;

		while (passTutorial(tutorial, 0.5, 0, 0, 0) !== 'done') {
			seconds += 0.5;
		}

		expect(seconds).toBeLessThanOrEqual(40);
	});
});
