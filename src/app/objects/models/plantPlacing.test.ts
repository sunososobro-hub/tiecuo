import {getPlantGroup, getPlantKinds, getPlantLevel, placePlant, PlantDistances} from "~/app/objects/models/plantPlacing";

const size = (): {width: number; height: number} => ({width: 2, height: 10});

function place(source: 'tree' | 'shrubbery' | 'flowerPot', instance: number[]): [string, number[]][] {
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

	test('the choice is the same every time', () => {
		expect(place('tree', [3, 1, 4, 10, 0.5, 0])).toEqual(place('tree', [3, 1, 4, 10, 0.5, 0]));
	});

	test('a weed is one plant, a mapped shrubbery three', () => {
		const count = (scale: number): number => place('shrubbery', [0, 0, 0, scale, 0])
			.reduce((n, [, values]) => n + values.length / 5, 0);

		expect(count(0.2)).toBe(1);
		expect(count(1)).toBe(3);
	});

	test('every kind of the list belongs to one group', () => {
		expect(getPlantKinds().filter(kind => getPlantGroup(kind) === 'pot')).toHaveLength(3);
	});

	test('levels of detail by distance', () => {
		expect([10, 50, 200, 600].map(d => getPlantLevel(d, PlantDistances.tree))).toEqual([0, 1, 2, -1]);
	});
});
