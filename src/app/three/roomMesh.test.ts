import buildRoom, {cutWall, getLamps, getRoomColors, joinSurfaces, RoomModels, RoomSurfaces} from "./roomMesh";
import type {RoomShell} from "~/app/world/interiors/roomShell";

describe('rooms', () => {
	it('leaves the openings of a wall out', () => {
		const pieces = cutWall(5, 0, 3, [{from: 1, to: 2, bottom: 0, top: 2.4}, {from: 3, to: 4, bottom: 1, top: 2}]);
		const area = pieces.reduce((sum, [s0, s1, y0, y1]) => sum + (s1 - s0) * (y1 - y0), 0);

		expect(area).toBeCloseTo(15 - 2.4 - 1);
	});

	it('looks the same every time and differs between houses', () => {
		expect(getRoomColors(12345)).toEqual(getRoomColors(12345));
		expect(new Set([1, 2, 3, 4, 5, 6, 7, 8].map(i => JSON.stringify(getRoomColors(i * 7919)))).size).toBeGreaterThan(4);
	});

	it('hangs at least one lamp', () => {
		expect(getLamps([[[0, 0], [2, 0], [0, 2]]], 1).length).toBeGreaterThan(0);
		expect(getLamps([[[0, 0], [12, 0], [12, 12]], [[0, 0], [12, 12], [0, 12]]], 1)).toHaveLength(9);
	});

	it('is worked out in small steps and covers the whole floor', () => {
		const [w, d] = [20, 30];
		const corners = [[0, 0], [w, 0], [w, d], [0, d]];
		const shell: RoomShell = {
			walls: corners.map(([ax, az], i) => {
				const [bx, bz] = corners[(i + 1) % 4];

				return {ax, az, bx, bz, inX: Math.sign(az - bz), inZ: Math.sign(bx - ax)};
			}),
			floor: [[[0, 0], [w, 0], [w, d]], [[0, 0], [w, d], [0, d]]], ceiling: [],
			floorHeight: 0, ceilingHeight: 3, openings: [], seed: 7, unit: 1, hasLamps: false
		};
		const none = {position: new Float32Array(0), normal: new Float32Array(0), indices: new Uint32Array(0), parts: [] as object[]};
		const steps = buildRoom(shell, {skirting: none, doorFrame: none, window: none, lamp: none} as unknown as RoomModels);
		let count = 0;
		let step = steps.next();

		for (; !step.done; step = steps.next()) {
			count++;
		}

		const room = step.value as RoomSurfaces;
		const floor = getRoomColors(7).isWood ? 'wood' : 'tile';
		const {position} = joinSurfaces([room, room], floor);
		let area = 0;

		for (let i = 0; i < position.length; i += 9) {
			const [ax, , az, bx, , bz, cx, , cz] = position.subarray(i, i + 9);

			area += Math.abs((bx - ax) * (cz - az) - (bz - az) * (cx - ax)) / 2;
		}

		expect(count).toBeGreaterThan(10);
		expect(area).toBeCloseTo(w * d * 2, 0);
	});
});
