import getArcade, {ArcadeDepth, ArcadeRoad} from "./arcade";
import getShopFront from "./shopFront";
import arcadeShutter from "./arcadeShutter";

// A house of 9 by 12 m, its front at z = 0 facing +z (the order of the corners gives walls that face out)
const ring: [number, number][] = [[9, 0], [0, 0], [0, -12], [9, -12]];
const road: ArcadeRoad = {points: [[-20, 6], [30, 6]], halfWidth: 3};
const house = {ring, ground: [0, 0, 0, 0], roads: [road], scale: 1, floor: 0, levels: 3, wallTop: 9.6, id: 7};

describe('arcade', () => {
	it('steps the ground floor back from the road and leaves pillars on the old line', () => {
		const arcade = getArcade(house);

		expect(Math.max(...arcade.room.map(p => p[1]))).toBeCloseTo(-ArcadeDepth);
		expect(Math.min(...arcade.room.map(p => p[1]))).toBeCloseTo(-12);
		expect(arcade.pillars.length).toBe(3);
		expect(arcade.pillars.flat().every(([x, z]) => x >= 0 && x <= 9 && z < 0 && z > -0.5)).toBe(true);
		expect(arcade.ceiling).toBeCloseTo(3.2);
	});

	it('hangs one sign per bay on the old front, facing the road', () => {
		const signs = [1, 2, 3, 4].map(id => getArcade({...house, id}).signs).find(s => s.length > 0);

		expect(signs.length).toBe(2);
		expect(signs.every(s => s.z === 0 && s.rotation === 0)).toBe(true);
		expect(signs[0].sign).not.toBe(signs[1].sign);
	});

	it('covers the footway and sets the shutter against the recessed street wall', () => {
		for (let offset = 0; offset < ring.length; offset++) {
			const outline = ring.slice(offset).concat(ring.slice(0, offset));
			const arcade = getArcade({...house, ring: outline});
			expect(new Set(arcade.canopy.map(point => point[1]))).toEqual(new Set([0, -ArcadeDepth]));
			expect(arcade.pillarGround).toEqual([0, 0, 0]);
			const shutters = getShopFront({
				...house, ring: arcade.room, ground: arcade.ground, frontEdge: arcade.frontEdge,
				roads: [[[-5, -20], [20, -20]]], storey: 3.2, wallTop: arcade.ceiling
			});
			expect(shutters.length).toBeGreaterThan(0);
			for (const shutter of shutters) {
				expect(shutter.a[1]).toBeCloseTo(-ArcadeDepth + 0.04);
				const finish = arcadeShutter(shutter, 1);
				expect(finish.every(piece => piece.position.length === 18 && piece.uv.length === 12)).toBe(true);
				expect(Math.max(...finish.flatMap(piece => piece.position.filter((_, i) => i % 3 === 2))))
					.toBeCloseTo(-ArcadeDepth + 0.082);
			}
		}
	});

	it('is left out without a road in front, on one floor, in a shallow house or without headroom', () => {
		expect(getArcade({...house, roads: []})).toBeNull();
		expect(getArcade({...house, roads: [{points: [[-20, 30], [30, 30]], halfWidth: 3}]})).toBeNull();
		expect(getArcade({...house, levels: 1, wallTop: 3.2})).toBeNull();
		expect(getArcade({...house, ring: [[9, 0], [0, 0], [0, -5], [9, -5]]})).toBeNull();
		expect(getArcade({...house, ground: [1.5, 1.5, 0, 0]})).toBeNull();
	});

	it('gives a tall block along a road one too, long and set back as it is', () => {
		const tall = {...house, ring: <[number, number][]>[[45, 0], [0, 0], [0, -20], [45, -20]], levels: 12, wallTop: 38.4,
			roads: [{points: <[number, number][]>[[-20, 15], [60, 15]], halfWidth: 3}]};

		expect(getArcade(tall).pillars.length).toBe(11);
		expect(getArcade({...tall, levels: 4, wallTop: 12.8})).toBeNull();
	});
});
