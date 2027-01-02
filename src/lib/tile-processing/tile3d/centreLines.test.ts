// Where a double yellow line is painted (#1442). On real tiles: app/world/worker/centreLines.test.ts
import getMapmoor from "~/lib/mapmoor";
import getCentreLines, {getDeckCentreLine, getYellowU} from "./centreLines";
import {ZIndexMap} from "./features/Tile3DProjectedGeometry";
import {MaterialNumbers} from "./materialNumbers";

type Ground = Parameters<typeof getCentreLines>[0][number];

const paint = (lanesForward: number, lanesBackward: number, hasCenterLine: boolean = true): {minU: number; maxU: number} =>
	getMapmoor().getLanePaint({lanesForward, lanesBackward, hasCenterLine, material: MaterialNumbers.asphalt_road});

/** A strip along z, `width` wide around x = 0, with these U at its two sides */
function strip(zIndex: number, material: number, width: number, from: number, to: number, [minU, maxU]: [number, number] = [0, 1]): Ground {
	const [a, b] = [-width / 2, width / 2];
	const corners = [[a, from, minU], [b, from, maxU], [a, to, minU], [b, from, maxU], [b, to, maxU], [a, to, minU]];

	return {
		zIndex, positionBuffer: new Float32Array(corners.flatMap(([x, z]) => [x, 0, z])), uvBuffer: new Float32Array(corners.flatMap(([, z, u]) => [u, z / 12])),
		textureIdBuffer: new Uint8Array(6).fill(material)
	};
}

test('only a road with lanes both ways and a line between them has one', () => {
	const has = (...lanes: Parameters<typeof paint>): boolean => getYellowU(paint(...lanes).minU) !== null;

	expect([has(1, 1), has(2, 1), has(3, 3)]).toEqual([true, true, true]);
	// one way, and lanes between houses
	expect([has(2, 0), has(0, 1), has(1, 1, false)]).toEqual([false, false, false]);
});

test('it lies between the lanes of the two ways, not in the middle of the road', () => {
	const getX = (forward: number, backward: number): number => {
		const {minU, maxU} = paint(forward, backward);

		return getCentreLines([strip(ZIndexMap.AsphaltRoadway, MaterialNumbers.asphalt_road, 9, 0, 50, [minU, maxU])])[0];
	};

	expect(getX(1, 1)).toBeCloseTo(0, 2);
	// two lanes of three are on the side the U begins at
	expect(Math.abs(getX(2, 1) - 1.5)).toBeLessThan(0.1);
});

test('it ends where the asphalt of a junction lies over it, and goes on under paint', () => {
	const {minU, maxU} = paint(1, 1);
	const road = strip(ZIndexMap.AsphaltRoadway, MaterialNumbers.asphalt_road, 6, 0, 100, [minU, maxU]);
	const long = (...ground: Ground[]): number => {
		const lines = getCentreLines([road, ...ground]);
		let sum = 0;

		for (let i = 0; i < lines.length; i += 4) {
			sum += Math.hypot(lines[i + 2] - lines[i], lines[i + 3] - lines[i + 1]);
		}

		return sum;
	};

	expect(long()).toBeCloseTo(100, 1);
	expect(Math.abs(long(strip(ZIndexMap.AsphaltArea, MaterialNumbers.asphalt, 20, 40, 60)) - 80)).toBeLessThan(1.1);
	expect(long(strip(ZIndexMap.RoadPaint, MaterialNumbers.road_paint, 4, 40, 60))).toBeCloseTo(100, 1);
	expect(getCentreLines([{...road, textureIdBuffer: new Uint8Array(6).fill(MaterialNumbers.asphalt_unmarked_road)}])).toBeNull();
});

test('on the deck of a bridge it is on the same side as the lanes', () => {
	const deck = {ax: 0, az: 0, bx: 0, bz: 30, half: 4.5};

	expect(getDeckCentreLine({...deck, paint: {...paint(1, 1), material: MaterialNumbers.asphalt_road}}).map(value => Math.round(value) + 0)).toEqual([0, 0, 0, 30]);
	// the U begins at the right edge, and right of +z is -x
	const [x] = getDeckCentreLine({...deck, paint: {...paint(2, 1), material: MaterialNumbers.asphalt_road}});
	expect(x).toBeGreaterThan(1.4);
	expect(x).toBeLessThan(1.6);
	expect(getDeckCentreLine({...deck, paint: {...paint(2, 0), material: MaterialNumbers.asphalt_road}})).toBeNull();
});
