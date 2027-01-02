import ForestParts from "~/app/three/forestParts";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import Config from "~/app/Config";
import BankFaces from "~/app/three/bankFaces";
import BankGrowth from "~/app/three/bankGrowth";
import LandCover, {Cells, drawLand, fillTriangle, finish, getDistances, getLand, Land} from "~/app/three/landCover";
import {FringeFlag} from "~/app/three/projectedRuns";

const Size = Config.TileSize;

/** Two triangles, x north and z east in meters */
function rectangle(x0: number, z0: number, x1: number, z1: number): number[] {
	return [x0, 0, z0, x1, 0, z0, x1, 0, z1, x0, 0, z0, x1, 0, z1, x0, 0, z1];
}

function draw(...areas: [number, number[]][]): Uint8Array {
	return finish(drawLand(new Float32Array(0), areas.map(([texture, corners]) => ({
		// As in the pages: moved by an offset, the texture is the last of four bytes
		position: new Float32Array(corners.map((v, i) => v + [100, 0, -50][i % 3])),
		offset: [100, -50],
		uv: new Float32Array(corners.length / 3 * 2),
		normalId: new Uint8Array(corners.flatMap((_, i) => i % 3 ? [] : [0, 0, 0, texture]))
	}))));
}

/** A road of 6 m to the north through the middle of a tile, on a hillside that rises to the east */
function createHill(rise: number): {land: LandCover; growth: BankGrowth} {
	const height = (_x: number, z: number): number => z * rise;
	const land = new LandCover(height);

	land.setTile(Size / 2, Size / 2, 1, draw(
		[ProjectedTextures.AsphaltRoad, rectangle(0, 300, Size, 306)],
		[ProjectedTextures.Farmland0, rectangle(0, 320, 200, 330)]
	));

	return {land, growth: new BankGrowth(land, height, (x, z) => x > 400 && z > 306)};
}

const step = (z: number, x: number = 260): [number, number] => [x, z];

describe('land around the camera', () => {
	test('a triangle covers the cells whose middle it holds, whichever way round', () => {
		for (const corners of [[0, 0, 8, 0, 0, 8], [0, 8, 8, 0, 0, 0]]) {
			const cells = new Uint8Array(100);

			fillTriangle(cells, 10, 1, ...corners as [number, number, number, number, number, number]);
			expect(cells.reduce((a, b) => a + b, 0)).toBe(36);
			expect(cells[0]).toBe(1);
			expect(cells[99]).toBe(0);
		}
	});

	test('what comes later covers what came before; fringes and paint do not count', () => {
		const cells = draw(
			[ProjectedTextures.Farmland0, rectangle(0, 0, 100, 100)],
			[ProjectedTextures.AsphaltRoad, rectangle(0, 40, 100, 50)],
			[ProjectedTextures.RoadPaint, rectangle(0, 44, 100, 45)],
			[ProjectedTextures.Grass + FringeFlag, rectangle(0, 0, 100, 100)]
		);
		const at = (x: number, z: number): Land => cells[Math.floor(x / Size * Cells) * Cells + Math.floor(z / Size * Cells)];

		expect(at(50, 20)).toBe(Land.Taken);
		expect(at(50, 45)).toBe(Land.Road);
		expect(at(150, 20)).toBe(Land.Open);
		expect(getLand(ProjectedTextures.Water)).toBe(Land.Taken);
		expect(getLand(ProjectedTextures.Shore)).toBe(Land.Taken);
	});

	test('distances are exact', () => {
		const marked = new Uint8Array(400);

		marked[5 * 20 + 5] = marked[15 * 20 + 2] = 1;

		const distances = finish(getDistances(marked, 20));

		for (const [i, j] of [[0, 0], [5, 5], [19, 19], [14, 9]]) {
			expect(distances[i * 20 + j]).toBeCloseTo(Math.min(Math.hypot(i - 5, j - 5), Math.hypot(i - 15, j - 2)), 4);
		}
	});

	test('distances are exact between the margins, whatever is marked in them', () => {
		const side = 40;
		const margin = 12;
		let seed = 598;
		const random = (): number => (seed = seed * 16807 % 2147483647) / 2147483647;

		for (const share of [0, 0.002, 0.01, 0.3]) {
			const marked = new Uint8Array(side * side).map(() => random() < share ? 1 : 0);
			const places = [...marked.keys()].filter(at => marked[at]).map(at => [Math.floor(at / side), at % side]);
			const distances = finish(getDistances(marked, side, margin));

			for (let i = margin; i < side - margin; i++) {
				for (let j = 0; j < side; j++) {
					// 1000 where there is none
					expect(distances[i * side + j]).toBeCloseTo(Math.min(1000, ...places.map(([a, b]) => Math.hypot(i - a, j - b))), 3);
				}
			}
		}
	});

	test('knows how far the road is and how steep the land, also next door to an unknown tile', () => {
		const {land} = createHill(0.4);

		expect(land.getState(260, 310, 0)).toBeTruthy();
		expect(land.getState(260, 350, 0)).toBeTruthy();
		expect(land.getRoadDistance(260, 316)).toBeCloseTo(10, 0);
		expect(land.getRoadDistance(260, 303)).toBeLessThan(-2);
		expect(land.getSteepness(260, 316)).toBeCloseTo(0.4, 2);
		expect(land.getState(260, Size + 100, 0)).toBe(false);
		expect(land.getState(5, 303, 0)).toBeTruthy();
	});

	test('a new neighbor or a new height is noticed', () => {
		let rise = 0.4;
		const land = new LandCover((_x, z) => z * rise);

		land.setTile(Size / 2, Size / 2, 1, new Uint8Array(Cells * Cells));

		const first = land.getState(10, 300, 0);

		expect(land.getState(10, 300, 5000)).toBe(first);
		land.setTile(-Size / 2, Size / 2, 2, new Uint8Array(Cells * Cells));

		const second = land.getState(10, 300, 10000);

		expect(second).not.toBe(first);
		rise = 0.5;
		expect(land.getState(10, 300, 15000)).not.toBe(second);
	});
});

test('land that is measured later: unknown until then, and what was known stays in the meantime', () => {
	const waiting: (() => Generator<void, void>)[] = [];
	const land = new LandCover((_x, z) => z * 0.4, work => waiting.push(work));
	const finishAll = (): void => waiting.splice(0).forEach(work => finish(work()));

	land.setTile(Size / 2, Size / 2, 1, new Uint8Array(Cells * Cells));
	expect(land.getState(10, 300, 0)).toBe(false);
	expect(land.getState(12, 302, 0)).toBe(false);
	expect(waiting).toHaveLength(1);
	finishAll();

	const first = land.getState(10, 300, 0);

	expect(first).toBeTruthy();
	land.setTile(-Size / 2, Size / 2, 2, new Uint8Array(Cells * Cells));
	expect(land.getState(10, 300, 10000)).toBe(first);
	expect(waiting).toHaveLength(1);
	finishAll();
	expect(land.getState(10, 300, 10000)).not.toBe(first);
});

describe('what grows beside a mountain road', () => {
	const look = ({land}: {land: LandCover}): void => {
		for (let x = 24; x < 480; x += 48) {
			for (let z = 24; z < 560; z += 48) {
				land.getState(x, z, 0);
			}
		}
	};

	test('grass from the kerb to 40 meters away, none in the middle of the road or on a field', () => {
		const hill = createHill(0.4);

		look(hill);
		expect(hill.growth.getCover(...step(303))).toBe(0);
		expect(hill.growth.getCover(...step(305.9))).toBeGreaterThan(0.2);
		expect(hill.growth.getCover(...step(308))).toBeGreaterThan(0.9);
		expect(hill.growth.getCover(...step(325))).toBeGreaterThan(0.9);
		expect(hill.growth.getCover(...step(325, 100))).toBe(0);
		expect(hill.growth.getCover(...step(400))).toBe(0);
	});

	test('in a wood only its edge: the wood has plants of its own', () => {
		const hill = createHill(0.4);

		look(hill);
		expect(hill.growth.getCover(...step(309, 440))).toBeGreaterThan(0.8);
		expect(hill.growth.getCover(...step(320, 440))).toBe(0);
	});

	test('nothing on level land: that belongs to the streets and meadows', () => {
		const level = createHill(0.02);

		look(level);
		expect(level.growth.getCover(...step(310))).toBe(0);
	});

	test('concrete holds a cutting beside the road: there it stays empty', () => {
		const wall = createHill(1.4);

		look(wall);
		expect(wall.growth.getConcrete(...step(307))).toBeGreaterThan(0.9);
		expect(wall.growth.getCover(...step(307))).toBeLessThan(0.1);
		expect(wall.growth.getCover(...step(318))).toBeGreaterThan(0.9);
	});

	test('the rules of partmoor put nothing into the lanes', () => {
		const {land, growth} = createHill(0.4);

		look({land});

		const rules = ForestParts.bankRules({
			height: (_x: number, z: number) => z * 0.4,
			cover: (x, z) => growth.getCover(x, z),
			edge: (x, z) => land.getRoadDistance(x, z)
		});
		const all = [rules.plants, rules.stones].flatMap(({big, young, under}) =>
			[big, young, under].flatMap(grow => grow?.(200, 290, 248, 330) ?? []));

		expect(all.length).toBeGreaterThan(3000);
		expect(all.filter(({z}) => z > 301 && z < 305)).toEqual([]);
	});
});

describe('bare rock on steep land', () => {
	const createFaces = (height: (x: number, z: number) => number): {faces: BankFaces; land: LandCover} => {
		const land = new LandCover(height);

		land.setTile(Size / 2, Size / 2, 1, draw(
			[ProjectedTextures.AsphaltRoad, rectangle(0, 300, Size, 306)],
			[ProjectedTextures.Farmland0, rectangle(0, 340, 200, 400)]
		));
		// as `createForestAround` asks before it plants
		for (let x = 24; x < Size; x += 48) {
			for (let z = 24; z < Size; z += 48) {
				land.getState(x, z, 0);
			}
		}

		return {faces: new BankFaces(land, height), land};
	};

	test('covers a steep slope and leaves the others alone', () => {
		const count = (rise: number): number => createFaces((_x, z) => z * rise).faces.grow(200, 400, 400, 500).length;

		expect(count(0.6)).toBe(0);
		expect(count(1.5)).toBeGreaterThan(300);
		expect(createFaces((_x, z) => z * 0.3).faces.hasSteepLand(200, 400, 224, 424)).toBe(false);
		expect(createFaces((_x, z) => z * 1.2).faces.hasSteepLand(200, 400, 224, 424)).toBe(true);
	});

	test('lays none on a wall, where they would be pulled into long leaves (#1542)', () => {
		const count = (rise: number): number => createFaces((_x, z) => z * rise).faces.grow(200, 400, 400, 500).length;

		expect(count(2.1)).toBeLessThan(count(1.5));
		expect(count(2.1)).toBeGreaterThan(0);
		expect(count(2.8)).toBe(0);
		expect(count(5)).toBe(0);
	});

	test('keeps off roads and fields, looks down the slope, and its rim is under the ground', () => {
		// rises to the east, with a ridge along it behind which it falls again
		const height = (x: number, z: number): number => 1.5 * (z < 450 ? z : 900 - z) + 4 * Math.sin(x / 30);
		const {faces, land} = createFaces(height);
		const all = faces.grow(20, 250, 580, 600);

		expect(all.length).toBeGreaterThan(400);

		for (const {x, z, y, yaw, scale, sx, sz} of all) {
			// as the shader turns it
			const turn = (px: number, pz: number): [number, number] => [
				(px * Math.cos(yaw) + pz * Math.sin(yaw)) * scale, (pz * Math.cos(yaw) - px * Math.sin(yaw)) * scale
			];
			const [upX, upZ] = turn(0, -1);

			expect(upX * sx + upZ * sz).toBeGreaterThan(0.85 * Math.hypot(sx, sz) * scale);

			for (const [px, pz] of [[0, 3.1], [6.5, 0], [-6.5, 0], [0, -5]]) {
				const [dx, dz] = turn(px, pz);

				expect(land.getLand(x + dx, z + dz)).not.toBe(Land.Road);
				expect(y + sx * dx + sz * dz - 1.33 * scale).toBeLessThan(height(x + dx, z + dz) + 0.35);
			}
		}
	});

	test('stones gather at the foot', () => {
		const {faces} = createFaces((_x, z) => z < 400 ? z * 0.1 : 40 + (z - 400) * 1.6);

		expect(faces.getStones(300, 393)).toBeGreaterThan(3);
		expect(faces.getStones(300, 370)).toBe(1);
		expect(faces.getStones(300, 450)).toBe(1);
	});
});
