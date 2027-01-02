import type {Opening, ShellWall} from "./roomShell";

// The walls of a planned room are drawn off the line between two rooms, by half their thickness. Where a corner stands out into
// the room that moves their ends apart, and one looked through between them (#1446). Only to be seen: what one bumps into is houseWalls.ts

/** The paint is this far in front of the wall, meters (three/roomMesh.ts) */
export const PaintOut = 0.008;
/** Ends this near to each other are one, map units */
const Close = 1e-4;
/** A wall goes on past its end by no more than so many times both insets. Around a sharper corner, or where two walls in one line are not as far off it, a piece goes across */
const MostReach = 1;

interface CornerWall extends ShellWall {
	/** How far it is off its line */
	inset: number;
}

/** How far the painted face of a wall goes on past its end, and that of the next one before its start, to meet. Null where they run side by side */
function getReach(one: ShellWall, next: ShellWall, out: number): [number, number] | null {
	// a wall goes on with the room on its left
	const [dx, dz, ex, ez] = [one.inZ, -one.inX, next.inZ, -next.inX];
	const across = dx * ez - dz * ex;
	const x = next.ax + next.inX * out - one.bx - one.inX * out;
	const z = next.az + next.inZ * out - one.bz - one.inZ * out;

	return Math.abs(across) < 1e-3 ? null : [(x * ez - z * ex) / across, (dx * z - dz * x) / across];
}

/** The same, 0 where they meet or cross without going on. Null where they would have to go on too far */
function getJoint(one: CornerWall, next: CornerWall, out: number): [number, number] | null {
	const gap = Math.hypot(next.ax + next.inX * out - one.bx - one.inX * out, next.az + next.inZ * out - one.bz - one.inZ * out);
	const reach = getReach(one, next, out);

	if (gap < Close) {
		return [0, 0];
	}

	return reach && Math.max(...reach) <= MostReach * (one.inset + next.inset + 2 * out) ? [Math.max(0, reach[0]), Math.max(0, reach[1])] : null;
}

/** From the end of one wall to the start of the next */
function getPiece({bx, bz}: CornerWall, {ax, az}: CornerWall): CornerWall | null {
	const l = Math.hypot(ax - bx, az - bz);

	return l < 0.01 ? null : {ax: bx, az: bz, bx: ax, bz: az, inX: -(az - bz) / l, inZ: (ax - bx) / l, inset: 0};
}

/**
 * Closes the corners of a room
 * @param walls around the room, each from where the one before ends but for their insets
 */
export default function closeCorners(walls: CornerWall[], openings: Opening[], unit: number): {walls: ShellWall[]; openings: Opening[]} {
	const out = PaintOut * unit;
	const around: CornerWall[] = [];
	/** Where each of `walls` is in `around` */
	const places = walls.map((wall, i) => {
		const next = walls[(i + 1) % walls.length];
		const piece = getJoint(wall, next, out) ? null : getPiece(wall, next);

		return around.push(wall, ...piece ? [piece] : []) - (piece ? 2 : 1);
	});
	/** At the end of each, and how far the next one starts before its own start */
	const joints = around.map((wall, i) => getJoint(wall, around[(i + 1) % around.length], out) ?? [0, 0]);
	const getBefore = (i: number): number => joints[(i + around.length - 1) % around.length][1];

	return {
		walls: around.map(({ax, az, bx, bz, inX, inZ}, i) => {
			const [before, after] = [getBefore(i), joints[i][0]];

			return {ax: ax - inZ * before, az: az + inX * before, bx: bx + inZ * after, bz: bz - inX * after, inX, inZ};
		}),
		openings: openings.map(o => {
			const before = getBefore(places[o.wall]);

			return {...o, wall: places[o.wall], from: o.from + before, to: o.to + before};
		})
	};
}
