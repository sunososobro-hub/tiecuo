import {groundHash, groundNoise, smooth} from "~/app/three/grassLand";
import type BankGrowth from "~/app/three/bankGrowth";
import type BankFaces from "~/app/three/bankFaces";
import LandCover, {Land} from "~/app/three/landCover";
import type {BankLayers} from "~/app/three/forestParts";

// Where the trees and bushes of yards, and those somebody let grow beside a road or on the slope above it, stand (#1301). The map knows next to no
// tree that is not in a wood or on a sidewalk, so these follow rules, the same in all of Taiwan, with the numbers of config.json

interface YardKind {
	/** Of the kinds of its list, as often as this says */
	share: number;
	/** The same above `mountain` meters */
	mountain?: number;
	/** Meters high, from the smallest to the largest */
	height: [number, number];
	/** Half its width, per meter of height */
	crown: number;
}

/** `yards` of config.json. Everything in meters */
export interface YardRules {
	mountain: number;
	/** In the middle of open land beside a house, one of `share` of the places `apart` from each other */
	trees: {
		apart: number; share: number; fromHouse: number; fromRoad: number; steepest: number;
		kinds: Record<string, YardKind>;
	};
	/** Under the walls of houses and beside roads, in clumps */
	bushes: {
		apart: number; share: number; fromHouse: [number, number]; fromRoad: [number, number]; steepest: number;
		kinds: Record<string, YardKind>;
	};
	/** Where a road is cut into a hill, among the grass of bank.ts */
	slopes: {
		apart: number; share: number; fromRoad: number; highest: number;
		kinds: Record<string, YardKind>;
	};
}

interface Places {
	land: Pick<LandCover, 'getLand' | 'getRoadDistance' | 'getBuiltDistance' | 'getSteepness'>;
	growth: Pick<BankGrowth, 'getCover' | 'getConcrete'>;
	faces: Pick<BankFaces, 'getRock'>;
	height: (x: number, z: number) => number;
	/** Other parts look after those */
	isWood: (x: number, z: number) => boolean;
	/** Railways and snow */
	isBare: (x: number, z: number) => boolean;
	/** Meters high at scale 1 */
	sizes: Record<string, number>;
	rules: YardRules;
}

/** What `createForestAround` of partmoor wants to know of a plant */
export interface YardPlant {
	kind: string;
	x: number;
	y: number;
	z: number;
	scale: number;
	yaw: number;
	stretch: number;
	hue: number;
	bright: number;
	sx: number;
	sz: number;
}

/** So that no root looks out on uneven ground. Meters */
const Sink = 0.06;
/** As bright as the same plants of Plants.ts beside them */
const Light = 0.86;
/** The slope is taken over so many meters to each side */
const Step = 0.8;

type Random = (n: number) => number;

/** The same plants at the same places every time. Mercator meters: x north, z east */
export default function createYardLayers({land, growth, faces, height, isWood, isBare, sizes, rules}: Places): BankLayers {
	const {trees, bushes, slopes, mountain} = rules;

	const pick = (kinds: Record<string, YardKind>, isHigh: boolean, lot: number): [string, YardKind] | undefined => {
		// one that did not come from the library grows nowhere
		const shares = Object.entries(kinds).filter(([name]) => name in sizes).map(([name, kind]): [string, YardKind, number] => [name, kind, isHigh ? kind.mountain ?? kind.share : kind.share]);
		let rest = lot * shares.reduce((sum, [, , share]) => sum + share, 0);
		const found = shares.find(([, , share]) => (rest -= share) < 0) ?? shares[0];

		return found && [found[0], found[1]];
	};

	/**
	 * @param room meters to what its crown must not touch: it is made smaller, or left out when it would be too small for its kind
	 * @param lean how far it follows the slope of the ground. A tree stands upright
	 */
	const plant = (kinds: Record<string, YardKind>, x: number, z: number, random: Random, room: number, lean: number): YardPlant => {
		const y = height(x, z);
		const picked = pick(kinds, y > mountain, random(3));

		if (!picked) {
			return null;
		}

		const [name, {height: [least, most], crown}] = picked;
		const tall = Math.min(least + (most - least) * random(4), room / crown);
		// it is sheared with the land, or its lower leaves would hang in the air on one side
		const rise = (dx: number, dz: number): number =>
			Math.max(-1, Math.min(1, (height(x + dx, z + dz) - height(x - dx, z - dz)) / (2 * Math.hypot(dx, dz)))) * lean;

		return tall < least ? null : {
			kind: name, x, y: y - Sink, z, scale: tall / sizes[name], yaw: random(5) * Math.PI * 2, stretch: 0.94 + 0.12 * random(6),
			hue: (random(7) - 0.5) * 0.5, bright: (0.9 + 0.2 * random(8)) * Light, sx: rise(Step, 0), sz: rise(0, Step)
		};
	};

	/** One place in every square so many meters wide, and something in `share` of them, if it may: what the land is like is asked last, it takes longest */
	const scatter = ({apart, share}: {apart: number; share: number}, salt: number, grow: (x: number, z: number, random: Random) => YardPlant) =>
		(x0: number, z0: number, x1: number, z1: number): YardPlant[] => {
			const found: YardPlant[] = [];

			for (let i = Math.floor(x0 / apart); i <= Math.floor(x1 / apart); i++) {
				for (let j = Math.floor(z0 / apart); j <= Math.floor(z1 / apart); j++) {
					const random: Random = n => groundHash(i + (n + salt) * 7919, j - (n + salt) * 6101);
					const [x, z] = [(i + 0.1 + random(1) * 0.8) * apart, (j + 0.1 + random(2) * 0.8) * apart];
					const one = random(0) < share && x >= x0 && x < x1 && z >= z0 && z < z1 && land.getLand(x, z) === Land.Open && grow(x, z, random);

					if (one) {
						found.push(one);
					}
				}
			}

			return found;
		};

	const growTrees = scatter(trees, 100, (x, z, random) => {
		const [road, built] = [land.getRoadDistance(x, z), land.getBuiltDistance(x, z)];

		// `built` is a house only where no road is as near
		return road >= trees.fromRoad && built < road && built <= trees.fromHouse &&
			land.getSteepness(x, z) <= trees.steepest && !isWood(x, z) && !isBare(x, z) ? plant(trees.kinds, x, z, random, built, 0) : null;
	});

	const growBushes = scatter(bushes, 200, (x, z, random) => {
		const [road, built] = [land.getRoadDistance(x, z), land.getBuiltDistance(x, z)];
		const isIn = (distance: number, [from, to]: [number, number]): boolean => distance >= from && distance <= to;
		const clump = smooth(0.45, 0.75, groundNoise(x / 15 + 61, z / 15 + 61));

		return random(10) < clump && road >= bushes.fromRoad[0] && (
			built < road ? isIn(built, bushes.fromHouse) : isIn(road, bushes.fromRoad)
		) && land.getSteepness(x, z) <= bushes.steepest && !isWood(x, z) && !isBare(x, z) ? plant(bushes.kinds, x, z, random, built, 1) : null;
	});

	const growSlopes = scatter(slopes, 300, (x, z, random) => {
		const road = land.getRoadDistance(x, z);

		const cover = road < slopes.fromRoad ? 0 : growth.getCover(x, z);

		if (cover <= 0 || height(x, z) > slopes.highest || isBare(x, z)) {
			return null;
		}

		// together, and most of them in front, where there is light
		const clump = (0.3 + 0.7 * smooth(0.35, 0.6, groundNoise(x / 12 + 33, z / 12 + 33))) * (1 - 0.5 * smooth(4, 9, road));

		return random(9) < cover * clump * (1 - faces.getRock(x, z)) ? plant(slopes.kinds, x, z, random, land.getBuiltDistance(x, z), 1) : null;
	});

	// what is no higher than a person ends sooner than the trees, and of it only the nearest throws a shadow
	return {big: growTrees, under: (...square) => [...growBushes(...square), ...growSlopes(...square)]};
}

/** Meters high at scale 1, by the nearest model of each */
export function getSizes(plants: Record<string, any[]>): Record<string, number> {
	return Object.fromEntries(Object.entries(plants).map(([kind, [geometry]]) => {
		const {array} = geometry.getAttribute('position');
		let most = 0;

		for (let i = 1; i < array.length; i += 3) {
			most = Math.max(most, array[i]);
		}

		return [kind, most];
	}));
}
