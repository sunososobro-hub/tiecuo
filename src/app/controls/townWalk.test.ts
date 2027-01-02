import * as fs from "fs";
import WalkCollision from "./WalkCollision";
import addTownGround, {buildWalls} from "./townGround";
import {IslandRise, toIsland, toMap} from "~/lib/scenery/island";
import {fromTemple, TempleConfig} from "~/lib/scenery/temple";
import {Area, AreaNames, LandFiles, readLands, setPaving} from "~/lib/scenery/town";

const Areas: Area[] = AreaNames.map(name => JSON.parse(fs.readFileSync(`${__dirname}/../../resources/reserved/town/${name}.json`, 'utf8')));

const getLand = readLands(LandFiles.map(name => new Uint8Array(fs.readFileSync(`${__dirname}/../../resources/reserved/town/${name}`)).buffer));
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
	let feet = getLand(at.x, at.z) * IslandRise;

	feet = Math.max(feet, collision.getFloorHeight(at.x, at.z, feet) ?? -Infinity);

	for (const next of way.slice(1)) {
		const to = toMap(...next);

		for (let i = 0; i < 4000; i++) {
			const left = Math.hypot(to.x - at.x, to.z - at.z);

			if (left < 0.1) {
				break;
			}

			at = collision.push(at.x + (to.x - at.x) / left * 0.1, at.z + (to.z - at.z) / left * 0.1, feet, 0.3) as typeof at;

			const ground = getLand(at.x, at.z) * IslandRise;
			const floor = collision.getFloorHeight(at.x, at.z, feet);

			// nobody gets through the ground, nor up a step that is too high
			// but in the cave it is the ground that is above
			feet = floor === null ? ground : collision.isBed(at.x, at.z, floor) ? floor : Math.max(floor, ground);
		}
	}

	return {...toIsland(at.x, at.z), height: feet / IslandRise};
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

	it('goes from the street down to the river, over the footbridge and along the quay to the small temple of the sea goddess', () => {
		const walkway: [number, number][] = [[10.6, 105.4], [14, 105], [18.5, 101.4], [20.2, 96], [19.9, 88], [19.83, 83.7], [21.3, 84], [22.5, 85], [22.7, 91.8], [24.3, 92.8], [25.6, 93.5]];
		const deck = walk(...walkway);

		expect(deck.x).toBeCloseTo(25.6, 0);
		expect(deck.height).toBeCloseTo(2.76, 1);

		const pier = [...walkway, [25.6, 100], [28.6, 100], [35.8, 103.9], [45, 104], [60, 104]] as [number, number][];
		const quay = walk(...pier);

		expect(quay.x).toBeCloseTo(60, 0);
		expect(quay.height).toBeCloseTo(1.76, 1);

		const tail = walk(...pier, [71, 108], [72, 112], [84, 112.1], [87.5, 112], [88.6, 112]);

		expect(tail.x).toBeCloseTo(88.6, 0);
		expect(tail.z).toBeCloseTo(112, 0);
		expect(tail.height).toBeCloseTo(1.9, 1);
	});

	it('goes over the stone bridge to the pavilion and on to the waterfall, and up to the pavilion on the slope', () => {
		const fall = walk(...Up.slice(0, 11), [12, 49.4], [18, 49.4], [24, 49.4], [31, 49.4], [39.2, 49.4], [41.6, 47], [41.6, 37], [41, 36.3], [41, 34], [41, 20], [41, 7], [42.9, 4.9], [42, 3.1]);

		expect(fall.x).toBeCloseTo(42, 0);
		expect(fall.z).toBeCloseTo(3.1, 0);
		expect(fall.height).toBeCloseTo(11.3, 0);

		const slope = walk(...Up.slice(0, 16), [10, 6], [13.5, 5], [15.2, 6.2], [18.6, 9.4], [20.7, 9.2], [21.3, 4.9], [21.25, 2.6], [20.3, 0.6], [20.2, 0]);

		expect(slope.z).toBeCloseTo(0, 0);
		expect(slope.height).toBeCloseTo(19.8, 0);
	});

	it('goes through the cave behind the great figure, all the way round, and is not drawn into it from the mountain above', () => {
		const cave = Areas[AreaNames.indexOf('cave')].ways[0].line;
		const round = walk([170, -889], ...cave.map(([x, z]): [number, number] => [x, z]), [170, -1046]);

		expect(round.x).toBeCloseTo(170, 0);
		expect(round.z).toBeCloseTo(-1046, 0);

		const middle = walk([170, -889], ...cave.slice(0, 8).map(([x, z]): [number, number] => [x, z]));

		expect(middle.height).toBeCloseTo(506.46, 1);
		// the rock holds
		expect(walk([170, -889], ...cave.slice(0, 8).map(([x, z]): [number, number] => [x, z]), [90, -970]).x).toBeGreaterThan(103);
		expect(walk([100, -960], [112, -975]).height).toBeGreaterThan(600);
	});

	it('goes in to the eating place beside the road and to the big room next to it', () => {
		const eating = walk([-37, 171], [-39.9, 164], [-40.9, 161.9]);

		expect(Math.hypot(eating.x + 40.9, eating.z - 161.9)).toBeLessThan(0.5);
		expect(eating.height).toBeCloseTo(4.34, 1);

		const room = walk([-30, 168], [-31.2, 161.5], [-32.5, 157.6]);

		expect(Math.hypot(room.x + 32.5, room.z - 157.6)).toBeLessThan(0.5);

		// by day the shutter is down: three/town.ts puts it there and takes it away
		const night = Areas[AreaNames.indexOf('night')];
		const walls = buildWalls({box: night.box, solids: night.timed.find(({solids}) => solids).solids}, 611.5);

		collision.solids.push(walls);
		expect(walk([-30, 168], [-31.2, 161.5], [-32.5, 157.6]).z).toBeGreaterThan(159);
		collision.solids.splice(collision.solids.indexOf(walls), 1);
	});

	it('goes up to the booths of the night market and is stopped by them', () => {
		expect(walk([-14.6, 142.6], [-8, 142.6]).x).toBeLessThan(-10.4);
		expect(walk([-14.6, 145.8], [-8, 145.8]).x).toBeLessThan(-10.4);
	});

	it('goes through the bamboo, and crosses the mouth of the river', () => {
		const grove = walk(...Up.slice(0, 9), [-11, 75], [-19, 74.2], [-19.5, 79], [-24.9, 82], [-24.7, 104], [-24.5, 125]);

		expect(grove.z).toBeCloseTo(125, 0);
		expect(walk([66, 118], [66, 133], [65.3, 147]).z).toBeCloseTo(147, 0);
	});

	it('comes up again after a step off the edge of the paving, and does not walk on under it', () => {
		// off the plaza at the end of the street, and off the terrace of the pavilion by the river
		expect(walk([10, 8], [6, 12], [5.5, 14.8], [6, 12], [10, 8]).height).toBeCloseTo(13.06, 1);
		expect(walk([41.6, 46], [38, 36], [38, 34.4], [38, 36], [41.6, 46]).height).toBeCloseTo(11.66, 1);
	});

	it('does not get into the river, nor off the quay', () => {
		expect(walk([25.6, 93.5], [30, 93.5]).x).toBeLessThan(27.2);
		expect(walk([40, 70], [30, 70]).x).toBeGreaterThan(34);
		expect(walk([88, 109], [88, 100]).z).toBeGreaterThan(106);
	});

	it('is stopped by altars, walls and the edge of the yard', () => {
		const altar = fromTemple(-4.8, -9.4);

		expect(walk([2.5, -46], [-4.8, -55.5], [-4.8, -64]).z).toBeGreaterThan(toIsland(altar.x, altar.z).z);
		expect(walk([20, -20], [45, -20]).x).toBeLessThan(34);
		expect(walk([25, -35], [25, -60]).z).toBeGreaterThan(-50);
	});

	/** The middle of the trail, as its areas have it, one after another */
	const followWays = (names: string[], which: (line: number[][]) => boolean = (): boolean => true): [number, number][] => names.flatMap(name => (
		Areas[AreaNames.indexOf(name)].ways.map(({line}) => line).filter(which).flatMap(line => line.map(([x, z]) => [x, z] as [number, number]))
	));

	it('goes up the mountain by the trail: from behind the temple past the monastery and through the clouds to the terrace on the top', () => {
		const up = followWays(['south', 'ridge', 'zen', 'mist', 'dawn', 'top'], line => line[0][0] !== 178);
		const top = walk([0, -70], ...up, [60, -950]);

		expect(top.x).toBeCloseTo(60, 0);
		expect(top.z).toBeCloseTo(-950, 0);
		expect(top.height).toBeCloseTo(677.9, 0);
	});

	it('comes down again on the other side, to the road round the island', () => {
		const down = [...followWays(['dawn'], line => line[0][0] === 178), ...followWays(['descent', 'creek'])];
		const foot = walk([180, -908], ...down, [64, -84]);

		expect(foot.x).toBeCloseTo(64, 0);
		expect(foot.height).toBeLessThan(5);
	});

	it('finds the planks again after a step off them, also along the cliffs', () => {
		for (const [x, z, y] of [[159.29, -1061.03, 500.31], [179.89, -892.56, 505.92], [208, -928.5, 458.25], [176.67, -689.34, 187.27]]) {
			for (const aside of [[3.5, 0], [-3.5, 0], [0, 3.5], [0, -3.5]]) {
				expect(Math.abs(walk([x, z], [x + aside[0], z + aside[1]], [x, z]).height - y)).toBeLessThan(0.6);
			}
		}
	});

	it('goes in to the monastery by its gate and up both flights of stairs', () => {
		// along its front and into the slope, from the middle of its gate
		const at = (along: number, up: number): [number, number] => [-273.5 + along * 0.4085 + up * 0.9128, -937 + along * 0.9128 - up * 0.4085];
		const lower = walk(at(-2.6, -5), at(-2.6, 0), at(-2.6, 3), at(0, 4.4), at(15.6, 4.4), at(16.8, 5.6), at(15.6, 6.8), at(1.5, 6.8), at(0.3, 7), at(0.3, 12));

		expect(lower.height).toBeCloseTo(363.3 + 4 + 22, 0);

		const upper = walk(at(0.3, 12), at(0.3, 23.5), at(43.5, 23.5), at(43.5, 26.8), at(6.5, 26.8), at(3, 26.8), at(3, 31));

		expect(upper.height).toBeCloseTo(363.3 + 4 + 44, 0);
	});
});
