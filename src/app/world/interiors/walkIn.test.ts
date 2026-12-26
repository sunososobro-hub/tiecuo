import {describe, expect, it, jest} from "@jest/globals";

// Only for hipped roofs, and Jest cannot load it
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {}}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
import WalkCollision, {CollisionTile} from "~/app/controls/WalkCollision";
import stepFloorLift from "~/app/controls/floorLift";
import MathUtils from "~/lib/math/MathUtils";
import SeededRandom from "~/lib/math/SeededRandom";
import {isOnFloor, OpenedBuilding} from "./openBuilding";
import {Door, getShutterPose} from "./doors";
import {Tile3DFeaturesToBuffersConverter} from "~/lib/tile-processing/tile3d/buffers/Tile3DFeaturesToBuffersConverter";
import Tile3DFromVectorProvider from "~/lib/tile-processing/tile3d/providers/Tile3DFromVectorProvider";
import {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import {OSMReferenceType} from "~/lib/tile-processing/vector/features/OSMReference";
import getBuildingParams from "~/lib/tile-processing/vector/qualifiers/factories/vector-tile/helpers/getBuildingParams";

// Whole made-up towns, built the way the worker builds a tile, with everything that stands in the street. An open door
// has to be walked through, in and out, whatever the width of the house, the way it faces and the slope it stands on (#272)

const [TileX, TileY] = [54822, 28050];
const TileSize = 40075016.68 / 2 ** 16;
const Scale = MathUtils.getMercatorScaleFactorForTile(TileX, TileY, 16);
/** As in FreeControlsNavigator */
const BodyRadius = 0.4;
const Step = 1.6 / 30;

interface Town {
	collision: WalkCollision;
	tile: CollisionTile;
	getGround: (x: number, z: number) => number;
}

/** Streets turned by `angle`, houses of 4 to 30 m on both sides. `slope` is the rise over the run */
async function buildTown(angle: number, slope: number, seed: number): Promise<Town> {
	const rnd = new SeededRandom(seed);
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	// s along the streets, d across, meters from the middle of the tile
	const at = (s: number, d: number): any => ({
		type: 'node', osmReference: null, descriptor: null, rotation: 0,
		x: TileSize / 2 + (cos * s - sin * d) * Scale, y: TileSize / 2 + (sin * s + cos * d) * Scale
	});
	const polylines: any[] = [];
	const areas: any[] = [];

	for (let street = -1; street <= 1; street++) {
		const middle = street * 70;

		polylines.push({
			type: 'polyline', osmReference: {type: OSMReferenceType.Way, id: 100 + street}, nodes: [at(-90, middle), at(90, middle)],
			descriptor: {type: 'path', pathType: 'roadway', roadClass: 'residential', pathMaterial: 'asphalt', width: 6, lanesForward: 1, lanesBackward: 1}
		});

		for (const side of [-1, 1]) {
			for (let s = -80; s < 60;) {
				const width = [4.5, 6, 7.5, 9, 13, 18, 30][Math.floor(rnd.generate() * 7)];
				const front = 3.5 + rnd.generate() * 4;
				const back = front + 8 + rnd.generate() * 10;
				const ring = [[s, front], [s + width, front], [s + width, back], [s, back]];
				const nodes = (side < 0 ? ring.reverse() : ring).map(([a, b]) => at(a, middle + b * side));

				areas.push({
					type: 'area', osmReference: {type: OSMReferenceType.Way, id: 4e9 + areas.length + seed * 1000},
					descriptor: {type: 'building', ...getBuildingParams({type: 'building'})},
					rings: [{type: VectorAreaRingType.Outer, nodes: [...nodes, {...nodes[0]}]}]
				});
				s += width + [0, 0.3, 1.2, 3, 6][Math.floor(rnd.generate() * 5)];
			}
		}
	}

	const [downX, downZ] = [Math.cos(seed), Math.sin(seed)];
	const getHeight = (x: number, z: number): number => 100 + ((x * downX + z * downZ) / Scale) * slope;
	const provider = new Tile3DFromVectorProvider({
		overpassEndpoint: '',
		heightPromise: async p => Float64Array.from({length: p.length / 2}, (_, i) => getHeight(p[i * 2], p[i * 2 + 1]))
	});

	// The provider turns the tile's own coordinates (y down) into those of the world
	for (const node of [...polylines, ...areas.map(a => a.rings[0])].flatMap(o => o.nodes)) {
		[node.x, node.y] = [node.y, TileSize - node.x];
	}

	(provider as any).vectorProvider = {getCollection: async () => ({nodes: [] as any[], polylines, areas})};

	const {extruded, instances} = Tile3DFeaturesToBuffersConverter.convert(
		await provider.getCollection({x: TileX, y: TileY, zoom: 16})
	);
	const origin = MathUtils.tile2meters(TileX, TileY + 1);
	const interiors: OpenedBuilding[] = [];
	const hidden = new Set<number>();
	const count = extruded.offsetBuffer.length;
	const tile: CollisionTile = {
		position: {x: origin.x, z: origin.y},
		extrudedMesh: {positions: extruded.positionBuffer, data: extruded},
		interiors,
		buildingOffsetMap: new Map(Array.from({length: count}, (_, i) => {
			const start = extruded.offsetBuffer[i];

			return [i + 1, [start, (extruded.offsetBuffer[i + 1] ?? extruded.positionBuffer.length / 3) - start]];
		})),
		isBuildingVisible: id => !hidden.has(id),
		addInterior: (id, interior) => {
			hidden.add(id);
			interiors.push(interior);
		},
		instanceBuffers: new Map(Object.entries(instances).map(([name, b]) => [name, {rawLOD0: b.interleavedBufferLOD0}]))
	};
	const collision = new WalkCollision(() => [tile], TileSize);
	const getGround = (x: number, z: number): number => getHeight(x - tile.position.x, z - tile.position.z) * Scale;

	for (let x = TileSize / 2 - 170; x < TileSize / 2 + 170; x += 28) {
		for (let z = TileSize / 2 - 170; z < TileSize / 2 + 170; z += 28) {
			for (let i = 0; i < 3; i++) {
				collision.openNear(tile.position.x + x, tile.position.z + z, getGround);
			}
		}
	}

	for (const {state, shutter} of collision.getDoors(tile)) {
		// A shutter without a small door in it is the only way in
		if (shutter && !shutter.hasDoor) {
			shutter.lift = 1;
		} else {
			state.isOpen = true;
		}
	}

	return {collision, tile, getGround};
}

/** Walks on in one direction without steering, as FreeControlsNavigator does */
function walk({collision, getGround}: Town, x: number, z: number, feet: number, dx: number, dz: number, length: number): [number, number, number] {
	let lift = feet - getGround(x, z);

	for (let i = 0; i < length / Step; i++) {
		({x, z} = collision.push(x + dx * Step, z + dz * Step, feet, BodyRadius));

		const ground = getGround(x, z);

		lift = stepFloorLift(lift, ground, collision.getFloorHeight(x, z, feet), 1 / 30);
		feet = ground + lift;
	}

	return [x, z, feet];
}

/** Can one stand all along the way up to the door? Coming from the side, a neighbor's wall may be there */
function isFree({collision, getGround}: Town, x: number, z: number, dx: number, dz: number): boolean {
	return [0, 0.3, 0.6, 0.9].every(d => {
		const [px, pz] = [x + dx * d, z + dz * d];
		const pushed = collision.push(px, pz, collision.getFloorHeight(px, pz, getGround(px, pz)) ?? getGround(px, pz), BodyRadius);

		return Math.hypot(pushed.x - px, pushed.z - pz) < 0.01;
	});
}

/** The ways through the door which fail, out of straight on and 30 degrees from either side, in and out again */
function getFailures(town: Town, door: Door, isMiddle: boolean = false): string[] {
	const {tile, getGround} = town;
	const length = Math.hypot(door.inX, door.inZ);
	const [nx, nz] = [door.inX / length, door.inZ / length];
	const middle = isMiddle ? getShutterPose(door) : door;
	const [doorX, doorZ] = [middle.x + tile.position.x, middle.z + tile.position.z];
	const interior = tile.interiors.find(o => o.door.x === door.x && o.door.z === door.z);
	const depth = (x: number, z: number): number => (x - doorX) * nx + (z - doorZ) * nz;

	return [0, 30, -30].flatMap(degrees => {
		const a = MathUtils.toRad(degrees);
		const [dx, dz] = [nx * Math.cos(a) - nz * Math.sin(a), nx * Math.sin(a) + nz * Math.cos(a)];
		const [startX, startZ] = [doorX - dx * 1.5, doorZ - dz * 1.5];

		if (degrees !== 0 && !isFree(town, startX, startZ, dx, dz)) {
			return [];
		}

		const floor = town.collision.getFloorHeight(startX, startZ, getGround(startX, startZ));
		const [x, z, feet] = walk(town, startX, startZ, floor ?? getGround(startX, startZ), dx, dz, 3.2);

		if (depth(x, z) < 0.6 || !isOnFloor(x - tile.position.x, z - tile.position.z, interior.floor)) {
			return [`in ${degrees}`];
		}

		const [outX, outZ] = walk(town, doorX + dx * 0.9, doorZ + dz * 0.9, feet, -dx, -dz, 2.4);

		return depth(outX, outZ) > -0.6 ? [`out ${degrees}`] : [];
	});
}

describe('every open door', () => {
	for (const [i, slope] of [0, 0.03, 0.06, 0.1].entries()) {
		for (const [j, degrees] of [10 * i, 50 + 10 * i].entries()) {
			it(`is walked through on a slope of ${slope}, streets turned by ${degrees} degrees`, async () => {
				const town = await buildTown(MathUtils.toRad(degrees), slope, 1 + i * 2 + j);
				const doors = town.collision.getDoors(town.tile);
				const failures = doors.map(door => [door.kind, Math.round(door.x), Math.round(door.z), ...getFailures(town, door)])
					.filter(list => list.length > 3);

				expect(doors.filter(({kind}) => kind === 'part').length).toBeGreaterThan(20);
				expect(doors.filter(({kind}) => kind === 'map').length).toBeGreaterThan(10);
				expect(failures).toEqual([]);

				const parts = doors.filter(({shutter}) => shutter);

				parts.forEach(door => {
					Object.assign(door.state, {isOpen: false, isLocked: false});
					Object.assign(door.shutter, {isOpen: true, lift: 1});
				});

				// With the shutter up one comes in where the small door was, and through the middle
				expect(parts.flatMap(door => [...getFailures(town, door), ...getFailures(town, door, true)])).toEqual([]);
			});
		}
	}
});
