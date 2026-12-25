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
});
