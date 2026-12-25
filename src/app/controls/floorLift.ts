// Going in and out of an opened house: its floor may be a good step above the ground outside

/** How quickly the body goes up or down that step */
const Rate = 12;

/** Height of the feet above the ground, eased towards the floor. The ground itself is followed at once */
export default function stepFloorLift(current: number, ground: number, floor: number | null, deltaTime: number): number {
	const target = floor === null ? 0 : Math.max(0, floor - ground);

	return target + (current - target) * Math.exp(-Rate * deltaTime);
}
