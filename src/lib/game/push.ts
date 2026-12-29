// Pushing the dead off before they take hold (#743): all those close by at once. The more of them, the less each one
// gives way. Pure numbers: no drawing. Once one has hold, getting free is `grapple.ts`'s struggle, not this
import {Dead} from "./dead";
import {Tuning} from "./tuning";

interface Point {
	x: number;
	z: number;
}

/** 估：往外推時每一小步多長，公尺；中途碰到牆就停在牆前 */
const Step = 0.2;

/** Those a push would reach. `clear` rules out the ones on the other side of a wall */
export const pushTargets = (herd: Dead[], me: Point, scale: number, clear: (dead: Dead) => boolean = (): boolean => true): Dead[] => (
	herd.filter(dead => !dead.holding && Math.hypot(dead.x - me.x, dead.z - me.z) <= Tuning.game.pushReach * scale && clear(dead))
);

/** How far each is driven, metres, and how long it reels, seconds, when so many are pushed at once */
export function pushStrength(count: number): {distance: number; stagger: number} {
	const {pushFew, pushCrowd, pushDistance, pushCrowdDistance, pushStagger, pushCrowdStagger} = Tuning.game;
	const crowded = Math.min(1, Math.max(0, (count - pushFew) / Math.max(1, pushCrowd - pushFew)));
	const between = (few: number, many: number): number => few + (many - few) * crowded;

	return {distance: between(pushDistance, pushCrowdDistance), stagger: between(pushStagger, pushCrowdStagger)};
}

/** Drives them all off and breaks their lunges */
export function pushOff(targets: Dead[], me: Point, scale: number, allows: (x: number, z: number) => boolean): void {
	const {distance, stagger} = pushStrength(targets.length);

	for (const dead of targets) {
		const away = Math.atan2(dead.x - me.x, dead.z - me.z);

		for (let gone = 0; gone < distance - 1e-6; gone += Step) {
			const step = Math.min(Step, distance - gone) * scale;
			const x = dead.x + Math.sin(away) * step;
			const z = dead.z + Math.cos(away) * step;

			if (!allows(x, z)) {
				break;
			}

			dead.x = x;
			dead.z = z;
		}

		dead.lunge = 0;
		dead.walking = false;
		dead.stagger = Math.max(dead.stagger, stagger);
		dead.wait = Math.max(dead.wait, stagger);
	}
}
