// The walls and the ground as the game asks for them, the same as `createWorld` in InfectionGame.ts
import type WalkCollision from "~/app/controls/WalkCollision";
import type {InfectionWorld} from "~/lib/game/infection";

const EyeLine = 1.4;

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
			const ground = getHeight(x, z);

			return ground === null ? {x: from.x, z: from.z} : collision.pushOnFoot(from, x, z, ground, radius);
		},
		canSee: (from, to) => collision.isClear(eye(from), eye(to))
	};
}
