import buildRoom, {cutWall, getLamps, getRoomColors, joinSurfaces, RoomModels, PackedRoom} from "./roomMesh";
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

		const room = step.value as PackedRoom;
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

	// A room with one of everything. The numbers are those of the first version, which had a small list for each corner (#598)
	const corners = [[3, 2], [27, 5], [24, 31], [1, 28]];
	const floor = [[corners[0], corners[1], corners[2]], [corners[0], corners[2], corners[3]]];
	const createShell = (seed: number): RoomShell => ({
		walls: corners.map(([ax, az], i) => {
			const [bx, bz] = corners[(i + 1) % 4];
			const length = Math.hypot(bx - ax, bz - az);

			return {ax, az, bx, bz, inX: (az - bz) / length, inZ: (bx - ax) / length};
		}),
		floor, ceiling: floor, floorHeight: 1.3, ceilingHeight: 5, unit: 1.1, hasLamps: true, seed,
		openings: [
			{wall: 0, from: 2, to: 4, bottom: 1.3, top: 4, kind: 'door', depth: 0.3},
			{wall: 1, from: 3, to: 5, bottom: 2.3, top: 4, kind: 'window'},
			{wall: 2, from: 3, to: 5, bottom: 2.3, top: 4, kind: 'view', depth: 0.2}
		],
		fittings: [{model: 'stairs', at: [5, 1.3, 6], right: [0.6, 0.8], forward: [-0.8, 0.6], scale: [1.1, 0.9, 1.2]}],
		panels: [{corners: [[1, 2, 3], [4, 2, 3], [4, 3, 3], [1, 3, 3]], normal: [0, 0, 1]}]
	});
	const model = {
		position: new Float32Array([0, 0, 0.1, 1, 0, 0.1, 1, 1, 0.2, 0, 1, 0.2]),
		normal: new Float32Array([0, 0, 1, 0, 0, 1, 0, 0.6, 0.8, 0, 0.6, 0.8]),
		color: new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 0.9, 0.8]),
		tint: new Uint8Array([1, 0, 0, 1]),
		indices: new Uint32Array([0, 1, 2, 0, 2, 3, 0, 2, 1, 1, 2, 3]),
		parts: [{start: 0, count: 6}, {name: 'glass', start: 6, count: 3}, {name: 'Tube', start: 9, count: 3}]
	};
	const models = {
		skirting: model, doorFrame: model, window: model, lamp: model, stairs: model, stairRail: model, floorRail: model, railPost: model
	} as unknown as RoomModels;
	/** How many numbers, and what they come to when each counts for its place */
	const summarize = (room: PackedRoom): number[][] => Object.values(room).map(surface => (
		[surface.position.length, ...[surface.position, surface.uv, surface.color].map(values => (
			Math.round(values.reduce((sum, value, i) => sum + value * (i % 7 + 1), 0) * 10) / 10
		))]
	));

	it('draws a room with one of everything', () => {
		const steps = buildRoom(createShell(7), models);
		let step = steps.next();

		while (!step.done) {
			step = steps.next();
		}

		expect(summarize(step.value as PackedRoom)).toEqual([
			[28746, 1324984, 426165.4, 54724.7],
			[18432, 773607.7, 449724, 54635.1],
			[0, 0, 0, 0],
			[1674, 74210.2, 0, 2261.5],
			[765, 34001.9, 0, 1446.2],
			[774, 35061.1, 0, 3347.6]
		]);
	});

	it('keeps two rooms apart that are worked out at the same time, and the one before', () => {
		const alone = [7, 8].map(seed => {
			const steps = buildRoom(createShell(seed), models);
			let step = steps.next();

			while (!step.done) {
				step = steps.next();
			}

			return step.value as PackedRoom;
		});
		const before = summarize(alone[0]);
		const both = [7, 8].map(seed => buildRoom(createShell(seed), models));
		const rooms: PackedRoom[] = [];

		while (!(rooms[0] && rooms[1])) {
			both.forEach((steps, i) => {
				const step = steps.next();

				if (step.done && step.value) {
					rooms[i] = step.value as PackedRoom;
				}
			});
		}

		expect(rooms).toEqual(alone);
		expect(summarize(alone[0])).toEqual(before);
	});
});
