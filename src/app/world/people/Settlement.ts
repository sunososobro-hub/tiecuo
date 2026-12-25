/** Where people live: only near a building, so fields, wasteland and hills stay empty. Plain numbers only */

import measureBuilding from "./measureBuilding";
import {getHouseholds, Resident} from "~/lib/game/households";

/** The parts of a Tile that are needed here */
export interface SettlementTile {
	position: {x: number; z: number};
	extrudedMesh?: {positions: Float32Array; data?: {textureIdBuffer: Uint8Array}};
	buildingOffsetMap?: Map<number, [number, number]>;
	instanceBuffers: Map<string, {rawLOD0: Float32Array}>;
}

const CellSize = 4;
/** The map keeps the kind of an OSM object above this bit of its id, see Tile.packFeatureId */
const TypeUnit = 2 ** 51;

/** A building with its people. Map units */
export interface Home {
	id: number;
	x: number;
	z: number;
	/** Half of its size along both axes */
	halfX: number;
	halfZ: number;
	residents: Resident[];
}

interface Houses {
	/** Who lives in the buildings of the map, in tile coordinates */
	homes: Home[];
	/** Middle of every building, in tile coordinates */
	middles: [number, number][];
	/** Cells near enough to a building for somebody to be there */
	cells: Set<number>;
}

const getKey = (i: number, j: number): number => i * 100000 + j;

export default class Settlement {
	/** Kept per tile, built the first time it is asked about */
	private readonly tiles: WeakMap<SettlementTile, Houses> = new WeakMap();

	/**
	 * @param reach how far from a building one can still be, map units
	 * @param scale map units per meter
	 */
	public constructor(
		private readonly getTiles: () => Iterable<SettlementTile>,
		private readonly tileSize: number,
		private readonly reach: number,
		private readonly scale: number = 1
	) {
	}

	private add(houses: Houses, minX: number, maxX: number, minZ: number, maxZ: number): void {
		houses.middles.push([(minX + maxX) / 2, (minZ + maxZ) / 2]);

		for (let i = Math.floor((minX - this.reach) / CellSize); i <= Math.floor((maxX + this.reach) / CellSize); i++) {
			for (let j = Math.floor((minZ - this.reach) / CellSize); j <= Math.floor((maxZ + this.reach) / CellSize); j++) {
				houses.cells.add(getKey(i, j));
			}
		}
	}

	private getHouses(tile: SettlementTile): Houses {
		let houses = this.tiles.get(tile);

		// A tile that is still loading has nothing to remember yet
		if (houses || !tile.extrudedMesh) {
			return houses;
		}

		houses = {homes: [], middles: [], cells: new Set()};

		const positions = tile.extrudedMesh.positions;

		for (const [packedId, [start, size]] of tile.buildingOffsetMap ?? []) {
			const {minX, maxX, minZ, maxZ, area, levels} = measureBuilding(
				positions, start, size, this.scale, tile.extrudedMesh.data?.textureIdBuffer
			);

			this.add(houses, minX, maxX, minZ, maxZ);
			houses.homes.push({
				id: packedId,
				x: (minX + maxX) / 2,
				z: (minZ + maxZ) / 2,
				halfX: (maxX - minX) / 2,
				halfZ: (maxZ - minZ) / 2,
				residents: getHouseholds({
					id: packedId % TypeUnit,
					osmType: Math.floor(packedId / TypeUnit),
					area,
					levels
				}).flatMap(household => household.residents)
			});
		}

		// the made-up townhouses are not buildings of the map: x, y, z, scale, rotation
		for (const [name, {rawLOD0}] of tile.instanceBuffers) {
			if (/^house\d+$/.test(name)) {
				for (let i = 0; i < rawLOD0.length; i += 5) {
					this.add(houses, rawLOD0[i], rawLOD0[i], rawLOD0[i + 2], rawLOD0[i + 2]);
				}
			}
		}

		this.tiles.set(tile, houses);

		return houses;
	}

	public allows(x: number, z: number): boolean {
		// big buildings stick out of their tile
		const margin = this.tileSize / 2;

		for (const tile of this.getTiles()) {
			const localX = x - tile.position.x;
			const localZ = z - tile.position.z;

			if (localX < -margin || localZ < -margin || localX > this.tileSize + margin || localZ > this.tileSize + margin) {
				continue;
			}

			if (this.getHouses(tile)?.cells.has(getKey(Math.floor(localX / CellSize), Math.floor(localZ / CellSize)))) {
				return true;
			}
		}

		return false;
	}

	/** How many buildings stand within the radius */
	public count(x: number, z: number, radius: number): number {
		let count = 0;

		for (const tile of this.getTiles()) {
			const localX = x - tile.position.x;
			const localZ = z - tile.position.z;

			if (localX < -radius || localZ < -radius || localX > this.tileSize + radius || localZ > this.tileSize + radius) {
				continue;
			}

			for (const [hx, hz] of this.getHouses(tile)?.middles ?? []) {
				if (Math.hypot(hx - localX, hz - localZ) < radius) {
					count++;
				}
			}
		}

		return count;
	}

	/** The buildings around a point with the people who live there, always the same ones. World coordinates */
	public getHomes(x: number, z: number, radius: number): Home[] {
		// a building on the edge is in both tiles
		const homes: Map<number, Home> = new Map();

		for (const tile of this.getTiles()) {
			const {x: tileX, z: tileZ} = tile.position;

			if (x < tileX - radius || z < tileZ - radius || x > tileX + this.tileSize + radius || z > tileZ + this.tileSize + radius) {
				continue;
			}

			for (const home of this.getHouses(tile)?.homes ?? []) {
				const worldX = home.x + tileX;
				const worldZ = home.z + tileZ;

				if (Math.hypot(worldX - x, worldZ - z) < radius && !homes.has(home.id)) {
					homes.set(home.id, {...home, x: worldX, z: worldZ});
				}
			}
		}

		return Array.from(homes.values());
	}
}
