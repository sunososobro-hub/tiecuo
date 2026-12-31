import {describe, expect, it} from "@jest/globals";
import openBuilding, {isOnFloor} from "./openBuilding";
import getMapmoor from "~/lib/mapmoor";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import {BuildingNumbers, Colors, HouseSize, SignShape} from "~/lib/tile-processing/tile3d/taiwan/buildingValues";
import {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";

/** Of the houses the map draws, as mapmoor builds them */
const ArcadeDepth = 2.5;

/** A townhouse of 9 x 12 m, its front at z = 100 on a road, on flat ground, as the map builds it */
function build(): {buffers: any; size: number; signs: number} {
	const toNodes = (points: number[][]): any[] => points.map(([x, y]) => ({type: 'node' as const, osmReference: null as any, descriptor: null as any, x, y, rotation: 0}));
	const house: any = {
		type: 'area',
		osmReference: {type: 0, id: 7},
		descriptor: {
			type: 'building', buildingKind: 'house', buildingLevels: 3, buildingHeight: 9.6, buildingMinHeight: 0,
			buildingRoofHeight: 0, buildingRoofType: 'flat', buildingFacadeMaterial: 'plaster', buildingFacadeColor: 0xffffff,
			buildingRoofMaterial: 'concrete', buildingRoofColor: 0x808080, buildingWindows: true
		},
		rings: [{type: VectorAreaRingType.Outer, nodes: toNodes([[109, 100], [100, 100], [100, 88], [109, 88], [109, 100]])}]
	};
	const road: any = {
		type: 'polyline', osmReference: {type: 1, id: 1}, nodes: toNodes([[80, 106], [130, 106]]),
		descriptor: {type: 'path', pathType: 'roadway', roadClass: 'residential', width: 6}
	};
	const area = getMapmoor().createAreas({
		map: {areas: [house], polylines: [road]}, scale: 1, ground: {materialNumbers: MaterialNumbers},
		buildings: {materialNumbers: BuildingNumbers, colors: Colors, houseWidth: HouseSize.width, signShape: SignShape}
	});
	const request = area.getRequestedHeightPositions();
	request.callback(new Float64Array(request.positions.length / 2));
	const features = area.getFeatures() as any[];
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
