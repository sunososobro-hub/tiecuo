import RoadSpace from "~/lib/tile-processing/tile3d/taiwan/roadSpace";
import keepOffRoads from "~/lib/tile-processing/tile3d/taiwan/keepOffRoads";
import Tile3DInstance from "~/lib/tile-processing/tile3d/features/Tile3DInstance";

// A road of 8 m along the z axis at x = 0
const road = {points: <[number, number][]>[[0, -50], [0, 50]], halfWidth: 4};
const block = (from: number, to: number): [number, number][] => [[from, -30], [to, -30], [to, 30], [from, 30], [from, -30]];

it('leaves what is beside the road where it is', () => {
	expect(new RoadSpace([road]).place(5, 0, 0.5)).toEqual([5, 0]);
});

it('pushes what is on the road to the nearer side', () => {
	const [x, z] = new RoadSpace([road]).place(1, 3, 0.5);
	expect(x).toBeCloseTo(4.5, 1);
	expect(z).toBeCloseTo(3);
});

it('takes the other side when a building stands on the nearer one', () => {
	const [x] = new RoadSpace([road], [], [block(4.1, 30)]).place(1, 0, 0.5);
	expect(x).toBeCloseTo(-4.5, 1);
});

it('leaves out what has no room', () => {
	expect(new RoadSpace([road], [], [block(4.1, 30), block(-30, -4.1)]).place(0, 0, 0.5)).toBeNull();
});

it('counts the surface of a junction as road', () => {
	const [x] = new RoadSpace([road], [block(-7, 7)]).place(5, 0, 0.5);
	expect(Math.abs(x)).toBeGreaterThanOrEqual(7.5);
});

it('moves instances with their height, turns a bus stop to the road and leaves wires and scooters', async () => {
	const at = (instanceType: Tile3DInstance['instanceType']): Tile3DInstance =>
		({type: 'instance', instanceType, x: 2, y: 20, z: 0, rotation: 0});
	// two map units to a metre; the ground rises with x
	const [stop, wire, scooter] = await keepOffRoads(
		[at('busStop'), at('wire'), at('scooter1')], new RoadSpace([road]), 2,
		async p => new Float64Array(Array.from({length: p.length / 2}, (_, i) => p[i * 2]))
	);

	expect(stop.x).toBeCloseTo(10.42);
	expect(stop.y).toBeCloseTo(20 + 8.42 * 2);
	expect(stop.rotation).toBeCloseTo(-Math.PI / 2);
	expect([wire.x, scooter.x]).toEqual([2, 2]);
});

it('leaves out a moved plant that would stand in another', async () => {
	const tree = (x: number, z: number): Tile3DInstance => ({type: 'instance', instanceType: 'betelPalm', x, y: 0, z});
	// two on the road that would land on the same spot, and one already standing by another spot
	const kept = await keepOffRoads(
		[tree(1, 0), tree(2, 0), tree(3, 20), tree(4.6, 20)], new RoadSpace([road]), 1,
		async p => new Float64Array(p.length / 2)
	);

	expect(kept.map(t => t.z)).toEqual([0, 20]);
});
