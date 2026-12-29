/** Where people live: only near a building, so fields, wasteland and hills stay empty. Plain numbers only */

import measureBuilding from "./measureBuilding";
import {getHouseholds, LedgerBuilding, Resident} from "~/lib/game/households";
import {HouseDepth, HouseRecipes, HouseWidth} from "~/lib/tile-processing/tile3d/taiwan/houseRecipes";

/** The parts of a Tile that are needed here */
export interface SettlementTile {
	position: {x: number; z: number};
	extrudedMesh?: {positions: Float32Array; data?: {textureIdBuffer: Uint8Array}};
	buildingOffsetMap?: Map<number, [number, number]>;
	nonHomes?: Set<number>;
	instanceBuffers: Map<string, {rawLOD0: Float32Array}>;
}

const CellSize = 4;
/** The map keeps the kind of an OSM object above this bit of its id, see Tile.packFeatureId */
const TypeUnit = 2 ** 51;
/** Townhouses made of parts come without the id of the map: they are known by their place, under a type OSM does not use */
const PlaceType = 3;

/** A building with its people. Map units */
export interface Home {
	id: number;
	x: number;
	z: number;
	/** Half of its size along both axes */
	halfX: number;
	halfZ: number;
	residents: Resident[];
	/** What the books of households and supplies know this building by */
	building: LedgerBuilding;
}

/** The same place always gives the same id, however the tile was loaded. Within a meter it is the same house */
export function getPlaceId(x: number, z: number): number {
	const hash = Math.imul(Math.round(x), 0x9E3779B1) ^ Math.imul(Math.round(z), 0x85EBCA6B);

	return PlaceType * TypeUnit + (hash >>> 0);
}

interface Houses {
	/** Who lives in the buildings of the map, in tile coordinates */
	homes: Home[];
	/** Middle of every building, in tile coordinates */
	middles: [number, number][];
	/** 1 for the cells near enough to a building for somebody to be there, in rows along x: the tile and half of one around it */
	cells: Uint8Array;
}

export default class Settlement {
	/** Kept per tile, built the first time it is asked about */
	private readonly tiles: WeakMap<SettlementTile, Houses> = new WeakMap();
	/** Tiles half built: a town has thousands of buildings, too many for one frame (#927) */
	private readonly building: WeakMap<SettlementTile, Generator<void, Houses>> = new WeakMap();
	/** Milliseconds of building spent since the last frame started */
	private spent: number = 0;
	/** Cells of a tile and what is around it, on one side, and which one is the first */
	private readonly cellCount: number;
	private readonly firstCell: number;

	/**
	 * @param reach how far from a building one can still be, map units
	 * @param scale map units per meter
	 * @param budget milliseconds a frame may spend on new tiles; a tile is as good as not loaded until it is done.
	 * The caller says when a frame starts, see startFrame
	 */
	public constructor(
		private readonly getTiles: () => Iterable<SettlementTile>,
		private readonly tileSize: number,
		private readonly reach: number,
		private readonly scale: number = 1,
		private readonly budget: number = Infinity
	) {
		this.firstCell = Math.floor(-tileSize / 2 / CellSize);
		this.cellCount = Math.floor(tileSize * 1.5 / CellSize) - this.firstCell + 1;
	}

	/** The cell at this place of the tile, within `cellCount` */
	private toCell(at: number): number {
		return Math.max(0, Math.min(this.cellCount - 1, Math.floor(at / CellSize) - this.firstCell));
	}

	private add(houses: Houses, minX: number, maxX: number, minZ: number, maxZ: number): void {
		houses.middles.push([(minX + maxX) / 2, (minZ + maxZ) / 2]);

		const [firstI, lastI] = [this.toCell(minX - this.reach), this.toCell(maxX + this.reach)];
		const [firstJ, lastJ] = [this.toCell(minZ - this.reach), this.toCell(maxZ + this.reach)];

		for (let i = firstI; i <= lastI; i++) {
			houses.cells.fill(1, i * this.cellCount + firstJ, i * this.cellCount + lastJ + 1);
		}
	}

	/** One building with its people, given by the box around it */
	private addHome(
		houses: Houses, id: number, area: number, levels: number, minX: number, maxX: number, minZ: number, maxZ: number, noHome: boolean = false
	): void {
		this.add(houses, minX, maxX, minZ, maxZ);
		const building = {id: id % TypeUnit, osmType: Math.floor(id / TypeUnit), area, levels, noHome};
		houses.homes.push({
			id,
			x: (minX + maxX) / 2,
			z: (minZ + maxZ) / 2,
			halfX: (maxX - minX) / 2,
			halfZ: (maxZ - minZ) / 2,
			residents: getHouseholds(building).flatMap(household => household.residents),
			building
		});
	}

	private getHouses(tile: SettlementTile): Houses {
		let houses = this.tiles.get(tile);

		// A tile that is still loading has nothing to remember yet
		if (houses || !tile.extrudedMesh) {
			return houses;
		}

		let job = this.building.get(tile);

		if (!job) {
			job = this.build(tile);
			this.building.set(tile, job);
		}

		const start = performance.now();

		while (this.spent + performance.now() - start < this.budget) {
			const step = job.next();

			if (step.done) {
				houses = step.value as Houses;
				this.tiles.set(tile, houses);
				this.building.delete(tile);
				break;
			}
		}

		this.spent += performance.now() - start;

		return houses;
	}

	public startFrame(): void {
		this.spent = 0;
	}

	/** Stops after every building, so that it can go on in a later frame */
	private *build(tile: SettlementTile): Generator<void, Houses> {
		const houses: Houses = {homes: [], middles: [], cells: new Uint8Array(this.cellCount ** 2)};

		const positions = tile.extrudedMesh.positions;

		for (const [packedId, [start, size]] of tile.buildingOffsetMap ?? []) {
			const {minX, maxX, minZ, maxZ, area, levels} = measureBuilding(
				positions, start, size, this.scale, tile.extrudedMesh.data?.textureIdBuffer
			);

			this.addHome(houses, packedId, area, levels, minX, maxX, minZ, maxZ, tile.nonHomes?.has(packedId));
			yield;
		}

		// townhouses made of parts: x, y, z of the middle of the front, scale, rotation
		for (const [name, {rawLOD0}] of tile.instanceBuffers) {
			const recipe = HouseRecipes[+name.match(/^house(\d+)$/)?.[1]];

			for (let i = 0; recipe && i < rawLOD0.length; i += 5) {
				const [x, , z, scale, rotation] = rawLOD0.subarray(i, i + 5);
				const [sin, cos] = [Math.sin(rotation), Math.cos(rotation)];
				const middleX = x - sin * HouseDepth / 2 * scale;
				const middleZ = z - cos * HouseDepth / 2 * scale;
				const halfX = (Math.abs(cos) * HouseWidth + Math.abs(sin) * HouseDepth) / 2 * scale;
				const halfZ = (Math.abs(sin) * HouseWidth + Math.abs(cos) * HouseDepth) / 2 * scale;

				this.addHome(
					houses, getPlaceId(x + tile.position.x, z + tile.position.z),
					HouseWidth * HouseDepth, recipe.floors.length + 1,
					middleX - halfX, middleX + halfX, middleZ - halfZ, middleZ + halfZ
				);
				yield;
			}
		}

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

			if (this.getHouses(tile)?.cells[this.toCell(localX) * this.cellCount + this.toCell(localZ)]) {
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

	/** How many people live within the radius */
	public countResidents(x: number, z: number, radius: number): number {
		return this.getHomes(x, z, radius).reduce((sum, home) => sum + home.residents.length, 0);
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
