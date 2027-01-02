import plants from "~/app/objects/models/plantList";
import {Tile3DInstanceLODConfig, Tile3DInstanceType} from "~/lib/tile-processing/tile3d/features/Tile3DInstance";
import * as fs from 'fs';
import * as path from 'path';
import parseGLB from "~/app/objects/models/parseGLB";
import {
	FarmSizes, FarmSource, getPlantGroup, getPlantKinds, getPlantLevel, placePlant, PlantDistances, PlantSource, PlantSources
} from "~/app/objects/models/plantPlacing";
import {ConiferPicture, getTreeTextureScaling, RoundStreetTreePicture, StreetTreePicture} from "~/lib/tile-processing/tile3d/utils";

const size = (): {width: number; height: number} => ({width: 2, height: 10});

function place(source: PlantSource, instance: number[]): [string, number[]][] {
	const out = new Map<string, number[]>();

	placePlant(source, instance, instance[0], instance[2], size, kind => {
		if (!out.has(kind)) {
			out.set(kind, []);
		}

		return out.get(kind);
	});

	return Array.from(out);
}

describe('plants', () => {
	test('a tree keeps its height in the model that stands for it', () => {
		const [[kind, values]] = place('tree', [3, 1, 4, 11.75, 0.5, 2]);

		expect(getPlantGroup(kind)).toBe('tree');
		// The wide broadleaf picture is 1.175 times as high as the tree in it
		expect(values[3]).toBeCloseTo(1);
	});

	test('a tree along a road is the one of the street, as high as the tile says', () => {
		const [[kind, values]] = place('tree', [3, 1, 4, 7 * getTreeTextureScaling(StreetTreePicture), 0.5, StreetTreePicture]);

		expect(plants.streetTrees).toContain(kind);
		expect(getPlantGroup(kind)).toBe('tree');
		expect(values[3]).toBeCloseTo(0.7);
		// too far away for a model it is the picture of the wide broadleaf
		expect(getTreeTextureScaling(StreetTreePicture)).toBe(getTreeTextureScaling(2));
	});

	test('the round one and the conifer are found by their pictures, and something there is stands for them far away', () => {
		const kinds = [RoundStreetTreePicture, ConiferPicture].map(picture => place('tree', [3, 1, 4, 7, 0.5, picture])[0][0]);

		expect(plants.roundStreetTrees).toContain(kinds[0]);
		expect(plants.conifers).toContain(kinds[1]);

		for (const [name, like] of Object.entries(plants.farLike)) {
			const sources = (PlantSources as PlantSource[]).filter(source => getPlantKinds(source).includes(name));

			expect(getPlantGroup(like)).toBe(getPlantGroup(name));
			expect(sources).toHaveLength(1);
			expect(getPlantKinds(sources[0])).toContain(like);
			expect(plants.farLike[like]).toBeUndefined();
		}
	});

	test('a clipped shrubbery is one plant, as wide as the three wild ones were', () => {
		const [[kind, values]] = place('townShrub', [3, 1, 4, 0.9, 0.5]);

		expect(plants.townShrubs).toContain(kind);
		expect(getPlantGroup(kind)).toBe('bush');
		expect(values).toHaveLength(5);
		expect(values[3] * size().width).toBeCloseTo(0.9 * 7.4);
	});

	test('the taro is the one of the woods, as high as before', () => {
		const [[kind, values]] = place('giantTaro', [3, 1, 4, 0.8, 0.5]);

		expect(plants.taros).toContain(kind);
		expect(getPlantGroup(kind)).toBe('bush');
		expect(values[3]).toBeCloseTo(0.8 * 1.64 / 10);
	});

	test('no source has levels in the tiles too: SceneSystem would not ask for the plants here', () => {
		expect(PlantSources.filter(source => Tile3DInstanceLODConfig[source as Tile3DInstanceType].source)).toEqual([]);
	});

	test('the choice is the same every time', () => {
		expect(place('tree', [3, 1, 4, 10, 0.5, 0])).toEqual(place('tree', [3, 1, 4, 10, 0.5, 0]));
	});

	test('a weed is one plant, a mapped shrubbery three', () => {
		const count = (scale: number): number => place('shrubbery', [0, 0, 0, scale, 0])
			.reduce((n, [, values]) => n + values.length / 5, 0);

		expect(count(0.2)).toBe(1);
		expect(count(1)).toBe(3);
	});

	test('every kind of the list belongs to one group and is drawn for one source', () => {
		const all = (PlantSources as PlantSource[]).flatMap(getPlantKinds);

		expect(new Set(all).size).toBe(all.length);
		expect(getPlantKinds('flowerPot').map(getPlantGroup)).toEqual(['pot', 'pot', 'pot']);
		expect(getPlantKinds('shrubbery').map(getPlantGroup)).not.toContain('tree');
	});

	describe.each(Object.keys(FarmSizes) as FarmSource[])('%s', source => {
		test('stands where the tile says, as large as it says', () => {
			expect(place(source, [3, 1, 4, 0.8, 0.5])).toEqual([[getPlantKinds(source)[0], [3, 1, 4, 0.8, 0.5]]]);
			expect(getPlantGroup(getPlantKinds(source)[0])).toBe(source);
		});

		test('a tile is asked for as long as one of them may be near enough', () => {
			const [last] = PlantDistances[source].slice(-1);

			// the corners of a tile are 432 m from its middle
			expect(Tile3DInstanceLODConfig[source].LOD0MaxDistance).toBeGreaterThanOrEqual(last + 432);
		});

		test.each(['', '_mid', '_far'])('the model%s fits into the box of the tile, in the picture the shader knows', level => {
			const file = path.join(__dirname, `../../../resources/library/plants/${plants.farm[source][0]}${level}.glb`);
			const {buffer, byteOffset, byteLength} = fs.readFileSync(file);
			const {position, parts} = parseGLB(buffer.slice(byteOffset, byteOffset + byteLength) as ArrayBuffer);
			const [width, height] = FarmSizes[source];

			expect(Math.max(...Array.from(position).filter((_, i) => i % 3 !== 1).map(Math.abs))).toBeLessThanOrEqual(width / 2 + 0.05);
			expect(Math.max(...Array.from(position).filter((_, i) => i % 3 === 1))).toBeLessThanOrEqual(height);
			expect(parts.map(({name}) => name)).toEqual([level === '_far' ? 'FarmFar' : 'Farm']);
		});
	});

	test('levels of detail by distance', () => {
		expect([10, 50, 200, 600].map(d => getPlantLevel(d, PlantDistances.tree))).toEqual([0, 1, 2, -1]);
	});
});
