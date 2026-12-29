// The walls and the ground as the game of the infected asks for them (`InfectionGame.ts`, and the check in `wallWalk`)
import type WalkCollision from "~/app/controls/WalkCollision";
import type {InfectionWorld} from "~/lib/game/infection";

/** How high above the ground one looks and is seen, metres */
export const EyeLine = 1.4;
/** A step longer than this is walked in pieces, map units, as the player's (`MaxWalkStep`): a long one ends beyond a thin wall (#789) */
const Piece = 0.25;

export default function createWorld(
	collision: WalkCollision, getHeight: (x: number, z: number) => number | null, scale: number
): InfectionWorld {
	const eye = (at: {x: number; z: number}): {x: number; y: number; z: number} => ({x: at.x, y: (getHeight(at.x, at.z) ?? 0) + EyeLine * scale, z: at.z});

	return {
		scale,
		allows: (x, z): boolean => {
			const ground = getHeight(x, z);

			return ground !== null && !collision.isDeep(x, z) && !collision.isIndoors(x, z, ground);
		},
		push: (from, x, z, radius): {x: number; z: number} => {
			const count = Math.max(1, Math.ceil(Math.hypot(x - from.x, z - from.z) / Piece));
			const [dx, dz] = [(x - from.x) / count, (z - from.z) / count];
			let at = {x: from.x, z: from.z};

			for (let i = 0; i < count; i++) {
				const [nextX, nextZ] = [at.x + dx, at.z + dz];
				const ground = getHeight(nextX, nextZ);

				if (ground === null) {
					break;
				}

				at = collision.pushOnFoot(at, nextX, nextZ, ground, radius);
			}

			return at;
		},
		canSee: (from, to) => collision.isClear(eye(from), eye(to))
	};
}
