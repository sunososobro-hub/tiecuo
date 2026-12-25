/** Where people live: only near a building, so fields, wasteland and hills stay empty. Plain numbers only */

/** The parts of a Tile that are needed here */
export interface SettlementTile {
	position: {x: number; z: number};
	extrudedMesh?: {positions: Float32Array};
	buildingOffsetMap?: Map<number, [number, number]>;
	instanceBuffers: Map<string, {rawLOD0: Float32Array}>;
}

const CellSize = 4;

interface Houses {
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
	 */
	public constructor(
		private readonly getTiles: () => Iterable<SettlementTile>,
		private readonly tileSize: number,
		private readonly reach: number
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

		houses = {middles: [], cells: new Set()};

		const positions = tile.extrudedMesh.positions;

		for (const [start, size] of tile.buildingOffsetMap?.values() ?? []) {
			let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;

			for (let i = start * 3; i < (start + size) * 3; i += 3) {
				minX = Math.min(minX, positions[i]);
				maxX = Math.max(maxX, positions[i]);
				minZ = Math.min(minZ, positions[i + 2]);
				maxZ = Math.max(maxZ, positions[i + 2]);
			}

			this.add(houses, minX, maxX, minZ, maxZ);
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
}
