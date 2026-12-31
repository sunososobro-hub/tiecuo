// the shapes need no renderer: the classes of three itself will do
jest.mock('three/webgpu', () => ({...(jest.requireActual('three') as object), MeshLambertNodeMaterial: class {}}), {virtual: true});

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
});
