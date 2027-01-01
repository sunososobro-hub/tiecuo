// The sea of the whole map for snorkelling (#1208): which water is the sea, as the map's coast says (rivers and lakes are
// not), and how deep it is there. The heights of the map know nothing of the bottom, so the depth goes by the way to the
// land, and deeper under a steep shore. The numbers are `scenery.snorkel.sea` of src/resources/config.json

import {isIslandShown} from "~/lib/scenery/island";

/** Cells along one side of a tile in `getSeaCells`, a bit under 10 m each */
export const SeaCells = 64;
/** Of the water of a place so much has to belong to the sea: the level of the rest goes by the land (rivers above their mouth) */
const LeastShare = 0.95;

/** One bit a cell of a tile, x first: where the water is the sea. Null where none is. Units of the tile */
export function getSeaCells(getSea: (x: number, z: number) => number, tileSize: number): Uint8Array | null {
	const cells = new Uint8Array(SeaCells * SeaCells / 8);
	const cell = tileSize / SeaCells;
	let isAny = false;

	for (let i = 0; i < SeaCells; i++) {
		for (let j = 0; j < SeaCells; j++) {
			if (getSea((i + 0.5) * cell, (j + 0.5) * cell) >= LeastShare) {
				const at = i * SeaCells + j;

				cells[at >> 3] |= 1 << (at & 7);
				isAny = true;
			}
		}
	}

	return isAny ? cells : null;
}

export function readSeaCells(cells: Uint8Array, x: number, z: number, tileSize: number): boolean {
	const [i, j] = [x, z].map(value => Math.max(0, Math.min(SeaCells - 1, Math.floor(value / tileSize * SeaCells))));
	const at = i * SeaCells + j;

	return (cells[at >> 3] & 1 << (at & 7)) !== 0;
}

/** Meters of water so many meters from the land: straight between the pairs of `profile`, level beyond the last */
export function getSeaDepth(meters: number, profile: number[][]): number {
	for (let i = 1; i < profile.length; i++) {
		const [[from, high], [to, low]] = [profile[i - 1], profile[i]];

		if (meters < to) {
			return high + (low - high) * Math.max(0, meters - from) / (to - from);
		}
	}

	return profile[profile.length - 1][1];
}

/** Meters between two places that are asked */
const Step = 4;
/** Meters each way of the middle in which the sea is looked at */
const Reach = 240;
/** Meters the middle may be left behind: what is within `Reach` less the last of the profile of it stays as it was */
const Drift = 30;
/** Meters behind the shore at which the land is asked how high it is, and the height that makes the water twice as deep */
const Inland = 30;
const Steep = 20;
const Side = Reach * 2 / Step + 1;

export interface SeaMap {
	/** Null where nothing is loaded yet. Map units */
	isSea(x: number, z: number): boolean | null;
	/** Meters above the sea; null where not known */
	getLand(x: number, z: number): number | null;
}

/** The depth around one who swims, worked out on a square that follows them. Map units in, meters of water out */
export class SeaDepth {
	private readonly depth = new Float32Array(Side * Side);
	/** Map units: the first place of the square, and from one to the next */
	private x0: number = 0;
	private z0: number = 0;
	private step: number = 0;
	private unknown: number = 0;
	private worked: number = 0;

	public constructor(private readonly map: SeaMap, private readonly profile: number[][]) {}

	/** Before asking, with where the person is. `scale`: map units in a meter there; `now`: milliseconds */
	public follow(x: number, z: number, scale: number, now: number): void {
		const half = Reach * scale;
		const isNear = this.step > 0 && Math.hypot(x - this.x0 - half, z - this.z0 - half) <= Drift * scale;

		// what was not loaded yet is asked again
		if (isNear && (this.unknown === 0 || now - this.worked < 1000)) {
			return;
		}

		this.step = Step * scale;
		// on the same places as before, so that the depth does not move with the square
		this.x0 = Math.round((x - half) / this.step) * this.step;
		this.z0 = Math.round((z - half) / this.step) * this.step;
		this.worked = now;
		this.work(scale);
	}

	private work(scale: number): void {
		const distance = new Float32Array(Side * Side).fill(Infinity);
		/** The nearest land */
		const source = new Int32Array(Side * Side).fill(-1);
		this.unknown = 0;

		for (let i = 0; i < Side; i++) {
			for (let j = 0; j < Side; j++) {
				const isSea = this.map.isSea(this.x0 + i * this.step, this.z0 + j * this.step);

				if (isSea === null) {
					this.unknown++;
				} else if (!isSea) {
					distance[i * Side + j] = 0;
					source[i * Side + j] = i * Side + j;
				}
			}
		}

		const take = (at: number, from: number, length: number): void => {
			if (distance[from] + length < distance[at]) {
				distance[at] = distance[from] + length;
				source[at] = source[from];
			}
		};

		for (const sign of [1, -1]) {
			for (let u = 0; u < Side; u++) {
				for (let v = 0; v < Side; v++) {
					const [i, j] = sign > 0 ? [u, v] : [Side - 1 - u, Side - 1 - v];
					const at = i * Side + j;

					if (u > 0) {
						take(at, at - sign * Side, Step);

						if (v > 0) {
							take(at, at - sign * (Side + 1), Step * Math.SQRT2);
						}

						if (v < Side - 1) {
							take(at, at - sign * (Side - 1), Step * Math.SQRT2);
						}
					}

					if (v > 0) {
						take(at, at - sign, Step);
					}
				}
			}
		}

		const steep: Map<number, number> = new Map();
		const getSteep = (land: number): number => {
			let value = steep.get(land);

			if (value === undefined) {
				const x = this.x0 + Math.floor(land / Side) * this.step;
				const z = this.z0 + land % Side * this.step;
				const far = Inland * scale;
				const height = Math.max(0, ...[[far, 0], [-far, 0], [0, far], [0, -far]]
					.map(([dx, dz]) => this.map.getLand(x + dx, z + dz) ?? 0));

				value = 1 + Math.min(1, height / Steep);
				steep.set(land, value);
			}

			return value;
		};

		for (let at = 0; at < distance.length; at++) {
			const land = source[at];

			this.depth[at] = getSeaDepth(land < 0 ? Infinity : distance[at] * getSteep(land), this.profile);
		}
	}

	public depthAt(x: number, z: number): number {
		if (!this.step) {
			return this.profile[0][1];
		}

		const [u, v] = [(x - this.x0) / this.step, (z - this.z0) / this.step].map(value => Math.max(0, Math.min(Side - 1.001, value)));
		const [i, j] = [Math.floor(u), Math.floor(v)];
		const row = (a: number): number => this.depth[a * Side + j] * (j + 1 - v) + this.depth[a * Side + j + 1] * (v - j);

		return row(i) * (i + 1 - u) + row(i + 1) * (u - i);
	}
}

/** `?mode=dive` in the address: to the beach of 綠島, on the map of Taiwan, past the home page */
export const wantsDive = (search: string): boolean => new URLSearchParams(search).get('mode') === 'dive';

/** The address of that beach, with whatever else was asked for in this one */
export function diveSearch(search: string): string {
	const query = new URLSearchParams(search);

	query.set('mode', 'dive');
	return `?${query}`;
}

/** Only the scenery has the sea to snorkel in: the island, with all the sea around it, and the beach of 綠島 */
export const isSeaOpen = (): boolean => isIslandShown() ||
	typeof location !== 'undefined' && wantsDive(location.search);
