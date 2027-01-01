import getMapmoor from "~/lib/mapmoor";
import WalkCollision, {CollisionTile} from "./WalkCollision";
import getSolidWalls from "~/lib/tile-processing/tile3d/solidWalls";

// The walls against the sea of mapmoor (#119 there) and who gets through them: nobody, but by the gap of a road

const Size = 611.4962158203125;
const scale = 1.1;
const Ground = 2;
const node = (x: number, y: number): object => ({type: 'node', osmReference: null, descriptor: null, x, y, rotation: 0});
const line = (descriptor: object, ...points: number[][]): any => ({type: 'polyline', osmReference: {type: 2, id: 1}, descriptor, nodes: points.map(([x, y]) => node(x, y))});

async function build(height: number): Promise<WalkCollision> {
	const map: any = {nodes: [], areas: [], polylines: [
		line({type: 'wall', wallType: 'concrete', isSeaWall: true, height, hasMappedHeight: true}, [200, 100], [200, 300]),
		line({type: 'path', pathType: 'roadway', roadClass: 'service', width: 5}, [150, 200], [250, 200])
	]};
	const {faces} = getMapmoor().createSeaWalls({
		map, own: getMapmoor().getShoreOnTile(map), around: [], coast: null, scale, materialNumbers: {concrete_wall: 1} as any
	});
	const seaWalls = await getSolidWalls(faces, scale, async positions => new Float64Array(positions.length / 2).fill(Ground));
	const tile: CollisionTile = {position: {x: 0, z: 0}, extrudedMesh: {positions: new Float32Array(0)}, instanceBuffers: new Map(), isBuildingVisible: () => true, seaWalls};

	return new WalkCollision(() => [tile], Size);
}

/** Goes north in small steps from x = 190; where it ends after 20 units of walking */
function walk(collision: WalkCollision, z: number, radius: number): {x: number; z: number} {
	let at = {x: 190, z};

	for (let i = 0; i < 200; i++) {
		at = collision.pushOnFoot(at, at.x + 0.1, at.z, Ground * scale, radius);
	}

	return at;
}

test('a wall higher than a person stops people and the dead, a low one does not', async () => {
	const high = await build(4);

	for (const z of [110, 150, 190, 250, 290]) {
		// 1 m of its foot, and the body
		expect(walk(high, z, 0.3).x).toBeLessThan(200 - 0.9 * scale - 0.3);
	}

	expect(walk(await build(1.3), 150, 0.3).x).toBeCloseTo(210, 3);
});

test('on the road one goes through the gap, on foot and by car', async () => {
	const collision = await build(4);

	for (const [z, radius] of [[200, 0.3], [198, 0.3], [202, 0.3], [200, 1.2], [201, 1.2]]) {
		const end = walk(collision, z, radius);

		expect(end.x).toBeCloseTo(210, 3);
		expect(end.z).toBeCloseTo(z, 3);
	}
});

test('one sees and shoots through the gap and over the top, not through the wall', async () => {
	const collision = await build(4);
	const isClear = (z: number, above: number): boolean => collision.isClear(
		{x: 190, y: (Ground + above) * scale, z}, {x: 210, y: (Ground + above) * scale, z}
	);

	expect(isClear(150, 1.2)).toBe(false);
	expect(isClear(200, 1.2)).toBe(true);
	expect(isClear(150, 4.5)).toBe(true);
});
