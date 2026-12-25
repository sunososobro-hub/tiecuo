import getTaiwanBuildingStyle from "~/lib/tile-processing/tile3d/taiwan/buildingStyle";
import isInTaiwan from "~/lib/tile-processing/tile3d/taiwan/region";
import {VectorAreaDescriptor} from "~/lib/tile-processing/vector/qualifiers/descriptors";

const untagged: VectorAreaDescriptor = {
	type: 'building',
	buildingLevels: 1,
	buildingHeight: 4,
	buildingMinHeight: 0,
	buildingRoofHeight: 0,
	buildingRoofType: 'flat',
	buildingRoofMaterial: 'default',
	buildingFacadeMaterial: 'plaster',
	buildingFacadeColor: 0xffffff,
	buildingWindows: true,
	buildingFoundation: true
};
const ids = Array.from({length: 1000}, (_, i) => 100000 + i * 37);
const house = {area: 90, rectangularity: 0.95};

describe('Taiwan building style', () => {
	it('should turn untagged houses into 2-4 level townhouses, about half with an iron roof', () => {
		const styles = ids.map(id => getTaiwanBuildingStyle(untagged, {id, ...house}));
		const levels = new Set(styles.map(s => s.descriptor.buildingLevels));
		const ironShare = styles.filter(s => s.ironRoof).length / ids.length;

		expect([...levels].sort()).toEqual([2, 3, 4]);
		expect(ironShare).toBeGreaterThan(0.45);
		expect(ironShare).toBeLessThan(0.65);
	});

	it('should mix ceramic tile, washed pebble, red brick and grey cement on untagged facades', () => {
		const count: Record<string, number> = {};

		for (const id of ids) {
			const material = getTaiwanBuildingStyle(untagged, {id, ...house}).descriptor.buildingFacadeMaterial;
			count[material] = (count[material] ?? 0) + 1 / ids.length;
		}

		expect(Object.keys(count).sort()).toEqual(['brick', 'pebble', 'plaster', 'tile']);
		expect(count.tile).toBeGreaterThan(0.45);
		expect(count.brick).toBeGreaterThan(0.1);
		expect(count.pebble).toBeGreaterThan(0.11);
		expect(count.plaster).toBeGreaterThan(0.11);

		const brick: VectorAreaDescriptor = {...untagged, buildingFacadeMaterial: 'brick'};
		expect(getTaiwanBuildingStyle(brick, {id: 1, ...house}).descriptor.buildingFacadeMaterial).toBe('brick');
	});

	it('should be deterministic and not modify its input', () => {
		const copy = {...untagged};
		const params = {id: 42, ...house};

		expect(getTaiwanBuildingStyle(untagged, params)).toEqual(getTaiwanBuildingStyle(untagged, params));
		expect(untagged).toEqual(copy);
	});

	it('should respect explicit tags', () => {
		const tagged: VectorAreaDescriptor = {
			...untagged, buildingFoundation: false, buildingLevels: 5, buildingHeight: 17,
			buildingRoofMaterial: 'tiles', buildingFacadeColor: 0x112233
		};

		for (const id of ids) {
			expect(getTaiwanBuildingStyle(tagged, {id, ...house})).toEqual({descriptor: tagged, ironRoof: null});
		}
	});

	it('should not put iron roofs on large or irregular buildings', () => {
		for (const id of ids) {
			expect(getTaiwanBuildingStyle(untagged, {id, area: 2000, rectangularity: 1}).ironRoof).toBeNull();
			expect(getTaiwanBuildingStyle(untagged, {id, area: 90, rectangularity: 0.5}).ironRoof).toBeNull();
		}
	});
});

describe('Taiwan region', () => {
	it('should cover Taiwan only', () => {
		expect(isInTaiwan(24.9137, 121.1457)).toBe(true); // Yangmei
		expect(isInTaiwan(23.57, 119.58)).toBe(true); // Penghu
		expect(isInTaiwan(24.43, 118.32)).toBe(true); // Kinmen
		expect(isInTaiwan(24.48, 118.09)).toBe(false); // Xiamen
		expect(isInTaiwan(40.76, -73.97)).toBe(false); // New York
	});

	it('should turn a temple into red walls and a tiled roof, only in the test area', () => {
		const temple: VectorAreaDescriptor = {...untagged, buildingKind: 'temple'};
		const inside = getTaiwanBuildingStyle(temple, {id: 1, ...house, isTestArea: true});

		expect(inside.templeRidge).toBe(true);
		expect(inside.descriptor.buildingRoofType).toBe('gabled');
		expect(getTaiwanBuildingStyle(temple, {id: 1, ...house}).templeRidge).toBeUndefined();
	});

	it('should turn a factory into a steel shed, only in the test area', () => {
		const factory: VectorAreaDescriptor = {...untagged, buildingKind: 'industrial'};
		const inside = getTaiwanBuildingStyle(factory, {id: 1, ...house, isTestArea: true}).descriptor;

		expect(inside.buildingRoofMaterial).toBe('metal');
		expect(inside.buildingRoofType).toBe('gabled');
		expect(inside.buildingWindows).toBe(false);
		expect(getTaiwanBuildingStyle(factory, {id: 1, ...house}).descriptor.buildingRoofMaterial).not.toBe('metal');
	});

	it('should give a school four tiled storeys, only in the test area', () => {
		const school: VectorAreaDescriptor = {...untagged, buildingKind: 'school'};
		const inside = getTaiwanBuildingStyle(school, {id: 1, ...house, isTestArea: true});
		expect(inside.schoolCorridors).toBe(true);
		expect(getTaiwanBuildingStyle(school, {id: 1, ...house}).schoolCorridors).toBeUndefined();

		expect(inside.ironRoof).toBeNull();
		expect(inside.descriptor.buildingLevels).toBe(4);
		expect(inside.descriptor.buildingFacadeMaterial).toBe('tile');
		expect(getTaiwanBuildingStyle(school, {id: 1, ...house}).descriptor.buildingLevels).not.toBe(4);
	});
});
