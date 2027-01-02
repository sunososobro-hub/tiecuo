// Up the outdoor stairs (mapmoor#174) on foot, as one of the dead and with a car: what is stood on is what mapmoor draws
jest.mock("~/resources/config.json", () => ({__esModule: true, default: jest.requireActual("~/resources/config.json")}));

import WalkCollision from "~/app/controls/WalkCollision";
import stepFloorLift from "~/app/controls/floorLift";
import getStairRules from "~/app/world/stairRules";
import getMapmoor from "~/lib/mapmoor";
import {MaterialNumbers} from "~/lib/tile-processing/tile3d/materialNumbers";

const Size = 611.4962158203125;
const scale = 1.1;
const corner = {x: 5000, z: 7000};
/** Places in the tile, and heights, in meters: level, 20 m up at 0.35 and level again */
const getLand = (x: number): number => 50 + Math.min(20, Math.max(0, x - 100)) * 0.35;
const rise = 7 / Math.round(7 / 0.16);

async function create(): Promise<{collision: WalkCollision; stand: (x: number) => number | null}> {
	const line: any = {
		type: 'polyline', osmReference: {type: 2, id: 1}, descriptor: {type: 'path', pathType: 'footway', pathClass: 'steps', width: 2},
		nodes: [95, 125].map(x => ({type: 'node', x: x * scale, y: 200 * scale}))
	};
	const {stands, built} = await getMapmoor().createStairs({
		map: {polylines: [line], areas: []}, scale, ground: {materialNumbers: MaterialNumbers}, rules: getStairRules(''),
		getHeights: async p => Float64Array.from({length: p.length / 2}, (_, i) => getLand(p[i * 2] / scale))
	});

	expect(built).toBe(1);

	const find = getMapmoor().createStairFinder(stands);
	const tile = {position: corner, instanceBuffers: new Map(), stairs: stands};

	return {collision: new WalkCollision(() => [tile], Size), stand: x => find(x * scale, 200 * scale)};
}

const toWorld = (x: number): [number, number] => [corner.x + x * scale, corner.z + 200 * scale];

it('is walked up and down smoothly, with the feet on the steps', async () => {
	const {collision, stand} = await create();

	for (const [from, to] of [[93, 127], [127, 93]]) {
		const seconds = 1 / 60;
		let feet = getLand(from) * scale;
		let lift = 0;
		let steps = 0;

		for (let x = from; Math.abs(x - to) > 0.05; x += Math.sign(to - from) * 1.5 * seconds) {
			const ground = getLand(x) * scale;
			const pushed = collision.pushOnFoot({x: toWorld(x)[0], z: toWorld(x)[1]}, ...toWorld(x), feet, 0.35);

			expect(Math.hypot(pushed.x - toWorld(x)[0], pushed.z - toWorld(x)[1])).toBeLessThan(0.01);

			const floor = collision.getFloorHeight(...toWorld(x), feet);

			expect(floor).toBe(stand(x));
			steps += floor === null ? 0 : 1;
			lift = stepFloorLift(lift, ground, floor, seconds);

			const now = ground + lift;

			// no jerk, and never deeper in a step than it is high
			expect(Math.abs(now - feet) / scale).toBeLessThan(0.05);
			expect(Math.abs(Math.max(ground, floor ?? 0) - now) / scale).toBeLessThan(rise * 1.5);
			feet = now;
		}

		expect(steps).toBeGreaterThan(700);
		expect(feet / scale).toBeCloseTo(getLand(to), 1);
	}
});

it('carries the dead and a car as high, and lets go of them beside it', async () => {
	const {collision, stand} = await create();
	const dead = {};

	for (let x = 95; x < 125; x += 0.1) {
		const ground = getLand(x) * scale;

		expect(collision.followDeck(dead, ...toWorld(x), ground)).toBeCloseTo(Math.max(ground, stand(x) ?? 0), 5);
		expect(collision.getWheelHeight(...toWorld(x), ground, ground)).toBeCloseTo(stand(x) ?? ground, 5);
	}

	const [x, z] = toWorld(110);

	expect(collision.followDeck(dead, x, z + 3, getLand(110) * scale)).toBe(getLand(110) * scale);
	// from the side one comes up onto it, and it is no bridge over anybody
	expect(collision.getFloorHeight(x, z, getLand(110) * scale - 1)).toBe(stand(110));
	expect(collision.getBridgeHeight(x, z, getLand(110) * scale)).toBeNull();
});

it('is off in the address', () => {
	expect(getStairRules('?stairs=0')).toBeNull();
	expect(getStairRules('')).toMatchObject({rise: 0.16});
});
