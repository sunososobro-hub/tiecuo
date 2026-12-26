import '../../../../partmoor/wear.js';
import {Hurt} from "~/lib/game/inspect";

/** What lies on the skin of a forearm: the wound itself, or the bandage over it (#286) */
export type OnArm = Exclude<Hurt['kind'], 'none'> | 'bandage';

/** Where each is on the picture `base/textures/skin/wounds.webp` of the library */
const Tiles: Record<OnArm, number[]> = {
	bite: [0, 0, 0.5, 0.5],
	cut: [0.5, 0, 1, 0.5],
	scratch: [0, 0.5, 0.5, 1],
	bandage: [0.5, 0.5, 1, 1]
};
/** Down the forearm, 0 is the elbow and 1 the wrist */
const Spots = [0.34, 0.5, 0.66];

/** The bones are named as seen from the front: the person's own left arm is `.R` */
export const armBone = ({arm}: Pick<Hurt, 'arm'>): 'L' | 'R' => arm === 'left' ? 'R' : 'L';

/** A sheet on the outer front of the forearm, which is seen both when the arm hangs and when it is held up */
export function wearOnArm(person: Pick<PartmoorPerson, 'mesh' | 'bones'>, what: OnArm, {arm, spot}: Hurt): PartmoorPerson['mesh'] {
	const bone = armBone({arm});
	const isBandage = what === 'bandage';

	return Partmoor.wearOn(person, {
		from: `Forearm.${bone}`,
		to: `Grip.${bone}`,
		at: Spots[spot],
		long: isBandage ? 0.12 : 0.1,
		around: isBandage ? Infinity : 0.1,
		facing: [bone === 'L' ? -0.7 : 0.7, 0, 0.7],
		lift: isBandage ? 0.005 : 0.0012,
		picture: Tiles[what]
	});
}

/** What is to be seen on somebody's arm right now; null for bare skin or a sleeve */
export function seenOnArm({kind, cover}: Hurt, isShowing: boolean): OnArm | null {
	if (kind === 'none' || cover === 'sleeves' && !isShowing) {
		return null;
	}

	return cover === 'bandage' && !isShowing ? 'bandage' : kind;
}
