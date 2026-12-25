import Vec2 from "~/lib/math/Vec2";
import {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";
import Tile3DMultipolygon from "~/lib/tile-processing/tile3d/builders/Tile3DMultipolygon";
import Tile3DRing, {Tile3DRingType} from "~/lib/tile-processing/tile3d/builders/Tile3DRing";
import Tile3DExtrudedGeometryBuilder from "~/lib/tile-processing/tile3d/builders/Tile3DExtrudedGeometryBuilder";

// Needs a browser to load, and nothing here uses it
jest.mock('straight-skeleton', () => ({}));

// x points north, y east
function front(north: number, east: number): Float32Array {
	const multipolygon = new Tile3DMultipolygon();
	const nodes = [[0, 0], [north, 0], [north, east], [0, east], [0, 0]].map(([x, y]) => new Vec2(x, y));

	multipolygon.addRing(new Tile3DRing(Tile3DRingType.Outer, nodes));

	const builder = new Tile3DExtrudedGeometryBuilder({type: OSMReferenceType.Way, id: 1}, multipolygon);

	builder.addTempleFront({bottom: 0, ground: 0, wallHeight: 4.2, unit: 1});

	return builder.getGeometry().positionBuffer;
}

describe('temple front', () => {
	it('should stand on the south one of the two long walls', () => {
		const xs = front(10, 16).filter((v, i) => i % 3 === 0);

		expect(xs.length).toBeGreaterThan(0);
		expect(Math.min(...xs)).toBeLessThan(-1);
		expect(Math.max(...xs)).toBeLessThan(0.01);
	});

	it('should leave a short wall alone', () => {
		expect(front(4, 4).length).toBe(0);
	});
});
