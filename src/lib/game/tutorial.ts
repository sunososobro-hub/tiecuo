// The first game's short lesson (#575): walk, then hold fire. One thing at a time, done by doing it, never longer
// than 40 seconds, and grappling says its own words when it first happens. Rules only: the words and the ring are
// world/story/TutorialHud.ts

export type TutorialStep = 'walk' | 'fire' | 'goal' | 'done';

export const Lesson = {
	/** Metres to walk */
	walk: 8,
	/** With nobody felled, this many rounds are enough: there may be none of the dead in sight */
	rounds: 20,
	/** Seconds a step may take before the next comes anyway */
	walkSeconds: 15,
	fireSeconds: 20,
	/** The goal stays on at the end */
	goalSeconds: 5
};

export interface Tutorial {
	step: TutorialStep;
	seconds: number;
	walked: number;
	rounds: number;
}

export const createTutorial = (): Tutorial => ({step: 'walk', seconds: 0, walked: 0, rounds: 0});

/** What has happened since the last call: seconds gone by, metres walked, rounds fired, dead felled */
export function passTutorial(tutorial: Tutorial, seconds: number, walked: number, rounds: number, felled: number): TutorialStep {
	tutorial.seconds += seconds;

	if (tutorial.step === 'walk') {
		tutorial.walked += walked;

		if (tutorial.walked >= Lesson.walk || tutorial.seconds >= Lesson.walkSeconds) {
			next(tutorial, 'fire');
		}
	} else if (tutorial.step === 'fire') {
		tutorial.rounds += rounds;

		if (felled > 0 || tutorial.rounds >= Lesson.rounds || tutorial.seconds >= Lesson.fireSeconds) {
			next(tutorial, 'goal');
		}
	} else if (tutorial.step === 'goal' && tutorial.seconds >= Lesson.goalSeconds) {
		next(tutorial, 'done');
	}

	return tutorial.step;
}

function next(tutorial: Tutorial, step: TutorialStep): void {
	tutorial.step = step;
	tutorial.seconds = 0;
}

export function describeTutorial({step, walked}: Tutorial, isTouch: boolean): string {
	if (step === 'walk') {
		const left = Math.max(1, Math.ceil(Lesson.walk - walked));

		return `目標：活下去。${isTouch ? '左手推著走' : '按 W A S D 走'}，再走 ${left} 公尺`;
	}

	if (step === 'fire') {
		return isTouch ? '右手按住射，打倒一隻殭屍' : '點一下畫面，按住左鍵射，打倒一隻殭屍';
	}

	return step === 'goal' ? '好了。活下去，打倒越多越好' : '';
}
