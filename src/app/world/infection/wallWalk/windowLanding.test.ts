// In by a window and stuck (#855): on a real tile, from where a window puts one there is a way on. Before, one was put
// down unlooked, in the furniture or the wall as often as not
jest.mock("pbf", () => ({__esModule: true, default: jest.requireActual("pbf")}));
jest.mock("rbush", () => ({__esModule: true, default: jest.requireActual("rbush")}));
jest.mock("straight-skeleton", () => ({SkeletonBuilder: {buildFromPolygon: (): null => null}}));
jest.mock("~/lib/tile-processing/vector/providers/fetchVectorTile", () => ({
	__esModule: true,
	default: async (x: number, y: number): Promise<ArrayBuffer> => {
		const data = (jest.requireActual("fs") as typeof import("fs")).readFileSync(`${__dirname}/${x}_${y}.pbf`);
		return data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
	}
}));

import {beforeAll, expect, it, jest} from "@jest/globals";
import type {Window} from "~/lib/game/climb";
import {findLanding} from "~/lib/game/windowLanding";
import createLandingGround from "../createLandingGround";
import loadPlace from "./loadPlace";

const Houses = 5;

beforeAll(() => {
	(<const>['log', 'warn', 'error', 'info']).forEach(k => jest.spyOn(console, k).mockImplementation((): void => null));
});

it('lands where one can walk on', async () => {
	const place = await loadPlace('54882_28049');
	const {collision, tile} = place.create();
	const {scale, centre} = place;

	for (let i = 0; i < 49 && tile.interiors.filter(o => o.house).length < Houses; i++) {
		collision.openNear(centre.x + (i % 7 - 3) * 40 * scale, centre.z + (Math.floor(i / 7) - 3) * 40 * scale, () => 0);
	}

	let offered = 0;
	let stuck = 0;

	for (const {house, door} of tile.interiors.filter(o => o.house).slice(0, Houses)) {
		collision.openNear(tile.position.x + door.x + door.inX * scale, tile.position.z + door.z + door.inZ * scale, () => 0);
		const found: Map<string, Window> = new Map();
		const [x0, x1, z0, z1] = house.bounds;

		for (const {floorHeight} of house.storeys) {
			for (let x = x0 - scale; x <= x1 + scale; x += scale) {
				for (let z = z0 - scale; z <= z1 + scale; z += scale) {
					const window = collision.findWindow(x + tile.position.x, z + tile.position.z, floorHeight);

					if (window && !window.isWayOut) {
						found.set(window.id, window);
					}
				}
			}
		}

		for (const {to} of found.values()) {
			const ground = createLandingGround(collision, to.feet, scale, true);
			const spot = findLanding(to, ground, scale);

			if (!spot) {
				continue;
			}

			offered++;
			expect(ground.isFree(spot.x, spot.z)).toBe(true);
			// held forward or aside, one gets a metre away one way or another
			const isAway = Array.from({length: 16}, (_, i) => i / 16 * Math.PI * 2).some(angle => {
				let at = spot;

				for (let i = 0; i < 20; i++) {
					at = ground.step(at, at.x + Math.sin(angle) * 0.1 * scale, at.z + Math.cos(angle) * 0.1 * scale);
				}

				return Math.hypot(at.x - spot.x, at.z - spot.z) > scale;
			});
			stuck += isAway ? 0 : 1;
		}
	}

	expect(offered).toBeGreaterThan(20);
	// the few that are left go round a corner
	expect(stuck).toBeLessThanOrEqual(offered * 0.1);
}, 300000);
