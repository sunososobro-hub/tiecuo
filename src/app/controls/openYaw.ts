// Which way the person faces when put on the street: not nose to a wall

/** This much free ground ahead is enough to keep the view, in meters */
const Clear = 4;
const Step = 0.5;
const Turns = 16;

/** How far one can go from the start before something is in the way, up to Clear meters */
function getFreeDistance(yaw: number, isBlocked: (dx: number, dz: number) => boolean): number {
	for (let distance = Step; distance <= Clear; distance += Step) {
		if (isBlocked(Math.cos(yaw) * distance, Math.sin(yaw) * distance)) {
			return distance - Step;
		}
	}

	return Clear;
}

/** Keeps the yaw if the way ahead is open, else the smallest turn to an open way, else the longest way */
export default function getOpenYaw(yaw: number, isBlocked: (dx: number, dz: number) => boolean): number {
	let best = yaw;
	let bestDistance = -1;

	// 0, +1, -1, +2, -2... : the smaller turns first
	for (let i = 0; i < Turns; i++) {
		const turn = (i % 2 ? (i + 1) / 2 : -i / 2) * Math.PI * 2 / Turns;
		const distance = getFreeDistance(yaw + turn, isBlocked);

		if (distance > bestDistance) {
			best = yaw + turn;
			bestDistance = distance;
		}
	}

	return best;
}
