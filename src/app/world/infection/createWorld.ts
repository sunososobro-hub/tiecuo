// The walls and the ground as the game of the infected asks for them (`InfectionGame.ts`, and the check in `wallWalk`)
import type WalkCollision from "~/app/controls/WalkCollision";
import type {InfectionWorld} from "~/lib/game/infection";

/** How high above the ground one looks and is seen, metres */
export const EyeLine = 1.4;
/** A step longer than this is walked in pieces, map units, as the player's (`MaxWalkStep`): a long one ends beyond a thin wall (#789) */
const Piece = 0.25;
/** A floor this much above the ground is one of the storeys above, metres */
const Upstairs = 1.8;

export default function createWorld(
	collision: WalkCollision, getHeight: (x: number, z: number) => number | null, scale: number
): InfectionWorld {
	const eye = (at: {x: number; z: number; stands?: number}): {x: number; y: number; z: number} => (
		{x: at.x, y: (at.stands ?? getHeight(at.x, at.z) ?? 0) + EyeLine * scale, z: at.z}
	);
	/** The floor of a house there, asked from where the feet are (#821) */
	const floor = (x: number, z: number, stands?: number): number | undefined => {
		const feet = stands ?? getHeight(x, z);

		return feet === null ? undefined : collision.getFloorHeight(x, z, feet) ?? undefined;
	};

	return {
		scale,
		allows: (x, z, stands): boolean => {
			const ground = getHeight(x, z);

			// one who is up on a bridge goes on over the water and the roofs below, not one in the street under it (#686)
			if (ground !== null && stands !== undefined && collision.getDeckHeight(x, z, stands) !== null) {
				return true;
			}

			return ground !== null && !collision.isDeep(x, z) && !collision.isIndoors(x, z, ground);
		},
		push: (from, x, z, radius): {x: number; z: number} => {
			const count = Math.max(1, Math.ceil(Math.hypot(x - from.x, z - from.z) / Piece));
			const [dx, dz] = [(x - from.x) / count, (z - from.z) / count];
			let at = {x: from.x, z: from.z};
			let {stands} = from;
			// asked about the place itself: is there room here
			const isAsked = x === from.x && z === from.z;

			for (let i = 0; i < count; i++) {
				const [nextX, nextZ] = [at.x + dx, at.z + dz];
				const ground = getHeight(nextX, nextZ);

				if (ground === null) {
					break;
				}

				const next = collision.pushOnFoot(at, nextX, nextZ, stands ?? ground, radius);
				const under = floor(next.x, next.z, stands);

				// upstairs there is nothing to step out onto
				if (!isAsked && under === undefined && stands !== undefined && stands > ground + Upstairs * scale) {
					break;
				}

				at = next;
				stands = under;
			}

			return at;
		},
		canSee: (from, to) => collision.isClear(eye(from), eye(to)),
		floor,
		door: ({x, z, stands}): {x: number; z: number} | null => {
			const handle = collision.findHandle(x, z, stands ?? getHeight(x, z));

			return handle && {x: handle.x, z: handle.z};
		}
	};
}
