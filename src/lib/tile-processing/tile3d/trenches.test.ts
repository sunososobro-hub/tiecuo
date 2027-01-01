import getMapmoor from "~/lib/mapmoor";
import AABB3D from "~/lib/math/AABB3D";
import Vec3 from "~/lib/math/Vec3";
import {ProjectedTextures} from "./textures";
import Tile3DFeatureCollection from "./features/Tile3DFeatureCollection";
import VectorPolyline from "~/lib/tile-processing/vector/features/VectorPolyline";
import {ShoreNumbers} from "./shoreNumbers";
import digTrenches, {TrenchDepth, TrenchFlag, TrenchMark} from "./trenches";

const ditch = (points: [number, number][]): VectorPolyline => ({
	type: 'polyline', osmReference: null, descriptor: {type: 'waterway', width: 1.2},
	nodes: points.map(([x, y]) => ({type: 'node', x, y, rotation: 0, osmReference: null, descriptor: null}))
});
const meadow = (): Tile3DFeatureCollection => <Tile3DFeatureCollection><unknown>{hugging: [], projected: [{
	type: 'projected', zIndex: 1, boundingBox: new AABB3D(new Vec3(290, 0, 290), new Vec3(310, 0, 350)),
	positionBuffer: new Float32Array([290, 0, 290, 290, 0, 350, 310, 0, 290]), normalBuffer: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]),
	uvBuffer: new Float32Array(6), textureIdBuffer: new Uint8Array(3).fill(ProjectedTextures.Grass)
}]};

it('has the numbers of mapmoor, which the shaders need before it comes', () => {
	expect(getMapmoor().getShoreMarks()).toMatchObject({trench: TrenchFlag, trenchWall: TrenchMark});
});

it('puts walls, water and an opening into the tile, and cuts the meadow above', () => {
	const collection = meadow();

	digTrenches(collection, [ditch([[300, 300], [300, 340]])], [], null, null, 1.1);

	const [grass, water] = collection.projected;

	expect(grass.positionBuffer.length).toBeGreaterThan(9);
	expect(water.boundingBox).toBeInstanceOf(AABB3D);
	expect(water.textureIdBuffer[0]).toBe(ProjectedTextures.Shore);
	expect(water.boundingBox.max.y).toBeLessThan(-0.5);
	expect(getMapmoor().isDitchGround({ground: water, materialNumbers: ShoreNumbers})).toBe(false);
	expect(collection.hugging).toHaveLength(1);
	expect(collection.hugging[0].boundingBox.min.y).toBeCloseTo(-TrenchDepth * 1.1, 4);
	expect(collection.trenches.length % 6).toBe(0);
});

it('leaves a tile without a ditch as it is', () => {
	const collection = meadow();
	const {projected} = collection;

	digTrenches(collection, [], [], null, null, 1);
	expect(collection.projected).toBe(projected);
	expect(collection.trenches).toBeUndefined();
});
