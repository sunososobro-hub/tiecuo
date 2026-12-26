import {describe, expect, it, jest} from "@jest/globals";

// Only for hipped roofs, and Jest cannot load it
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {}}));
import openBuilding, {isOnFloor} from "./openBuilding";
import VectorAreaHandler from "~/lib/tile-processing/tile3d/handlers/VectorAreaHandler";
import {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import {ArcadeDepth} from "~/lib/tile-processing/tile3d/taiwan/arcade";

/** A townhouse of 9 x 12 m, its front at z = 100 on a road, on flat ground, as the map builds it */
function build(): {buffers: any; size: number; signs: number} {
	const nodes = [[109, 100], [100, 100], [100, 88], [109, 88], [109, 100]]
		.map(([x, y]) => ({type: 'node' as const, osmReference: null as any, descriptor: null as any, x, y, rotation: 0}));
	const handler = new VectorAreaHandler({
		type: 'area',
		osmReference: {type: 0, id: 7},
		descriptor: {
			type: 'building', buildingKind: 'house', buildingLevels: 3, buildingHeight: 9.6, buildingMinHeight: 0,
			buildingRoofHeight: 0, buildingRoofType: 'flat', buildingFacadeMaterial: 'plaster', buildingFacadeColor: 0xffffff,
			buildingRoofMaterial: 'concrete', buildingRoofColor: 0x808080, buildingWindows: true
		},
		rings: [{type: VectorAreaRingType.Outer, nodes}]
	});
	const road: [number, number][] = [[80, 106], [130, 106]];
	handler.setMercatorScale(1);
	handler.addShopFront([road], [{points: road, halfWidth: 3}]);
	const request = handler.getRequestedHeightPositions();
	request.callback(new Float64Array(request.positions.length / 2));
	const features = handler.getFeatures() as any[];
	const buffers = features.find(f => f.type === 'extruded');
	const size = buffers.positionBuffer.length / 3;

	return {
		buffers: {...buffers, localIdBuffer: new Uint32Array(size)},
		size,
		signs: features.filter(f => f.type === 'instance').length
	};
}

describe('a house with an arcade', () => {
	const {buffers, size, signs} = build();
	const opened = openBuilding(buffers, 0, size, () => 0);
	const front = 100 - ArcadeDepth;

	it('has its room behind the arcade', () => {
		expect(opened).not.toBeNull();
		expect(isOnFloor(104, 90, opened.floor)).toBe(true);
		expect(isOnFloor(104, 99, opened.floor)).toBe(false);
		expect(opened.floorHeight).toBeLessThan(0.2);
		expect(opened.door.z).toBeLessThanOrEqual(front + 0.01);
	});

	it('gets no room walls in the arcade or around the pillars', () => {
		expect(Math.max(...opened.walls.flatMap(w => [w.az, w.bz]))).toBeCloseTo(front);
		expect(opened.walls.every(w => Math.hypot(w.bx - w.ax, w.bz - w.az) > 1)).toBe(true);
	});

	it('hangs a sign, unless it is one of the few without a shop', () => {
		expect([0, 2]).toContain(signs);
	});
});
