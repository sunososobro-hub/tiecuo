import {describe, expect, it} from "@jest/globals";
import MathUtils from "~/lib/math/MathUtils";
import {BodyRadius, buildTown, Town} from "./madeUpTown";
import {getCorners, isInRing} from "./housePlan";
import {OpenedBuilding} from "./openBuilding";
import {furnishUpstairs} from "./houseRooms";

// Every room of every house in made-up towns has to be reached on foot from its front door, up the stairs, and the
// street again from the top floor (#14)

/** Meters from place to place. Big steps can miss a doorway that is walked through with ease, so what they did not reach is tried again */
const [BigStep, SmallStep] = [0.25, 0.15];
/** Houses of each kind in each town. All of them (UPSTAIRS_ALL=1) were walked when this was written */
const Sample = process.env.UPSTAIRS_ALL ? Infinity : 6;

/** Everywhere one can walk to from a place, as [x, z, feet] in tile coordinates, inside a circle around the start */
function explore({collision, tile, getGround}: Town, start: number[], reach: number, turn: number, step: number): number[][] {
	const {x: tx, z: tz} = tile.position;
	const key = ([x, z, feet]: number[]): string => [x / step, z / step, feet / 0.4].map(Math.round).join();
	const seen = new Set([key(start)]);
	const places = [start];

	for (const [x, z, feet] of places) {
		for (let i = 0; i < 8; i++) {
			const a = i / 4 * Math.PI + turn;
			const pushed = collision.push(x + tx + Math.cos(a) * step, z + tz + Math.sin(a) * step, feet, BodyRadius);
			const floor = collision.getFloorHeight(pushed.x, pushed.z, feet);
			const height = floor ?? getGround(pushed.x, pushed.z);
			const place = [pushed.x - tx, pushed.z - tz, height];

			// nobody jumps down a floor or climbs a wall, but on a slope a front door may be this high over the street
			if (Math.abs(height - feet) < (floor === null ? 1.5 : 0.9) && Math.hypot(place[0] - start[0], place[1] - start[1]) < reach && !seen.has(key(place))) {
				seen.add(key(place));
				places.push(place);
			}
		}
	}

	return places;
}

/** A block has as many rooms as a row of houses */
const BlockSample = 3;

const Towns = [[0, 0, 1], [0.03, 40, 2], [0.08, 75, 3]];

/** `block`: cut into flats (blockPlan.ts), which are among those of the map too */
type Kind = 'part' | 'map' | 'block';

const isOfKind = ({vertices, house}: OpenedBuilding, kind: Kind): boolean => (
	kind === 'block' ? !!house?.storeys[0].flats : (vertices.length ? 'map' : 'part') === kind
);

/** One file for each town and kind of house, or for one of so many parts of them: Jest runs files side by side but not the tests in one (#1104) */
export default (index: number, kind: Kind, [part, parts]: [number, number] = [0, 1]): void => describe('the houses of a town', () => {
	for (const [slope, degrees, seed] of [Towns[index]]) {
		it(`are walked through from the door to the top floor and back, on a slope of ${slope}`, async () => {
			const town = await buildTown(MathUtils.toRad(degrees), slope, seed);
			const {tile} = town;
			const counts = {map: 0, part: 0, stairs: 0, rooms: 0, floors: 0};
			const failures: any[] = [];

			const all = tile.interiors as OpenedBuilding[];

			const chosen = all.filter(o => isOfKind(o, kind)).slice(0, kind === 'block' ? Math.min(Sample, BlockSample) : Sample).filter((_, i) => i % parts === part);

			// Before anybody walks, and not where the game has done it while the town was opened: both lots would be in the way (#1104)
			chosen.filter(({house}) => house?.storeys.some((storey, i) => i > 0 && !storey.furniture))
				.forEach(({house, door}) => furnishUpstairs(house, seed, door));

			// only some, and one of them at a time: asking every house for every step takes minutes
			for (const interior of chosen) {
				const {house, door, floorHeight, vertices} = interior;

				tile.interiors = [interior];

				if (!house) {
					failures.push(['no plan', door]);
					continue;
				}

				const name = `${vertices.length ? 'map' : 'part'} ${Math.round(door.x)},${Math.round(door.z)}`;
				const size = Math.max(...getCorners(house.storeys[0].sides).map(([x, z]) => Math.hypot(x - door.x, z - door.z))) + 3;
				const turn = Math.atan2(door.inZ, door.inX);
				const start = [door.x + door.inX * 0.9, door.z + door.inZ * 0.9, floorHeight];
				counts[vertices.length ? 'map' : 'part']++;
				counts.stairs += house.flights.length ? 1 : 0;
				counts.floors += house.storeys.length;

				counts.rooms += house.storeys.reduce((sum, {rooms}) => sum + rooms.length, 0);

				const check = (step: number): string[] => {
					const places = explore(town, start, size, turn, step);
					const missed: string[] = [];

					house.storeys.forEach(({rooms, floorHeight: height}, level) => rooms.forEach((sides, i) => {
						const ring = getCorners(sides);
						const inside = places.filter(([x, z, feet]) => Math.abs(feet - height) < 0.05 && isInRing(x, z, ring));

						if (inside.length < 5) {
							missed.push(`floor ${level} room ${i}`);
						}

						if (level === house.storeys.length - 1 && i === 0 && inside.length) {
							const out = explore(town, inside[0], size * 1.5, turn, step).some(([x, z, feet]) => (
								feet < floorHeight + 0.5 && (x - door.x) * door.inX + (z - door.z) * door.inZ < -0.5
							));

							if (!out) {
								missed.push('cannot get out');
							}
						}
					}));

					return missed;
				};
				const missed = check(BigStep).length ? check(SmallStep) : [];

				failures.push(...missed.map(what => [name, what]));
			}

			process.stdout.write(`${JSON.stringify(counts)}\n`);
			expect(failures).toEqual([]);
			// there are only a few blocks in a town, and all have stairs
			expect(counts.stairs).toBeGreaterThan(kind === 'block' ? counts.map - 1 : Math.min(Sample, 40) * 0.75 / parts);
			expect(counts.stairs).toBeGreaterThan(0);
		}, 600000);
	}
});
