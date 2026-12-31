import {describe, expect, it} from "@jest/globals";
import openBuilding, {DoorWidth, FrameWidth, OpenedBuilding, Vertex} from "./openBuilding";
import getMapmoor from "~/lib/mapmoor";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";
import {VectorAreaRingType} from "~/lib/tile-processing/vector/features/VectorArea";
import {ExtrudedTextures} from "~/lib/tile-processing/tile3d/textures";
import {BuildingNumbers, Colors, HouseSize, SignShape} from "~/lib/tile-processing/tile3d/taiwan/buildingValues";

// #1169: a door has its own place on the front: no shutter and no window under it, it stands on the ground, and a shop
// has one shutter at most

type Ground = (x: number, z: number) => number;

function build(width: number, angle: number, id: number): {buffers: any; size: number} {
	const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
	const turn = (x: number, z: number): [number, number] => [200 + x * cos - z * sin, 200 + x * sin + z * cos];
	const nodes = [[width, 0], [0, 0], [0, -10], [width, -10], [width, 0]].map(([px, pz]) => {
		const [x, y] = turn(px, pz);

		return {type: 'node' as const, osmReference: null as any, descriptor: null as any, x, y, rotation: 0};
	});
	const house: any = {
		type: 'area',
		osmReference: {type: 0, id},
		descriptor: {
			type: 'building', buildingKind: 'house', buildingLevels: 3, buildingHeight: 9.6, buildingMinHeight: 0,
			buildingRoofHeight: 0, buildingRoofType: 'flat', buildingFacadeMaterial: 'plaster', buildingFacadeColor: 0xffffff,
			buildingRoofMaterial: 'concrete', buildingRoofColor: 0x808080, buildingWindows: true
		},
		rings: [{type: VectorAreaRingType.Outer, nodes}]
	};
	const road: any = {
		type: 'polyline', osmReference: {type: 1, id: 1}, descriptor: {type: 'path', pathType: 'roadway', roadClass: 'residential', width: 6},
		nodes: [turn(-30, 6), turn(width + 30, 6)].map(([x, y]) => ({type: 'node', osmReference: null, descriptor: null, x, y, rotation: 0}))
	};
	const area = getMapmoor().createAreas({
		map: {areas: [house], polylines: [road]}, scale: 1, ground: {materialNumbers: MaterialNumbers},
		buildings: {materialNumbers: BuildingNumbers, colors: Colors, houseWidth: HouseSize.width, signShape: SignShape}
	});
	const request = area.getRequestedHeightPositions();
	request.callback(new Float64Array(request.positions.length / 2));
	const buffers = (area.getFeatures() as any[]).find(f => f.type === 'extruded');
	const size = buffers.positionBuffer.length / 3;

	return {buffers: {...buffers, localIdBuffer: new Uint32Array(size)}, size};
}

/** Triangles of one kind on the wall of the door, as stretches along it */
function onDoorWall({vertices, door}: OpenedBuilding, is: (v: Vertex) => boolean): {from: number; to: number; low: number}[] {
	const found = [];

	for (let i = 0; i + 3 <= vertices.length; i += 3) {
		const t = vertices.slice(i, i + 3);
		const out = t.map(v => -((v.position[0] - door.x) * door.inX + (v.position[2] - door.z) * door.inZ));
		const along = t.map(v => (v.position[0] - door.x) * door.inZ - (v.position[2] - door.z) * door.inX);

		if (is(t[0]) && out.every(d => Math.abs(d) < 0.08) && Math.max(...along) - Math.min(...along) > 0.01) {
			found.push({
				from: Math.min(...along), to: Math.max(...along), low: Math.min(...t.map(v => v.position[1]))
			});
		}
	}

	return found;
}

const isMetal = (v: Vertex): boolean => v.textureId === ExtrudedTextures.RoofMetal;
const isCement = (v: Vertex): boolean =>
	v.color.join() === [Colors.shutterWall >> 16, (Colors.shutterWall >> 8) & 0xff, Colors.shutterWall & 0xff].join();

describe('the door has its own place on the front', () => {
	const widths = [3, 3.6, 4.5, 6, 8, 9, 12, 16, 22, 30];
	const angles = [0, 0.4, Math.PI / 2, 2.2, Math.PI, 4.3];

	it('is not under a shutter, and a shop has one shutter at most', () => {
		let scanned = 0;

		for (const width of widths) {
			for (const angle of angles) {
				const {buffers, size} = build(width, angle, Math.round(width * 100 + angle * 10));
				const opened = openBuilding(buffers, 0, size, () => 0);

				if (!opened) {
					continue;
				}

				scanned++;
				const shutters = onDoorWall(opened, isMetal).filter(s => s.low < 2.4);
				const edge = DoorWidth / 2 + FrameWidth - 0.01;

				expect(shutters.filter(s => s.from < edge && s.to > -edge)).toEqual([]);
				// two triangles each
				const shops = new Set(shutters.map(s => `${s.from.toFixed(2)} ${s.to.toFixed(2)}`)).size;
				expect(shops).toBeLessThanOrEqual(Math.max(1, Math.round(width / HouseSize.width)));
				expect(opened.floorHeight).toBeLessThanOrEqual(0.1);
			}
		}

		expect(scanned).toBeGreaterThan(40);
	});

	it('leads up from a lower street with steps', () => {
		const {buffers, size} = build(9, 0, 7);
		// The ground rises towards the back of the house
		const ground: Ground = (x, z) => Math.max(0, Math.min(10, 200 - z)) * 0.08;
		const opened = openBuilding(buffers, 0, size, ground);
		const {door, floorHeight} = opened;
		const street = ground(door.x, door.z);
		const steps = opened.vertices.filter(v => isCement(v) && v.textureId === ExtrudedTextures.RoofConcrete);

		if (floorHeight - street > 0.16) {
			const lowest = Math.min(...steps.filter(v => v.normal[1] === 1).map(v => v.position[1]));

			expect(Math.max(...steps.map(v => v.position[1]))).toBeCloseTo(floorHeight);
			expect(lowest - street).toBeLessThanOrEqual(0.21);
		} else {
			expect(steps).toEqual([]);
		}
	});
});
