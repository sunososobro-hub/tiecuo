// Somebody of partmoor's `people` sat on a two-wheeler of the library: the pose is partmoor's `sit`, the measures of the vehicles are here
import '../../../../partmoor/actions/sit.js';

type Vec = [number, number, number];

/** Points of `vehicles/scooter.glb`, metres; the nose is to +z, the right side of these pairs is mirrored */
export const Scooter = {
	/** Where the rider sits; behind that it steps up to 0.80 */
	seatTop: 0.752,
	/** The middle of the rubber */
	grip: <Vec>[0.245, 0.945, 0.42],
	gripRadius: 0.022,
	floor: 0.342,
	/** The ankle on the floorboard */
	ankle: [0.088, 0.13]
};

/** The same of `vehicles/sportbike.glb`, from its mounts `seat`, `grip_l` and `peg_l`: the ball of the foot is on the peg, the heel up */
export const Motorcycle = {
	seatTop: 0.805,
	grip: <Vec>[0.245, 0.945, 0.42],
	gripRadius: 0.02,
	floor: 0.462,
	ankle: [0.2, -0.318]
};

/** Lying over the tank. 估，adjusted by eye: angles in radians, lengths in metres */
const Tuck = {hipBack: -0.42, hipFront: -0.16, lean: {root: 0.55, chest: 0.5, head: 0.2}, knees: [0.34, 0.34], footPitch: 0.24};
/** In the steepest bend: the hips beside the seat on the inner side, the back farther over, the head level and looking on, the inner knee out */
const Over = {side: 0.1, roll: 0.2, headRoll: -0.3, headYaw: 0.3, knee: 1.1};

export type RidingPose = PartmoorSitPose;

export function getRidingPose(person: PartmoorPerson): RidingPose {
	return Partmoor.sitPose(person, Scooter);
}

/** @param share of the steepest lean, 1 to the rider's right (-x), -1 to the left */
export function getMotorcyclePose(person: PartmoorPerson, share: number = 0): RidingPose {
	const way = -share;

	return Partmoor.sitPose(person, Motorcycle, {
		...Tuck,
		side: Over.side * way, roll: Over.roll * way, headRoll: Over.headRoll * way, headYaw: Over.headYaw * way,
		knees: [Tuck.knees[0] + Math.max(0, way) * Over.knee, Tuck.knees[1] + Math.max(0, -way) * Over.knee]
	});
}

/** The hands of the resting body wound round the grips */
export function closeHands(person: PartmoorPerson, seat: PartmoorSeat = Scooter): Float32Array {
	return Partmoor.closeHands(person, seat);
}
