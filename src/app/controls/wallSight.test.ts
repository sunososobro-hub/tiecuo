import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import getMapmoor from "~/lib/mapmoor";
import GardenWalls, {readGardenWalls} from "~/app/controls/gardenWalls";
import WallSight, {getRoomBehind, SightReach} from "~/app/controls/wallSight";
import {BoomOutdoors, getBoom, MaxBoomPitch, StandPitch} from "~/app/controls/thirdPerson";

const Eye = 1.65;
/** The ground of the tile is this high: the walls are kept as heights above it */
const Ground = 150;
const Tile = {x: 5000, z: 7000};

/** A wall 0.8 m thick across the way at x = 100 to 100.8, along z, as mapmoor's `addExtrudedPath` makes them */
function createWalls(height: number, texture: number = ProjectedTextures.ConcreteWall): GardenWalls {
	const positions = [100, 100.8].flatMap(x => {
		const builder = getMapmoor().createGroundBuilder({rings: [{points: [[x, 80], [x, 118.4]]}], materialNumbers: MaterialNumbers});

		builder.addFence({minHeight: 0, height, width: 1, material: 'concrete_wall'});

		return Array.from(builder.getGeometry().positionBuffer);
	});
	const walls = readGardenWalls({
		positionBuffer: new Float32Array(positions), textureIdBuffer: new Uint8Array(positions.length / 3).fill(texture)
	});

	return new GardenWalls(() => [{position: Tile, huggingMesh: {walls}}], 600);
}

function look(height: number, x: number, yaw: number, pitch: number = StandPitch): {
	sight: WallSight; room: number; camera: {x: number; y: number; z: number};
} {
	const eye = {x: Tile.x + x, y: Ground + Eye, z: Tile.z + 100};
	const near = createWalls(height).getNear(eye.x, eye.z, SightReach, () => Ground, 0);
	const room = getRoomBehind(near, eye, Ground, yaw, BoomOutdoors);
	const boom = getBoom(eye, yaw, pitch, (_x, y) => y < Ground + 0.2, room, BoomOutdoors, 0.1);
	const camera = {x: eye.x + boom.x, y: eye.y + boom.y, z: eye.z + boom.z};
	const sight = new WallSight();

	for (let i = 0; i < 90; i++) {
		sight.update(camera, eye, Ground, yaw, 1, MaxBoomPitch - pitch, {getWalls: () => near, getRoof: () => null, getGround: () => Ground}, 1 / 30);
	}

	return {sight, room, camera};
}

it('keeps the walls that hide something, one line for each piece', () => {
	expect(createWalls(1.5).getNear(Tile.x + 100, Tile.z + 100, 3, () => Ground, 0).length).toBeGreaterThan(3);

	for (const walls of [createWalls(0.3), createWalls(1.5, ProjectedTextures.ChainLinkFence), createWalls(1.5, ProjectedTextures.MetalFence)]) {
		expect(walls.getNear(Tile.x + 100, Tile.z + 100, 3, () => Ground, 0)).toEqual([]);
	}

	expect(createWalls(1.5).getNear(Tile.x + 100, Tile.z + 100, 3, () => Ground, 0)[0]).toMatchObject({bottom: Ground, top: Ground + 1.5});
});

it('rises over a low wall in front, and looks no steeper than one may', () => {
	for (const [height, x] of [[1.5, 99.6], [1.65, 98.3], [2, 99.6]]) {
		const {sight, camera} = look(height, x, 0);

		expect(sight.lift).toBeGreaterThan(0.7);
		expect(sight.tilt).toBeGreaterThan(0.05);
		expect(StandPitch + sight.tilt).toBeLessThanOrEqual(MaxBoomPitch + 1e-6);
		// the chest stays well inside a picture of 45 degrees: 22.5 below its middle is the edge
		const chest = Math.atan2(camera.y + sight.lift - Ground - Eye + 0.4, Math.hypot(camera.x - Tile.x - x, camera.z - Tile.z - 100));

		expect((chest - StandPitch - sight.tilt) * 180 / Math.PI).toBeLessThan(17);
	}

	// looking down already: raised, not turned any more
	expect(look(1.5, 99.6, 0, MaxBoomPitch).sight.tilt).toBe(0);
});

it('stays as it is for kerbs, high walls, walls far off and an open way', () => {
	for (const [height, x, yaw] of [[0.3, 99.6, 0], [3, 99.6, 0], [1.5, 95, 0], [1.5, 99.6, Math.PI / 2]]) {
		const {sight, room} = look(height, x, yaw);

		expect([sight.lift, sight.tilt, room]).toEqual([0, 0, BoomOutdoors]);
	}
});

it('looks over a low wall behind the person, and stays before a high one', () => {
	expect(look(1.5, 102, 0)).toMatchObject({room: BoomOutdoors, sight: {lift: 0}});
	expect(look(2.2, 102, 0).room).toBe(BoomOutdoors);
	expect(look(2.2, 102, 0).sight.lift).toBeGreaterThan(0.3);
	expect(look(3, 102, 0).room).toBeCloseTo(1);
	// on the way through it: not into the eyes and out again
	expect(look(3, 100.4, 0).room).toBe(BoomOutdoors);
});

it('goes back when the wall is no longer there', () => {
	const {sight, camera} = look(1.5, 99.6, 0);

	for (let i = 0; i < 90; i++) {
		sight.update(camera, camera, Ground, 0, 1, 1, null, 1 / 30);
	}

	expect([sight.lift, sight.tilt]).toEqual([0, 0]);
});

it('asks about few enough points to do it several times a second', () => {
	const {findSightLift} = Partmoor;
	let asked = 0;

	// the worst: nothing helps
	findSightLift({x: -3.5, y: 3, z: 0}, [0, 5, 6, 7, 9].map(x => ({x, y: 1.2, z: 0})), () => {
		asked++;

		return false;
	}, {maxLift: 1.4, maxPull: 0});
	const free = asked;

	findSightLift({x: -3.5, y: 3, z: 0}, [0, 5, 6, 7, 9].map(x => ({x, y: 1.2, z: 0})), x => {
		asked++;

		return x > 8.5;
	}, {maxLift: 1.4, maxPull: 0});
	expect([free, asked - free].every(count => count < 2600)).toBe(true);
});
