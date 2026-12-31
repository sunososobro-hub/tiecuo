// Where one comes down through a window (#855): not in a wall or a piece of furniture, and with a way on from there.
// Numbers only; places are map units, `scale` is map units per metre
// 自己寫 windowLanding：partmoor 沒有翻窗落點的零件；要靠這張地圖的牆和家具碰撞
import type {Place} from './unstuck';

export interface LandingGround {
	/** A body stands here without being pushed aside, on the floor it should be on */
	isFree(x: number, z: number): boolean;
	/** No wall and no shut door between the two, at the height of the waist */
	isClear(from: Place, to: Place): boolean;
	/** The same with the furniture left out of account: what one can jump over */
	isSameRoom?(from: Place, to: Place): boolean;
	/** Where a step from one place towards another ends, stopped and turned by what stands there */
	step(from: Place, x: number, z: number): Place;
}

/** Metres: so far one can walk on from a good landing, the grid it is tried on, and how far off `to` one is looked for */
export const WalkOn = 1.5;
const Cell = 0.15;
const Ring = 0.2;
const Reach = 3.2;
const Ways = 16;

/** Can one walk `WalkOn` from here? The cells that were come to are added to `seen` */
function leadsOn(from: Place, ground: LandingGround, scale: number, seen: Set<string>): boolean {
	const cell = Cell * scale;
	const key = ({x, z}: Place): string => `${Math.round(x / cell)},${Math.round(z / cell)}`;
	const queue: Place[] = [from];
	seen.add(key(from));

	for (let next = 0; next < queue.length; next++) {
		const at = queue[next];

		for (let way = 0; way < 8; way++) {
			const angle = way / 8 * Math.PI * 2;
			let to = at;

			// two short steps: a long one could jump a thin wall
			for (let i = 0; i < 2; i++) {
				to = ground.step(to, to.x + Math.sin(angle) * cell * 0.75, to.z + Math.cos(angle) * cell * 0.75);
			}

			if (Math.hypot(to.x - from.x, to.z - from.z) >= WalkOn * scale) {
				return true;
			}

			if (!seen.has(key(to))) {
				seen.add(key(to));
				queue.push(to);
			}
		}
	}

	return false;
}

/**
 * The free place nearest to `to` from where one can go on, or null when the room there is full. With a piece of furniture
 * right under the window nothing is in a straight line from `to`: then one comes down on the other side of it (#992)
 */
export function findLanding(to: Place, ground: LandingGround, scale: number): Place | null {
	return searchLanding(to, ground, scale, ground.isClear) ??
		(ground.isSameRoom ? searchLanding(to, ground, scale, ground.isSameRoom) : null);
}

function searchLanding(to: Place, ground: LandingGround, scale: number, isReached: LandingGround['isClear']): Place | null {
	// pockets that lead nowhere: not to be tried again
	const shut = new Set<string>();
	const cell = Cell * scale;

	for (let ring = 0; ring * Ring <= Reach; ring++) {
		for (let way = 0; way < (ring ? Ways : 1); way++) {
			const angle = way / Ways * Math.PI * 2;
			const at = {x: to.x + Math.sin(angle) * ring * Ring * scale, z: to.z + Math.cos(angle) * ring * Ring * scale};

			if (!shut.has(`${Math.round(at.x / cell)},${Math.round(at.z / cell)}`) && ground.isFree(at.x, at.z) &&
				(ring === 0 || isReached(to, at)) && leadsOn(at, ground, scale, shut)) {
				return at;
			}
		}
	}

	return null;
}

/** Looked so far ahead for a wall, metres; less than this is a nose to the wall */
const Look = 4;
const Near = 2;

/** `yaw` (0 towards +x), or when something is close before one's eyes, the way with the most room */
export function findOpenYaw(at: Place, yaw: number, ground: LandingGround, scale: number): number {
	const room = (angle: number): number => {
		let far = 0;

		while (far < Look) {
			const next = far + 0.4;

			if (!ground.isClear(at, {x: at.x + Math.cos(angle) * next * scale, z: at.z + Math.sin(angle) * next * scale})) {
				break;
			}

			far = next;
		}

		return far;
	};

	if (room(yaw) >= Near) {
		return yaw;
	}

	const ways = Array.from({length: Ways}, (_, i) => yaw + i / Ways * Math.PI * 2);
	const rooms = ways.map(room);

	return ways[rooms.indexOf(Math.max(...rooms))];
}
