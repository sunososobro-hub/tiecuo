// Somebody of partmoor's `people` sat on the library's scooter: the pose is partmoor's `sit`, the measures of this scooter are here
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

export type RidingPose = PartmoorSitPose;

export function getRidingPose(person: PartmoorPerson): RidingPose {
	return Partmoor.sitPose(person, Scooter);
}

/** The hands of the resting body wound round the grips */
export function closeHands(person: PartmoorPerson): Float32Array {
	return Partmoor.closeHands(person, Scooter);
}
