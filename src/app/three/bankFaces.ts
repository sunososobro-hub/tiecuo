import {groundHash, groundNoise, smooth} from "~/app/three/grassLand";
import type LandCover from "~/app/three/landCover";
import {Land} from "~/app/three/landCover";

type Height = (x: number, z: number) => number;

/** From one patch of rock to the next. They are up to 14 m wide and 8 m deep and overlap. Meters */
const Spacing = 6.4;
/** Rock looks out of the ground from the first slope on, and is all there is from the second. Rise per meter */
const Steep = [0.92, 1.3];
/** Half the width of a patch, how far it goes up and down the slope, and how deep its rim lies under the slope, at scale 1. Meters */
const Wide = 6.6;
const Up = 5;
const Down = 3.1;
const RimDepth = 1.3;
/** The slope is taken over so many meters: a patch does not follow every hump */
const SlopeStep = 3.5;
const Smallest = 0.42;
/** Concrete and the ditch beside a road or a house. Meters */
const Beside = 1.2;
/** At the foot of a face lie so many times as many stones */
const FallenStones = 5;

export interface RockFace {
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

/** Bare rock where the land is too steep for anything else (#297), and what has fallen from it. Mercator meters: x north, z east */
export default class BankFaces {
	private readonly footCache: Map<string, number> = new Map();

	public constructor(private readonly land: LandCover, private readonly getHeight: Height) {
	}

	/** Whether a square is worth a closer look: nearly all of Taiwan's roads lie on land that is not */
	public hasSteepLand(x0: number, z0: number, x1: number, z1: number): boolean {
		for (let i = 0; i <= 2; i++) {
			for (let j = 0; j <= 2; j++) {
				const [sx, sz] = this.getSlope(x0 + (x1 - x0) * i / 2, z0 + (z1 - z0) * j / 2);

				if (Math.hypot(sx, sz) > Steep[0] - 0.25) {
					return true;
				}
			}
		}

		return false;
	}

	/** For `createForestAround` of partmoor, as one of its rules */
	public grow(x0: number, z0: number, x1: number, z1: number): RockFace[] {
		const faces: RockFace[] = [];

		for (let i = Math.floor(x0 / Spacing); i <= Math.floor(x1 / Spacing); i++) {
			for (let j = Math.floor(z0 / Spacing); j <= Math.floor(z1 / Spacing); j++) {
				// The numbers are different ones for every place, the same ones every time
				const random = (n: number): number => groundHash(i + n * 7919, j - n * 6101);
				const x = (i + 0.1 + random(1) * 0.8) * Spacing;
				const z = (j + 0.1 + random(2) * 0.8) * Spacing;

				if (x >= x0 && x < x1 && z >= z0 && z < z1) {
					const face = this.getFace(x, z, random);

					if (face) {
						faces.push(face);
					}
				}
			}
		}

		return faces;
	}

	private getFace(x: number, z: number, random: (n: number) => number): RockFace {
		const [sx, sz] = this.getSlope(x, z);
		const slope = Math.hypot(sx, sz);
		const ragged = slope + (groundNoise(x / 23, z / 23) - 0.5) * 0.5;

		if (slope < Steep[0] || random(3) >= smooth(Steep[0], Steep[1], ragged)) {
			return null;
		}

		const room = this.land.getBuiltDistance(x, z) - Beside;
		let scale = Math.min(0.55 + 0.6 * random(4), room / Wide);

		// A bend in the land would leave the rim in the air: smaller, or none at all
		while (scale >= Smallest && !this.isLying(x, z, sx, sz, scale)) {
			scale *= 0.75;
		}

		return scale < Smallest ? null : {
			kind: random(5) < 0.5 ? 'bank_face_a' : 'bank_face_b',
			x,
			y: this.getHeight(x, z),
			z,
			scale,
			// The back of the model looks up the slope
			yaw: Math.atan2(-sx, -sz) + (random(6) - 0.5) * 0.4,
			stretch: 0.8 + 0.35 * random(7),
			hue: 0,
			bright: 0.7 + 0.22 * random(8),
			sx,
			sz
		};
	}

	private isLying(x: number, z: number, sx: number, sz: number, scale: number): boolean {
		const slope = Math.hypot(sx, sz);
		const [upX, upZ] = [sx / slope, sz / slope];
		const here = this.getHeight(x, z);

		return [[0, 0], [Up, 0], [-Down, 0], [0, Wide], [0, -Wide], [-Down * 0.8, Wide * 0.7], [-Down * 0.8, -Wide * 0.7]].every(([up, side]) => {
			const dx = (upX * up - upZ * side) * scale;
			const dz = (upZ * up + upX * side) * scale;

			return this.land.getLand(x + dx, z + dz) === Land.Open &&
				here + sx * dx + sz * dz - this.getHeight(x + dx, z + dz) < RimDepth * 0.8 * scale;
		});
	}

	/** How many stones lie here, 1 is the usual: they come down from a face and stay where it is less steep */
	public getStones(x: number, z: number): number {
		const [i, j] = [Math.round(x / 2), Math.round(z / 2)];
		const key = `${i},${j}`;
		let stones = this.footCache.get(key);

		if (stones === undefined) {
			stones = 1 + (FallenStones - 1) * this.getFoot(i * 2, j * 2);

			if (this.footCache.size > 20000) {
				this.footCache.clear();
			}

			this.footCache.set(key, stones);
		}

		return stones;
	}

	/** Now and then: roads are cut into the land after it has come */
	public forget(): void {
		this.footCache.clear();
	}

	private getFoot(x: number, z: number): number {
		const [sx, sz] = this.getSlope(x, z);
		const slope = Math.hypot(sx, sz);

		if (slope < 0.05 || slope > Steep[1]) {
			return 0;
		}

		const above = Math.max(...[6, 11].map(way => Math.hypot(...this.getSlope(x + sx / slope * way, z + sz / slope * way))));

		return smooth(Steep[0], Steep[1], above) * (1 - smooth(Steep[0] * 0.8, Steep[1], slope));
	}

	private getSlope(x: number, z: number): [number, number] {
		return [
			(this.getHeight(x + SlopeStep, z) - this.getHeight(x - SlopeStep, z)) / (SlopeStep * 2),
			(this.getHeight(x, z + SlopeStep) - this.getHeight(x, z - SlopeStep)) / (SlopeStep * 2)
		];
	}
}
