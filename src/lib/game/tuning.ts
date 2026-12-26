// The numbers one tunes often (#416). meshmoor's games/tiecuo/config.json, "tuning", changes them without a deploy;
// docs/tuning.md says what each one does. Read them when they are used, not when a module loads.
import {setDay} from '../../street/story';

/** [usual, least, most] */
const Ranges = {
	game: {
		daySeconds: [240, 200, 7200],
		nightShare: [0.3, 0, 0.9],
		awaySecondsPerDay: [3600, 60, 604800],
		shambleSpeed: [0.75, 0.1, 4],
		sightDay: [14, 1, 60],
		sightNight: [7, 1, 60],
		lightReach: [60, 0, 300],
		callReach: [8, 0, 50],
		walkNoise: [6, 0, 30],
		fightNoise: [20, 0, 100],
		daysWithoutFood: [1.5, 0.2, 10],
		mealValue: [0.6, 0.05, 1],
		startMeals: [2, 0, 6],
		startMoney: [600, 0, 100000],
		daysToTurn: [2, 0.1, 14],
		daysToFester: [4, 0.1, 30]
	},
	light: {
		exposure: [1, 0.5, 1.8],
		haze: [1, 0, 5],
		mist: [1, 0, 5],
		windowGlow: [1.5, 0, 6],
		streetLampPower: [90, 0, 400],
		streetPoolStrength: [0.28, 0, 1]
	}
};

const Whole = ['startMeals'];

type Groups = {[G in keyof typeof Ranges]: Record<keyof typeof Ranges[G], number>};

export const Tuning = {} as Groups;

/** Every number goes back to the usual one unless `raw` has a sensible one for it */
export function applyTuning(raw?: unknown): void {
	for (const [group, ranges] of Object.entries(Ranges)) {
		const given = (raw as any)?.[group];
		const values: Record<string, number> = {};

		for (const [name, [usual, least, most]] of Object.entries(ranges)) {
			const value = given?.[name];
			const fits = Number.isFinite(value) && value >= least && value <= most && (!Whole.includes(name) || Number.isInteger(value));

			values[name] = fits ? value : usual;
		}

		(Tuning as any)[group] = values;
	}

	setDay(Tuning.game.daySeconds);
}

applyTuning();
