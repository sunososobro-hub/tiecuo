jest.mock('three/webgpu', () => ({Mesh: class {}}), {virtual: true});
jest.mock('~/app/systems/ControlsSystem', () => ({__esModule: true, default: class {}}));
jest.mock('~/app/systems/TerrainSystem', () => ({__esModule: true, default: class {}}));

import ControlsSystem from "~/app/systems/ControlsSystem";
import WalkCollision from "~/app/controls/WalkCollision";
import stepFloorLift from "~/app/controls/floorLift";
import Config from "~/app/Config";
import MathUtils from "~/lib/math/MathUtils";
import digTrenches, {DitchProfiles, TrenchDepth} from "~/lib/tile-processing/tile3d/trenches";
import Tile3DFeatureCollection from "~/lib/tile-processing/tile3d/features/Tile3DFeatureCollection";
import {OpeningSize} from "./openingPicture";
import createTrenches from "./trenches";

const corner = MathUtils.tile2meters(54939, 28521);
const Ground = 12;
const scale = MathUtils.getMercatorScaleFactor(MathUtils.meters2degrees(corner.x, corner.y).lat);

/** A ditch of 1.2 m along z, from 100 to 140, on level ground */
function createPlace(judged?: {type: string}, width: number = 1.2): any {
	const collection = <Tile3DFeatureCollection><unknown>{hugging: [], projected: []};

	digTrenches(collection, [<any>{
		type: 'polyline', descriptor: {type: 'waterway', width, judged}, nodes: [{x: 300, y: 100}, {x: 300, y: 140}]
	}], [], null, null, scale);

	const tile = {position: {x: corner.x, z: corner.y}, trenches: collection.trenches, trenchDepths: collection.trenchDepths};
	const collision = new WalkCollision(() => [], Config.TileSize);
	const land = {material: 'plain', geometry: {}};
	const opening = {
		picture: {image: {data: new Uint8Array(OpeningSize ** 2)}}, corner: {value: {set: jest.fn()}}, isOn: {value: 0}
	};
	const camera = {position: {x: 300, z: 120}};
	const controls: {collision: WalkCollision} = {collision: null};
	const part = createTrenches(<any>{
		camera, pivot: {x: corner.x, y: corner.y}, materials: {createTerrain: () => 'open'}, view: {opening}, warmup: {prepare: () => Promise.resolve()},
		openableLand: land,
		systemManager: {getSystem: (system: unknown) => system === ControlsSystem ? controls : {terrainHeightProvider: {getHeightGlobalInterpolated: () => Ground}}}
	});

	// The controls are not there yet when the parts are made
	controls.collision = collision;

	return {tile, collision, land, opening, camera, part};
}

it('opens the land only near a ditch, once its shader is there', async () => {
	const {tile, land, opening, camera, part} = createPlace();

	part.update(0);
	expect([land.material, opening.isOn.value]).toEqual(['plain', 0]);
	part.addTile(tile, null, []);
	part.update(0);
	expect([land.material, opening.isOn.value]).toEqual(['plain', 0]);
	await new Promise(resolve => setTimeout(resolve));
	part.update(0);
	expect([land.material, opening.isOn.value]).toEqual(['open', 1]);

	camera.position.x += 200;
	part.update(0);
	expect([land.material, opening.isOn.value]).toEqual(['plain', 0]);

	camera.position.x -= 200;
	part.update(0);
	expect(land.material).toBe('open');
	part.removeTile(tile, null);
	part.update(0);
	expect([land.material, opening.isOn.value]).toEqual(['plain', 0]);
});

it.each([['across', 1, 0, 294, 120], ['slantwise', 0.7, 0.7, 294, 114], ['along and out at the end', 0, 1, 300, 95]])(
	'lets a person walk %s: down to the bed, up again, and never stuck', (_, dx, dz, x, z) => {
		const {tile, collision, part} = createPlace();
		const lifts: number[] = [];
		let lift = 0;

		part.addTile(tile, null, []);

		// 1.4 m a second, thirty frames a second
		for (let i = 0; i < 1000; i++) {
			const [toX, toZ] = [x + dx * 1.4 * scale / 30, z + dz * 1.4 * scale / 30];
			const at = collision.pushOnFoot({x: x + corner.x, z: z + corner.y}, toX + corner.x, toZ + corner.y, Ground + lift, 0.4);

			expect(at.x - corner.x).toBeCloseTo(toX, 5);
			expect(at.z - corner.y).toBeCloseTo(toZ, 5);
			[x, z] = [toX, toZ];

			const floor = collision.getFloorHeight(at.x, at.z, Ground + lift);

			lift = stepFloorLift(lift, Ground, floor, 1 / 30, collision.isBed(at.x, at.z, floor));
			lifts.push(lift);
		}

		expect(Math.min(...lifts)).toBeLessThan(-TrenchDepth * 0.6);
		expect(Math.min(...lifts)).toBeGreaterThan(-TrenchDepth * scale - 0.01);
		expect(lifts[lifts.length - 1]).toBeCloseTo(0, 3);
	}
);

it('has nobody step down into a ditch where a road goes over it (mapmoor#171)', () => {
	const {tile, collision, part} = createPlace();
	const cell = Config.TileSize / 512;
	const water = new Uint8Array(512 * 512 / 8);

	// Water is seen along the ditch but for the road, from 115 to 125
	for (let j = Math.floor(100 / cell); j <= 140 / cell; j++) {
		for (let i = Math.floor(299 / cell); i <= 301 / cell; i++) {
			const at = i * 512 + j;

			water[at >> 3] |= (j + 0.5) * cell > 115 && (j + 0.5) * cell < 125 ? 0 : 1 << (at & 7);
		}
	}

	part.addTile({...tile, water}, null, []);

	const getFloor = (z: number): number | null => collision.getFloorHeight(300 + corner.x, z + corner.y, Ground);

	expect(getFloor(110)).toBeCloseTo(Ground - TrenchDepth * scale, 3);
	expect(getFloor(120)).toBeNull();
	expect(getFloor(130)).toBeCloseTo(Ground - TrenchDepth * scale, 3);
});

it('lets nobody step down into a deep channel, and a car that gets in lies on its bed (mapmoor#171)', () => {
	const {tile, collision, part} = createPlace({type: 'channel'}, 4);

	part.addTile(tile, null, []);

	const [x, z] = [300 + corner.x, 120 + corner.y];
	const bed = Ground - DitchProfiles.channel.depth * scale;

	expect(collision.getFloorHeight(x, z, Ground)).toBeNull();
	expect(collision.getWheelHeight(x, z, Ground, Ground)).toBeCloseTo(bed, 3);
	expect(collision.followDeck({}, x, z, Ground)).toBeCloseTo(bed, 3);
	expect(collision.getWheelHeight(x + 4 * scale, z, Ground, Ground)).toBe(Ground);

	const small = createPlace();

	small.part.addTile(small.tile, null, []);
	expect(small.collision.getWheelHeight(x, z, Ground, Ground)).toBe(Ground);
});

it('opens the land over the floor of an open house with land above it, and closes it when the house goes (mapmoor#69)', async () => {
	const {tile, land, opening, part} = createPlace();
	const house = {landAbove: true, floor: [[[298, 118], [302, 118], [302, 122]], [[298, 118], [302, 122], [298, 122]]]};
	const flat = {floor: [[[310, 118], [314, 118], [314, 122]]]};
	const lot = {...tile, trenches: null, interiors: [flat]};

	part.addTile(lot, null, []);
	part.update(0);
	await new Promise(resolve => setTimeout(resolve));
	part.update(0);
	expect([land.material, opening.isOn.value]).toEqual(['plain', 0]);

	lot.interiors.push(house);
	part.update(0);
	await new Promise(resolve => setTimeout(resolve));
	part.update(0);
	expect([land.material, opening.isOn.value]).toEqual(['open', 1]);
	expect(opening.picture.image.data.some((value: number) => value > 0)).toBe(true);

	lot.interiors.pop();
	part.update(0);
	expect([land.material, opening.isOn.value]).toEqual(['plain', 0]);
	expect(opening.picture.image.data.every((value: number) => value === 0)).toBe(true);
});
