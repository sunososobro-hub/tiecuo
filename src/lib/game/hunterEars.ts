// The hunter's ears of the first of the dead (#864): at a press one hears in which houses near by somebody is hiding, and
// those houses stay marked for a few seconds. Only that there is somebody: not where in the house, nor how many. Pure
// numbers: no drawing. Every number is 估
// 自己寫 hunterEars：partmoor 沒有技能冷卻、聽出屋裡有人的零件；只有這個模式用
import type {Hiding, Home} from "./hiding";

/** Metres and seconds */
export const Ears = {
	active: 6,
	/** From the end of one time to the next */
	cooldown: 18,
	/** Who hides farther than this is not heard */
	near: 40,
	/** The last of the seconds, in which the marks go out */
	fade: 1.5
};

export interface HunterEars {
	/** Seconds the marks still last, and until one may listen again */
	left: number;
	wait: number;
	houses: Home[];
}

export const createHunterEars = (): HunterEars => ({left: 0, wait: 0, houses: []});

/** The houses near `me` with somebody in them, one of a kind each: out of who hides and who has run in (#773, #812) */
export function heard({hiders, runners}: Hiding, me: {x: number; z: number}, scale: number): Home[] {
	const houses = new Map<Home['walls'], Home>();

	for (const {human, spot} of [...hiders, ...runners.filter(one => one.isIn)]) {
		if (spot.home && Math.hypot(human.x - me.x, human.z - me.z) <= Ears.near * scale) {
			houses.set(spot.home.walls, spot.home);
		}
	}

	return [...houses.values()];
}

/** Listens, unless it is too soon: `find` is asked only then. What was heard is kept as it was at the press */
export function listen(ears: HunterEars, find: () => Home[]): boolean {
	if (ears.wait > 0) {
		return false;
	}

	ears.houses = find();
	ears.left = ears.houses.length ? Ears.active : 0;
	ears.wait = Ears.active + Ears.cooldown;

	return true;
}

export function updateEars(ears: HunterEars, seconds: number): void {
	ears.left = Math.max(0, ears.left - seconds);
	ears.wait = Math.max(0, ears.wait - seconds);

	if (ears.left === 0) {
		ears.houses = [];
	}
}

/** How bright the marks are, 0 to 1 */
export const earShine = (ears: HunterEars): number => Math.min(1, ears.left / Ears.fade);

/** What the button says */
export const earLabel = (ears: HunterEars): string => (
	ears.left > 0 ? `聽 ${Math.ceil(ears.left)}` : ears.wait > 0 ? `冷卻 ${Math.ceil(ears.wait)}` : '獵人耳'
);
