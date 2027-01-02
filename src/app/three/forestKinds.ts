import config from "~/resources/config.json";
import getMapmoor from "~/lib/mapmoor";

/** What partmoor's `forest` takes as `mix`: how much of each plant, and how large these grow */
export interface ForestMix {
	kinds: Record<string, number>;
	scale: number;
}

/** What the trees of a wood need to know of a tile */
export interface TypedTile {
	position: {x: number; z: number};
	forestTypes: Uint8Array | null;
}

interface Stand {
	kinds: Record<string, number>;
	scale?: number;
	/** What grows there until the trees have come, and when they cannot be had. Only trees that are fetched late have one */
	standIn?: {kinds: Record<string, number>; scale?: number};
}

/** The trees that are not there from the start, see `loadLateTrees` */
export interface LateTrees {
	isHere: boolean;
	/** One of them grows nearby */
	want(): void;
}

/** Read when it is asked for: many tests have no config */
const getStands = (): Record<string, Stand> => config.woods.stands;

/** The kinds that are fetched when a wood of them is near */
export function getLateKinds(): string[] {
	return Object.values(getStands()).filter(({standIn}) => standIn).flatMap(({kinds}) => Object.keys(kinds));
}

/** A wood high up changes little by little: one answer for so many meters of height */
const HeightStep = 25;
/** partmoor asks for a place some meters off, so that two woods do not meet in a straight line: that may lie on a tile that is not there yet */
const Beside = 21;
const Around = [[0, 0], [Beside, 0], [-Beside, 0], [0, Beside], [0, -Beside]];

/**
 * Which plants stand for the trees of a wood (mapmoor#141): mapmoor says which trees grow in a wood of this type at this height,
 * `woods.stands` of config.json which models they are. null where nobody says what wood it is: then the height alone decides, in partmoor
 * @param late without it every tree is there
 */
export function getForestMix(type: number, height: number, late?: LateTrees): ForestMix | null {
	const stands = getMapmoor().getForestStands(type, height);

	if (!stands) {
		return null;
	}

	const all = getStands();
	const kinds: Record<string, number> = {};
	let scale = 0;

	for (const [stand, share] of Object.entries(stands)) {
		const real = all[stand] ?? all.broadleaved;
		const isMissing = late && !late.isHere && !!real.standIn;
		const {kinds: models, scale: size = 1} = isMissing ? real.standIn : real;
		if (isMissing) {
			late.want();
		}

		const sum = Object.values(models).reduce((a, b) => a + b, 0);

		for (const [kind, weight] of Object.entries(models)) {
			kinds[kind] = (kinds[kind] ?? 0) + weight / sum * share;
		}

		scale += size * share;
	}

	return {kinds, scale};
}

/** `getForestMix` of a place, for `createForestAround`. Asked for every tree, so the answers are kept */
export function createForestMix(
	getTile: (x: number, z: number) => TypedTile | undefined, tileSize: number, late?: LateTrees
): (x: number, z: number, height: number) => ForestMix | null {
	const known: Map<number, ForestMix | null> = new Map();

	return (x, z, height) => {
		let tile: TypedTile;

		for (let i = 0; !tile && i < Around.length; i++) {
			tile = getTile(x + Around[i][0], z + Around[i][1]);
		}

		const type = tile?.forestTypes ?
			getMapmoor().readForestType(tile.forestTypes, (x - tile.position.x) / tileSize, (z - tile.position.z) / tileSize) : 0;

		if (type === 0) {
			return null;
		}

		const step = Math.max(0, Math.round(height / HeightStep));
		const key = (type * 1000 + step) * 2 + (late?.isHere ? 1 : 0);

		if (!known.has(key)) {
			known.set(key, getForestMix(type, step * HeightStep, late));
		}

		return known.get(key);
	};
}

/** Nobody says what wood stands on the tile */
export const UnknownNeedles = 255;

/** Of the woods of a tile, how many of the trees have needles, 0 to 254: far away the crowns are only a color (`getForestLand`) */
export function getNeedles(types: Uint8Array | null): number {
	if (!types) {
		return UnknownNeedles;
	}

	const {conifer, plantedConifer, mixed, plantedMixed} = getMapmoor().getForestTypes();
	let sum = 0;
	let count = 0;

	for (const type of types) {
		if (type !== 0) {
			count++;
			sum += type === conifer || type === plantedConifer ? 2 : type === mixed || type === plantedMixed ? 1 : 0;
		}
	}

	return count > 0 ? Math.round(sum / count / 2 * 254) : UnknownNeedles;
}
