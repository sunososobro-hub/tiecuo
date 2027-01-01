// the shapes need no renderer: the classes of three itself will do
jest.mock('three/webgpu', () => ({...(jest.requireActual('three') as object), MeshLambertNodeMaterial: class {}}), {virtual: true});

import {growClump, keepClear, pickLook} from "./scatter";
import {buildStandIn, Kind} from "./standIns";

/** Triangles one of each kind may have: hundreds are drawn at once */
const Most: Record<Kind, number> = {coral: 120, fan: 186, tube: 96, barrel: 144, grass: 108, rock: 120, fish: 120, manta: 520};

const box = (kind: Kind): {min: {x: number; y: number; z: number}; max: {x: number; y: number; z: number}} => {
	const {geometry} = buildStandIn(kind);

	geometry.computeBoundingBox();
	return geometry.boundingBox;
};

describe('the stand-ins of the reef (#1032, #1106)', () => {
	it.each(Object.keys(Most) as Kind[])('%s is small enough, coloured and whole', kind => {
		const {geometry} = buildStandIn(kind);
		const corners = geometry.attributes.position.count;

		expect(geometry.index.count / 3).toBeLessThanOrEqual(Most[kind]);
		expect(geometry.attributes.color.count).toBe(corners);
		expect(Math.max(...geometry.index.array)).toBeLessThan(corners);
		expect([...geometry.attributes.position.array, ...geometry.attributes.color.array].every(Number.isFinite)).toBe(true);
	});

	// a computer's: the project's own segments for what is near, the same outline with less on it far away
	it.each([['coral', 1200, 450], ['fan', 500, 200], ['tube', 1000, 150], ['barrel', 330, 150]] as const)(
		'%s has a finer shape near and a like one far', (kind, near, far) => {
			const triangles = (detail: 'near' | 'far'): number => buildStandIn(kind, 1, detail).geometry.index.count / 3;
			const height = (detail: 'near' | 'far'): number => {
				const {geometry} = buildStandIn(kind, 1, detail);

				geometry.computeBoundingBox();
				return geometry.boundingBox.max.y;
			};

			expect(triangles('near')).toBeLessThanOrEqual(near);
			expect(triangles('far')).toBeLessThanOrEqual(far);
			expect(height('near')).toBeLessThan(0.9);
			expect(Math.abs(height('near') - height('far'))).toBeLessThan(0.08);
		}
	);

	it('fish and ray have the nose to +Z and lie along their own sizes', () => {
		// the tail fin of the fish is taller than its nose, the thin tail of the ray reaches farther than its head
		const {geometry} = buildStandIn('fish');
		const at = geometry.attributes.position;
		const heightAt = (z: number): number => Math.max(...Array.from({length: at.count}, (_, i) => Math.abs(at.getZ(i) - z) < 0.01 ? Math.abs(at.getY(i)) : 0));

		expect(heightAt(box('fish').min.z)).toBeGreaterThan(heightAt(box('fish').max.z));
		expect(box('fish').max.z - box('fish').min.z).toBeCloseTo(0.32, 1);
		expect(-box('manta').min.z).toBeGreaterThan(box('manta').max.z);
		expect(box('manta').max.x).toBeCloseTo(1.1, 1);
	});

	it('what stands on the bottom stays about as high as the reef lays it out for', () => {
		for (const kind of ['coral', 'fan', 'tube', 'barrel'] as const) {
			expect(box(kind).max.y).toBeLessThan(0.9);
			expect(box(kind).min.y).toBeLessThanOrEqual(0);
		}
	});

	it('gives a plant one look and keeps to it, and every look to some', () => {
		const plants = Array.from({length: 40}, (_, i) => growClump(i, 3)).flat();

		expect(plants.map(plant => pickLook(plant, 4))).toEqual(plants.map(plant => pickLook({...plant}, 4)));
		expect(new Set(plants.map(plant => pickLook(plant, 4)))).toEqual(new Set([0, 1, 2, 3]));
		expect(plants.every(plant => pickLook(plant, 1) === 0)).toBe(true);
	});

	// #1314: the brain coral came out of the mouth and the side of a barrel sponge
	it('a coral stands beside the barrel sponges, as near as can be to where it was', () => {
		const spots = [{x: 0, z: 0, radius: 1}, {x: 10, z: 0, radius: 1}];

		expect(keepClear({x: 5, z: 0, radius: 0.5}, spots)).toEqual({x: 5, z: 0});
		expect(keepClear({x: 0.1, z: 0, radius: 0.5}, spots)).toEqual({x: 1.5, z: 0});
		expect(keepClear({x: 0, z: 0, radius: 0.5}, spots)).toEqual({x: 1.5, z: 0});
		// no room between the two
		expect(keepClear({x: 0.1, z: 0, radius: 0.5}, [spots[0], {x: 2, z: 0, radius: 1}, {x: 4, z: 0, radius: 1.4}])).toBe(null);

		for (let i = 0; i < 40; i++) {
			const plants = growClump(i, -i);
			const barrels = plants.filter(({kind}) => kind === 'barrel').map(({x, z, size}) => ({x, z, radius: size * 0.54}));

			for (const {x, z, size} of plants.filter(({kind}) => kind === 'coral')) {
				const at = keepClear({x, z, radius: size * 0.57}, barrels);

				expect(barrels.every(spot => !at || Math.hypot(at.x - spot.x, at.z - spot.z) >= spot.radius + size * 0.57 - 1e-5)).toBe(true);
			}
		}
	});
});
