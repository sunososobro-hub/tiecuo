import {describe, expect, it} from "@jest/globals";
import planBlockInSteps from "./blockPlan";
import planHouse, {createSides, FloorShape, getCorners, House, isInRing, Point, Side} from "./housePlan";
import getStoreyShells from "./houseShells";
import {WallThickness} from "./openBuilding";
import type {ShellWall} from "./roomShell";
import closeCorners, {PaintOut} from "./wallCorners";
import {finish} from "~/lib/steps";

// One must not look through between two inside walls (#1446). Nothing is planned in another way for it: only what is drawn of the walls

const door = {x: 0, z: 0, inX: 0, inZ: 1};
const getFloors = (corners: Point[]): FloorShape[] => [0, 1, 2].map(i => ({
	sides: createSides(corners, WallThickness), floorHeight: i * 3.2, ceilingHeight: i * 3.2 + 3
}));
const planBlock = (corners: Point[], seed: number): House => finish(planBlockInSteps({floors: getFloors(corners), unit: 1, meter: 1.1, seed, door}, 4));

const Blocks: Record<string, Point[]> = {
	'straight corridor': [[-20, 0], [20, 0], [20, 16], [-20, 16]],
	l: [[-22, 0], [22, 0], [22, 13], [-10, 13], [-10, 46], [-22, 46]],
	u: [[-16, 0], [16, 0], [16, 20], [9, 20], [9, 6.5], [-9, 6.5], [-9, 20], [-16, 20]],
	askew: [[-10, 0], [12, 0], [24, 30], [2, 36]]
};
const Houses: [string, () => House][] = [
	...Object.entries(Blocks).map(([name, corners]): [string, () => House] => [`block, ${name}`, (): House => planBlock(corners, 2)]),
	['townhouse', (): House => planHouse({floors: getFloors([[-4.5, 0], [4.5, 0], [4.5, 11], [-4.5, 11]]), unit: 1, seed: 3, door})],
	['townhouse with a notch', (): House => planHouse({
		floors: getFloors([[-4.5, 0], [4.5, 0], [4.5, 12], [1, 12], [1, 8], [-4.5, 8]]), unit: 1.1, seed: 5, door
	})]
];

/** How far it is this way to the line from a to b, at most `Infinity` */
function getDistance([x, z]: Point, [dx, dz]: Point, [ax, az]: Point, [bx, bz]: Point): number {
	const [ex, ez] = [bx - ax, bz - az];
	const across = dx * ez - dz * ex;
	const t = ((ax - x) * ez - (az - z) * ex) / across;
	const u = ((ax - x) * dz - (az - z) * dx) / across;

	return t > 0 && u >= 0 && u <= 1 ? t : Infinity;
}

const getPaint = ({ax, az, bx, bz, inX, inZ}: ShellWall, unit: number): [Point, Point] => {
	const out = PaintOut * unit;

	return [[ax + inX * out, az + inZ * out], [bx + inX * out, bz + inZ * out]];
};

/** Looks around from some places in the room: so many of the looks get to the line between the rooms without meeting a wall that is painted on this side */
function countHoles(sides: Side[], walls: ShellWall[], unit: number): {looks: number; holes: number} {
	const ring = getCorners(sides);
	const [xs, zs] = [0, 1].map(k => ring.map(p => p[k])).map(list => [Math.min(...list), Math.max(...list)]);
	const Looks = 720;
	let [looks, holes] = [0, 0];

	for (let i = 1; i < 16; i++) {
		const at: Point = [xs[0] + (xs[1] - xs[0]) * (i % 4 || 2) / 4, zs[0] + (zs[1] - zs[0]) * (Math.floor(i / 4) + 0.5) / 4];
		const isInRoom = isInRing(...at, ring) && walls.every(wall => {
			const [a, b] = getPaint(wall, unit);
			const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
			const along = ((at[0] - a[0]) * (b[0] - a[0]) + (at[1] - a[1]) * (b[1] - a[1])) / l;

			return along < -0.3 || along > l + 0.3 || Math.abs((at[0] - a[0]) * wall.inX + (at[1] - a[1]) * wall.inZ) > 0.3;
		});

		for (let n = 0; isInRoom && n < Looks; n++) {
			// never straight along a wall
			const a = (n + 0.37) / Looks * 2 * Math.PI;
			const way: Point = [Math.cos(a), Math.sin(a)];
			const edge = Math.min(...sides.map(s => getDistance(at, way, [s.ax, s.az], [s.bx, s.bz])));
			const wall = Math.min(...walls.filter(w => way[0] * w.inX + way[1] * w.inZ < 0).map(w => getDistance(at, way, ...getPaint(w, unit))));

			looks++;
			holes += wall > edge ? 1 : 0;
		}
	}

	return {looks, holes};
}

/** Do two walls of a room lie in each other, looking the same way? They would flicker */
const isDouble = (a: ShellWall, b: ShellWall): boolean => {
	const along = (x: number, z: number): number => (x - a.ax) * a.inZ - (z - a.az) * a.inX;
	const ends = [along(b.ax, b.az), along(b.bx, b.bz)];

	return a.inX * b.inX + a.inZ * b.inZ > 0.999 && Math.abs((b.ax - a.ax) * a.inX + (b.az - a.az) * a.inZ) < 0.005 &&
		Math.min(Math.max(...ends), along(a.bx, a.bz)) - Math.max(Math.min(...ends), 0) > 0.005;
};

describe('the walls of the rooms of a house', () => {
	it.each(Houses)('have no gap to look through, and none lies in another: %s', (_, plan) => {
		const house = plan();
		const all = {looks: 0, holes: 0};
		let doubles = 0;

		expect(house.storeys).toHaveLength(3);

		for (const [level, {rooms}] of house.storeys.entries()) {
			const shells = getStoreyShells(house, level);

			for (const [i, sides] of rooms.entries()) {
				const {walls} = shells[i];
				const {looks, holes} = countHoles(sides, walls, house.unit);

				all.looks += looks;
				all.holes += holes;
				doubles += walls.filter((a, n) => walls.some((b, k) => k > n && isDouble(a, b))).length;
			}
		}

		expect(all.looks).toBeGreaterThan(20000);
		expect(all.holes).toBe(0);
		expect(doubles).toBe(0);
	});

	it('keep their doorways and windows where they are', () => {
		for (const [, plan] of Houses) {
			const house = plan();

			for (const [level, {rooms}] of house.storeys.entries()) {
				const shells = getStoreyShells(house, level);

				for (const [i, sides] of rooms.entries()) {
					const {walls, openings} = shells[i];
					const wanted = sides.flatMap(({ax, az, inX, inZ, inset, gaps}) => gaps.map(({from, to}) => (
						[from, to].flatMap(s => [ax + inZ * s + inX * inset, az - inX * s + inZ * inset])
					)));
					const got = openings.map(({wall, from, to}) => {
						const {ax, az, inX, inZ} = walls[wall];

						return [from, to].flatMap(s => [ax + inZ * s, az - inX * s]);
					});

					expect(got.length).toBe(wanted.length);
					got.flat().forEach((v, n) => expect(v).toBeCloseTo(wanted.flat()[n], 6));
				}
			}
		}
	});
});

describe('closing a corner', () => {
	const wall = (ax: number, az: number, bx: number, bz: number, inset: number): ShellWall & {inset: number} => {
		const l = Math.hypot(bx - ax, bz - az);
		const [inX, inZ] = [-(bz - az) / l, (bx - ax) / l];

		return {ax: ax + inX * inset, az: az + inZ * inset, bx: bx + inX * inset, bz: bz + inZ * inset, inX, inZ, inset};
	};

	it('puts a piece across where a thin wall goes on from a thick one', () => {
		const room = [wall(0, 0, 4, 0, 0.2), wall(4, 0, 8, 0, 0.06), wall(8, 0, 8, 5, 0.06), wall(8, 5, 0, 5, 0.06), wall(0, 5, 0, 0, 0.06)];
		const {walls} = closeCorners(room, [], 1);

		expect(walls).toHaveLength(6);
		// it looks the way in which the room is wider
		expect(walls[1]).toMatchObject({inX: 1});
		expect(walls[1].ax).toBeCloseTo(4);
	});

	it('goes no farther than the two walls are thick around a sharp corner', () => {
		const tip: [number, number] = [5, 2];
		const room = [wall(0, 0, 10, 0, 0.06), wall(10, 0, 10, 10, 0.06), wall(10, 10, 5.3, 10, 0.06), wall(5.3, 10, ...tip, 0.06),
			wall(...tip, 4.7, 10, 0.06), wall(4.7, 10, 0, 10, 0.06), wall(0, 10, 0, 0, 0.06)];
		const {walls} = closeCorners(room, [], 1);

		expect(walls).toHaveLength(8);
		expect(Math.min(...walls.slice(3, 6).flatMap(({az, bz}) => [az, bz]))).toBeGreaterThan(tip[1] - 0.1);
	});

	it('leaves a room without such corners as it is', () => {
		const room = [wall(0, 0, 4, 0, 0.2), wall(4, 0, 4, 3, 0.06), wall(4, 3, 0, 3, 0.06), wall(0, 3, 0, 0, 0.2)];
		const {walls} = closeCorners(room, [], 1);

		expect(walls).toHaveLength(4);
		walls.forEach(({ax, az, bx, bz}, i) => [ax - room[i].ax, az - room[i].az, bx - room[i].bx, bz - room[i].bz].forEach(v => expect(v).toBeCloseTo(0)));
	});
});
