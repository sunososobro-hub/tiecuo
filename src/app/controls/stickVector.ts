// Thumb travel, as a part of the stick's radius, that still counts as standing still
const DeadZone = 0.1;

/**
 * Stick offset in pixels to a move of length 0..1. A resting thumb does not move the person,
 * and past the dead zone the speed grows from zero, without a jump.
 */
export default function getStickVector(dx: number, dy: number, radius: number): [number, number] {
	const distance = Math.hypot(dx, dy);
	const travel = distance / radius;

	if (travel <= DeadZone) {
		return [0, 0];
	}

	const amount = Math.min(1, (travel - DeadZone) / (1 - DeadZone));

	return [dx / distance * amount, dy / distance * amount];
}
