import * as fs from "fs";
import WalkCollision from "./WalkCollision";
import addTownGround from "./townGround";
import {IslandScale, toIsland, toMap} from "~/lib/scenery/island";
import {fromTemple, TempleConfig} from "~/lib/scenery/temple";
import {Areas, LandFile, readLand, setPaving} from "~/lib/scenery/town";

const file = fs.readFileSync(`${__dirname}/../../resources/reserved/town/${LandFile}`);
const getLand = readLand(new Uint8Array(file).buffer);
const collision = new WalkCollision(() => [], 611.5);

Areas.forEach(area => {
	addTownGround(collision, area, 611.5);

	if (area.paved) {
		setPaving(area, new Uint8Array(fs.readFileSync(`${__dirname}/../../resources/reserved/town/${area.paved.file}`)).buffer);
	}
});

interface Stand {x: number; z: number; height: number}

/** Walks from one place to the next as three/town.ts has the walking person do. Meters of the island */
function walk(...way: [number, number][]): Stand {
	let at = toMap(...way[0]);
	let feet = getLand(at.x, at.z) * IslandScale;

	feet = Math.max(feet, collision.getFloorHeight(at.x, at.z, feet) ?? -Infinity);

	for (const next of way.slice(1)) {
		const to = toMap(...next);

		for (let i = 0; i < 4000; i++) {
			const left = Math.hypot(to.x - at.x, to.z - at.z);

			if (left < 0.1) {
				break;
			}

			at = collision.push(at.x + (to.x - at.x) / left * 0.1, at.z + (to.z - at.z) / left * 0.1, feet, 0.3) as typeof at;

			const ground = getLand(at.x, at.z) * IslandScale;
			const floor = collision.getFloorHeight(at.x, at.z, feet);

			// nobody gets through the ground, nor up a step that is too high
			feet = floor === null ? ground : Math.max(floor, ground);
		}
	}

	return {...toIsland(at.x, at.z), height: feet / IslandScale};
}

/** From the road round the island up the street, by the stairs and through the gate */
const Up: [number, number][] = [
	[-14.6, 152], [-14.6, 140], [-13.5, 130], [-7.5, 125.9], [2.9, 116.1], [9.7, 104.6], [0.3, 94.7], [-6.4, 82.9], [-7.5, 76.6], [2.2, 66.6],
	[9.6, 54.8], [11.4, 48], [7.9, 39.6], [5, 31.1], [1, 13.5], [0, 8], [0, 0], [0, -10], [4.5, -11], [4.5, -16]
];
const floor = TempleConfig.site.y + TempleConfig.floor.y;

describe('walking in the town', () => {
	it('goes from the road up to the yard of the temple', () => {
		const plaza = walk(...Up.slice(0, 16));

		expect(plaza.z).toBeCloseTo(8, 0);
		expect(plaza.height).toBeCloseTo(13, 0);

		const yard = walk(...Up);

		expect(yard.z).toBeCloseTo(-16, 0);
		expect(yard.height).toBeCloseTo(18, 0);
	});

	it('goes in to all four, and to both halls at the sides', () => {
		for (const x of [-9.6, -4.8, 4.8, 9.6]) {
			const before = walk([4.5, -16], [3, -28], [2.5, -35], [2.5, -46], [x, -55.5], [x, -57.5]);

			expect(before.x).toBeCloseTo(x, 0);
			expect(before.z).toBeCloseTo(-57.5, 0);
			expect(before.height).toBeCloseTo(floor, 0);
		}

		for (const x of [-26, 26]) {
			expect(walk([4.5, -16], [3, -28], [2.5, -32], [x, -32], [x, -40]).z).toBeCloseTo(-40, 0);
		}
	});

	it('goes from the old street in to its four small temples', () => {
		// the god of the earth by the entrance, the god of wealth and the god of letters to the west, the old matchmaker to the east
		const ways: [number, number][][] = [
			[[-14.6, 140], [-14.6, 130], [-21, 130.2]],
			[...Up.slice(0, 9), [-11, 75], [-20, 74.2], [-23.5, 74.2]],
			[...Up.slice(0, 14), [1, 30], [-10, 29.8], [-22.7, 30], [-22.7, 25]],
			[...Up.slice(0, 11), [7.9, 47.5], [19, 47], [19, 43.5]]
		];

		for (const way of ways) {
			const there = walk(...way);
			const [x, z] = way[way.length - 1];

			expect(there.x).toBeCloseTo(x, 0);
			expect(there.z).toBeCloseTo(z, 0);
		}
	});

	it('is stopped by altars, walls and the edge of the yard', () => {
		const altar = fromTemple(-4.8, -9.4);

		expect(walk([2.5, -46], [-4.8, -55.5], [-4.8, -64]).z).toBeGreaterThan(toIsland(altar.x, altar.z).z);
		expect(walk([20, -20], [45, -20]).x).toBeLessThan(34);
		expect(walk([25, -35], [25, -60]).z).toBeGreaterThan(-50);
	});
});
