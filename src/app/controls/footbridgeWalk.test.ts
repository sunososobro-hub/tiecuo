import {ShoreNumbers} from "~/lib/tile-processing/tile3d/shoreNumbers";
import {ZIndexMap} from "~/lib/tile-processing/tile3d/features/Tile3DProjectedGeometry";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";
import {getFootbridgeRules, getRoadBridgeRules} from "~/app/world/bridgeRules";
import WalkCollision from "./WalkCollision";
import getMapmoor from "~/lib/mapmoor";
import {finish} from "~/lib/steps";

const getWaterMap = (projected: any[], isBelowWall?: (x: number, z: number) => boolean): Uint8Array =>
	getMapmoor().getWaterMap({projected, isBelowWall, materialNumbers: ShoreNumbers});

jest.mock('~/resources/config.json', () => ({__esModule: true, default: jest.requireActual('../../resources/config.json')}));

const Rules = {
	clearance: 0.5, overWater: 1.5, overRoad: 4.6, perLayer: 0, slope: 0.1, steepest: 0.35, minLength: 8, minWidth: 2.5, step: 4
};
const Size = 611.4962158203125;
const line = (id: number, points: number[][], descriptor: object = {}): any => ({
	nodes: points.map(([x, y]) => ({x, y})), osmReference: {type: 2, id},
	descriptor: {type: 'path', pathType: 'footway', width: 2, ...descriptor}
});

test('who walks over the river is on the deck and not in the water below, which is water all the same', () => {
	const corners = [[120, 0], [120, 300], [180, 300], [120, 0], [180, 300], [180, 0]];
	const water = getWaterMap([{
		zIndex: ZIndexMap.Water,
		positionBuffer: new Float32Array(corners.flatMap(([x, z]) => [x, 0, z])),
		normalBuffer: new Float32Array(corners.flatMap(() => [0, 1, 0])),
		uvBuffer: new Float32Array(12).fill(1),
		textureIdBuffer: new Uint8Array(6).fill(ProjectedTextures.Water)
	}]);
	const {getFootbridges, buildBridgeDecksInSteps, createDeckIndex} = getMapmoor();
	const bridge = line(1, [[100, 100], [200, 100]]);
	const {pieces} = getFootbridges({map: {bridges: [bridge], polylines: [bridge], areas: []}, size: 1000, scale: 1, rules: Rules});
	const index = createDeckIndex({
		segments: finish(buildBridgeDecksInSteps({tiles: [{x: 0, z: 0, pieces}], getGround: () => 2, rules: Rules, scale: 1, foot: Rules}))
	});
	const tile = {position: {x: 0, z: 0}, extrudedMesh: {positions: new Float32Array(0)}, instanceBuffers: new Map(), water};
	const collision = new WalkCollision(() => [tile], Size);
	collision.decks.push((x, z) => index.getHeights(x, z));
	let at = {x: 100, z: 100};
	let feet = 2;

	for (let i = 0; i < 400; i++) {
		at = collision.pushOnFoot(at, at.x + 0.25, 100, feet, 0.3);
		feet = collision.getFloorHeight(at.x, at.z, feet) ?? 2;
	}

	expect(at.x).toBeCloseTo(200);
	expect(collision.isWet(150, 100)).toBe(true);
	expect(collision.isDeep(150, 100)).toBe(true);
	// beside the bridge the river stops them
	expect(collision.pushOnFoot({x: 119, z: 50}, 125, 50, 2, 0.3).x).toBeLessThan(123);
});

test('the address turns them off', () => {
	expect(getFootbridgeRules('?footbridges=0')).toBeNull();
	expect(getFootbridgeRules('?footbridges=1')).toMatchObject({minWidth: 2.5});
	expect(getRoadBridgeRules('?bridges=0')).toBeNull();
	expect(getRoadBridgeRules('')).toMatchObject({minLength: 40});
});
