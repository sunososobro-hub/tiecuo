import stackArmour, {ArmourInput, ArmourPiece, ArmourShape} from "~/lib/tile-processing/tile3d/breakwaterArmour";
import {ArmourOfTaiwan} from "~/lib/tile-processing/tile3d/armourOnTile";

// A harbour on the shore at z = 0, land to z < 0 and sea to z > 0: a basin 100 m by 60 m, and a breakwater of 10 m
// width closing it to the east and the sea. Meters, one unit to a meter
const rect = (x0: number, z0: number, x1: number, z1: number): ArmourShape => [[[x0, z0], [x1, z0], [x1, z1], [x0, z1]]];
const inside = (shape: ArmourShape, x: number, z: number): boolean => {
	const [[[x0, z0], , [x1, z1]]] = shape;

	return x >= x0 && x <= x1 && z >= z0 && z <= z1;
};
// along the outside of the basin, from its east end out into the sea, and then west along its sea side
const breakwater = rect(100, 0, 110, 70);
const head = rect(20, 60, 110, 70);
const basin = rect(0, 0, 100, 60);
const getInput = (from: [number, number], to: [number, number], extra: Partial<ArmourInput> = {}): ArmourInput => ({
	breakwaters: [breakwater, head],
	basins: [basin],
	isWater: (x, z) => z > 0 && !inside(breakwater, x, z) && !inside(head, x, z),
	from,
	to,
	origin: [1000, 2000],
	unit: 1,
	grid: 2.5,
	...extra
});
const all = (): ArmourPiece[] => stackArmour(getInput([-200, -200], [400, 400]), ArmourOfTaiwan);
const key = ({x, z}: ArmourPiece): string => `${x.toFixed(6)} ${z.toFixed(6)}`;

describe("breakwaterArmour", () => {
	it("should heap tetrapods on the side of the sea", () => {
		const pieces = all();
		const east = pieces.filter(({x, z}) => x > 110 && z > 5 && z < 60);
		const north = pieces.filter(({z, x}) => z > 70 && x > 30 && x < 100);

		expect(east.length).toBeGreaterThan(40);
		expect(north.length).toBeGreaterThan(40);
		expect(pieces.filter(({kind}) => kind === 'tetrapod').length).toBeGreaterThan(pieces.length * 0.8);
		expect(pieces.some(({kind}) => kind === 'rock')).toBe(true);
	});

	it("should leave the inside of the harbour and its mouth clear", () => {
		for (const {x, z} of all()) {
			expect(inside(basin, x, z)).toBe(false);
			expect(inside(breakwater, x, z) || inside(head, x, z)).toBe(false);
			// nor right beside it, where the mouth is
			const gap = Math.hypot(Math.max(0, x - 100, -x), Math.max(0, z - 60));

			expect(gap).toBeGreaterThanOrEqual(ArmourOfTaiwan.basinClear);
		}
	});

	it("should stay within its band, highest at the wall", () => {
		for (const {x, z, y, kind, scale} of all()) {
			const away = Math.max(x > 110 ? x - 110 : 0, z > 70 ? z - 70 : 0);
			const height = (kind === 'rock' ? ArmourOfTaiwan.rockHeight : ArmourOfTaiwan.tetrapodHeight) * scale;

			expect(away).toBeLessThanOrEqual(ArmourOfTaiwan.band + 1e-9);
			expect(y + height).toBeLessThanOrEqual(ArmourOfTaiwan.top);
		}

		const wall = all().filter(({x, z}) => x > 110 && x < 112 && z > 10 && z < 50);
		const out = all().filter(({x, z}) => x > 115 && z > 10 && z < 50);
		const mean = (list: ArmourPiece[]): number => list.reduce((sum, {y}) => sum + y, 0) / list.length;

		expect(mean(wall)).toBeGreaterThan(mean(out) + 1);
	});

	it("should tell the inside by the land around where no basin is drawn", () => {
		// Taipei harbour and Budai: the breakwaters are there, the water inside them is not a basin
		const pieces = stackArmour({...getInput([-200, -200], [400, 400]), basins: []}, ArmourOfTaiwan);

		// round the head; the side along the shore has the land too near to tell
		expect(pieces.filter(({x, z}) => x > 100 && z > 70).length).toBeGreaterThan(5);
		expect(pieces.filter(({x, z}) => z > 70 && x > 30 && x < 100).length).toBeGreaterThan(40);
		// the water behind them has the shore near, whichever way one looks
		expect(pieces.filter(({x, z}) => x < 100 && z < 60).length).toBe(0);
	});

	it("should armour both sides of a breakwater with open sea on both", () => {
		const mole = rect(0, -100, 10, 100);
		const pieces = stackArmour({
			...getInput([-300, -300], [300, 300]),
			breakwaters: [mole],
			basins: [],
			isWater: (x, z) => !inside(mole, x, z)
		}, ArmourOfTaiwan);

		expect(pieces.filter(({x}) => x < 0).length).toBeGreaterThan(40);
		expect(pieces.filter(({x}) => x > 10).length).toBeGreaterThan(40);
	});

	it("should not armour what it cannot tell, where land is near on every side", () => {
		const mole = rect(0, -100, 10, 100);
		const pieces = stackArmour({
			...getInput([-300, -300], [300, 300]),
			breakwaters: [mole],
			basins: [],
			// a channel 60 m wide
			isWater: (x, z) => x > -25 && x < 35 && !inside(mole, x, z)
		}, ArmourOfTaiwan);

		expect(pieces).toEqual([]);
	});

	it("should keep out of the way of roads and paths", () => {
		const pieces = stackArmour(getInput([-200, -200], [400, 400], {isClear: (x, z) => !(z > 20 && z < 30)}), ArmourOfTaiwan);

		expect(pieces.length).toBeGreaterThan(0);
		expect(pieces.some(({z}) => z > 20 && z < 30)).toBe(false);
	});

	it("should give the same heap every time, and split it between tiles without gaps or twice the same", () => {
		const whole = all().map(key).sort();
		const split = [[-200, 115], [115, 400]].flatMap(([x0, x1]) => [[-200, 40], [40, 400]].flatMap(([z0, z1]) =>
			stackArmour(getInput([x0, z0], [x1, z1]), ArmourOfTaiwan))).map(key).sort();

		expect(all().map(key).sort()).toEqual(whole);
		expect(split).toEqual(whole);
	});

	it("should lay the grid by the world: a tile seen from its neighbor puts the pieces on the same places", () => {
		// the same harbour, with positions counted from a tile origin 300 m further east
		const move = (shape: ArmourShape): ArmourShape => shape.map(ring => ring.map(([x, z]): [number, number] => [x - 300, z]));
		const moved = stackArmour({
			...getInput([-500, -200], [100, 400]),
			breakwaters: [move(breakwater), move(head)],
			basins: [move(basin)],
			isWater: (x, z) => getInput([0, 0], [0, 0]).isWater(x + 300, z),
			origin: [1300, 2000]
		}, ArmourOfTaiwan).map(piece => key({...piece, x: piece.x + 300})).sort();

		expect(moved).toEqual(all().map(key).sort());
	});

	describe("breakwaters drawn as lines, and groynes (no wall)", () => {
		// The shore at z = 0, and at x = 200 up to z = 380, the sea beyond. A breakwater of 8 m width runs from the shore at x = 0
		// out to z = 400 and bends east to x = 150: inside it, to the east and south, is a harbour with no basin drawn
		const line: [number, number][] = [[0, -5], [0, 400], [150, 400]];
		const toSegment = (x: number, z: number, [ax, az]: number[], [bx, bz]: number[]): number => {
			const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2)));

			return Math.hypot(x - ax - (bx - ax) * t, z - az - (bz - az) * t);
		};
		const fromLine = (x: number, z: number): number => Math.min(toSegment(x, z, line[0], line[1]), toSegment(x, z, line[1], line[2])) - 4;
		const lined = (extra: Partial<ArmourInput> = {}, from: [number, number] = [-300, -300], to: [number, number] = [600, 700]): ArmourPiece[] =>
			stackArmour({
				...getInput(from, to),
				breakwaters: [],
				basins: [],
				mounds: [{line, halfWidth: 4}],
				isWater: (x, z) => z > 0 && !(x >= 200 && z < 380),
				...extra
			}, ArmourOfTaiwan);

		it("should heap the line itself and its side of the sea, not the harbour inside", () => {
			const pieces = lined();
			const on = pieces.filter(({x, z}) => fromLine(x, z) < 0);
			const west = pieces.filter(({x, z}) => x < -4 && z > 250 && z < 380);
			const north = pieces.filter(({x, z}) => z > 404 && x > 20 && x < 130);
			const harbour = pieces.filter(({x, z}) => x > 4 && z < 396);

			expect(on.length).toBeGreaterThan(200);
			expect(west.length).toBeGreaterThan(40);
			expect(north.length).toBeGreaterThan(40);
			expect(harbour).toEqual([]);
			pieces.forEach(({x, z, y, kind, scale}) => {
				const height = (kind === 'rock' ? ArmourOfTaiwan.rockHeight : ArmourOfTaiwan.tetrapodHeight) * scale;

				expect(fromLine(x, z)).toBeLessThanOrEqual(ArmourOfTaiwan.band + 1e-9);
				expect(y + height).toBeLessThanOrEqual(ArmourOfTaiwan.top);
			});
		});

		it("should heap both sides of a groyne, and of a breakwater with the open sea all around", () => {
			// a short groyne straight out from the shore
			const groyne = lined({mounds: [{line: [[0, -5], [0, 60]], halfWidth: 3, bothSides: true}]});
			const detached = lined({mounds: [{line: [[-60, 400], [60, 400]], halfWidth: 4}]});

			expect(groyne.filter(({x, z}) => x < -3 && z > 10 && z < 50).length).toBeGreaterThan(20);
			expect(groyne.filter(({x, z}) => x > 3 && z > 10 && z < 50).length).toBeGreaterThan(20);
			expect(detached.filter(({x, z}) => z < 396 && Math.abs(x) < 50).length).toBeGreaterThan(20);
			expect(detached.filter(({x, z}) => z > 404 && Math.abs(x) < 50).length).toBeGreaterThan(20);
		});

		it("should heap an outline drawn for a groyne whole, and nothing on land", () => {
			const outlined = lined({mounds: [{shape: rect(-5, -20, 5, 40), bothSides: true}]});

			expect(outlined.filter(({x, z}) => Math.abs(x) <= 5 && z > 0).length).toBeGreaterThan(20);
			expect(outlined.some(({z}) => z <= 0)).toBe(false);
		});

		it("should split the heap of a line between tiles without gaps or twice the same", () => {
			const whole = lined().map(key).sort();
			const split = [[-300, 2], [2, 600]].flatMap(([x0, x1]) => [[-300, 398], [398, 700]].flatMap(([z0, z1]) =>
				lined({}, [x0, z0], [x1, z1]))).map(key).sort();

			expect(split).toEqual(whole);
		});

		it("should leave the heaps of breakwaters with walls as they were", () => {
			expect(stackArmour({...getInput([-200, -200], [400, 400]), mounds: []}, ArmourOfTaiwan)).toEqual(all());
		});
	});
});
