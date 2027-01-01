import Config from "~/app/Config";
import type Tile from "~/app/objects/Tile";
import {FringeFlag, getGroundKind, GroundKind} from "~/app/three/projectedRuns";
import {GroundIndex, GroundPiece} from "~/app/three/grassLand";
import type SnowCover from "~/app/three/SnowCover";
import {ProjectedTextures} from "~/lib/tile-processing/tile3d/textures";

const {TileSize} = Config;

export type MarkedKind = 'snow' | 'sand';

/** Less snow than that is a few patches: nothing to sink into */
const LeastSnow = 0.35;
/** Around a place it is looked for in rings so far apart, in so many directions. Map units */
const RingStep = 8;
const Directions = 8;

interface Entry {
	tile: Tile;
	pieces: GroundPiece[];
	hasSand: boolean;
	/** What of the map lies where: worked out once somebody is near, undefined until asked for, null on its way */
	index?: GroundIndex | null;
}

/** Where the ground takes a mark (#1337): snow by `SnowCover`, sand by what the map has there. Mercator meters */
export default class MarkedLand {
	private readonly tiles: Map<string, Entry> = new Map();

	public constructor(
		private readonly snow: Pick<SnowCover, 'getAmount'>,
		private readonly work: Pick<PartmoorBudget, 'add'>,
		/** To the pattern on the ground: the edges of areas are ragged by it */
		private readonly toPattern: (x: number, z: number) => [number, number]
	) {
	}

	public add(tile: Tile, pieces: GroundPiece[]): void {
		const hasSand = pieces.some(({normalId}) => {
			for (let i = 3; i < normalId.length; i += 12) {
				if (isSand(normalId[i])) {
					return true;
				}
			}

			return false;
		});

		this.tiles.set(getKey(tile.position.x + 1, tile.position.z + 1), {tile, pieces, hasSand});
	}

	public remove(tile: Tile): void {
		const key = getKey(tile.position.x + 1, tile.position.z + 1);

		if (this.tiles.get(key)?.tile === tile) {
			this.tiles.delete(key);
		}
	}

	/** Snow on a road is cleared, and so is sand */
	public getKind(x: number, z: number): MarkedKind | null {
		const entry = this.tiles.get(getKey(x, z));
		const isSnowy = this.snow.getAmount(x, z) > LeastSnow;

		if (!entry || !isSnowy && !entry.hasSand) {
			return null;
		}

		const texture = this.getTexture(entry, x, z);

		if (texture === null || texture >= 0 && getGroundKind(texture) !== GroundKind.Surface) {
			return null;
		}

		return isSnowy ? 'snow' : isSand(texture) ? 'sand' : null;
	}

	/** Whether there is any within `reach` */
	public isNear(x: number, z: number, reach: number): boolean {
		if (this.getKind(x, z)) {
			return true;
		}

		for (let ring = RingStep; ring <= reach; ring += RingStep) {
			for (let i = 0; i < Directions; i++) {
				const angle = (i + ring / RingStep / 2) / Directions * Math.PI * 2;

				if (this.getKind(x + Math.cos(angle) * ring, z + Math.sin(angle) * ring)) {
					return true;
				}
			}
		}

		return false;
	}

	/** -1 for open land, null while nobody knows */
	private getTexture(entry: Entry, x: number, z: number): number | null {
		const {tile, pieces} = entry;

		if (entry.index === undefined) {
			entry.index = null;
			this.work.add(function *(): Generator<void> {
				entry.index = yield* GroundIndex.build(pieces);
			}, {order: 0, key: `marks${tile.localId}`});
		}

		return entry.index?.getTexture(x - tile.position.x, z - tile.position.z, ...this.toPattern(x, z)) ?? null;
	}
}

const isSand = (texture: number): boolean => texture === ProjectedTextures.Sand || texture === ProjectedTextures.Sand + FringeFlag;

const getKey = (x: number, z: number): string => `${Math.floor(x / TileSize)},${Math.floor(z / TileSize)}`;
